import {route, all, get, err, can, COMMISSION_PCT} from '../core.js';
import {r2, supPayableTotal} from '../regions.js';
import {platformInvoices} from '../invoices.js';

const monthOk=m=>/^\d{4}-\d{2}$/.test(m||'');
const needMonth=c=>{const m=String(c.q?.month||'');if(!monthOk(m))throw err(400,'الشهر غير صالح (YYYY-MM)');return m};
// الشهر والتواريخ بتوقيت السعودية، والقاعدة تحفظ بتوقيت غرينتش
const ksa=x=>`datetime(${x},'+3 hours')`,inMonth=x=>`strftime('%Y-%m',${x},'+3 hours')=?`,PAID='COALESCE(paid_at,created_at)';

// قيود اليومية للشهر: عمولات مدفوعة (وارد) ومصروفات (صادر)
const journal=m=>[
  ...all(`SELECT ${ksa(PAID)} at,'وارد' type,'عمولة مؤكدة - اتفاق #'||agreement_id ref,'عمولة' description,amount,status
          FROM agreement_commissions WHERE status IN ('paid','settled') AND ${inMonth(PAID)}`,m),
  ...all(`SELECT ${ksa('created_at')} at,'صادر' type,'مصروف #'||id ref,title||COALESCE(' - '||category,'') description,amount,'paid' status
          FROM expenses WHERE ${inMonth('created_at')}`,m),
].sort((a,b)=>String(a.at).localeCompare(String(b.at)));

const summary=m=>{
  const income=get(`SELECT COALESCE(SUM(amount),0) s FROM agreement_commissions WHERE status IN ('paid','settled') AND ${inMonth(PAID)}`,m).s;
  const expenses=get(`SELECT COALESCE(SUM(amount),0) s FROM expenses WHERE ${inMonth('created_at')}`,m).s;
  const payables=get(`SELECT COALESCE(SUM(amount),0) s FROM agreement_commissions WHERE status='due'`).s;
  return{income,expenses,payables};
};

// الأعمال المنجزة بقيمتها المسجّلة، كما في «متوسط قيمة الطلب» في التحليلات
const WORTH='SUM(COALESCE(total_amount,amount))',DONE="agreements WHERE status='completed'",DONE_AT='COALESCE(completed_at,updated_at)';
const works=(more='',...a)=>{const w=get(`SELECT COUNT(*) n,${WORTH} v FROM ${DONE}${more}`,...a);return{n:w.n,value:r2(w.v)}};

// صف لكل شهر من أول حركة حتى الشهر المطلوب، ثم المجموع. بلا أسماء، فتصلح لمحاسب أو مستثمر
const nextMonth=m=>{const d=new Date(m+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+1);return d.toISOString().slice(0,7)};
const MONTHLY=['الشهر','محلات سجّلت','عملاء سجّلوا','طلبات جديدة','أعمال منجزة','قيمة الأعمال المنجزة (ريال)','عمولة المنصة (ريال)','عمولات وصلت (ريال)','عمولات لم تُسدَّد حتى نهاية الشهر (ريال)','المصروفات (ريال)','صافي الربح (ريال)'];
const monthly=last=>{
  const by=(what,from,at)=>new Map(all(`SELECT strftime('%Y-%m',${at},'+3 hours') m,${what} v FROM ${from} GROUP BY m`).map(r=>[r.m,r.v]));
  const user=t=>`users WHERE role='user' AND account_type='${t}'`,com=s=>`agreement_commissions WHERE status IN (${s})`;
  const cols=[by('COUNT(*)',user('helper'),'created_at'),by('COUNT(*)',user('client'),'created_at'),by('COUNT(*)','agreements','created_at'),by('COUNT(*)',DONE,DONE_AT),by(WORTH,DONE,DONE_AT),
    by('SUM(amount)',com("'due','paid','settled'"),'created_at'),by('SUM(amount)',com("'paid','settled'"),PAID),by('SUM(amount)','expenses','created_at')];
  const row=(name,[shops,clients,orders,done,value,earned,got,spent],owed)=>[name,shops,clients,orders,done,value,earned,got,owed,spent,r2(got-spent)];
  const rows=[],sum=cols.map(()=>0);let owed=0;
  for(let m=cols.flatMap(c=>[...c.keys()]).filter(monthOk).sort()[0]||last;m<=last;m=nextMonth(m)){
    const v=cols.map(c=>r2(c.get(m)));v.forEach((x,i)=>{sum[i]=r2(sum[i]+x)});
    owed=r2(owed+v[5]-v[6]);rows.push(row(m,v,owed));
  }
  return[...rows,row('المجموع',sum,owed)];
};

route('GET','/admin/accounting',c=>{
  can(c,'accounting');
  const m=needMonth(c), s=summary(m), rows=journal(m);
  const live=platformInvoices(inMonth('p.issued_at'),m).filter(i=>i.status==='paid'||i.status==='unpaid');
  const jIncome=rows.filter(r=>r.type==='وارد').reduce((a,r)=>a+Number(r.amount),0);
  const jExp=rows.filter(r=>r.type==='صادر').reduce((a,r)=>a+Number(r.amount),0);
  const reconciled=Math.abs(jIncome-s.income)<0.005&&Math.abs(jExp-s.expenses)<0.005;
  return{month:m,income:s.income,expenses:s.expenses,profit:s.income-s.expenses,
    payables:s.payables,sup_payable:supPayableTotal(),works:works(` AND ${inMonth(DONE_AT)}`,m),works_all:works(),
    invoices:live.length,invoices_total:Math.round(live.reduce((a,i)=>a+i.amount,0)*100)/100,
    entries:rows.length,reconciled};
});

const csvCell=v=>{let t=v===null||v===undefined?'':String(v);if(typeof v!=='number'&&/^[=+\-@\t\r]/.test(t))t="'"+t;return /[",\n\r]/.test(t)?`"${t.replace(/"/g,'""')}"`:t};
const INVOICE_AR={paid:'مسددة',unpaid:'غير مسددة',void:'ملغاة',refunded:'مستردة'};
const toCsv=(head,rows)=>'\ufeff'+[head,...rows].map(r=>r.map(csvCell).join(',')).join('\r\n');

route('GET','/admin/accounting/export',c=>{
  can(c,'accounting');
  const m=needMonth(c), type=String(c.q?.type||'');
  let csv;
  if(type==='journal'){
    csv=toCsv(['التاريخ','النوع','المرجع','البيان','المبلغ (ريال)','الحالة'],
      journal(m).map(r=>[r.at,r.type,r.ref,r.description,r.amount,r.status]));
  }else if(type==='commissions'){
    csv=toCsv(['رقم القيد','رقم الاتفاق','المساعد','المبلغ (ريال)','الحالة','تاريخ الإنشاء','تاريخ السداد'],
      all(`SELECT ac.id,ac.agreement_id,u.name helper,ac.amount,ac.status,${ksa('ac.created_at')} created_at,${ksa('ac.paid_at')} paid_at
           FROM agreement_commissions ac JOIN users u ON u.id=ac.helper_id
           WHERE ${inMonth('COALESCE(ac.paid_at,ac.created_at)')} ORDER BY ac.id`,m)
        .map(r=>[r.id,r.agreement_id,r.helper,r.amount,r.status,r.created_at,r.paid_at]));
  }else if(type==='invoices'){
    const t=x=>x?new Date(Date.parse(x.replace(' ','T')+'Z')+3*3600e3).toISOString().slice(0,19).replace('T',' '):'';
    csv=toCsv(['رقم الفاتورة','المساعد','المبلغ (ريال)','الحالة','تاريخ الإصدار','تاريخ السداد','ملاحظة'],
      platformInvoices(inMonth('p.issued_at'),m).reverse().map(i=>[i.number,i.helper,i.amount,INVOICE_AR[i.status],t(i.issued_at),t(i.paid_at),i.note]));
  }else if(type==='monthly'){
    const now=new Date(Date.now()+3*3600e3).toISOString().slice(0,7);
    csv=toCsv(MONTHLY,[...monthly(m<now?m:now),[],['ملاحظات'],
      [`قيمة الأعمال: شغل اليد، ومعه القطع إن سُجّلت في الاتفاق. وعمولة المنصة ${COMMISSION_PCT}% من شغل اليد.`],
      ['صافي الربح: العمولات التي وصلت ناقص المصروفات المسجّلة.'],
      ['مستحق لمشرفي المناطق ولم يُصرف حتى اليوم (ريال)',supPayableTotal()]]);
  }else throw err(400,'نوع التصدير غير صالح');
  return{raw:Buffer.from(csv,'utf8'),mime:'text/csv; charset=utf-8'};
});
