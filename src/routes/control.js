// لوحة القيادة والحوكمة: مؤشرات ومقارنة وتوصيات من بيانات المنصة، وأهداف ومشكلات وسجلات إدارية.
// للإدارة العليا فقط (adm). لا تلمس المال ولا الدفع: العمولات تُقرأ فقط، وقيمة المهام لا تُحسب إيرادًا.
import {cityGate} from '../core.js';
import {route,all,get,run,err,tx,audit,adm,str,cityCoverage,SET,notify} from '../core.js';
import {ASSIST_CITIES} from '../../data.js';
import {snapshot as perfSnapshot} from '../metrics.js';

const DAYS=[7,30,90];
const n1=(sql,...a)=>get(sql,...a).n||0;
const r2=x=>Math.round((Number(x)||0)*100)/100;
const today=()=>new Date().toISOString().slice(0,10);
const day=(v,n)=>{v=String(v||'').trim();let ok=/^\d{4}-\d{2}-\d{2}$/.test(v);if(ok){const t=new Date(v+'T00:00:00Z');ok=!isNaN(t)&&t.toISOString().slice(0,10)===v}if(!ok)throw err(400,n+' غير صالح');return v};
const dayOpt=(v,n)=>v==null||v===''?null:day(v,n);

// ---- نوافذ القياس: الفترة الحالية، السابقة لها، أو مدى أهداف ----
const cond=(k,d)=>col=>k==='cur'?[`${col}>=datetime('now','-${d} days')`,[]]:[`${col}>=datetime('now','-${d*2} days') AND ${col}<datetime('now','-${d} days')`,[]];
const rangeCond=(s,e)=>col=>[`date(${col})>=? AND date(${col})<=?`,[s,e]];
const HELPER_SQL="role='user' AND account_type='helper'";

// ---- العتبات: قابلة للتعديل من اللوحة (تُحفظ في settings)، وكلها أعداد صحيحة محصورة فلا تدخل SQL إلا بعد التحقق ----
const TH_DEF={stale_days:3,watch_per_staff:8,needs_per_staff:15,signup_drop_pct:30};
const TH_LIM={stale_days:[1,30],watch_per_staff:[1,100],needs_per_staff:[2,200],signup_drop_pct:[5,90]};
const TH_LABEL={stale_days:'أيام الانتظار قبل اعتبار الطلب بلا رد',watch_per_staff:'بنود لكل موظف = ضغط متزايد',needs_per_staff:'بنود لكل موظف = يحتاج موظفًا إضافيًا',signup_drop_pct:'نسبة انخفاض تسجيل المساعدين المنبّهة (%)'};
const thr=()=>{let s={};try{s=JSON.parse(get("SELECT value FROM settings WHERE key='ctl_thresholds'")?.value||'{}')}catch{}
  const o={};for(const k of Object.keys(TH_DEF)){const v=Number(s[k]);o[k]=Number.isInteger(v)&&v>=TH_LIM[k][0]&&v<=TH_LIM[k][1]?v:TH_DEF[k]}
  if(o.needs_per_staff<=o.watch_per_staff){o.watch_per_staff=TH_DEF.watch_per_staff;o.needs_per_staff=TH_DEF.needs_per_staff}
  return o};
const thrInfo=()=>({values:thr(),defaults:TH_DEF,limits:TH_LIM,labels:TH_LABEL});

// المساعدون هم «المتاجر» في تصور المشروع. «النشط»: له اتفاق جرى عليه تحديث خلال الفترة.
const FLOW={
  helpers_new:{label:'مساعدون جدد',hint:'تسجيلات جديدة بصفة مساعد',v:r=>{const[q,a]=r('created_at');return n1(`SELECT COUNT(*) n FROM users WHERE ${HELPER_SQL} AND ${q}`,...a)}},
  clients_new:{label:'عملاء جدد',hint:'تسجيلات جديدة بصفة عميل',v:r=>{const[q,a]=r('created_at');return n1(`SELECT COUNT(*) n FROM users WHERE role='user' AND account_type<>'helper' AND ${q}`,...a)}},
  requests_new:{label:'طلبات جديدة',hint:'اتفاقات أُنشئت في الفترة',v:r=>{const[q,a]=r('created_at');return n1(`SELECT COUNT(*) n FROM agreements WHERE ${q}`,...a)}},
  completed:{label:'طلبات مكتملة',hint:'اتفاقات اكتملت في الفترة',v:r=>{const[q,a]=r('COALESCE(completed_at,updated_at)');return n1(`SELECT COUNT(*) n FROM agreements WHERE status='completed' AND ${q}`,...a)}},
  cancelled:{label:'إلغاءات',hint:'إلغاء اتفاقات بعد اختيار المساعد',v:r=>{const[q,a]=r('created_at');return n1(`SELECT COUNT(*) n FROM agreement_cancellations WHERE ${q}`,...a)}},
  helpers_active:{label:'مساعدون نشطون',hint:'مساعدون لهم اتفاق محدَّث في الفترة',v:r=>{const[q,a]=r('g.updated_at');return n1(`SELECT COUNT(DISTINCT x.id) n FROM agreements g JOIN users x ON x.id IN (g.a_id,g.b_id) AND x.account_type='helper' WHERE ${q}`,...a)}},
  response_rate:{label:'نسبة التجاوب',hint:'من الطلبات التي مرّ عليها أكثر من {d} أيام: كم منها تجاوز مرحلة الانتظار',unit:'%',v:r=>{const[q,a]=r('created_at'),sd=thr().stale_days;const t=n1(`SELECT COUNT(*) n FROM agreements WHERE created_at<datetime('now','-${sd} days') AND ${q}`,...a);if(!t)return null;return Math.round(n1(`SELECT COUNT(*) n FROM agreements WHERE status<>'pending' AND created_at<datetime('now','-${sd} days') AND ${q}`,...a)/t*100)}},
  revenue:{label:'إيراد المنصة (عمولات مسددة)',hint:'العمولات المسددة فقط. قيمة المهام ليست إيرادًا للمنصة',unit:'ر.س',v:r=>{const[q,a]=r('paid_at');return r2(get(`SELECT COALESCE(SUM(amount),0) s FROM agreement_commissions WHERE status IN ('paid','settled') AND ${q}`,...a).s)}},
  gap_searches:{label:'طلبات بلا مساعد',hint:'بحث عن خدمة لم يجد مساعدًا متاحًا',v:r=>{const[q,a]=r('at');return n1(`SELECT COUNT(*) n FROM failed_searches WHERE reason='no_provider' AND ${q}`,...a)}}
};
const openCities=()=>{let l=[];try{l=JSON.parse(SET().opened_cities||'[]')}catch{}return ASSIST_CITIES.filter(c=>l.includes(c)||(!cityGate()&&cityCoverage(c).open))};
const GOAL_METRICS={
  ...Object.fromEntries(['helpers_new','clients_new','requests_new','completed','helpers_active','revenue','response_rate'].map(k=>[k,{label:FLOW[k].label,kind:k==='response_rate'?'level':'flow'}])),
  cities_open:{label:'مدن مفتوحة',kind:'level'},
  manual:{label:'يدوي (مثل التوظيف)',kind:'manual'}
};

const kpis=d=>Object.entries(FLOW).map(([key,m])=>{
  const cur=m.v(cond('cur',d)),prev=m.v(cond('prev',d));
  let delta=null;
  if(cur!=null&&prev!=null)delta=m.unit==='%'?cur-prev:(prev>0?Math.round((cur-prev)/prev*100):null);
  return{key,label:m.label,hint:m.hint.replace('{d}',thr().stale_days),unit:m.unit||'',cur,prev,delta,delta_unit:m.unit==='%'?'نقطة':'%'};
});

// ---- المخزون الحالي (ما هو قائم الآن) ----
const stocks=()=>({
  helpers_total:n1(`SELECT COUNT(*) n FROM users WHERE ${HELPER_SQL} AND active=1`),
  clients_total:n1("SELECT COUNT(*) n FROM users WHERE role='user' AND account_type<>'helper' AND active=1"),
  cities_open:openCities().length,
  open_reports:n1("SELECT COUNT(*) n FROM reports WHERE status='open'"),
  open_disputes:n1("SELECT COUNT(*) n FROM agreements WHERE status='disputed'"),
  contact_new:n1("SELECT COUNT(*) n FROM contact_messages WHERE status='new'"),
  stale_pending:n1(`SELECT COUNT(*) n FROM agreements WHERE status='pending' AND updated_at<datetime('now','-${thr().stale_days} days')`),
  commissions_due_count:n1("SELECT COUNT(*) n FROM agreement_commissions WHERE status='due'"),
  commissions_due_amount:r2(get("SELECT COALESCE(SUM(amount),0) s FROM agreement_commissions WHERE status='due'").s),
  staff:n1("SELECT COUNT(*) n FROM users WHERE role='staff' AND active=1")
});
const stockLabels=()=>({helpers_total:'المساعدون المفعّلون',clients_total:'العملاء المفعّلون',cities_open:'المدن المفتوحة',open_reports:'بلاغات مفتوحة',open_disputes:'نزاعات مفتوحة',contact_new:'رسائل تواصل جديدة',stale_pending:`طلبات بلا رد +${thr().stale_days} أيام`,commissions_due_count:'عمولات مستحقة (عدد)',commissions_due_amount:'عمولات مستحقة (ر.س)'});

// ---- اللقطة اليومية: تُحفظ كل 6 ساعات وعند فتح اللوحة، ولقطة واحدة لكل يوم ----
const takeSnapshot=()=>{
  const s={...stocks(),helpers_active_30:FLOW.helpers_active.v(cond('cur',30)),requests_30:FLOW.requests_new.v(cond('cur',30)),revenue_30:FLOW.revenue.v(cond('cur',30))};
  run("INSERT INTO control_snapshots(day,data) VALUES(date('now'),?) ON CONFLICT(day) DO UPDATE SET data=excluded.data,at=CURRENT_TIMESTAMP",JSON.stringify(s));
  run("DELETE FROM control_snapshots WHERE day<date('now','-400 days')");
  return s;
};
setTimeout(()=>{try{takeSnapshot()}catch(e){console.error('[control] snapshot',e.message)}},15000).unref();
setInterval(()=>{try{takeSnapshot()}catch(e){console.error('[control] snapshot',e.message)}},6*3600e3).unref();
// ---- إشعار تجاوز الموعد: داخل المنصة (ودفع وبريد حسب إعدادات كل مدير)، مرة واحدة لكل مشكلة. يُعاد إن تغيّر الموعد أو أُعيد فتحها ----
const overdueDigest=()=>{
  const rows=all("SELECT id,title,owner_id FROM control_issues WHERE status='open' AND due IS NOT NULL AND due<date('now') AND overdue_notified_at IS NULL ORDER BY due,id LIMIT 50");
  if(!rows.length)return 0;
  const text=rows.length===1?`مشكلة تجاوزت موعدها: ${rows[0].title}`:`${rows.length} مشكلات تجاوزت موعدها، أقدمها: ${rows[0].title}`;
  const admins=all("SELECT id FROM users WHERE role='admin' AND active=1");
  tx(()=>{run(`UPDATE control_issues SET overdue_notified_at=datetime('now') WHERE id IN (${rows.map(()=>'?').join(',')})`,...rows.map(r=>r.id))});
  for(const a of admins)notify(a.id,text.slice(0,200),'#/manage/ctrl');
  const adminIds=new Set(admins.map(a=>a.id)),mine={};for(const r of rows)if(r.owner_id&&!adminIds.has(r.owner_id))(mine[r.owner_id]=mine[r.owner_id]||[]).push(r);
  for(const[uid,l]of Object.entries(mine))notify(+uid,(l.length===1?`مشكلة مسندة إليك تجاوزت موعدها: ${l[0].title}`:`${l.length} مشكلات مسندة إليك تجاوزت موعدها`).slice(0,200),null);
  return rows.length;
};
setTimeout(()=>{try{overdueDigest()}catch(e){console.error('[control] overdue',e.message)}},30000).unref();
setInterval(()=>{try{overdueDigest()}catch(e){console.error('[control] overdue',e.message)}},6*3600e3).unref();
const stockDeltas=(cur,d)=>{const STOCK_LABELS=stockLabels();
  const row=get("SELECT day,data FROM control_snapshots WHERE day<=date('now',?) ORDER BY day DESC LIMIT 1",`-${d} days`);
  if(!row)return{since:null,items:[]};
  let old={};try{old=JSON.parse(row.data)}catch{}
  return{since:row.day,items:Object.keys(STOCK_LABELS).filter(k=>old[k]!=null).map(k=>({key:k,label:STOCK_LABELS[k],now:cur[k],before:old[k],diff:r2(cur[k]-old[k])}))};
};

// ---- الأهداف ----
const goalView=g=>{
  const t=today();let value=0;
  if(g.metric==='manual')value=g.manual_value||0;
  else if(g.metric==='cities_open')value=openCities().length;
  else if(FLOW[g.metric]){const lvl=GOAL_METRICS[g.metric].kind==='level';value=FLOW[g.metric].v(lvl?cond('cur',30):rangeCond(g.start_day,g.end_day));if(value==null)value=0}
  const pct=Math.round(value/g.target*100);
  const total=Math.max(1,(Date.parse(g.end_day)-Date.parse(g.start_day))/864e5+1),passed=(Date.parse(t)-Date.parse(g.start_day))/864e5+1;
  const elapsed=Math.max(0,Math.min(100,Math.round(passed/total*100)));
  let status='ontrack';
  if(pct>=100)status='done';else if(t<g.start_day)status='upcoming';else if(t>g.end_day)status='missed';else if(pct<elapsed-15)status='behind';
  return{...g,metric_label:GOAL_METRICS[g.metric]?.label||g.metric,value:r2(value),pct,elapsed,status};
};
const goals=()=>all('SELECT * FROM control_goals WHERE active=1 ORDER BY end_day,id').map(goalView);

// ---- المشكلات ----
const ISSUE_KINDS={inactive_helper:'مساعد غير نشط',slow_response:'ضعف الاستجابة',few_sections:'قلة الأقسام',weak_signup:'ضعف التسجيل',complaints:'شكاوى العملاء',tech:'خلل تقني',withdrawal:'انسحاب مساعدين',supply_gap:'نقص مساعدين',support_load:'ضغط على الدعم',other:'أخرى'};
const PRIORITY=['high','medium','low'];
const people=()=>all("SELECT id,name,role FROM users WHERE role IN ('admin','staff') AND active=1 ORDER BY role,id");
const ownerIn=v=>{if(v==null||v==='')return null;const id=Number(v),u=Number.isInteger(id)?get("SELECT id,name FROM users WHERE id=? AND role IN ('admin','staff') AND active=1",id):null;if(!u)throw err(400,'المسؤول غير صالح');return u};
const assignedNote=(u,title,by)=>{if(u&&u.id!==by)notify(u.id,`أُسندت إليك مشكلة في لوحة القيادة: ${title}`.slice(0,200),null)};
const detected=()=>{
  const helpers=n1(`SELECT COUNT(*) n FROM users WHERE ${HELPER_SQL} AND active=1`);
  const inactive=n1(`SELECT COUNT(*) n FROM users u WHERE u.${HELPER_SQL.replace(/ AND /,' AND u.')} AND u.active=1 AND u.created_at<datetime('now','-30 days') AND NOT EXISTS(SELECT 1 FROM agreements g WHERE (g.a_id=u.id OR g.b_id=u.id) AND g.updated_at>=datetime('now','-30 days'))`);
  const few=n1(`SELECT COUNT(*) n FROM users u WHERE u.role='user' AND u.account_type='helper' AND u.active=1 AND NOT EXISTS(SELECT 1 FROM user_sections s WHERE s.user_id=u.id)`);
  const hc=FLOW.helpers_new.v(cond('cur',14)),hp=FLOW.helpers_new.v(cond('prev',14));
  const st=stocks(),pf=perfSnapshot();
  const gone=n1(`SELECT COUNT(*) n FROM users WHERE ${HELPER_SQL} AND active=0`);
  return[
    {kind:'inactive_helper',label:'مساعد غير نشط',count:inactive,what:`من أصل ${helpers} مساعد مفعّل: لا اتفاق لهم خلال 30 يومًا`,priority:inactive>=Math.max(5,helpers/2)?'high':'medium'},
    {kind:'slow_response',label:'ضعف الاستجابة',count:st.stale_pending,what:`طلبات ما زالت بانتظار الرد منذ أكثر من ${thr().stale_days} أيام`,priority:st.stale_pending>=10?'high':'medium'},
    {kind:'few_sections',label:'قلة الأقسام',count:few,what:'مساعدون مفعّلون بلا أي قسم، فلا يظهرون في البحث',priority:'medium'},
    {kind:'weak_signup',label:'ضعف التسجيل',count:hc,what:`مساعدون جدد خلال 14 يومًا، مقابل ${hp} قبلها`,priority:hp>=5&&hc<=hp*(1-thr().signup_drop_pct/100)?'high':'low'},
    {kind:'complaints',label:'شكاوى العملاء',count:st.open_reports+st.open_disputes,what:`بلاغات مفتوحة ${st.open_reports}، ونزاعات ${st.open_disputes}`,priority:st.open_reports+st.open_disputes>=10?'high':'medium'},
    {kind:'tech',label:'خلل تقني',count:pf.errors_5xx,what:`أخطاء خادم منذ آخر تشغيل (نسبة ${pf.error_rate}%)`,priority:pf.error_rate>=2?'high':'low'},
    {kind:'withdrawal',label:'انسحاب مساعدين',count:gone,what:'مساعدون موقوفون أو مغلقة حساباتهم',priority:'low'}
  ];
};

// ---- الفريق: حمل كل قسم وعدد موظفيه، وإنجازات كل عضو من سجل العمليات (بلا جداول جديدة) ----
const hasPerm=area=>n1("SELECT COUNT(*) n FROM users WHERE role='staff' AND active=1 AND (','||COALESCE(perms,'')||',') LIKE ?",`%,${area},%`);
const teamAreas=()=>{
  const st=stocks(),refund=n1("SELECT COUNT(*) n FROM agreement_commissions WHERE status='refund_due'");
  const mk=(area,label,parts)=>{const backlog=parts.reduce((s,p)=>s+p[1],0),staff=hasPerm(area),per=backlog/Math.max(1,staff);
    let status='ok';if(backlog>0&&staff===0)status=backlog>=10?'nobody':'ok';else if(per>thr().needs_per_staff)status='needs';else if(per>thr().watch_per_staff)status='watch';
    return{area,label,backlog,staff,per_staff:Math.round(per*10)/10,status,parts:parts.map(p=>({label:p[0],n:p[1]}))}};
  return[mk('support','الدعم',[['بلاغات مفتوحة',st.open_reports],['رسائل تواصل جديدة',st.contact_new],['نزاعات مفتوحة',st.open_disputes]]),
    mk('finance','المالية',[['عمولات مستحقة',st.commissions_due_count],['استردادات مستحقة',refund]]),
    mk('accounting','المحاسبة',[['فواتير منصة غير مسددة',n1("SELECT COUNT(*) n FROM platform_invoices WHERE status='unpaid'")]])];
};
const ACT={support:['report','contact_reply','dispute_decide','dispute_final','order_nudge','lift','user_active','contact_message_deleted'],finance:['agreement_commission_refunded','points_adjust','expense'],verify:['cr_verify','helper_type_decide','skill_approve','skill_reject']};
const team=d=>{
  const rows=all("SELECT id,name,role,perms FROM users WHERE role IN ('admin','staff') AND active=1 ORDER BY role,id");
  const by={};for(const x of all(`SELECT admin_id,action,COUNT(*) n FROM audit_log WHERE at>=datetime('now','-${d} days') AND action NOT LIKE 'ctrl_%' GROUP BY admin_id,action`))(by[x.admin_id]=by[x.admin_id]||{})[x.action]=x.n;
  const prev=Object.fromEntries(all(`SELECT admin_id,COUNT(*) n FROM audit_log WHERE at>=datetime('now','-${d*2} days') AND at<datetime('now','-${d} days') AND action NOT LIKE 'ctrl_%' GROUP BY admin_id`).map(x=>[x.admin_id,x.n]));
  const rs=Object.fromEntries(all(`SELECT resolved_by id,COUNT(*) n,AVG((julianday(resolved_at)-julianday(created_at))*24) h FROM reports WHERE resolved_by IS NOT NULL AND resolved_at>=datetime('now','-${d} days') GROUP BY resolved_by`).map(x=>[x.id,x]));
  const sum=(m,l)=>l.reduce((s,k)=>s+(m[k]||0),0);
  const members=rows.map(u=>{const m=by[u.id]||{},total=Object.values(m).reduce((a,b)=>a+b,0),sup=sum(m,ACT.support),fin=sum(m,ACT.finance),ver=sum(m,ACT.verify);
    const last=get("SELECT MAX(at) a FROM audit_log WHERE admin_id=?",u.id).a;
    const tasks=get("SELECT COUNT(*) n,COALESCE(SUM(due IS NOT NULL AND due<date('now')),0) late FROM control_issues WHERE status='open' AND (owner_id=? OR (owner_id IS NULL AND owner=?))",u.id,u.name);
    return{id:u.id,name:u.name,role:u.role,perms:u.perms||'',total,support:sup,finance:fin,verify:ver,other:total-sup-fin-ver,prev_total:prev[u.id]||0,last_action:last,open_tasks:tasks.n,late_tasks:tasks.late,reports_resolved:rs[u.id]?.n||0,avg_resolve_hours:rs[u.id]?Math.round(rs[u.id].h*10)/10:null}});
  const rep=get(`SELECT AVG((julianday(replied_at)-julianday(created_at))*24) h,COUNT(*) n FROM contact_messages WHERE replied_at IS NOT NULL AND replied_at>=datetime('now','-${d} days')`);
  const old=get("SELECT MIN(created_at) m FROM contact_messages WHERE status='new'").m;
  const rr=get(`SELECT COUNT(*) n,AVG((julianday(resolved_at)-julianday(created_at))*24) h FROM reports WHERE resolved_at IS NOT NULL AND resolved_at>=datetime('now','-${d} days')`);
  const oldR=get("SELECT MIN(created_at) m FROM reports WHERE status='open'").m;
  const reports={resolved:rr.n,avg_resolve_hours:rr.h==null?null:Math.round(rr.h*10)/10,oldest_open_days:oldR?Math.floor((Date.now()-Date.parse(oldR.replace(' ','T')+'Z'))/864e5):null,
    unattributed:n1("SELECT COUNT(*) n FROM reports WHERE status='resolved' AND resolved_by IS NULL")};
  return{days:d,areas:teamAreas(),members,reports,thresholds:thr(),
    contact:{avg_reply_hours:rep.h==null?null:Math.round(rep.h*10)/10,replied:rep.n,oldest_new_days:old?Math.floor((Date.now()-Date.parse(old.replace(' ','T')+'Z'))/864e5):null}};
};

// ---- ماذا يجب أن نفعل الآن؟ قواعد صريحة على بيانات المنصة، لا تخمين ----
const LEVEL_W={high:0,medium:1,low:2};
const recs=()=>{
  const out=[],st=stocks(),add=(id,level,title,why,action,tab,kind)=>out.push({id,level,title,why,action,tab,kind});
  for(const g of all(`SELECT f.category_id cid,c.name cat,f.city,COUNT(*) n FROM failed_searches f JOIN skill_categories c ON c.id=f.category_id WHERE f.reason='no_provider' AND f.at>=datetime('now','-14 days') GROUP BY f.category_id,f.city HAVING n>=3 ORDER BY n DESC LIMIT 3`))
    add(`gap:${g.cid}:${g.city||''}`,g.n>=10?'high':'medium',`نحتاج مساعدين في قسم ${g.cat}${g.city?' بمدينة '+g.city:''}`,`${g.n} طلب بحث خلال 14 يومًا لم يجد مساعدًا`,'استقطاب مساعدين لهذا القسم والمدينة','coverage','supply_gap');
  const clientsBy=Object.fromEntries(all("SELECT city,COUNT(*) n FROM users WHERE role='user' AND account_type<>'helper' AND active=1 AND city IS NOT NULL GROUP BY city").map(x=>[x.city,x.n]));
  const closed=ASSIST_CITIES.map(c=>({c,n:clientsBy[c]||0,cov:cityCoverage(c)})).filter(x=>!x.cov.open&&x.n>=5).sort((a,b)=>b.n-a.n).slice(0,2);
  for(const x of closed)add(`city:${x.c}`,'medium',`مدينة ${x.c}: عملاء بلا تغطية كافية`,`${x.n} عميل مسجّل، وتغطية الأقسام ${Math.round(x.cov.pct*100)}% فقط`,'حملة استقطاب مساعدين في المدينة','coverage','supply_gap');
  const hc=FLOW.helpers_new.v(cond('cur',14)),hp=FLOW.helpers_new.v(cond('prev',14));
  if(hp>=5&&hc<=hp*(1-thr().signup_drop_pct/100))add('signup-drop','high','انخفاض تسجيل المساعدين',`${hc} مساعد جديد خلال آخر أسبوعين مقابل ${hp} قبلها`,'مراجعة قنوات التسجيل وإطلاق حملة','rpt','weak_signup');
  if(st.stale_pending>=3)add('stale-pending',st.stale_pending>=10?'high':'medium','طلبات بلا رد',`${st.stale_pending} طلب بانتظار رد المساعد منذ أكثر من ${thr().stale_days} أيام`,'تذكير الأطراف أو إعادة التوجيه','orders','slow_response');
  for(const ar of teamAreas()){
    if(ar.status==='needs'||ar.status==='nobody')add('team:'+ar.area,'high',ar.status==='nobody'?`قسم ${ar.label} بلا موظف مسؤول`:`قسم ${ar.label} يحتاج موظفًا إضافيًا`,`${ar.backlog} بند مفتوح (${ar.parts.map(p=>p.label+' '+p.n).join('، ')}) على ${ar.staff} موظف`,ar.status==='nobody'?'تعيين موظف أو تفويض صلاحية القسم':'توظيف أو إعادة توزيع المهام','ctrl','support_load');
    else if(ar.status==='watch')add('team:'+ar.area,'medium',`ضغط متزايد على قسم ${ar.label}`,`${ar.backlog} بند مفتوح لكل ${ar.staff||1} موظف`,'معالجة المتراكم اليوم','ctrl','support_load');
  }
  const od=get("SELECT COUNT(*) n FROM agreements WHERE status='disputed' AND COALESCE(disputed_at,updated_at)<datetime('now','-7 days')");
  if(od.n>0)add('old-disputes','high','نزاعات معلّقة أكثر من 7 أيام',`${od.n} نزاع لم يُحسم`,'حسم النزاعات','disp','complaints');
  const oc=get("SELECT COUNT(*) n,MIN(created_at) m FROM agreement_commissions WHERE status='due' AND created_at<datetime('now','-14 days')");
  if(st.commissions_due_count>=5||oc.n>0)add('commissions','medium','عمولات مستحقة متأخرة',`${st.commissions_due_count} عمولة بمبلغ ${st.commissions_due_amount} ر.س${oc.n?`، منها ${oc.n} أقدم من 14 يومًا`:''}`,'متابعة التسوية','fin','withdrawal');
  const dt=detected()[0];
  if(st.helpers_total>=10&&dt.count>=st.helpers_total/2)add('inactive-helpers','medium','نصف المساعدين خاملون',`${dt.count} من ${st.helpers_total} بلا اتفاق خلال 30 يومًا`,'رسالة تنشيط أو مراجعة الأقسام والتغطية','users','inactive_helper');
  const gc=all(`SELECT a.city,SUM(g.created_at>=datetime('now','-14 days')) cur,SUM(g.created_at<datetime('now','-14 days')) prev FROM agreements g JOIN users a ON a.id=g.a_id WHERE g.created_at>=datetime('now','-28 days') AND a.city IS NOT NULL GROUP BY a.city HAVING cur>=5 AND cur>=prev*1.5 ORDER BY cur DESC LIMIT 1`)[0];
  if(gc)add('city-growth:'+gc.city,'low',`نشاط مرتفع في ${gc.city}`,`${gc.cur} طلب خلال 14 يومًا مقابل ${gc.prev} قبلها`,'تعزيز المساعدين والتسويق هناك','coverage','supply_gap');
  const pf=perfSnapshot();if(pf.error_rate>=2&&pf.requests>=50)add('tech-errors','high','ارتفاع أخطاء الخادم',`نسبة الأخطاء ${pf.error_rate}% منذ آخر تشغيل`,'مراجعة المسارات المعطلة في المتابعة','home','tech');
  for(const g of goals().filter(x=>x.status==='behind'||x.status==='missed'))add('goal:'+g.id,g.status==='missed'?'high':'medium',`هدف متأخر: ${g.title}`,`الإنجاز ${g.pct}% والوقت المنقضي ${g.elapsed}%`,'مراجعة الخطة أو سبب التأخير','ctrl','other');
  const pr=all("SELECT id,title,review_due FROM control_registry WHERE kind IN ('policy','process') AND status='active' AND review_due IS NOT NULL AND review_due<date('now') ORDER BY review_due LIMIT 3");
  for(const p of pr)add('review:'+p.id,'medium',`مراجعة متأخرة: ${p.title}`,`موعد المراجعة كان ${p.review_due}`,'مراجعة السياسة أو العملية وتحديث تاريخ المراجعة','ctrl','other');
  const ov=all("SELECT id,title,due FROM control_issues WHERE status='open' AND due IS NOT NULL AND due<date('now') ORDER BY due LIMIT 3");
  for(const i of ov)add('issue:'+i.id,'high',`مشكلة تجاوزت موعدها: ${i.title}`,`الموعد كان ${i.due}`,'إغلاقها أو تحديد موعد جديد','ctrl','other');
  return out.sort((a,b)=>LEVEL_W[a.level]-LEVEL_W[b.level]);
};

route('GET','/admin/control/overview',c=>{
  adm(c);const d=DAYS.includes(+c.q.days)?+c.q.days:30;
  const st=stocks();try{takeSnapshot()}catch{}try{overdueDigest()}catch(e){console.error('[control] overdue',e.message)}
  return{days:d,kpis:kpis(d),stocks:st,stock_labels:stockLabels(),thresholds:thrInfo(),deltas:stockDeltas(st,d),recs:recs(),detected:detected(),issue_kinds:ISSUE_KINDS,
    snapshots:n1('SELECT COUNT(*) n FROM control_snapshots')};
});

// ---- الأهداف ----
const goalIn=b=>{
  const metric=String(b.metric||'');if(!GOAL_METRICS[metric])throw err(400,'مقياس غير معروف');
  const target=Number(b.target);if(!(target>0)||target>1e7)throw err(400,'المستهدف غير صالح');
  const start_day=day(b.start_day,'تاريخ البداية'),end_day=day(b.end_day,'تاريخ النهاية');if(end_day<start_day)throw err(400,'النهاية قبل البداية');
  return{title:str(b.title,3,120,'عنوان الهدف'),metric,target,start_day,end_day};
};
route('GET','/admin/control/goals',c=>{adm(c);return{goals:goals(),metrics:Object.fromEntries(Object.entries(GOAL_METRICS).map(([k,v])=>[k,v.label]))}});
route('POST','/admin/control/goals',c=>{const a=adm(c),g=goalIn(c.b);
  const id=run('INSERT INTO control_goals(title,metric,target,start_day,end_day,created_by) VALUES(?,?,?,?,?,?)',g.title,g.metric,g.target,g.start_day,g.end_day,a.id).lastInsertRowid;
  audit(a.id,'ctrl_goal','إنشاء هدف: '+g.title);return{ok:1,id:Number(id)}});
route('POST','/admin/control/goals/(\\d+)',c=>{const a=adm(c),id=+c.p[0],g=get('SELECT * FROM control_goals WHERE id=?',id);if(!g)throw err(404,'الهدف غير موجود');
  const b=c.b,n={...g};
  if(b.title!=null)n.title=str(b.title,3,120,'عنوان الهدف');
  if(b.target!=null){const t=Number(b.target);if(!(t>0)||t>1e7)throw err(400,'المستهدف غير صالح');n.target=t}
  if(b.end_day!=null)n.end_day=day(b.end_day,'تاريخ النهاية');
  if(n.end_day<n.start_day)throw err(400,'النهاية قبل البداية');
  if(b.manual_value!==undefined){if(b.manual_value===''||b.manual_value===null)n.manual_value=null;else{const v=Number(b.manual_value);if(!(v>=0)||v>1e7)throw err(400,'القيمة غير صالحة');n.manual_value=v}}
  if(b.note!==undefined)n.note=str(b.note,0,300,'سبب التأخير');
  if(b.active!=null)n.active=b.active?1:0;
  run('UPDATE control_goals SET title=?,target=?,end_day=?,manual_value=?,note=?,active=? WHERE id=?',n.title,n.target,n.end_day,n.manual_value,n.note,n.active,id);
  audit(a.id,'ctrl_goal',(b.active===0||b.active===false?'أرشفة هدف: ':'تعديل هدف: ')+n.title);return{ok:1}});

// ---- المشكلات: أولوية ومسؤول وتاريخ معالجة ----
route('GET','/admin/control/issues',c=>{adm(c);const s=['open','done'].includes(c.q.status)?c.q.status:null;
  return{issues:all(`SELECT * FROM control_issues ${s?'WHERE status=?':''} ORDER BY status='done',CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,COALESCE(due,'9999'),id DESC LIMIT 300`,...(s?[s]:[])).map(i=>({...i,overdue:i.status==='open'&&!!i.due&&i.due<today(),kind_label:ISSUE_KINDS[i.kind]||i.kind})),kinds:ISSUE_KINDS,people:people()}});
route('POST','/admin/control/issues',c=>{const a=adm(c),b=c.b,kind=String(b.kind||'other');if(!ISSUE_KINDS[kind])throw err(400,'نوع غير معروف');
  if(!PRIORITY.includes(b.priority))throw err(400,'الأولوية غير صالحة');
  const title=str(b.title,3,120,'العنوان'),detail=str(b.detail||'',0,500,'التفاصيل'),due=dayOpt(b.due,'تاريخ المعالجة'),source=str(b.source||'',0,60,'المصدر'),ou=ownerIn(b.owner_id),owner=ou?ou.name:str(b.owner||'',0,60,'المسؤول');
  if(source&&get('SELECT 1 x FROM control_issues WHERE source=? AND status=\'open\'',source))throw err(400,'توجد مشكلة مفتوحة من هذا المصدر');
  const id=run('INSERT INTO control_issues(kind,title,detail,priority,owner,owner_id,due,source,created_by) VALUES(?,?,?,?,?,?,?,?,?)',kind,title,detail,b.priority,owner,ou?ou.id:null,due,source||null,a.id).lastInsertRowid;
  assignedNote(ou,title,a.id);audit(a.id,'ctrl_issue','فتح مشكلة: '+title);return{ok:1,id:Number(id)}});
route('POST','/admin/control/issues/(\\d+)',c=>{const a=adm(c),id=+c.p[0],i=get('SELECT * FROM control_issues WHERE id=?',id);if(!i)throw err(404,'المشكلة غير موجودة');
  const b=c.b,n={...i};
  if(b.priority!=null){if(!PRIORITY.includes(b.priority))throw err(400,'الأولوية غير صالحة');n.priority=b.priority}
  let ou=null;if(b.owner_id!==undefined){ou=ownerIn(b.owner_id);n.owner_id=ou?ou.id:null;n.owner=ou?ou.name:''}else if(b.owner!==undefined){n.owner=str(b.owner||'',0,60,'المسؤول');n.owner_id=null}
  if(b.due!==undefined)n.due=dayOpt(b.due,'تاريخ المعالجة');
  if(b.detail!==undefined)n.detail=str(b.detail||'',0,500,'التفاصيل');
  if(b.status!=null){if(!['open','done'].includes(b.status))throw err(400,'حالة غير صالحة');n.status=b.status}
  run("UPDATE control_issues SET priority=?,owner=?,owner_id=?,due=?,detail=?,status=?,closed_at=CASE WHEN ?='done' THEN COALESCE(closed_at,datetime('now')) ELSE NULL END,overdue_notified_at=CASE WHEN ? THEN NULL ELSE overdue_notified_at END WHERE id=?",n.priority,n.owner,n.owner_id??null,n.due,n.detail,n.status,n.status,(n.due!==i.due||(n.status==='open'&&i.status==='done'))?1:0,id);
  if(ou&&ou.id!==i.owner_id)assignedNote(ou,i.title,a.id);
  audit(a.id,'ctrl_issue',(n.status==='done'&&i.status!=='done'?'إغلاق مشكلة: ':'تعديل مشكلة: ')+i.title);return{ok:1}});

// ---- السجلات: قرارات ومخاطر وسياسات وعمليات ----
const REG={decision:{label:'القرارات',st:['approved','pending','rejected']},risk:{label:'المخاطر',st:['open','mitigated','closed']},policy:{label:'السياسات',st:['active','archived']},process:{label:'العمليات',st:['active','archived']}};
route('GET','/admin/control/registry',c=>{adm(c);const k=REG[c.q.kind]?c.q.kind:'decision';
  return{kind:k,statuses:REG[k].st,items:all("SELECT r.*,u.name by_name FROM control_registry r LEFT JOIN users u ON u.id=r.created_by WHERE r.kind=? ORDER BY r.id DESC LIMIT 300",k)}});
route('POST','/admin/control/registry',c=>{const a=adm(c),b=c.b,k=String(b.kind||'');if(!REG[k])throw err(400,'نوع غير معروف');
  const status=b.status||REG[k].st[0];if(!REG[k].st.includes(status))throw err(400,'حالة غير صالحة');
  let level=null;if(k==='risk'){level=b.level;if(!PRIORITY.includes(level))throw err(400,'درجة الخطورة غير صالحة')}
  const title=str(b.title,3,120,'العنوان'),body=str(b.body||'',0,2000,'التفاصيل'),owner=str(b.owner||'',0,60,'المسؤول'),rd=(k==='policy'||k==='process')?dayOpt(b.review_due,'تاريخ المراجعة'):null;
  const id=run('INSERT INTO control_registry(kind,title,body,owner,status,level,review_due,created_by) VALUES(?,?,?,?,?,?,?,?)',k,title,body,owner,status,level,rd,a.id).lastInsertRowid;
  audit(a.id,'ctrl_registry',`${REG[k].label}: إضافة ${title}`);return{ok:1,id:Number(id)}});
route('POST','/admin/control/registry/(\\d+)',c=>{const a=adm(c),id=+c.p[0],r=get('SELECT * FROM control_registry WHERE id=?',id);if(!r)throw err(404,'غير موجود');
  const b=c.b,n={...r};
  if(b.title!=null)n.title=str(b.title,3,120,'العنوان');
  if(b.body!==undefined)n.body=str(b.body||'',0,2000,'التفاصيل');
  if(b.owner!==undefined)n.owner=str(b.owner||'',0,60,'المسؤول');
  if(b.status!=null){if(!REG[r.kind].st.includes(b.status))throw err(400,'حالة غير صالحة');n.status=b.status}
  if(b.level!=null&&r.kind==='risk'){if(!PRIORITY.includes(b.level))throw err(400,'درجة الخطورة غير صالحة');n.level=b.level}
  const vers=r.kind==='policy'||r.kind==='process';
  if(vers&&b.review_due!==undefined)n.review_due=dayOpt(b.review_due,'تاريخ المراجعة');
  tx(()=>{
    if(vers&&(n.title!==r.title||n.body!==r.body||n.status!==r.status||n.owner!==r.owner))run('INSERT INTO control_registry_versions(registry_id,title,body,status,owner,review_due,saved_by) VALUES(?,?,?,?,?,?,?)',r.id,r.title,r.body,r.status,r.owner,r.review_due,a.id);
    run("UPDATE control_registry SET title=?,body=?,owner=?,status=?,level=?,review_due=?,updated_at=datetime('now') WHERE id=?",n.title,n.body,n.owner,n.status,n.level,n.review_due??null,id)});
  audit(a.id,'ctrl_registry',`${REG[r.kind].label}: تعديل ${r.title}`);return{ok:1}});

// ---- التقرير الأسبوعي: ما تحقق وما تأخر ولماذا ----
route('GET','/admin/control/report',c=>{adm(c);const d=[1,...DAYS].includes(+c.q.days)?+c.q.days:7,gl=goals(),st=stocks();
  const rr=get(`SELECT COUNT(*) n,AVG((julianday(resolved_at)-julianday(created_at))*24) h FROM reports WHERE resolved_at>=datetime('now','-${d} days')`);
  return{days:d,generated_at:new Date().toISOString(),kpis:kpis(d),
    ops:{reports_resolved:rr.n,avg_resolve_hours:rr.h==null?null:Math.round(rr.h*10)/10,open_reports:st.open_reports,open_disputes:st.open_disputes,contact_new:st.contact_new,stale_pending:st.stale_pending,stale_days:thr().stale_days},
    goals:{done:gl.filter(g=>g.status==='done'),behind:gl.filter(g=>g.status==='behind'||g.status==='missed'),ontrack:gl.filter(g=>g.status==='ontrack'||g.status==='upcoming')},
    issues:{opened:n1(`SELECT COUNT(*) n FROM control_issues WHERE created_at>=datetime('now','-${d} days')`),closed:n1(`SELECT COUNT(*) n FROM control_issues WHERE closed_at>=datetime('now','-${d} days')`),
      open_high:n1("SELECT COUNT(*) n FROM control_issues WHERE status='open' AND priority='high'"),overdue:all("SELECT id,title,owner,due FROM control_issues WHERE status='open' AND due<date('now') ORDER BY due LIMIT 20")},
    decisions:all(`SELECT title,status,owner,created_at FROM control_registry WHERE kind='decision' AND created_at>=datetime('now','-${d} days') ORDER BY id DESC LIMIT 20`),
    risks:all("SELECT title,level,owner FROM control_registry WHERE kind='risk' AND status='open' ORDER BY CASE level WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END LIMIT 20"),
    recs:recs().slice(0,5)}});

route('GET','/admin/control/team',c=>{adm(c);return team(DAYS.includes(+c.q.days)?+c.q.days:30)});
route('GET','/admin/control/top',c=>{adm(c);return{recs:recs().slice(0,3)}});

// ---- العتبات القابلة للتعديل ----
route('GET','/admin/control/thresholds',c=>{adm(c);return thrInfo()});
route('POST','/admin/control/thresholds',c=>{const a=adm(c),cur=thr(),n={...cur};
  for(const k of Object.keys(TH_DEF)){if(c.b[k]===undefined)continue;const v=Number(c.b[k]);
    if(!Number.isInteger(v)||v<TH_LIM[k][0]||v>TH_LIM[k][1])throw err(400,`${TH_LABEL[k]}: القيمة بين ${TH_LIM[k][0]} و${TH_LIM[k][1]}`);n[k]=v}
  if(n.needs_per_staff<=n.watch_per_staff)throw err(400,'حد «يحتاج موظفًا» يجب أن يكون أكبر من حد «ضغط متزايد»');
  run("INSERT INTO settings(key,value) VALUES('ctl_thresholds',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",JSON.stringify(n));
  audit(a.id,'ctrl_thresholds','تعديل العتبات: '+Object.keys(TH_DEF).filter(k=>n[k]!==cur[k]).map(k=>`${TH_LABEL[k]} ${cur[k]}→${n[k]}`).join('، '));
  return{ok:1,...thrInfo()}});
route('GET','/admin/control/people',c=>{adm(c);return{people:people()}});
route('GET','/admin/control/registry/(\\d+)/versions',c=>{adm(c);const r=get('SELECT id,kind,title FROM control_registry WHERE id=?',+c.p[0]);if(!r)throw err(404,'غير موجود');
  return{item:r,versions:all('SELECT v.id,v.title,v.body,v.status,v.owner,v.review_due,v.saved_at,u.name saved_by FROM control_registry_versions v LEFT JOIN users u ON u.id=v.saved_by WHERE v.registry_id=? ORDER BY v.id DESC LIMIT 50',r.id)}});

// ---- الطلب والنمو: الأقسام الأعلى طلبًا والمدن الأعلى نموًا (جداول ثابتة) ----
// لا يوجد قسم على الاتفاق نفسه، فنسب الاتفاقات للقسم بدقة لا تتأتى إلا لمساعد له قسم واحد. أما الطلب غير الملبّى فمن سجل البحث الفاشل بدقة.
route('GET','/admin/control/demand',c=>{adm(c);const d=DAYS.includes(+c.q.days)?+c.q.days:30,since=`datetime('now','-${d} days')`;
  const unmet=Object.fromEntries(all(`SELECT category_id id,COUNT(*) n FROM failed_searches WHERE reason='no_provider' AND category_id IS NOT NULL AND at>=${since} GROUP BY category_id`).map(x=>[x.id,x.n]));
  const single={};const addTo=l=>{for(const x of l)single[x.id]=(single[x.id]||0)+x.n};
  addTo(all(`SELECT category_id id,COUNT(*) n FROM agreements WHERE category_id IS NOT NULL AND created_at>=${since} GROUP BY category_id`));
  addTo(all(`SELECT s.category_id id,COUNT(*) n FROM agreements g JOIN users u ON u.id IN (g.a_id,g.b_id) AND u.account_type='helper' JOIN user_sections s ON s.user_id=u.id WHERE g.category_id IS NULL AND g.created_at>=${since} AND (SELECT COUNT(*) FROM user_sections x WHERE x.user_id=u.id)=1 GROUP BY s.category_id`));
  const helpers=Object.fromEntries(all("SELECT s.category_id id,COUNT(*) n FROM user_sections s JOIN users u ON u.id=s.user_id WHERE u.role='user' AND u.account_type='helper' AND u.active=1 GROUP BY s.category_id").map(x=>[x.id,x.n]));
  const categories=all('SELECT id,name FROM skill_categories').map(x=>({name:x.name,unmet:unmet[x.id]||0,agreements:single[x.id]||0,helpers:helpers[x.id]||0})).filter(x=>x.unmet||x.agreements).sort((a,b)=>(b.unmet+b.agreements)-(a.unmet+a.agreements)).slice(0,10);
  const multi=n1(`SELECT COUNT(DISTINCT g.id) n FROM agreements g JOIN users u ON u.id IN (g.a_id,g.b_id) AND u.account_type='helper' WHERE g.category_id IS NULL AND g.created_at>=${since} AND (SELECT COUNT(*) FROM user_sections x WHERE x.user_id=u.id)>1`);
  const cities=all(`SELECT a.city,SUM(g.created_at>=datetime('now','-${d} days')) cur,SUM(g.created_at<datetime('now','-${d} days')) prev FROM agreements g JOIN users a ON a.id=g.a_id WHERE g.created_at>=datetime('now','-${d*2} days') AND a.city IS NOT NULL GROUP BY a.city`).map(x=>{
    const cl=n1("SELECT COUNT(*) n FROM users WHERE role='user' AND account_type<>'helper' AND active=1 AND city=?",x.city),hl=n1("SELECT COUNT(*) n FROM users WHERE role='user' AND account_type='helper' AND active=1 AND city=?",x.city);
    return{city:x.city,cur:x.cur,prev:x.prev,growth:x.prev>0?Math.round((x.cur-x.prev)/x.prev*100):null,clients:cl,helpers:hl}}).filter(x=>x.cur>0).sort((a,b)=>(b.growth??1e9)-(a.growth??1e9)||b.cur-a.cur).slice(0,10);
  return{days:d,categories,multi_section_agreements:multi,cities}});
