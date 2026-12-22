import {route, all, get, err, can} from '../core.js';
import {supPayableTotal} from '../regions.js';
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

route('GET','/admin/accounting',c=>{
  can(c,'accounting');
  const m=needMonth(c), s=summary(m), rows=journal(m);
  const live=platformInvoices(inMonth('p.issued_at'),m).filter(i=>i.status==='paid'||i.status==='unpaid');
  const jIncome=rows.filter(r=>r.type==='وارد').reduce((a,r)=>a+Number(r.amount),0);
  const jExp=rows.filter(r=>r.type==='صادر').reduce((a,r)=>a+Number(r.amount),0);
  const reconciled=Math.abs(jIncome-s.income)<0.005&&Math.abs(jExp-s.expenses)<0.005;
  return{month:m,income:s.income,expenses:s.expenses,profit:s.income-s.expenses,
    payables:s.payables,sup_payable:supPayableTotal(),
    invoices:live.length,invoices_total:Math.round(live.reduce((a,i)=>a+i.amount,0)*100)/100,
    entries:rows.length,reconciled};
});

const csvCell=v=>{let t=v===null||v===undefined?'':String(v);if(/^[=+\-@\t\r]/.test(t))t="'"+t;return /[",\n\r]/.test(t)?`"${t.replace(/"/g,'""')}"`:t};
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
  }else throw err(400,'نوع التصدير غير صالح');
  return{raw:Buffer.from(csv,'utf8'),mime:'text/csv; charset=utf-8'};
});
