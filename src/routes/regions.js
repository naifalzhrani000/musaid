import {route, all, get, run, err, tx, adm, need, str, audit, hitOr429, autoOpenCity, cleanSections, saveSections, VERIFY_REQUIRED} from '../core.js';
import {SA_CITIES} from '../saudi-cities.js';
import {checkPhone, crNumber, PHONE_TAKEN} from './account.js';
import {r2, latin, regionByCode, openRegion, newCode, currentSup, supAssignments, attachShop, supMoney, regionCounts, regionShops} from '../regions.js';

const joinBase=()=>(process.env.APP_URL||'').replace(/\/$/,'');

// ---- عام: صفحة تسجيل المحل التي يفتحها رمز QR في بطاقة المشرف ----
// لا يظهر فيها جوال المشرف ولا بريده، والحد لكل عنوان يمنع تجربة الرموز بالتتابع
route('GET','/join/(\\d+)',c=>{hitOr429('join|'+c.net,120);const r=regionByCode(c.p[0]);if(!r)throw err(404,'رمز المنطقة غير صحيح. تأكد من الأرقام الخمسة المكتوبة على البطاقة');const s=currentSup(r.id);return{code:r.code,region:r.name,city:r.city,active:!!r.active,supervisor:s?s.name:''}});
route('POST','/join/(\\d+)/scan',c=>{hitOr429('joinscan|'+c.net,120);const r=regionByCode(c.p[0]);if(r&&r.active)run('INSERT INTO sup_scans(region_id) VALUES(?)',r.id);return{ok:r?1:0}});
// عميل مسجّل (مثلًا بحساب Google) يحوّل حسابه إلى محل عن طريق الرمز. من كان محلًا من قبل لا يُنسب لأحد
route('POST','/join/(\\d+)/shop',c=>tx(()=>{const u=need(c),region=openRegion(c.p[0]);
if(u.role!=='user'||supAssignments(u).length)throw err(403,'هذه الصفحة لتسجيل المحلات، وحسابك حساب إدارة أو إشراف');
if(u.account_type==='helper'||u.helper_type||get('SELECT 1 x FROM agreement_commissions WHERE helper_id=?',u.id))throw err(409,'محلك مسجّل من قبل، والرمز للمحلات الجديدة فقط');
const name=str(c.b.name,2,60,'اسم المحل'),type=['establishment','company'].includes(c.b.helper_type)?c.b.helper_type:null;if(!type)throw err(400,'التسجيل متاح للمؤسسات والشركات فقط');
const ids=cleanSections(c.b.category_ids);if(!ids.length)throw err(400,'اختر قسمًا واحدًا على الأقل لتقديم الخدمات');
const phone=checkPhone(c.b.phone||u.phone),cr=crNumber(c.b.cr_number);if(get('SELECT 1 x FROM users WHERE phone=? AND id<>?',phone,u.id)){hitOr429('ph|'+u.id,10);throw err(409,PHONE_TAKEN)};
run("UPDATE users SET name=?,phone=?,city=?,account_type='helper',helper_type=?,cr_number=COALESCE(?,cr_number) WHERE id=?",name,phone,region.city,type,cr,u.id);saveSections(u.id,ids);attachShop(u.id,region);return{ok:1,opened_city:autoOpenCity(u.id)}}));

// ---- صفحة المشرف: مناطقه الحالية فقط، وللقراءة فقط ----
// محلات المنطقة (الاسم والجوال وحالة التوثيق وعدد المهام المكتملة) دون دخل المحل ولا بيانات العملاء والطلبات
route('GET','/supervisor/regions',c=>{const u=need(c),mine=supAssignments(u);if(!mine.length)throw err(403,'هذه الصفحة لمشرفي المناطق فقط');
return{base:joinBase(),regions:mine.map(a=>({...get('SELECT id,name,city,code,target,active FROM sup_regions WHERE id=?',a.region_id),supervisor:a.name,phone:a.phone,pct:a.pct,since:a.start_at,...regionCounts(a.region_id),money:supMoney(a.id),shops:regionShops(a.region_id).map(({id,aid,...s})=>({...s,mine:aid===a.id}))}))}});

// ---- الإدارة (للمدير فقط) ----
const regionOf=id=>{const r=get('SELECT * FROM sup_regions WHERE id=?',+id);if(!r)throw err(404,'المنطقة غير موجودة');return r};
const regionInput=(b,id)=>{const name=str(b.name,2,60,'اسم المنطقة'),city=String(b.city||'').trim(),target=latin(b.target)===''?0:Number(latin(b.target));if(!SA_CITIES.includes(city))throw err(400,'اختر المدينة من القائمة');if(!Number.isInteger(target)||target<0||target>10000)throw err(400,'الهدف الشهري: عدد محلات من 0 إلى 10000');
if(get('SELECT 1 x FROM sup_regions WHERE name=? AND city=? AND id<>?',name,city,id||0))throw err(409,'هذه المنطقة مضافة من قبل في نفس المدينة');return{name,city,target}};
const supInput=b=>{const name=str(b.sup_name,2,60,'اسم المشرف'),phone=checkPhone(b.sup_phone),email=String(b.sup_email||'').trim().toLowerCase(),p=latin(b.pct),pct=p===''?2:r2(p);if(email&&(email.length>120||!/^[^\s@<>"'`]+@[^\s@<>"'`]+\.[^\s@<>"'`]+$/.test(email)))throw err(400,'بريد المشرف غير صالح');if(p!==''&&!(Number(p)>=0&&Number(p)<=10))throw err(400,'نسبة المشرف من 0 إلى 10%، وتُخصم من عمولة المنصة');return{name,phone,email,pct}};
// حالة صفحة المشرف من بريده: مفتوحة، أو بانتظار تسجيله أو تفعيل بريده، أو بلا بريد
const pageState=email=>{if(!email)return 'none';const u=get('SELECT email_verified,active FROM users WHERE email=?',email);return !u||!u.active?'waiting':u.email_verified===1&&VERIFY_REQUIRED?'open':'unverified'};
const addSup=(rid,s)=>Number(run('INSERT INTO sup_assignments(region_id,name,phone,email,pct) VALUES(?,?,?,?,?)',rid,s.name,s.phone,s.email,s.pct).lastInsertRowid);

route('GET','/admin/regions',c=>{adm(c);const regions=all('SELECT * FROM sup_regions ORDER BY active DESC,id DESC').map(r=>{const s=currentSup(r.id);
return{...r,...regionCounts(r.id),supervisor:s?{id:s.id,name:s.name,phone:s.phone,email:s.email,pct:s.pct,since:s.start_at,page:pageState(s.email),shops:get("SELECT COUNT(*) n FROM users WHERE sup_assignment_id=? AND active=1 AND account_type='helper'",s.id).n,...supMoney(s.id)}:null,
former:all('SELECT id,name,phone,end_at FROM sup_assignments WHERE region_id=? AND end_at IS NOT NULL ORDER BY id DESC',r.id).map(f=>({...f,...supMoney(f.id)})).filter(f=>f.payable>0||f.pending>0)}});
const sup=regions.flatMap(r=>[...(r.supervisor?[r.supervisor]:[]),...r.former]),sum=(l,k)=>r2(l.reduce((t,x)=>t+x[k],0));
return{base:joinBase(),regions,totals:{active:regions.filter(r=>r.active).length,shops:sum(regions,'total'),verified:sum(regions,'verified'),payable:sum(sup,'payable'),pending:sum(sup,'pending')}}});
route('POST','/admin/regions',c=>tx(()=>{const a=adm(c),r=regionInput(c.b),s=supInput(c.b),code=newCode();const id=Number(run('INSERT INTO sup_regions(name,city,code,target) VALUES(?,?,?,?)',r.name,r.city,code,r.target).lastInsertRowid);addSup(id,s);audit(a.id,'region_add',`${id}:${r.name}:${s.name}:${s.pct}%`);return{ok:1,id,code}}));
// تعديل بيانات المنطقة ومشرفها الحالي. النسبة الجديدة تُطبَّق على المهام القادمة فقط
route('POST','/admin/regions/(\\d+)',c=>tx(()=>{const a=adm(c),old=regionOf(c.p[0]),r=regionInput(c.b,old.id),cur=currentSup(old.id),s=cur?supInput({...c.b,pct:c.b.pct??cur.pct}):null;run('UPDATE sup_regions SET name=?,city=?,target=? WHERE id=?',r.name,r.city,r.target,old.id);if(cur)run('UPDATE sup_assignments SET name=?,phone=?,email=?,pct=? WHERE id=?',s.name,s.phone,s.email,s.pct,cur.id);audit(a.id,'region_edit',`${old.id}:${r.name}${s?`:${s.name}:${s.pct}%`:''}`);return{ok:1}}));
// تغيير المشرف أو إنهاء عمله: تتوقف نسبته من لحظتها، ويبقى له ما استحقه من مهام سابقة، والبطاقات تبقى صالحة
route('POST','/admin/regions/(\\d+)/supervisor',c=>tx(()=>{const a=adm(c),r=regionOf(c.p[0]),cur=currentSup(r.id),next=c.b.end===true?null:supInput(c.b);if(!next&&!cur)throw err(400,'لا يوجد مشرف حالي لهذه المنطقة');if(cur)run("UPDATE sup_assignments SET end_at=datetime('now') WHERE id=?",cur.id);if(next)addSup(r.id,next);audit(a.id,'region_supervisor',`${r.id}:${r.name}:${cur?cur.name:'—'}->${next?next.name:'—'}`);return{ok:1}}));
route('POST','/admin/regions/(\\d+)/active',c=>{const a=adm(c),r=regionOf(c.p[0]),on=c.b.active===true?1:0;run('UPDATE sup_regions SET active=? WHERE id=?',on,r.id);audit(a.id,'region_active',`${r.id}:${r.name}:${on}`);return{ok:1}});
// تسجيل صرف نسبة المشرف: سجل فقط والتحويل يتم خارج المنصة. يُقيَّد مصروفًا حتى يظهر الربح بعد نصيب المشرف
route('POST','/admin/regions/payout/(\\d+)',c=>tx(()=>{const a=adm(c),s=get('SELECT s.id,s.name,s.region_id,r.name region FROM sup_assignments s JOIN sup_regions r ON r.id=s.region_id WHERE s.id=?',+c.p[0]);if(!s)throw err(404,'المشرف غير موجود');const n=Number(latin(c.b.amount)),amt=r2(n),m=supMoney(s.id),note=str(c.b.note||'',0,200,'الملاحظة');if(!Number.isFinite(n)||!(amt>0))throw err(400,'أدخل مبلغًا صحيحًا');if(amt>m.payable)throw err(400,`المبلغ أكبر من المستحق له حاليًا (${m.payable} ريال)`);
const ex=Number(run('INSERT INTO expenses(title,amount,category,by_id) VALUES(?,?,?,?)',`نسبة مشرف منطقة ${s.region}: ${s.name}`.slice(0,120),amt,'نسب المشرفين',a.id).lastInsertRowid);run('INSERT INTO sup_payouts(assignment_id,region_id,amount,note,expense_id,by_id) VALUES(?,?,?,?,?,?)',s.id,s.region_id,amt,note||null,ex,a.id);audit(a.id,'region_payout',`${s.region_id}:${s.region}:${s.name}:${amt}`);return{ok:1,...supMoney(s.id)}}));
route('GET','/admin/regions/(\\d+)/shops',c=>{adm(c);const r=regionOf(c.p[0]),names=new Map(all('SELECT id,name FROM sup_assignments WHERE region_id=?',r.id).map(x=>[x.id,x.name])),share=new Map(all('SELECT shop_id,SUM(amount) s FROM sup_shares WHERE region_id=? GROUP BY shop_id',r.id).map(x=>[x.shop_id,r2(x.s)]));
return{region:r,shops:regionShops(r.id).map(({aid,...s})=>({...s,supervisor:names.get(aid)||'',share:share.get(s.id)||0})),payouts:all('SELECT p.id,p.amount,p.note,p.created_at at,s.name supervisor FROM sup_payouts p JOIN sup_assignments s ON s.id=p.assignment_id WHERE p.region_id=? ORDER BY p.id DESC LIMIT 100',r.id)}});
route('DELETE','/admin/regions/(\\d+)',c=>tx(()=>{const a=adm(c),r=regionOf(c.p[0]);if(get('SELECT 1 x FROM users WHERE sup_region_id=?',r.id)||get('SELECT 1 x FROM sup_shares WHERE region_id=?',r.id)||get('SELECT 1 x FROM sup_payouts WHERE region_id=?',r.id))throw err(409,'سجّل في هذه المنطقة محل، فلا تُحذف حتى لا يضيع السجل. أوقفها بدل الحذف');run('DELETE FROM sup_scans WHERE region_id=?',r.id);run('DELETE FROM sup_assignments WHERE region_id=?',r.id);run('DELETE FROM sup_regions WHERE id=?',r.id);audit(a.id,'region_delete',`${r.id}:${r.name}`);return{ok:1}}));
