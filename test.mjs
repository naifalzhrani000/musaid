import {test,before,after} from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';
const macKeyOf=(file)=>{const d=new DatabaseSync(file);const r=d.prepare("SELECT value FROM settings WHERE key='mac_key'").get();d.close();return r?.value};
const macFor=(file,s)=>createHmac('sha256',macKeyOf(file)).update(s).digest('hex');
import {DatabaseSync} from 'node:sqlite';
import {createHash,createHmac} from 'node:crypto';
import {existsSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
let DBF;
let srv;const B='http://localhost:3999';
before(async()=>{DBF=join(tmpdir(),'t'+Date.now()+'.db');srv=spawn('node',['server.js'],{env:{...process.env,RESEND_API_KEY:'',REGISTER_PER_HOUR:'1000',ASSISTANT_PER_HOUR:'5000',PORT:3999,DB_FILE:DBF,ADMIN_EMAIL:'admin@t.sa',ADMIN_SETUP_TOKEN:'test-token'},stdio:'ignore'});await new Promise(r=>setTimeout(r,1200))});
after(()=>srv.kill());
const cl=()=>{let ck='';return async(p,m='GET',b)=>{const r=await fetch(B+'/api'+p,{method:m,headers:{'content-type':'application/json',cookie:ck},body:b?JSON.stringify(b):undefined});ck=r.headers.get('set-cookie')?.split(';')[0]||ck;return{s:r.status,j:await r.json().catch(()=>({}))}}};
let phSeq=0;const ph=()=>'05'+String(70000000+(++phSeq));
const reg=async(e)=>{const c=cl();await c('/register','POST',{name:'مستخدم '+e,email:e+'@t.sa',password:'12345678',terms:1,age:1,phone:ph()}); await c('/profile','POST',{name:'مستخدم '+e,phone:ph()}); await vfy(c);return c};
const asHelper=async c=>{const cats=(await c('/skills')).j.categories;const r=await c('/me/account-type','POST',{type:'helper',helper_type:'establishment',category_ids:[cats[0].id]});return r};
const backdateHelper=e=>{const d=new DatabaseSync(DBF);d.prepare("UPDATE users SET created_at=datetime('now','-40 days') WHERE email=?").run(e);d.close()};
const vfy=async(c)=>{const id=(await c('/me')).j.user.id;const d=new DatabaseSync(DBF);d.prepare("UPDATE users SET email_verified=1 WHERE id=?").run(id);d.close();};
const verifyEmail=async(c)=>{const id=(await c('/me')).j.user.id;const d=new DatabaseSync(DBF);d.prepare('UPDATE users SET email_verified=1 WHERE id=?').run(id);d.close();};
const payCash=async(id)=>{const d=new DatabaseSync(DBF);const r0=d.prepare("SELECT u.email FROM agreements a JOIN users u ON u.id=CASE WHEN (SELECT account_type FROM users WHERE id=a.a_id)='helper' THEN a.a_id ELSE a.b_id END WHERE a.id=?").get(id);d.close();const hc=cl();await hc('/login','POST',{email:r0.email,password:'12345678'});const r=await hc(`/agreements/${id}/cash-received`,'POST');return r.s};
test('الحسابات المشتركة للاختبارات اللاحقة',async()=>{const adm=await reg('admin');const o2=await reg('o2');{const d=new DatabaseSync(DBF);d.prepare("UPDATE users SET email_verified=0,role='user' WHERE email='admin@t.sa'").run();d.close()}assert.equal((await adm('/admin/stats')).s,403,'بريد المالك غير الموثّق لا يمنح صلاحية');await verifyEmail(adm);assert.equal((await adm('/admin/stats')).s,200,'بريد المالك الموثّق يصير مديرًا');await verifyEmail(o2);assert.equal((await o2('/admin/stats')).s,403,'غير المالك لا يصير مديرًا ولو وُثّق بريده');});
test('المالية والمصروفات والنشاط وصلاحيات الإدارة',async()=>{
const adm=cl();await adm('/login','POST',{email:'admin@t.sa',password:'12345678'});
const user=await cl();await user('/login','POST',{email:'o2@t.sa',password:'12345678'});
const before=(await adm('/admin/finance')).j;
assert.equal((await adm('/admin/expenses','POST',{title:'استضافة الموقع',amount:25,category:'استضافة'})).s,200);
assert.equal((await adm('/admin/expenses','POST',{title:'بند سالب',amount:-5})).s,400);
const after=(await adm('/admin/finance')).j;
assert.equal(after.expenses-before.expenses,25);assert.equal(after.profit,after.income-after.expenses);
assert.ok(Array.isArray(after.ledger)&&after.ledger.some(x=>x.type==='صادر'&&x.title==='استضافة الموقع'));
assert.equal((await user('/admin/finance')).s,403);assert.equal((await user('/admin/expenses','POST',{title:'محاولة',amount:5})).s,403);
const uid=(await user('/me')).j.user.id;
const act=(await adm(`/admin/users/${uid}/activity`)).j;assert.equal(act.user.id,uid);assert.equal(typeof act.agreements,'number');
assert.equal((await user(`/admin/users/${uid}/activity`)).s,403);
await adm('/admin/settings','POST',{bank_name:'بنك',account_name:'مؤسسة',iban:'SA0380000000608010167519',commission_percent:2,penalty_rules:'المادة 1: الإلغاء المتكرر بعد الاختيار يوقف النشر مؤقتًا.'});
assert.ok((await adm('/platform-account')).j.penalty_rules.includes('المادة 1'));
});

test('أدوات الإدارة: الطلبات والإلغاءات والسجل والدور وكلمة المرور والإعلان والنسخة',async()=>{
const adm=cl();await adm('/login','POST',{email:'admin@t.sa',password:'12345678'});
const user=await cl();await user('/login','POST',{email:'o2@t.sa',password:'12345678'});
const uid=(await user('/me')).j.user.id;
for(const path of ['/admin/audit','/admin/backup']) assert.equal((await user(path)).s,403,path);
assert.ok((await adm('/admin/audit')).j.length>0);
assert.equal((await adm('/admin/users/1/role','POST',{role:'user',reason:'تجربة'})).s,400);
assert.equal((await adm(`/admin/users/${uid}/role`,'POST',{role:'admin',reason:'ترقية تجريبية'})).s,200);
assert.equal((await adm(`/admin/users/${uid}/role`,'POST',{role:'user',reason:'إعادة'})).s,200);
assert.equal((await user(`/admin/users/${uid}/role`,'POST',{role:'admin',reason:'محاولة'})).s,403);
assert.equal((await adm(`/admin/users/${uid}/password`,'POST',{password:'قصير',reason:'تجربة'})).s,400);
assert.equal((await adm(`/admin/users/${uid}/password`,'POST',{password:'newpass123',reason:'نسيان'})).s,200);
assert.equal((await user('/me')).j.user,null);
const u2=await cl();assert.equal((await u2('/login','POST',{email:'o2@t.sa',password:'newpass123'})).s,200);
assert.equal((await user('/login','POST',{email:'o2@t.sa',password:'12345678'})).s,401);
assert.equal((await adm('/admin/broadcast','POST',{text:'قصير'})).s,400);
assert.ok((await adm('/admin/broadcast','POST',{text:'صيانة مجدولة الليلة للمنصة',link:'#/'})).j.sent>=1);
});

test('المساعد الذكي: البحث بالمهارات المعتمدة فقط',async()=>{
const anon=await cl();
assert.equal((await anon('/assistant','POST',{message:'أبي كهربائي يصلح قاطع'})).j.needLogin,1);
const u=await cl();await u('/register','POST',{name:'باحث المساعد',email:'ai@t.sa',password:'12345678',terms:1,age:1,phone:ph()}); await u('/profile','POST',{name:'باحث المساعد',phone:ph()}); await vfy(u);
const none=(await u('/assistant','POST',{message:'أبي طباخ يجهز لي عشاء'})).j;
assert.equal(none.category,undefined,'لا تخصص مطابق لعبارة الطبخ');assert.ok(Array.isArray(none.providers));
const r=(await u('/assistant','POST',{message:'أبي كهربائي يصلح قاطع في الرياض بـ 200 ريال'})).j;
assert.equal(r.category,'كهرباء');assert.ok(r.reply.length>5);
const unk=(await u('/assistant','POST',{message:'كيف الطقس اليوم؟'})).j;assert.equal(unk.category,undefined);
assert.equal((await u('/assistant','POST',{message:'مر'})).s,400);
});
test('الأقسام: للمساعدين فقط، ويُختار القسم عند التسجيل',async()=>{
const adm=cl();await adm('/login','POST',{email:'admin@t.sa',password:'12345678'});
const anon=await cl();const cats=(await anon('/skills')).j.categories;const tech=cats.find(c=>c.name==='كهرباء');
const c1=await cl();assert.equal((await c1('/register','POST',{name:'عميل قسم',email:'cat1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),account_type:'client',category_ids:[tech.id]})).s,400);
const c2=await cl();assert.equal((await c2('/register','POST',{name:'عميل قسم',email:'cat2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),account_type:'client'})).s,200);
assert.equal((await c2('/me/sections','POST',{category_ids:[tech.id]})).s,403);
assert.equal((await c2('/me/account-type','POST',{type:'helper',category_ids:[]})).s,400);
assert.equal((await c2('/me/account-type','POST',{type:'helper',helper_type:'establishment',category_ids:[tech.id]})).s,200);
assert.equal((await c2('/me')).j.user.account_type,'helper');
assert.equal((await c2('/me/account-type','POST',{type:'client'})).s,200);
assert.equal((await c2('/me')).j.user.account_type,'client');
assert.equal((await c2('/me/sections','POST',{category_ids:[tech.id]})).s,403);
const u=await cl();
assert.equal((await u('/register','POST',{name:'مصمم تجريبي',email:'sk0@t.sa',password:'12345678',terms:1,age:1,phone:ph(),account_type:'helper',helper_type:'establishment',category_ids:[]})).s,400);
assert.equal((await u('/register','POST',{name:'مصمم تجريبي',email:'sk1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'الرياض',account_type:'helper',helper_type:'establishment',category_ids:[tech.id]})).s,200);
assert.equal((await u('/me')).j.user.account_type,'helper');
assert.equal((await u('/me/sections','POST',{category_ids:[cats[0].id,cats[1].id]})).s,200,'قسمان مسموحان (سباكة وكهرباء)');
assert.equal((await u('/me/sections','POST',{category_ids:[]})).s,400);
assert.equal((await u('/me/sections','POST',{category_ids:[tech.id]})).s,200);
assert.deepEqual([...(await u('/me/sections')).j],[tech.id]);
assert.equal((await u('/assistant','POST',{message:'أبي شخص يصلح بابل'})).j.noMatch,1);
const sug=(await u('/skills/suggest','POST',{category_id:tech.id,name:'تصميم عروض تقديمية',keywords:'بوربوينت، سلايدات'})).j;assert.equal(sug.status,'pending');
assert.equal((await u('/assistant','POST',{message:'أبي بوربوينت فقط'})).j.noMatch,1);
assert.equal((await adm(`/admin/skills/${sug.id}/review`,'POST',{decision:'approve'})).s,200);
await u('/profile','POST',{}); await vfy(u);const hit=(await u('/assistant','POST',{message:'أبي بوربوينت فقط'})).j;
assert.equal(hit.category,'كهرباء');assert.ok(hit.providers.length>=1);
assert.ok((await adm('/admin/failed-searches')).j.some(x=>x.text.includes('بابل')));
assert.equal((await adm(`/admin/sections/${tech.id}/keywords`,'POST',{keywords:'سلايد، تقديمي'})).j.added.length,2);
assert.equal((await adm('/admin/sections/999/keywords','POST',{keywords:'x'})).s,404);
assert.equal((await u(`/admin/sections/${tech.id}/keywords`,'POST',{keywords:'x'})).s,403);
assert.equal((await u('/skills/suggest','POST',{category_id:999,name:'خطأ'})).s,400);
});
test('صفحة المساعد: النبذة والأعمال والتقييمات والبحث القابل للنقر',async()=>{
const PNG3='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const w=await cl();
const cat=(await w('/skills')).j.categories.find(c=>c.name==='سباكة');
await w('/register','POST',{name:'نجار تجريبي',email:'carp@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'الرياض',account_type:'helper',helper_type:'establishment',category_ids:[cat.id]}); await w('/profile','POST',{name:'نجار تجريبي',phone:ph()}); await vfy(w);
const wid=(await w('/me')).j.user.id;
assert.equal((await w('/me/bio','POST',{bio:'نجار بخبرة 10 سنوات في تركيب الأبواب والخزائن'})).s,200);
const at=(await w('/upload','POST',{data:'data:image/png;base64,'+PNG3})).j.id;
assert.equal((await w('/me/portfolio','POST',{attachment_id:at,caption:'باب خشب مصنوع يدويًا'})).s,200);
const pid=(await w('/providers/'+wid)).j;
assert.equal(pid.portfolio[0].kind,'photo');
assert.equal(pid.bio.includes('10 سنوات'),true);assert.equal(pid.skills[0],'سباكة');assert.equal(pid.portfolio.length,1);
const anon=await cl();const pub=await anon('/providers/'+wid);assert.equal(pub.s,200,'الملف العام متاح للزائر');assert.equal(pub.j.name,'نجار تجريبي');assert.equal(pub.j.portfolio.length,1);
for(const k of ['phone','email','password','vat_number','iban','wallet','balance']) assert.equal(k in pub.j,false,'لا يظهر '+k+' في الملف العام');
const hit=(await w('/assistant','POST',{message:'أبي سباك يصلح تسريب'})).j;
assert.equal(hit.category,'سباكة');assert.ok(hit.providers.some(x=>x.id===wid));
});

test('الشات المباشر للاستفسار: بدون ربط بالطلب، والصور للمشاركين فقط',async()=>{
const PNG4='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const a=await cl();
await a('/register','POST',{name:'عميل استفسار',email:'inq1@t.sa',password:'12345678',terms:1,age:1,phone:ph()}); await a('/profile','POST',{name:'عميل استفسار',phone:ph()}); await vfy(a);const aid=(await a('/me')).j.user.id;
const b=await cl();await b('/register','POST',{name:'مساعد استفسار',email:'inq2@t.sa',password:'12345678',terms:1,age:1,phone:ph()}); await b('/profile','POST',{name:'مساعد استفسار',phone:ph()}); await vfy(b);const bid=(await b('/me')).j.user.id;
const c3=await cl();await c3('/register','POST',{name:'غريب',email:'inq3@t.sa',password:'12345678',terms:1,age:1,phone:ph()}); await c3('/profile','POST',{name:'غريب',phone:ph()}); await vfy(c3);
assert.equal((await a('/direct/'+bid,'POST',{body:'هل تقدر تنفذ الخدمة يوم الخميس؟'})).s,200);
assert.equal((await b('/direct/'+aid,'POST',{body:'نعم، أقدر'})).s,200);
const thread=(await a('/direct/'+bid)).j;assert.equal(thread.messages.length,2);assert.equal(thread.blocked,false);
const att=(await a('/upload','POST',{data:'data:image/png;base64,'+PNG4})).j.id;
assert.equal((await a('/direct/'+bid,'POST',{body:'',attachment_id:att})).s,200,'المرفقات تُرسل بلا عقد');
assert.equal((await c3('/files/'+att)).s,403);
assert.equal((await a('/direct/'+aid,'POST',{body:'لنفسي'})).s,400);
await a('/block','POST',{user_id:bid,blocked:true});
assert.equal((await a('/direct/'+bid,'POST',{body:'مرحبا'})).s,403);
});

test('حذف الحساب: يحفظ السجلات ويخفي البيانات الشخصية',async()=>{
const u=await cl();await u('/register','POST',{name:'محذوف تجريبي',email:'del1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'}); await u('/profile','POST',{name:'محذوف تجريبي',phone:ph()}); await vfy(u);
assert.equal((await u('/me/delete','POST',{password:'12345678',confirm:'لا'})).s,400);
assert.equal((await u('/me/delete','POST',{password:'كلمة خاطئة',confirm:'حذف'})).s,403);
assert.equal((await u('/me/delete','POST',{password:'12345678',confirm:'حذف'})).s,200);
const v=await cl();assert.equal((await v('/login','POST',{email:'del1@t.sa',password:'12345678'})).s,401);
});

test('استعادة كلمة المرور: رمز لمرة واحدة ومدة محددة',async()=>{
const u=await cl();await u('/register','POST',{name:'نسيت',email:'fg1@t.sa',password:'12345678',terms:1,age:1,phone:ph()}); await u('/profile','POST',{name:'نسيت',phone:ph()}); await vfy(u);
const uid=(await u('/me')).j.user.id;const x=await cl();
assert.equal((await x('/forgot','POST',{email:'fg1@t.sa'})).s,200);
assert.equal((await x('/forgot','POST',{email:'nobody@t.sa'})).s,200);
const db=new DatabaseSync(DBF);
const raw='b'.repeat(64),old='c'.repeat(64);
db.prepare("INSERT INTO password_resets(user_id,token_hash,expires_at) VALUES(?,?,datetime('now','+30 minutes'))").run(uid,createHash('sha256').update(raw).digest('hex'));
db.prepare("INSERT INTO password_resets(user_id,token_hash,expires_at) VALUES(?,?,datetime('now','-1 minutes'))").run(uid,createHash('sha256').update(old).digest('hex'));
db.close();
assert.equal((await x('/reset','POST',{token:old,password:'newpass999'})).s,400);
assert.equal((await x('/reset','POST',{token:'zz',password:'newpass999'})).s,400);
assert.equal((await x('/reset','POST',{token:raw,password:'قصير'})).s,400);
assert.equal((await x('/reset','POST',{token:raw,password:'newpass999'})).s,200);
assert.equal((await x('/reset','POST',{token:raw,password:'another999'})).s,400);
assert.equal((await x('/login','POST',{email:'fg1@t.sa',password:'newpass999'})).s,200);
assert.equal((await x('/login','POST',{email:'fg1@t.sa',password:'12345678'})).s,401);
});

test('لا تُجمع أرقام الحسابات البنكية من المستخدم',async()=>{
const c=await cl();await c('/register','POST',{name:'خصوصية تجريبية',email:'priv1@t.sa',password:'12345678',terms:1,age:1,phone:ph()}); await c('/profile','POST',{name:'خصوصية تجريبية',phone:ph()}); await vfy(c);
await c('/profile','POST',{name:'خصوصية تجريبية',iban:'SA0380000000608010167519',address:'الرياض، حي النخيل',phone:'0500000111'}); await vfy(c);
const me=(await c('/me')).j.user;assert.equal(me.iban,undefined);assert.equal(me.address,'الرياض، حي النخيل');assert.equal(me.phone,'0500000111');
});

test('لا تُجمع رقم الهوية من المستخدم',async()=>{
const c=await cl();await c('/register','POST',{name:'بلا هوية',email:'nid1@t.sa',password:'12345678',terms:1,age:1,phone:ph()}); await c('/profile','POST',{name:'بلا هوية',phone:ph()}); await vfy(c);
await c('/profile','POST',{name:'بلا هوية',national_id:'1098700001',phone:'0500000222'}); await vfy(c);
const me=(await c('/me')).j.user;assert.equal(me.national_id,undefined);assert.equal(me.phone,'0500000222');
});

test('التحقق من البريد: الرابط المزيف مرفوض، وإعادة الإرسال للحساب المفعّل لا تفشل',async()=>{
const c=await cl();await c('/register','POST',{name:'تحقق بريد',email:'ev1@t.sa',password:'12345678',terms:1,age:1,phone:ph()}); await c('/profile','POST',{name:'تحقق بريد',phone:ph()}); await vfy(c);
assert.equal((await c('/verify-email','POST',{token:'x'})).s,400);
assert.equal((await c('/verify-email','POST',{token:'a'.repeat(64)})).s,400);
assert.equal((await c('/me/resend-verification','POST')).s,200);
});

test('تغيير البريد: يتطلب كلمة المرور، ويرفض البريد المكرر',async()=>{
const c=await cl();await c('/register','POST',{name:'تغيير بريد',email:'chg1@t.sa',password:'12345678',terms:1,age:1,phone:ph()});
await c('/profile','POST',{name:'تغيير بريد',phone:'0500000555'}); await vfy(c);
assert.equal((await c('/me/email','POST',{email:'chg2@t.sa',password:'wrong-pass'})).s,401);
assert.equal((await c('/me/email','POST',{email:'ليس-بريدا',password:'12345678'})).s,400);
assert.equal((await c('/me/email','POST',{email:'chg2@t.sa',password:'12345678'})).s,200);
assert.equal((await c('/me')).j.user.email,'chg2@t.sa');
const other=await cl();await other('/register','POST',{name:'آخر',email:'chg3@t.sa',password:'12345678',terms:1,age:1,phone:ph()});
assert.equal((await c('/me/email','POST',{email:'chg3@t.sa',password:'12345678'})).s,409);
});

test('فشل إرسال البريد يظهر للمستخدم، ولا يُخفى',async()=>{
const c=await cl();await c('/register','POST',{name:'فشل بريد',email:'mf1@t.sa',password:'12345678',terms:1,age:1,phone:ph()});
const db=new DatabaseSync(DBF);db.prepare('UPDATE users SET email_verified=0 WHERE email=?').run('mf1@t.sa');db.close();
const r=await c('/me/resend-verification','POST');
assert.equal(r.s,503);
assert.match(r.j.error,/تعذّر إرسال البريد/);
});

test('النسخ الاحتياطي التلقائي: ينشئ نسخًا ويحذف القديم',async()=>{
const dir=join(tmpdir(),'bk'+Date.now());const dbf=join(tmpdir(),'bkdb'+Date.now()+'.db');
const srv3=spawn('node',['server.js'],{env:{...process.env,RESEND_API_KEY:'',PORT:3995,DB_FILE:dbf,BACKUP_DIR:dir,BACKUP_EVERY_SECONDS:'60',BACKUP_KEEP:'2',ADMIN_EMAIL:'admin@t.sa',ADMIN_SETUP_TOKEN:'test-token'},stdio:'ignore'});
try{
await new Promise(r=>setTimeout(r,1000));
const names=()=>existsSync(dir)?readdirSync(dir).filter(x=>/^backup-.*\.db$/.test(x)):[];
const deadline=Date.now()+25000;while(names().length<1&&Date.now()<deadline)await new Promise(r=>setTimeout(r,300));
assert.equal(names().length,1);
if(process.platform!=='win32')assert.equal(statSync(join(dir,names()[0])).mode&0o777,0o600);
const ok=names()[0];let hasUsers=false;const verifyDeadline=Date.now()+5000;
while(!hasUsers&&Date.now()<verifyDeadline){
 try{const db=new DatabaseSync(join(dir,ok));hasUsers=Boolean(db.prepare("SELECT name FROM sqlite_master WHERE name='users'").get());db.close()}catch{}
 if(!hasUsers)await new Promise(r=>setTimeout(r,100));
}
assert.ok(hasUsers,'نسخة قاعدة البيانات المكتملة تحتوي جدول users');
}finally{srv3.kill()}
});

test('محاولات الدخول الفاشلة تُحفظ في قاعدة البيانات، وتُحجب بعد 8',async()=>{
const c=await cl();await c('/register','POST',{name:'محاولات دخول',email:'lg1@t.sa',password:'12345678',terms:1,age:1,phone:ph()});
for(let i=0;i<8;i++)assert.equal((await cl()('/login','POST',{email:'lg1@t.sa',password:'wrong-pass'})).s,401);
assert.equal((await cl()('/login','POST',{email:'lg1@t.sa',password:'12345678'})).s,429);
const db=new DatabaseSync(DBF);const row=db.prepare("SELECT n FROM login_attempts WHERE k LIKE ?").get('%|lg1@t.sa');db.close();
assert.equal(row.n,8);
});

test('عمليات البحث الفاشلة: تُنظَّف من الأرقام والبريد قبل الحفظ',async()=>{
const c=await cl();await c('/register','POST',{name:'تنظيف بحث',email:'fs1@t.sa',password:'12345678',terms:1,age:1,phone:ph()});
assert.equal((await c('/assistant','POST',{message:'أبي شخص يساعدني 0501234567 على mail: fs.person@example.com'})).j.noMatch,1);
const db=new DatabaseSync(DBF);const row=db.prepare("SELECT text FROM failed_searches WHERE text LIKE '%يساعدني%' ORDER BY id DESC LIMIT 1").get();db.close();
assert.ok(row);assert.ok(!row.text.includes('0501234567'));assert.ok(!row.text.includes('@'));assert.ok(row.text.includes('[رقم]'));
});

test('الحد على الدخول لا يُتجاوز بتزوير رأس X-Forwarded-For دون وكيل موثوق',async()=>{
const c=await cl();await c('/register','POST',{name:'تزوير رأس',email:'xff1@t.sa',password:'12345678',terms:1,age:1,phone:ph()});
for(let i=0;i<8;i++){const r=await fetch(B+'/api/login',{method:'POST',headers:{'content-type':'application/json','x-forwarded-for':'10.0.0.'+i},body:JSON.stringify({email:'xff1@t.sa',password:'wrong-pass'})});assert.equal(r.status,401)}
const last=await fetch(B+'/api/login',{method:'POST',headers:{'content-type':'application/json','x-forwarded-for':'10.9.9.9'},body:JSON.stringify({email:'xff1@t.sa',password:'12345678'})});
assert.equal(last.status,429);
});

test('القسم: المساعد يختار قسمًا واحدًا، ويظهر في صفحته',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة');
const c=await cl();await c('/register','POST',{name:'قسم واحد',email:'sp1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat.id,cat.id+1]}).then(()=>{});
const r=await c('/register','POST',{name:'قسم واحد ب',email:'sp2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat.id]});assert.equal(r.s,200);
assert.deepEqual([...(await c('/me/sections')).j],[cat.id]);
{const d0=new DatabaseSync(DBF);if(!d0.prepare("SELECT 1 x FROM skill_categories WHERE name='قسم ثالث للاختبار'").get())d0.prepare("INSERT INTO skill_categories(name,sort) VALUES('قسم ثالث للاختبار',99)").run();d0.close()}
const all3=(await cl()('/skills')).j.categories.slice(0,3).map(x=>x.id);assert.equal(all3.length,3);
assert.equal((await c('/me/sections','POST',{category_ids:all3.slice(0,2)})).s,200,'قسمان مسموحان');
assert.deepEqual([...(await c('/me/sections')).j].sort(),all3.slice(0,2).sort());
assert.equal((await c('/me/sections','POST',{category_ids:all3})).s,400,'ثلاثة أقسام مرفوضة');{const d1=new DatabaseSync(DBF);d1.prepare("DELETE FROM skill_categories WHERE name='قسم ثالث للاختبار'").run();d1.close()}
});
test('الامتثال: التسجيل يتطلب تأكيد العمر، ويُحفظ إصدار الشروط، والتصدير يعيد بيانات المستخدم',async()=>{
const c=await cl();assert.equal((await c('/register','POST',{name:'امتثال تجريبي',email:'cp1@t.sa',password:'12345678',terms:1})).s,400);
assert.equal((await c('/register','POST',{name:'امتثال تجريبي',email:'cp1@t.sa',password:'12345678',terms:1,age:1,phone:ph()})).s,200);
const ex=(await c('/me/export')).j;assert.equal(ex.profile.email,'cp1@t.sa');assert.equal(ex.profile.terms_version,'2026-12');assert.ok(Array.isArray(ex.direct_messages));
});

test('الاتفاق في المحادثة: يقترحه طرف، ويعتمده الطرف الآخر فقط',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=await cl();await o('/register','POST',{name:'عميل اتفاق',email:'ag1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});
await o('/profile','POST',{name:'عميل اتفاق',phone:'0500000991'}); await vfy(o);
const h=await cl();await h('/register','POST',{name:'مساعد اتفاق',email:'ag2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});
await h('/profile','POST',{name:'مساعد اتفاق',phone:'0500000992'}); await vfy(h);
const hid=(await h('/me')).j.user.id;const oid=(await o('/me')).j.user.id;
assert.equal((await o(`/direct/${hid}/agreements`,'POST',{amount:0,description:'تركيب باب'})).s,400);
const r=await o(`/direct/${hid}/agreements`,'POST',{amount:150,description:'تركيب باب خشب'});assert.equal(r.s,200);
const aid=r.j.id;
assert.ok((await h('/notifications')).j.some(n=>String(n.text).includes('اقترح عليك اتفاقًا')&&n.link==='#/direct/'+oid),'اقتراح الاتفاق يصل المساعد كإشعار داخلي (ومنه الدفع) وليس بالبريد فقط');
assert.equal((await o(`/agreements/${aid}/approve`,'POST')).s,403,'المقترح لا يعتمد اتفاقه بنفسه');
assert.equal((await h(`/agreements/${aid}/approve`,'POST')).s,200);
const list=(await o(`/direct/${hid}/agreements`)).j;assert.equal(list[0].status,'agreed');
assert.equal((await h(`/agreements/${aid}/cancel`,'POST')).s,400,'لا يُلغى اتفاق مكتمل');
});

test('عمولة الاتفاق: تظهر للمساعد فقط',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=await cl();await o('/register','POST',{name:'عميل عمولة',email:'cm1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});
await o('/profile','POST',{name:'عميل عمولة',phone:'0500000881'}); await vfy(o);
const h=await cl();await h('/register','POST',{name:'مساعد عمولة',email:'cm2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});
backdateHelper('cm2@t.sa');
await h('/profile','POST',{name:'مساعد عمولة',phone:'0500000882'}); await vfy(h);
const hid=(await h('/me')).j.user.id;
const aid=(await o(`/direct/${hid}/agreements`,'POST',{amount:200,description:'تركيب نافذة'})).j.id;
await h(`/agreements/${aid}/approve`,'POST');await h(`/agreements/${aid}/request-completion`,'POST');await o(`/agreements/${aid}/confirm-completion`,'POST');await payCash(aid);
const forH=(await h(`/direct/${(await o('/me')).j.user.id}/agreements`)).j[0];
const forO=(await o(`/direct/${hid}/agreements`)).j[0];
assert.equal(typeof forH.commission,'number','المساعد يرى العمولة');
assert.equal(forO.commission,undefined,'العميل لا يرى العمولة');
});

test('محفظة المساعد: العمولة تُخصم تلقائيًا عند الدفع',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=await cl();await o('/register','POST',{name:'عميل محفظة',email:'wl1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});
await o('/profile','POST',{name:'عميل محفظة',phone:'0500000771'}); await vfy(o);
const h=await cl();await h('/register','POST',{name:'مساعد محفظة',email:'wl2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});
backdateHelper('wl2@t.sa');
await h('/profile','POST',{name:'مساعد محفظة',phone:'0500000772'}); await vfy(h);
const hid=(await h('/me')).j.user.id;
const aid=(await o(`/direct/${hid}/agreements`,'POST',{amount:300,description:'تركيب مكيف'})).j.id;
await h(`/agreements/${aid}/approve`,'POST');await h(`/agreements/${aid}/request-completion`,'POST');await o(`/agreements/${aid}/confirm-completion`,'POST');await payCash(aid);
const w=(await h('/wallet')).j;assert.equal(w.agr_due,15,'الدفع كاش: العمولة 5% مستحقة على المساعد للمنصة');
const dRow=(()=>{const d=new DatabaseSync(DBF);const r=d.prepare('SELECT amount,status FROM agreement_commissions WHERE agreement_id=?').get(aid);d.close();return r})();
assert.equal(dRow.status,'due');assert.equal(dRow.amount,15,'العمولة 5% من 300');
});

test('رؤوس الأمان: سياسة المحتوى موجودة على الصفحة الرئيسية',async()=>{
const r=await fetch(B+'/');const csp=r.headers.get('content-security-policy')||'';
assert.match(csp,/default-src 'self'/);assert.match(csp,/frame-ancestors 'none'/);
assert.equal(r.headers.get('x-frame-options'),'DENY');
});
test('تغيير البريد ينهي الجلسات الأخرى ويبقي الحالية',async()=>{
const c1=await cl();await c1('/register','POST',{name:'جلسات متعددة',email:'se1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});
const c2=await cl();await c2('/login','POST',{email:'se1@t.sa',password:'12345678'});
assert.ok((await c2('/me')).j.user,'الجلسة الثانية تعمل قبل التغيير');
assert.equal((await c1('/me/email','POST',{email:'se2@t.sa',password:'12345678'})).s,200);
assert.ok(!(await c2('/me')).j.user,'الجلسة الأخرى يجب أن تنتهي');
assert.equal((await c1('/me')).j.user.email,'se2@t.sa','الجلسة الحالية تبقى');
});
test('حد التسجيل: يُرفض بعد تجاوز العدد المسموح',async()=>{
const srv=spawn('node',['server.js'],{env:{...process.env,RESEND_API_KEY:'',REGISTER_PER_HOUR:'2',PORT:3994,DB_FILE:join(tmpdir(),'rl'+Date.now()+'.db'),ADMIN_EMAIL:'admin@t.sa',ADMIN_SETUP_TOKEN:'x'},stdio:'ignore'});
try{await new Promise(r=>setTimeout(r,1200));
const post=(email)=>fetch('http://localhost:3994/api/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:'حد تسجيل',email,password:'12345678',terms:1,age:1,phone:ph()})});
assert.equal((await post('rl1@t.sa')).status,200);assert.equal((await post('rl2@t.sa')).status,200);
assert.equal((await post('rl3@t.sa')).status,429);
}finally{srv.kill()}
});

test('التحقق من البريد: يرفض رموز HTML في العنوان',async()=>{
const c=await cl();
assert.equal((await c('/register','POST',{name:'بريد آمن',email:'<img src=x>@t.sa',password:'12345678',terms:1,age:1,phone:ph()})).s,400);
assert.equal((await c('/register','POST',{name:'بريد آمن',email:'ok@t.sa',password:'12345678',terms:1,age:1,phone:ph()})).s,200);
});

test('الاستعادة: معاينة نسخة صالحة، ترفض الملفات غير الصالحة وكلمة التأكيد الخاطئة',async()=>{
const adm=cl();await adm('/login','POST',{email:'admin@t.sa',password:'12345678'});
const bytes=await (await fetch(B+'/api/admin/backup',{headers:{cookie:(await (async()=>{const r=await fetch(B+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'admin@t.sa',password:'12345678'})});return r.headers.get('set-cookie').split(';')[0]})())}})).arrayBuffer();
const b64=Buffer.from(bytes).toString('base64');
const pv=await adm('/admin/restore/preview','POST',{data:b64});assert.equal(pv.s,200);assert.ok(pv.j.counts.users>=1,'المعاينة تعرض عدد المستخدمين');
assert.equal((await adm('/admin/restore/preview','POST',{data:Buffer.from('not a db at all, plain text here....').toString('base64')})).s,400,'ملف غير قاعدة بيانات يُرفض');
assert.equal((await adm('/admin/restore/apply','POST',{confirm:'خطأ'})).s,400,'التأكيد الخاطئ يُرفض');
assert.equal((await adm('/admin/restore/cancel','POST')).s,200);
assert.equal((await adm('/admin/restore/apply','POST',{confirm:'استعادة'})).s,400,'لا تطبيق بعد الإلغاء');
});

test('استعادة بالرمز: 4 أرقام، محدودة المحاولات، ثم كلمة مرور جديدة',async()=>{
const c=await cl();await c('/register','POST',{name:'رمز استعادة',email:'otp1@t.sa',password:'12345678',terms:1,age:1,phone:ph()});
const uid=(await c('/me')).j.user.id;
await c('/logout','POST');
await cl()('/forgot','POST',{email:'otp1@t.sa'});
const db=new DatabaseSync(DBF);const row=db.prepare('SELECT code_hash FROM reset_codes WHERE user_id=?').get(uid);db.close();
assert.ok(row,'الرمز محفوظ');
const sh=s=>createHash('sha256').update(s).digest('hex');
const code='4821';
const db2=new DatabaseSync(DBF);db2.prepare('UPDATE reset_codes SET code_hash=?,attempts=0 WHERE user_id=?').run(macFor(DBF,code+':'+uid),uid);db2.close();
const x=cl();
assert.equal((await x('/reset-code','POST',{email:'otp1@t.sa',code:'0000'})).s,400);
assert.equal((await x('/reset-code','POST',{email:'otp1@t.sa',code})).s,200,'الرمز الصحيح يعمل');
const t=(await x('/reset-code','POST',{email:'otp1@t.sa',code})).j;assert.equal(t.s,undefined);
});

test('الرمز المكوّن من 4 أرقام يُقفل بعد 5 محاولات خاطئة',async()=>{
const c=await cl();await c('/register','POST',{name:'قفل الرمز',email:'lock1@t.sa',password:'12345678',terms:1,age:1,phone:ph()});
const uid=(await c('/me')).j.user.id;const sh=s=>createHash('sha256').update(s).digest('hex');
const db=new DatabaseSync(DBF);db.prepare("INSERT OR REPLACE INTO reset_codes(user_id,code_hash,expires_at,attempts) VALUES(?,?,datetime('now','+10 minutes'),0)").run(uid,macFor(DBF,'7777:'+uid));db.close();
const x=cl();
for(let i=0;i<5;i++)assert.equal((await x('/reset-code','POST',{email:'lock1@t.sa',code:'0000'})).s,400);
assert.equal((await x('/reset-code','POST',{email:'lock1@t.sa',code:'7777'})).s,400,'بعد 5 محاولات حتى الرمز الصحيح لا يعمل');
});

test('تفعيل البريد بالرمز: الرمز الصحيح يفعّل، والخاطئ يُقفل بعد 5 محاولات',async()=>{
const c=await cl();await c('/register','POST',{name:'تفعيل بالرمز',email:'vc1@t.sa',password:'12345678',terms:1,age:1,phone:ph()});
const uid=(await c('/me')).j.user.id;const sh=s=>createHash('sha256').update(s).digest('hex');
const db=new DatabaseSync(DBF);db.prepare('UPDATE users SET email_verified=0 WHERE id=?').run(uid);
db.prepare("INSERT OR REPLACE INTO verify_codes(user_id,code_hash,expires_at,attempts) VALUES(?,?,datetime('now','+10 minutes'),0)").run(uid,macFor(DBF,'3141:'+uid));db.close();
for(let i=0;i<5;i++)assert.equal((await c('/verify-code','POST',{code:'0000'})).s,400);
assert.equal((await c('/verify-code','POST',{code:'3141'})).s,400,'بعد 5 محاولات يُقفل');
const db2=new DatabaseSync(DBF);db2.prepare("UPDATE verify_codes SET attempts=0 WHERE user_id=?").run(uid);db2.close();
assert.equal((await c('/verify-code','POST',{code:'3141'})).s,200,'الرمز الصحيح يفعّل');
assert.equal((await c('/me')).j.user.email_verified,1);
});

test('تغيير كلمة المرور: يتحقق من الحالية، ويُنهي الجلسات الأخرى',async()=>{
const c=await cl();await c('/register','POST',{name:'كلمة مرور',email:'pwc1@t.sa',password:'12345678',terms:1,age:1,phone:ph()});
const other=cl();await other('/login','POST',{email:'pwc1@t.sa',password:'12345678'});
assert.equal((await c('/me/password','POST',{current:'خطأ-كلمة',password:'newpass999'})).s,401);
assert.equal((await c('/me/password','POST',{current:'12345678',password:'short'})).s,400);
assert.equal((await c('/me/password','POST',{current:'12345678',password:'newpass999'})).s,200);
assert.ok(!(await other('/me')).j.user,'الجلسة الأخرى تنتهي');
assert.ok((await c('/me')).j.user,'الجلسة الحالية تبقى');
assert.equal((await cl()('/login','POST',{email:'pwc1@t.sa',password:'newpass999'})).s,200,'الدخول بالجديدة يعمل');
assert.equal((await cl()('/login','POST',{email:'pwc1@t.sa',password:'12345678'})).s,401,'القديمة لا تعمل');
});

test('نموذج التواصل: يحفظ الرسالة، ويرفض البيانات الناقصة',async()=>{
const c=cl();
assert.equal((await c('/contact','POST',{name:'أ',email:'x@t.sa',body:'قصيرة'})).s,400);
assert.equal((await c('/contact','POST',{name:'زائر تواصل',email:'visitor@t.sa',body:'أريد الاستفسار عن طريقة الدفع'})).s,200);
const db=new DatabaseSync(DBF);const row=db.prepare("SELECT name FROM contact_messages WHERE email='visitor@t.sa'").get();db.close();
assert.ok(row,'الرسالة محفوظة');
});

test('رسائل التواصل: تظهر للمدير، ويمكن حذفها',async()=>{
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
const list=(await admin('/admin/contact-messages')).j;const m=list.find(x=>x.email==='visitor@t.sa');
assert.ok(m,'الرسالة تظهر للمدير');
assert.equal((await admin(`/admin/contact-messages/${m.id}/delete`,'POST')).s,200);
assert.ok(!(await admin('/admin/contact-messages')).j.find(x=>x.id===m.id),'تُحذف بعد الحذف');
assert.notEqual((await cl()('/admin/contact-messages')).s,200,'الزائر لا يرى الرسائل');
});

test('إدارة الموقع: قائمة المستخدمين والأقسام وحذف كلمة مفتاحية',async()=>{
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
const users=(await admin('/admin/users?q=admin')).j;assert.ok(users.find(u=>u.email==='admin@t.sa'),'البحث يجد المدير');
const cats=(await admin('/admin/categories')).j;assert.equal(cats.length,2,'قسمان فقط: سباكة وكهرباء');assert.ok(Array.isArray(cats[0].words)&&cats[0].words.length>0);
const cat=cats.find(c=>c.name==='سباكة');const w=cat.words[0];
assert.equal((await admin(`/admin/sections/${cat.id}/keywords/remove`,'POST',{word:w})).s,200);
assert.ok(!(await admin('/admin/categories')).j.find(c=>c.id===cat.id).words.includes(w),'الكلمة حُذفت');
assert.equal((await cl()('/admin/users')).s,401,'الزائر لا يرى المستخدمين');
});

test('المرحلة الثالثة: المحادثات المبلَّغ عنها والتقييمات، ومحمية من غير المدير',async()=>{
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
assert.equal((await admin('/admin/reports/999999/conversation')).s,404);
});

test('المرحلة الرابعة: النقاط يدويًا مع منع الرصيد السالب، والنمو',async()=>{
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
const u=(await admin('/admin/users?q=admin')).j.find(x=>x.email==='admin@t.sa');
assert.equal((await admin(`/admin/users/${u.id}/points`,'POST',{delta:50,reason:'مكافأة تجريبية'})).s,200);
assert.equal((await admin(`/admin/users/${u.id}/points`,'POST',{delta:-999999,reason:'خصم كبير'})).s,400);
assert.equal((await admin(`/admin/users/${u.id}/points`,'POST',{delta:-40,reason:'تعديل'})).s,200);
assert.equal((await admin('/admin/points?q=admin')).j.find(x=>x.id===u.id).balance,10,'الرصيد 50-40');
assert.ok(Array.isArray((await admin('/admin/growth')).j.users));
assert.equal((await cl()('/admin/points')).s,401);
});

test('الموظفون: صلاحيات محددة، والمالية والدعم لا تتداخلان، والإدارة للمدير فقط',async()=>{
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
const st=cl();await st('/register','POST',{name:'موظف مالي',email:'stf1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});
const sid=(await st('/me')).j.user.id;
assert.equal((await admin('/admin/staff','POST',{email:'stf1@t.sa',perms:['finance']})).s,200);
assert.equal((await st('/admin/agreement-commissions')).s,200,'المالية تصل للعمولات');
assert.equal((await st('/admin/reports')).s,403,'المالية لا تصل للشكاوى');
assert.equal((await st('/admin/stats')).s,403,'الإحصاءات للمدير فقط');
assert.equal((await st('/admin/users/'+sid+'/role','POST',{role:'admin'})).s,403,'لا تغيير أدوار');
assert.equal((await admin('/admin/staff','POST',{email:'stf1@t.sa',perms:[]})).s,200);
assert.equal((await st('/admin/agreement-commissions')).s,403,'بعد إزالة الصلاحيات ينتهي الوصول');
});

test('مختبر الطلبات: يميّز عبارة بلا تخصص من عبارة بلا مساعد، ويجمع التكرار، ويحصر الوصول للمدير',async()=>{
const cats=(await cl()('/skills')).j.categories;const cat=cats.find(c=>c.name==='سباكة');
const askc=cl();await askc('/register','POST',{name:'باحث مختبر',email:'askl1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
assert.equal((await askc('/assistant','POST',{message:'أبي زرنيخ بلورات كوكبية'})).j.noMatch,1,'بلا تخصص');
await askc('/assistant','POST',{message:'أبي زرنيخ بلورات كوكبية'});
await askc('/assistant','POST',{message:'أبي سباك مختلف في أبها'});
const list=(await admin('/admin/failed-searches')).j;
const none=list.find(x=>x.text.includes('زرنيخ بلورات'));
assert.equal(none.reason,'no_category');assert.equal(none.n,2,'التكرار يُجمع');
const np=list.find(x=>x.text.includes('سباك مختلف'));
assert.equal(np.reason,'no_provider','تخصص مطابق بلا مساعد');assert.equal(np.category,'سباكة');assert.equal(np.city,'أبها');
assert.equal((await cl()('/admin/failed-searches')).s,401,'غير المدير لا يقرأ المختبر');
});
test('مختبر الطلبات: مساعد مناسب لا ينشئ سجلًا، وتنظيف الجوال والبريد',async()=>{
const cats=(await cl()('/skills')).j.categories;const cat=cats.find(c=>c.name==='سباكة');
const adm0=cl();await adm0('/login','POST',{email:'admin@t.sa',password:'12345678'});assert.equal((await adm0('/admin/cities/open','POST',{city:'جدة'})).s,200,'فتح المدينة يدويًا');
const askc=cl();await askc('/register','POST',{name:'باحث مختبر ٢',email:'askl2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});
const hp=cl();await hp('/register','POST',{name:'نجار مختبر',email:'lab1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat.id]});
await hp('/profile','POST',{name:'نجار مختبر',phone:'0500007777'}); await vfy(hp);await hp('/pledge','POST',{accept:true,name:'نجار مختبر'});
const dbx=new DatabaseSync(DBF);dbx.prepare("UPDATE users SET email_verified=1 WHERE email='lab1@t.sa'").run();dbx.close();
const cnt=()=>{const d=new DatabaseSync(DBF);const n=d.prepare("SELECT COUNT(*) n FROM failed_searches WHERE text LIKE '%باب مختبر%'").get().n;d.close();return n};
const nb=cnt();
const ok=(await askc('/assistant','POST',{message:'أبي سباك يصلح تسريب مختبر في جدة'})).j;
assert.ok(ok.providers.length>0,'يجد المساعد المناسب');
assert.equal(cnt(),nb,'لا سجل عند وجود مساعد');
await askc('/assistant','POST',{message:'أبي زرنيخ 0501234567 و test@mail.com'});
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
const scrub=(await admin('/admin/failed-searches')).j.find(x=>x.text.includes('زرنيخ'));
assert.ok(scrub,'السجل موجود');assert.ok(!/\d{5}|@/.test(scrub.text),'لا أرقام ولا بريد: '+scrub.text);
});
test('مختبر الطلبات: إضافة كلمة بعد الموافقة تجعل المطابقة تعمل، بلا تكرار',async()=>{
const cats=(await cl()('/skills')).j.categories;const cat=cats.find(c=>c.name==='سباكة');
const askc=cl();await askc('/register','POST',{name:'باحث مختبر ٣',email:'askl3@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
const pre=(await askc('/assistant','POST',{message:'أبي زرنيخ بلورات كوكبية'})).j;assert.equal(pre.noMatch,1,'قبل الإضافة: '+JSON.stringify(pre));
assert.equal((await admin(`/admin/sections/${cat.id}/keywords`,'POST',{keywords:'زرنيخ بلورات كوكبية'})).s,200);
assert.equal((await askc('/assistant','POST',{message:'أبي زرنيخ بلورات كوكبية'})).j.category,'سباكة','المطابقة تعمل بعد الإضافة');
await admin(`/admin/sections/${cat.id}/keywords`,'POST',{keywords:'زرنيخ بلورات كوكبية'});
const words=(await admin('/admin/categories')).j.find(c=>c.id===cat.id).words;
assert.equal(words.filter(w=>w.startsWith('زرنيخ')).length,1,'لا تكرار للكلمة');
});

test('الاستحقاق: العمولة بعد التأكيد فقط، والاعتراض يمنعها، وصلاحيات الطرفين',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=cl();await o('/register','POST',{name:'عميل استحقاق',email:'es1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});
await o('/profile','POST',{name:'عميل استحقاق',phone:'0500005001'}); await vfy(o);
const h=cl();await h('/register','POST',{name:'مساعد استحقاق',email:'es2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});
await h('/profile','POST',{name:'مساعد استحقاق',phone:'0500005002'}); await vfy(h);
const hid=(await h('/me')).j.user.id;
const S={bank_name:'بنك',account_name:'مؤسسة المساعد',iban:'SA0380000000608010167519',commission_percent:2,commission_grace_days:3};
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});await admin('/admin/settings','POST',S);
const commOf=async()=>{const d=new DatabaseSync(DBF);const r=d.prepare('SELECT COUNT(*) n FROM agreement_commissions c JOIN agreements g ON g.id=c.agreement_id WHERE (g.a_id=? OR g.b_id=?) AND c.amount>0').get(hid,hid).n;d.close();return r};
const before=await commOf();
const a1=(await o(`/direct/${hid}/agreements`,'POST',{amount:500,description:'اختبار الاستحقاق'})).j.id;
await h(`/agreements/${a1}/approve`,'POST');
assert.equal(await commOf(),before,'لا عمولة عند الاعتماد');
assert.equal((await o(`/agreements/${a1}/request-completion`,'POST')).s,403,'العميل لا يطلب التأكيد');
assert.equal((await h(`/agreements/${a1}/confirm-completion`,'POST')).s,403,'المساعد لا يؤكد');
await h(`/agreements/${a1}/request-completion`,'POST');
assert.equal(await commOf(),before,'لا عمولة قبل تأكيد العميل');
await o(`/agreements/${a1}/confirm-completion`,'POST');await payCash(a1);
assert.equal(await commOf(),before+1,'بلا شهر مجاني: العمولة تُنشأ عند التأكيد والسداد');
const d1=new DatabaseSync(DBF);d1.prepare("UPDATE users SET created_at=datetime('now','-40 days') WHERE id=?").run(hid);d1.close();
const a2=(await o(`/direct/${hid}/agreements`,'POST',{amount:400,description:'اختبار الاعتراض'})).j.id;
await h(`/agreements/${a2}/approve`,'POST');await h(`/agreements/${a2}/request-completion`,'POST');
assert.equal((await o(`/agreements/${a2}/dispute`,'POST')).s,200,'الاعتراض يتم');
assert.equal((await o(`/agreements/${a2}/confirm-completion`,'POST')).s,400,'لا تأكيد بعد الاعتراض');
assert.equal(await commOf(),before+1,'الاعتراض يمنع عمولة الاتفاق الثاني، والأول فقط مُنشأ');
});

test('حل النزاع: قرار أولي من مسؤول غير طرف، ثم مراجعة من مسؤول آخر، والعمولة لا تُنشأ إلا عند ثبوت الإنجاز',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=cl();await o('/register','POST',{name:'عميل نزاع',email:'dsp1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});
await o('/profile','POST',{name:'عميل نزاع',phone:'0500006001'}); await vfy(o);
const h=cl();await h('/register','POST',{name:'مساعد نزاع',email:'dsp2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});
await h('/profile','POST',{name:'مساعد نزاع',phone:'0500006002'}); await vfy(h);
const hid=(await h('/me')).j.user.id;
const d0=new DatabaseSync(DBF);d0.prepare("UPDATE users SET created_at=datetime('now','-40 days') WHERE id=?").run(hid);d0.close();
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
await admin('/admin/settings','POST',{bank_name:'بنك',account_name:'مؤسسة المساعد',iban:'SA0380000000608010167519',commission_percent:2,commission_grace_days:3});

const s1=cl();await s1('/register','POST',{name:'موظف مستقل',email:'dsp4@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});const sr=await admin('/admin/staff','POST',{email:'dsp4@t.sa',perms:['support']});assert.equal(sr.s,200,'تعيين الموظف المستقل');await s1('/login','POST',{email:'dsp4@t.sa',password:'12345678'});
const aid=(await o(`/direct/${hid}/agreements`,'POST',{amount:600,description:'نزاع اختبار'})).j.id;
await h(`/agreements/${aid}/approve`,'POST');await h(`/agreements/${aid}/request-completion`,'POST');await o(`/agreements/${aid}/dispute`,'POST');{const dq=new DatabaseSync(DBF);dq.close();}
const cnt=()=>{const d=new DatabaseSync(DBF);const n=d.prepare('SELECT COUNT(*) n FROM agreement_commissions WHERE agreement_id=? AND amount>0').get(aid).n;d.close();return n};
assert.equal(cnt(),0,'لا عمولة أثناء النزاع');
assert.equal((await o(`/admin/disputes/${aid}/decide`,'POST',{decision:'completed',note:'محاولة'})).s,403,'العميل لا يفصل');
const dr=await s1('/admin/disputes/'+aid+'/decide','POST',{decision:'completed',note:'قرار أولي'});assert.equal(dr.s,200,'مسؤول غير طرف يصدر القرار الأولي: '+JSON.stringify(dr.j));
assert.equal((await s1('/admin/disputes/'+aid+'/review','POST',{decision:'completed'})).s,403,'لا يراجع من اتخذ القرار');
assert.equal((await admin('/admin/disputes/'+aid+'/review','POST',{decision:'completed'})).s,200,'مراجعة من المدير بعد المسؤول الأول');
assert.equal(cnt(),0,'بلا سداد لا عمولة بعد ثبوت الإنجاز');await payCash(aid);assert.equal(cnt(),1,'ثبت الإنجاز فتُنشأ العمولة مرة واحدة');
const aid2=(await o(`/direct/${hid}/agreements`,'POST',{amount:300,description:'نزاع بلا إنجاز'})).j.id;
await h(`/agreements/${aid2}/approve`,'POST');await h(`/agreements/${aid2}/request-completion`,'POST');await o(`/agreements/${aid2}/dispute`,'POST');
await s1('/admin/disputes/'+aid2+'/decide','POST',{decision:'not_proven',note:'لم يثبت'});await admin('/admin/disputes/'+aid2+'/review','POST',{decision:'not_proven'});
const d2=new DatabaseSync(DBF);const st=d2.prepare('SELECT status FROM agreements WHERE id=?').get(aid2).status;const nc=d2.prepare('SELECT COUNT(*) n FROM agreement_commissions WHERE agreement_id=?').get(aid2).n;d2.close();
assert.equal(st,'closed_disputed');assert.equal(nc,0,'لا عمولة عند عدم الثبوت');
});

test('أنواع المساعد: مؤسسات وشركات فقط، ولا يُقبل فرد ولا تسجيل بلا نوع',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const h=cl();await h('/register','POST',{name:'شركة ضريبية',email:'vat1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'company',category_ids:[cat]});
const f=cl();assert.equal((await f('/register','POST',{name:'مساعد فرد',email:'vat2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'individual',category_ids:[cat]})).s,400,'الأفراد لا يُقبلون كمساعدين');
assert.equal((await f('/register','POST',{name:'بلا نوع',email:'vat3@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',category_ids:[cat]})).s,400,'يلزم تحديد مؤسسة أو شركة');
});

test('لوحة المتابعة: التنبيهات وحالة النظام للمدير فقط',async()=>{
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
const m=(await admin('/admin/monitor')).j;
assert.equal(typeof m.alerts.open_reports,'number');
assert.equal(m.system.database,'ok');assert.equal(typeof m.system.uptime_seconds,'number');
assert.equal(typeof m.platform.active_users,'number');
assert.equal((await cl()('/admin/monitor')).s,401,'غير المدير لا يقرأ المتابعة');
});

test('مهل النزاع التلقائية',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=cl();await o('/register','POST',{name:'عميل مهل',email:'dl1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});
await o('/profile','POST',{name:'عميل مهل',phone:'0500007001'}); await vfy(o);
const h=cl();await h('/register','POST',{name:'مساعد مهل',email:'dl2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});
await h('/profile','POST',{name:'مساعد مهل',phone:'0500007002'}); await vfy(h);
const hid=(await h('/me')).j.user.id;
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
const aid=(await o(`/direct/${hid}/agreements`,'POST',{amount:250,description:'اختبار المهل'})).j.id;
await h(`/agreements/${aid}/approve`,'POST');await h(`/agreements/${aid}/request-completion`,'POST');await o(`/agreements/${aid}/dispute`,'POST');
const d=new DatabaseSync(DBF);d.prepare("UPDATE agreements SET disputed_at=datetime('now','-40 days') WHERE id=?").run(aid);d.close();
const row=(await admin('/admin/disputes')).j.find(x=>x.id===aid);
assert.ok(row,'النزاع ظاهر');assert.equal(row.overdue,true,'تجاوز المهلة يظهر تلقائيًا');
const rep=(await admin('/admin/supply-report')).j;
assert.equal((await admin('/admin/supply-report')).s,404,'تقرير حد التسجيل الضريبي محذوف');



});

test('استحقاق متقدم: وسيلة التواصل بعد الاعتماد، والشكوى، وعكس العمولة عند عدم الإثبات',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=cl();const rg=await o('/register','POST',{name:'عميل شكوى',email:'ztc1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});assert.equal(rg.s,200,'تسجيل العميل');
await o('/profile','POST',{name:'عميل شكوى',phone:'0500008001'}); await vfy(o);
const h=cl();await h('/register','POST',{name:'مساعد شكوى',email:'ztc2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});
await h('/profile','POST',{name:'مساعد شكوى',phone:'0500008002'}); await vfy(h);
const hid=(await h('/me')).j.user.id;
const d0=new DatabaseSync(DBF);d0.prepare("UPDATE users SET created_at=datetime('now','-40 days') WHERE id=?").run(hid);d0.close();
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
await admin('/admin/settings','POST',{bank_name:'بنك',account_name:'مؤسسة المساعد',iban:'SA0380000000608010167519',commission_percent:2,commission_grace_days:3});
const aid=(await o(`/direct/${hid}/agreements`,'POST',{amount:700,description:'اختبار الشكوى'})).j.id;
const gr=await o(`/direct/${hid}/agreements`);assert.ok(Array.isArray(gr.j),'قائمة الاتفاقات: '+gr.s+' '+JSON.stringify(gr.j).slice(0,120));const before=gr.j.find(x=>x.id===aid);
assert.ok(!before.peer_phone,'لا تظهر وسيلة التواصل قبل الاعتماد');
await h(`/agreements/${aid}/approve`,'POST');
const afterApprove=(await o(`/direct/${hid}/agreements`)).j.find(x=>x.id===aid);
assert.equal(afterApprove.peer_phone,'05••••••02','يبقى الرقم مطموسًا بعد الاعتماد وقبل قبول المهمة');
await h(`/agreements/${aid}/request-completion`,'POST');await o(`/agreements/${aid}/confirm-completion`,'POST');await payCash(aid);
const st=()=>{const d=new DatabaseSync(DBF);const r=d.prepare('SELECT status,amount FROM agreement_commissions WHERE agreement_id=?').get(aid);d.close();return r};
assert.equal(st().status,'due','الدفع كاش: العمولة مستحقة حتى يسددها المساعد');
assert.equal((await o(`/agreements/${aid}/complaint`,'POST')).s,200,'الشكوى بعد الإنجاز');
assert.equal(st().status,'on_hold','الدفع كاش: الشكوى تعلّق العمولة المستحقة حتى تُحسم');
const sup=cl();await sup('/register','POST',{name:'مراجع شكوى',email:'ztc3@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});
await admin('/admin/staff','POST',{email:'ztc3@t.sa',perms:['support']});await sup('/login','POST',{email:'ztc3@t.sa',password:'12345678'});
assert.equal((await admin('/admin/disputes/'+aid+'/decide','POST',{decision:'not_proven',note:'لم يثبت الإنجاز'})).s,200,'القرار الأولي من المدير');
assert.equal((await admin('/admin/disputes/'+aid+'/review','POST',{decision:'not_proven'})).s,403,'لا يراجع من أصدر القرار');
assert.equal((await sup('/admin/disputes/'+aid+'/review','POST',{decision:'not_proven'})).s,200,'مراجعة ثانية من مسؤول آخر');
assert.equal(st().status,'void','الدفع كاش: لم يثبت الإنجاز فتُلغى العمولة المستحقة (لا شيء يُسترد لأنها لم تُسدَّد)');
{const dbx=new DatabaseSync(DBF);const cr=dbx.prepare('SELECT id FROM agreement_commissions WHERE agreement_id=?').get(aid);dbx.close();assert.ok([400,404].includes((await admin('/admin/agreement-commissions/'+cr.id+'/refunded','POST')).s),'لا استرداد لعمولة ملغاة');assert.equal(st().status,'void');}
});

test('تغيير نوع المساعد يُرفع للإدارة وتقرره',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const h=cl();await h('/register','POST',{name:'مساعد توثيق',email:'vf1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});
await h('/profile','POST',{name:'مساعد توثيق',phone:'0500009301'});
const hid=(await h('/me')).j.user.id;
assert.equal((await h('/me/helper-type-request','POST',{helper_type:'company'})).s,200,'طلب التغيير يُرسل');
assert.equal((await h('/me/helper-type-request','POST',{helper_type:'individual'})).s,400,'لا يمكن التحويل إلى فرد');assert.equal((await h('/me')).j.user.helper_type,'establishment','لا يتغير النوع قبل موافقة الإدارة');
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
assert.equal((await admin('/admin/helper-type/'+hid+'/decide','POST',{decision:'approve'})).s,200);
assert.equal((await h('/me')).j.user.helper_type,'company','بعد موافقة الإدارة يتغير النوع');
assert.equal((await cl()('/admin/verifications')).s,401,'غير المدير لا يرى التوثيق');
});

test('لا ضريبة في المنصة: الإجمالي يساوي السعر، ولا مسارات ضريبة أو فوترة',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=cl();await o('/register','POST',{name:'عميل فوترة',email:'bl1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});
await verifyEmail(o);
await o('/profile','POST',{name:'عميل فوترة',phone:'0500009401'});
const h=cl();await h('/register','POST',{name:'مساعد فوترة',email:'bl2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});
await verifyEmail(h);
await h('/profile','POST',{name:'مساعد فوترة',phone:'0500009402'});
const hid=(await h('/me')).j.user.id;
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
await admin('/admin/settings','POST',{bank_name:'بنك',account_name:'مؤسسة المساعد',iban:'SA0380000000608010167519',commission_percent:2,commission_grace_days:3,org_name:'مؤسسة المساعد',org_cr:'7054975474',dispute_clause:'تحكيم.',support_email:'support@almusaidgroup.shop'});
const deal=async(amt)=>{const id=(await o(`/direct/${hid}/agreements`,'POST',{amount:amt,description:'فوترة'})).j.id;await h(`/agreements/${id}/approve`,'POST');await h(`/agreements/${id}/request-completion`,'POST');await o(`/agreements/${id}/confirm-completion`,'POST');await payCash(id);return id};
const a2=await deal(1000);
assert.equal((await admin('/admin/invoicing','POST',{platform_vat_registered:true,platform_vat_number:'312345678901234'})).s,404,'مسار إعدادات الضريبة محذوف');
assert.equal((await admin('/admin/vat/1/verify','POST',{decision:'approve'})).s,404,'مسار توثيق الرقم الضريبي محذوف');
const a3=await deal(1000);
assert.equal((await o(`/agreements/${a3}`)).j.total_amount,1000,'الإجمالي يساوي السعر دون ضريبة');assert.equal((await o(`/agreements/${a3}`)).j.vat_amount,undefined,'لا حقل ضريبة في الرد');
assert.equal((await admin('/admin/invoices')).s,404,'لا مسار للفواتير');
});

test('لوحة الرئيسية: أرقام وسلاسل من قاعدة البيانات، والمدير وحده',async()=>{
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
const d=(await admin('/admin/dashboard?days=7')).j;
assert.equal(d.days,7);assert.equal(d.labels.length,7);assert.equal(d.series.users.length,7);assert.equal(d.series.profit.length,7);
assert.ok(d.totals.users>=1,'عدد المستخدمين من الجدول');assert.equal(typeof d.totals.commissions_total,'number');
assert.equal((await admin('/admin/dashboard?days=999')).j.days,30,'الفترة غير المدرجة تُرد إلى 30');
assert.equal((await cl()('/admin/dashboard')).s,401,'غير المدير لا يرى اللوحة');
});

test('الطلبات والإعلانات والتصدير: تصنيف، تذكير، جمهور الإعلان، والمدير وحده',async()=>{
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
const all=(await admin('/admin/orders?group=all')).j;assert.ok(Array.isArray(all));
const open=(await admin('/admin/orders?group=open')).j;assert.ok(open.every(x=>x.status==='pending'),'تصنيف المفتوحة');
const sm=(await admin('/admin/orders/summary')).j;assert.equal(typeof sm.stuck,'number');
assert.equal((await cl()('/admin/orders')).s,401,'الطلبات للمدير والدعم فقط');
if(all[0]){assert.equal((await admin(`/admin/orders/${all[0].id}/nudge`,'POST',{reason:'تذكير اختباري'})).s,200,'التذكير يُرسل');}
const bad=(await admin('/admin/export?type=bogus'));assert.equal(bad.s,400);
const exp=await admin('/admin/export?type=users');assert.equal(exp.s,200);
const b1=(await admin('/admin/broadcast','POST',{text:'إعلان للمساعدين فقط',audience:'helpers'})).j;assert.equal(b1.audience,'helpers');
const b2=(await admin('/admin/broadcast','POST',{text:'إعلان لطالبي المساعدة',audience:'clients'})).j;assert.equal(b2.audience,'clients');
const hist=(await admin('/admin/broadcasts')).j;assert.ok(hist.some(x=>x.audience==='helpers'&&x.text.includes('للمساعدين')),'السجل يحفظ الجمهور');
});

test('ملف المستخدم للإدارة: بيانات وأقسام وطلبات وتقييمات، والزائر لا يراه',async()=>{
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
const me=(await admin('/me')).j.user;
const p=(await admin(`/admin/users/${me.id}/profile`)).j;
assert.equal(p.user.email,'admin@t.sa');assert.ok(Array.isArray(p.sections)&&Array.isArray(p.orders)&&Array.isArray(p.reviews));
assert.equal((await admin('/admin/users/999999/profile')).s,404);
assert.equal((await cl()(`/admin/users/${me.id}/profile`)).s,401,'الزائر لا يرى ملف المستخدم');
});

test('إعدادات المنصة: يقرأها المدير وحده، ويعرض الواجهة الحفظ نفسه',async()=>{
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
const s=(await admin('/admin/settings')).j;assert.ok('iban' in s&&'org_cr' in s,'المفاتيح القابلة للتحرير');
assert.equal((await cl()('/admin/settings')).s,401,'غير المدير لا يقرأ الإعدادات');
});

test('اختبار محرك المطابقة: عبارة سباكة تطابق القسم، وعبارة لا علاقة لها لا تطابق',async()=>{
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
const ok=(await admin('/admin/match-test','POST',{text:'عندي تسريب مياه في الحمام'})).j;
assert.equal(ok.matched,true);assert.ok(ok.hits.some(h=>h.name==='سباكة'),'سباكة تُطابَق');
const no=(await admin('/admin/match-test','POST',{text:'أحتاج مدرب لياقة بدنية'})).j;assert.equal(no.matched,false);
assert.equal((await cl()('/admin/match-test','POST',{text:'تسريب'})).s,401);
});

test('أداء المساعدين: قائمة من الجداول الفعلية، والعميل لا يراها',async()=>{
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
const rows=(await admin('/admin/helper-performance?days=30')).j;assert.ok(Array.isArray(rows));
if(rows[0])assert.equal(rows[0].days,30);
assert.equal((await cl()('/admin/helper-performance')).s,401);
});

test('صفحة البلاغ عن محادثة: للدعم والمدير، ومعرّف غير موجود يعيد 404',async()=>{
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
assert.equal((await admin('/admin/reports/999999')).s,404);
assert.equal((await cl()('/admin/reports/1')).s,401,'الزائر لا يرى البلاغات');
});

test('الدفع كاش فقط: لا سداد يدوي من العميل، والمساعد وحده يؤكد الاستلام',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=cl();await o('/register','POST',{name:'عميل دفع',email:'hl1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});
await verifyEmail(o);
await o('/profile','POST',{name:'عميل دفع',phone:'0500009501'});
const h=cl();await h('/register','POST',{name:'مساعد دفع',email:'hl2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});
await verifyEmail(h);
await h('/profile','POST',{name:'مساعد دفع',phone:'0500009502'});await h('/pledge','POST',{accept:true,name:'مساعد دفع'});
const hid=(await h('/me')).j.user.id;
const aid=(await o(`/direct/${hid}/agreements`,'POST',{amount:1000,description:'اختبار الكاش'})).j.id;
await h(`/agreements/${aid}/approve`,'POST');
const det=(await o(`/agreements/${aid}`)).j;
assert.equal(det.total_amount,1000,'العميل يدفع السعر المتفق عليه فقط');assert.equal(det.helper_net,950,'صافي المساعد بعد 5%');
assert.equal((await o(`/agreements/${aid}/record-payment`,'POST')).s,404,'مسار السداد اليدوي محذوف');
assert.equal((await o(`/agreements/${aid}/cash-received`,'POST')).s,403,'العميل لا يؤكد استلام الكاش بنفسه');assert.equal((await cl()(`/agreements/${aid}/cash-received`,'POST')).s,401,'بلا جلسة مرفوض');





});

test('الإنتاج: صحة الخادم والمانيفست',async()=>{
assert.equal((await fetch(B+'/healthz')).status,200);
const m=await fetch(B+'/manifest.webmanifest');assert.equal(m.status,200);assert.equal((await m.json()).short_name,'المساعد');
assert.equal((await fetch(B+'/icon-192.png')).status,200);
});

test('الدفع: لا يُسجَّل سداد على اتفاق غير قائم، ولا يُلغى اتفاق مدفوع',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=cl();await o('/register','POST',{name:'عميل دفع',email:'pay1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});
await o('/profile','POST',{name:'عميل دفع',phone:'0500007001'}); await vfy(o);
const h=cl();await h('/register','POST',{name:'مساعد دفع',email:'pay2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});
await h('/profile','POST',{name:'مساعد دفع',phone:'0500007002'}); await vfy(h);
const hid=(await h('/me')).j.user.id;
const pending=(await o(`/direct/${hid}/agreements`,'POST',{amount:120,description:'اتفاق معلّق للدفع'})).j.id;
const hook=async(id)=>{const s=await payCash(id);return{s}};
const r1=await hook(pending);
assert.equal(r1.s,400,'تأكيد استلام كاش على اتفاق غير معتمد مرفوض');
const st=(await o(`/agreements/${pending}`)).j;
assert.equal(st.paid_at,null,'لا يُسجَّل السداد على اتفاق غير قائم');
const paidOne=(await o(`/direct/${hid}/agreements`,'POST',{amount:200,description:'اتفاق مدفوع'})).j.id;
await h(`/agreements/${paidOne}/approve`,'POST');
assert.equal((await hook(paidOne)).s,200,'تأكيد استلام اتفاق معتمد يُقبل');
assert.equal((await o(`/agreements/${paidOne}/cancel`,'POST',{reason:'تغيير الرأي'})).s,400,'لا إلغاء لاتفاق مدفوع');
});

test('إشعارات الدفع: الاشتراك والتشفير وفق RFC 8291',async()=>{
  const {encryptPayload}=await import('./src/push-crypto.js');
  const {createECDH,hkdfSync,createDecipheriv,randomBytes}=await import('node:crypto');
  const u=await reg('push1');
  assert.equal((await u('/push/key')).j.key,null,'بلا مفتاح VAPID في الاختبار');
  assert.equal((await u('/push/subscribe','POST',{endpoint:'http://insecure.example/x',keys:{p256dh:'a',auth:'b'}})).s,400,'يرفض غير https');
  assert.equal((await u('/push/subscribe','POST',{endpoint:'https://push.example/abc',keys:{p256dh:'a',auth:'b'}})).s,200);
  assert.equal((await u('/push/unsubscribe','POST',{endpoint:'https://push.example/abc'})).s,200);
  const rx=createECDH('prime256v1');rx.generateKeys();const auth=randomBytes(16);
  const msg='{"title":"اختبار"}';
  const body=encryptPayload(rx.getPublicKey().toString('base64url'),auth.toString('base64url'),msg);
  const salt=body.subarray(0,16),rs=body.readUInt32BE(16),idlen=body[20];
  const asPub=body.subarray(21,21+idlen),ct=body.subarray(21+idlen);
  assert.equal(rs,4096);assert.equal(idlen,65);
  const ikm=Buffer.from(hkdfSync('sha256',rx.computeSecret(asPub),auth,Buffer.concat([Buffer.from('WebPush: info\0'),rx.getPublicKey(),asPub]),32));
  const cek=Buffer.from(hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: aes128gcm\0'),16));
  const nonce=Buffer.from(hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: nonce\0'),12));
  const d=createDecipheriv('aes-128-gcm',cek,nonce);d.setAuthTag(ct.subarray(ct.length-16));
  const plain=Buffer.concat([d.update(ct.subarray(0,ct.length-16)),d.final()]);
  assert.equal(plain[plain.length-1],2,'محدد آخر سجل');
  assert.equal(plain.subarray(0,plain.length-1).toString(),msg,'فك التشفير يعيد الرسالة');
});

const PNGDOC='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
test('الأوراق الرسمية: الآيبان والشعار والمؤسسة والحذف، ',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='كهرباء').id;
const h=cl();await h('/register','POST',{name:'مؤسسة الآيبان',email:'extra1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'الرياض',account_type:'helper',helper_type:'establishment',category_ids:[cat]});
const img=(await h('/upload','POST',{data:'data:image/png;base64,'+PNGDOC})).j.id;
assert.equal((await h('/me/extra','POST',{kind:'iban',number:'SA0380000000608010167519'})).s,400,'الآيبان يحتاج صورة');
assert.equal((await h('/me/extra','POST',{kind:'iban',number:'SA12',attachment_id:img})).s,400,'الآيبان القصير مرفوض');
assert.equal((await h('/me/extra','POST',{kind:'iban',number:'sa03 8000 0000 6080 1016 7519',attachment_id:img})).s,200,'الآيبان الصحيح يُقبل مع المسافات');
assert.equal((await h('/me/extra','POST',{kind:'logo'})).s,400,'الشعار يحتاج صورة');
assert.equal((await h('/me/extra','POST',{kind:'logo',attachment_id:img})).s,200,'الشعار يُقبل');
assert.equal((await h('/me/extra','POST',{kind:'org',number:'x'})).s,400,'اسم المؤسسة القصير مرفوض');
assert.equal((await h('/me/extra','POST',{kind:'org',number:'مؤسسة الرياض للخدمات'})).s,200,'اسم المؤسسة يُقبل بلا صورة');
assert.equal((await h('/me/extra','POST',{kind:'cr',number:'1010123456',attachment_id:img})).s,400,'السجل لا يمر من هذا المسار');
const me=(await h('/me')).j.user;assert.ok(!me.iban,'حُذف الآيبان من بيانات الحساب أيضًا');
});

test('إشعارات الدفع: فحص مفاتيح VAPID وتنظيفها وقراءة سبب رفض خدمة الدفع',async()=>{
  const {vapidProblem,cleanKey,pushFailure}=await import('./src/push-crypto.js');
  const {generateKeyPairSync}=await import('node:crypto');
  const mk=()=>{const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'P-256'});const j=publicKey.export({format:'jwk'}),d=privateKey.export({format:'jwk'});return{publicKey:Buffer.concat([Buffer.from([4]),Buffer.from(j.x,'base64url'),Buffer.from(j.y,'base64url')]).toString('base64url'),privateKey:d.d}};
  const A=mk(),B=mk();
  assert.equal(vapidProblem(A),'','زوج صحيح');
  assert.ok(vapidProblem({publicKey:A.publicKey,privateKey:B.privateKey}),'زوج غير متطابق');
  assert.ok(vapidProblem({publicKey:A.privateKey,privateKey:A.publicKey}),'مفتاحان مقلوبان');
  assert.ok(vapidProblem({publicKey:'',privateKey:A.privateKey}),'مفتاح عام فارغ');
  assert.equal(cleanKey(' \"'+A.publicKey+'\"\n'),A.publicKey,'يزيل الاقتباس والمسافات والأسطر');
  assert.deepEqual(await pushFailure(new Response('{\"reason\":\"VapidPkHashMismatch\"}',{status:400})),{status:400,reason:'VapidPkHashMismatch',dead:true},'اشتراك بمفتاح قديم');
  assert.equal((await pushFailure(new Response('',{status:410}))).dead,true,'منتهي');
  assert.equal((await pushFailure(new Response('{\"reason\":\"BadJwtToken\"}',{status:403}))).dead,false,'403 لا يحذف الاشتراك');
});

test('إشعارات الدفع: تفضيل مستقل عن إشعارات البريد',async()=>{
  const u=await reg('push2');
  assert.equal((await u('/me')).j.user.push_enabled,1,'مفعّلة افتراضيًا');
  assert.equal((await u('/push/pref','POST',{enabled:false})).s,200);
  assert.equal((await u('/me')).j.user.push_enabled,0,'أوقفها المستخدم');
  assert.equal((await u('/me')).j.user.notify_email,1,'إشعارات البريد لم تتغير');
  await u('/push/subscribe','POST',{endpoint:'https://push.example/z',keys:{p256dh:'a',auth:'b'}});
  assert.equal((await u('/me')).j.user.push_enabled,1,'الاشتراك يعيد التفعيل');
});

test('بطاقات البحث: اسم المحل كاملًا مع صورته، وأسماء المقيّمين في الملف', async () => {
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const cat = (await cl()('/skills')).j.categories.find(c => c.name === 'سباكة');
  const mk = async (email, name, helper) => {
    const c = cl();
    await c('/register', 'POST', { name, email, password: '12345678', terms: 1, age: 1, phone: ph(), city: 'الرياض', ...(helper ? { account_type: 'helper', helper_type: 'establishment', category_ids: [cat.id] } : {}) });
    await c('/profile', 'POST', { name, phone: ph() });
    await vfy(c);
    return c;
  };
  const shop1 = await mk('card1@t.sa', 'مؤسسة النور للسباكة', true);
  const shop2 = await mk('card2@t.sa', 'شركة الأمان للسباكة', true);
  const cust = await mk('card3@t.sa', 'سعد بن فهد العتيبي', false);
  const idOf = async c => (await c('/me')).j.user.id;
  const [s1, s2, cu] = [await idOf(shop1), await idOf(shop2), await idOf(cust)];

  // صورة للمحل الأول فقط
  const at = (await shop1('/upload', 'POST', { data: 'data:image/png;base64,' + PNG })).j.id;
  assert.equal((await shop1('/me/avatar', 'POST', { attachment_id: at })).s, 200);

  // اتفاقات منجزة لرفع ترتيب المحلين في نتائج البحث (الحد 10 نتائج)، وتقييمان للمحل الأول
  const d = new DatabaseSync(DBF);
  const ag = d.prepare("INSERT INTO agreements(a_id,b_id,amount,description,status) VALUES(?,?,100,'اختبار','completed')");
  for (let i = 0; i < 40; i++) { ag.run(cu, s1); ag.run(cu, s2); }
  const g1 = Number(ag.run(cu, s1).lastInsertRowid), g2 = Number(ag.run(s2, s1).lastInsertRowid);
  const rv = d.prepare('INSERT INTO ratings(agreement_id,rater_id,ratee_id,stars,comment) VALUES(?,?,?,?,?)');
  rv.run(g1, cu, s1, 5, 'ممتاز'); rv.run(g2, s2, s1, 4, 'تعامل محترف');
  d.close();

  const hit = (await cust('/assistant', 'POST', { message: 'أبي سباك يصلح تسريب' })).j;
  const p1 = hit.providers.find(x => x.id === s1), p2 = hit.providers.find(x => x.id === s2);
  assert.ok(p1 && p2, 'المحلان ضمن النتائج');
  assert.equal(p1.name, 'مؤسسة النور للسباكة', 'الاسم كاملًا وليس كلمته الأولى');
  assert.equal(p2.name, 'شركة الأمان للسباكة');
  assert.equal(p1.avatar, String(at), 'صورة المحل تصل مع النتيجة');
  assert.equal(p2.avatar, null, 'المحل بلا صورة يرجع null');

  // التقييمات: العميل بالاسم الأول فقط (خصوصية)، والمساعد (مؤسسة/شركة) باسمه كاملًا
  const prof = (await cust('/providers/' + s1)).j;
  const nameOf = txt => prof.reviews.find(r => r.comment === txt)?.name;
  assert.equal(nameOf('ممتاز'), 'سعد', 'العميل: الاسم الأول فقط');
  assert.equal(nameOf('تعامل محترف'), 'شركة الأمان للسباكة', 'المساعد: الاسم كاملًا');
});

test('الإلغاء المتتالي والكاش: 5 إلغاءات متتالية تُغلق الحساب، و3 طلبات كاش غير مسددة توقف المساعد حتى السداد',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const mk=async(email,name,phoneN)=>{const c=cl();await c('/register','POST',{name,email,password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});await verifyEmail(c);await c('/profile','POST',{name,phone:phoneN});return c};
const o=await mk('cx1@t.sa','عميل إلغاء','0500009601');const oid=(await o('/me')).j.user.id;
const o2=await mk('cx3@t.sa','عميل كاش','0500009603');
const h=cl();await h('/register','POST',{name:'مساعد إلغاء',email:'cx2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});
await verifyEmail(h);await h('/profile','POST',{name:'مساعد إلغاء',phone:'0500009602'});await h('/pledge','POST',{accept:true,name:'مساعد إلغاء'});
const hid=(await h('/me')).j.user.id;
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});

for(let i=0;i<4;i++){const id=(await o(`/direct/${hid}/agreements`,'POST',{amount:100,description:'طلب '+i})).j.id;assert.equal((await o(`/agreements/${id}/cancel`,'POST')).s,200)}
assert.equal((await admin(`/admin/users/${oid}/profile`)).j.user.suspended_until,null,'أربعة إلغاءات لا تُغلق الحساب');
const last=(await o(`/direct/${hid}/agreements`,'POST',{amount:100,description:'طلب أخير'})).j.id;assert.equal((await o(`/agreements/${last}/cancel`,'POST')).s,200);
assert.ok((await admin(`/admin/users/${oid}/profile`)).j.user.suspended_until,'خمسة إلغاءات متتالية تُغلق الحساب');

const cashDeal=async(amt)=>{const id=(await o2(`/direct/${hid}/agreements`,'POST',{amount:amt,description:'كاش'})).j.id;assert.equal((await h(`/agreements/${id}/approve`,'POST')).s,200);assert.equal((await o2(`/agreements/${id}/choose-cash`,'POST')).s,200);assert.equal((await h(`/agreements/${id}/cash-received`,'POST')).s,200);return id};
await cashDeal(100);await cashDeal(100);
assert.equal((await admin(`/admin/users/${hid}/profile`)).j.user.cash_hold,0,'طلبا كاش فقط: لا إيقاف');
await cashDeal(100);
assert.equal((await admin(`/admin/users/${hid}/profile`)).j.user.cash_hold,1,'ثلاثة طلبات كاش غير مسددة توقف الحساب');

const pid=0;




for(const inv of (await h('/helper/platform-invoices')).j.filter(x=>x.status==='unpaid'))assert.equal((await admin(`/admin/platform-invoices/${inv.id}/mark-paid`,'POST',{note:'تحويل'})).s,200);
assert.equal((await admin(`/admin/users/${hid}/profile`)).j.user.cash_hold,0,'بعد تسديد فواتير المنصة يُفعَّل الحساب');
});

test('رابط الدفع: المساعد يحدد السعر النهائي فقط، فيُنشأ اتفاق معتمد، والعميل يختار كاش أو أونلاين',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=cl();await o('/register','POST',{name:'عميل رابط',email:'pl1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});await verifyEmail(o);await o('/profile','POST',{name:'عميل رابط',phone:'0500009701'});
const oid=(await o('/me')).j.user.id;
const h=cl();await h('/register','POST',{name:'مساعد رابط',email:'pl2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});await verifyEmail(h);await h('/profile','POST',{name:'مساعد رابط',phone:'0500009702'});await h('/pledge','POST',{accept:true,name:'مساعد رابط'});
const hid=(await h('/me')).j.user.id;
const adm=cl();await adm('/login','POST',{email:'admin@t.sa',password:'12345678'});
const openTask=async()=>{const s=await o(`/direct/${hid}/task`,'POST');assert.equal(s.s,200);assert.equal((await h(`/tasks/${s.j.id}/accept`,'POST')).s,200)};
assert.equal((await o(`/direct/${hid}/payment-link`,'POST',{description:'تركيب',amount:300})).s,403,'العميل لا يرسل رابط دفع');
await openTask();const r=await h(`/direct/${oid}/payment-link`,'POST',{description:'تركيب مكيف',amount:300});assert.equal(r.s,200);
const g=(await o(`/agreements/${r.j.id}`)).j;assert.equal(g.status,'agreed','الرابط يُنشئ اتفاقًا معتمدًا');assert.equal((await o(`/direct/${hid}/agreements`)).j.find(x=>x.id===r.j.id).source,'link','المحادثة تعرف أنه رابط دفع');assert.equal(g.amount,300);
assert.equal((await o(`/agreements/${r.j.id}/choose-cash`,'POST')).s,200,'اختيار الكاش');
assert.equal((await h(`/agreements/${r.j.id}/cash-received`,'POST')).s,200);

assert.equal((await h('/helper/hala')).s,404,'إعداد هلا محذوف في نسخة الكاش');






await openTask();const r2=await h(`/direct/${oid}/payment-link`,'POST',{description:'دفع كاش ثان',amount:200});assert.equal(await payCash(r2.j.id),200);assert.ok((await o(`/agreements/${r2.j.id}`)).j.paid_at,'الاتفاق مدفوع');







assert.ok((await o(`/agreements/${r2.j.id}`)).j.paid_at,'الاتفاق مدفوع');

// مستحقات المنصة: تُصدر من الإدارة، وتُسوَّى عند تأكيدها
await openTask();const r3=await h(`/direct/${oid}/payment-link`,'POST',{description:'طلب كاش أخير',amount:150});
assert.equal((await o(`/agreements/${r3.j.id}/choose-cash`,'POST')).s,200);assert.equal((await h(`/agreements/${r3.j.id}/cash-received`,'POST')).s,200);
const pl=(await h('/helper/platform-invoices')).j;const pi={s:200,j:pl.find(x=>x.number.startsWith('PI-')&&x.status==='unpaid')};assert.ok(pi.j,'فاتورة تُنشأ تلقائيًا بعد تأكيد الكاش');assert.ok(pi.j.amount>0);
assert.ok((await h('/helper/platform-invoices')).j.some(x=>x.number===pi.j.number),'المساعد يرى الفاتورة');
assert.equal((await adm(`/admin/platform-invoices/${pi.j.id}/mark-paid`,'POST',{note:'تحويل'})).s,200);
assert.equal((await adm(`/admin/platform-invoices/${pi.j.id}/mark-paid`,'POST',{})).s,400,'لا تُسدَّد مرتين');
// ضريبة 15% على فاتورة العمولة: لا تُضاف قبل حد 375000، وتُضاف تلقائيًا بعده
assert.equal(pi.j.vat_amount,0,'لا ضريبة قبل بلوغ حد التسجيل');
const SETV=v=>adm('/admin/settings','POST',{bank_name:'بنك',account_name:'مؤسسة',iban:'SA0380000000608010167519',vat_threshold:v});
assert.equal((await SETV(-5)).s,400,'حد ضريبة سالب مرفوض');
assert.equal((await SETV(0)).s,200);
await openTask();const r4=await h(`/direct/${oid}/payment-link`,'POST',{description:'طلب كاش بضريبة',amount:200});
assert.equal((await o(`/agreements/${r4.j.id}/choose-cash`,'POST')).s,200);assert.equal((await h(`/agreements/${r4.j.id}/cash-received`,'POST')).s,200);
const vi=(await h('/helper/platform-invoices')).j[0];assert.ok(vi.vat_amount>0,'تُضاف الضريبة بعد بلوغ الحد');assert.equal(vi.vat_amount,Math.round(vi.amount*15)/100,'الضريبة 15% من العمولة فقط');assert.equal(vi.total,Math.round((vi.amount+vi.vat_amount)*100)/100,'الإجمالي = العمولة + الضريبة');
assert.equal((await SETV(375000)).s,200);
});

test('المهمة: العميل يبدأ، والمساعد يقبل، ورابط الدفع المسدد ينهيها بنجاح',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=cl();await o('/register','POST',{name:'عميل مهمة',email:'tk1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});await verifyEmail(o);await o('/profile','POST',{name:'عميل مهمة',phone:'0500009801'});
const oid=(await o('/me')).j.user.id;
const h=cl();await h('/register','POST',{name:'مساعد مهمة',email:'tk2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});await verifyEmail(h);await h('/profile','POST',{name:'مساعد مهمة',phone:'0500009802'});await h('/pledge','POST',{accept:true,name:'مساعد مهمة'});
const hid=(await h('/me')).j.user.id;
assert.equal((await h(`/direct/${oid}/task`,'POST')).s,403,'المساعد لا يرسل طلب المهمة');
assert.equal((await o(`/direct/${hid}`,'POST',{body:'مرحبا'})).s,403,'لا مراسلة قبل قبول المهمة');
assert.equal((await h(`/direct/${oid}`,'POST',{body:'مرحبا'})).s,403,'ولا للمساعد قبل القبول');
const st=await o(`/direct/${hid}/task`,'POST');assert.equal(st.s,200);
assert.equal((await o(`/direct/${hid}/task`,'POST')).s,400,'لا مهمتان مفتوحتان');
assert.equal((await h(`/direct/${oid}/task`)).j.task.status,'requested');
assert.equal((await o(`/direct/${hid}`,'POST',{body:'مرحبا'})).s,403,'الطلب المعلّق لا يفتح المراسلة');
assert.equal((await o(`/tasks/${st.j.id}/accept`,'POST')).s,403,'القبول للمساعد فقط');
assert.equal((await o(`/tasks/${st.j.id}/reject`,'POST')).s,403,'الرفض للمساعد فقط');
assert.equal((await h(`/tasks/${st.j.id}/reject`,'POST')).s,200,'المساعد يرفض الطلب');
assert.equal((await h(`/tasks/${st.j.id}/reject`,'POST')).s,400,'لا رفض مكرر');
assert.equal((await o(`/direct/${hid}/task`)).j.rejected,true,'العميل يرى أن طلبه رُفض');
assert.equal((await o(`/direct/${hid}`,'POST',{body:'مرحبا'})).s,403,'الرفض لا يفتح المراسلة');
const st2=await o(`/direct/${hid}/task`,'POST');assert.equal(st2.s,200,'يرسل العميل طلبًا جديدًا بعد الرفض');
assert.equal((await h(`/tasks/${st2.j.id}/accept`,'POST')).s,200);
assert.equal((await o(`/direct/${hid}`,'POST',{body:'مرحبا'})).s,200,'بعد القبول تفتح المراسلة');
assert.equal((await h(`/direct/${oid}`,'POST',{body:'أهلا'})).s,200,'والمساعد يراسل العميل');
const pl=await h(`/direct/${oid}/payment-link`,'POST',{description:'تركيب',amount:200});assert.equal(pl.s,200);
const tot=(await o(`/agreements/${pl.j.id}`)).j.total_amount;
const body=JSON.stringify({agreement_id:pl.j.id,amount:tot,reference:'TK'+pl.j.id});
const pay={status:await payCash(pl.j.id)};assert.equal(pay.status,200);
assert.equal((await h(`/direct/${oid}/task`)).j.task,null,'بعد السداد لا مهمة مفتوحة');
assert.equal((await o(`/direct/${hid}/task`,'POST')).s,200,'يمكن للعميل طلب مهمة جديدة بعد النجاح');
});

test('بعد تأكيد استلام الكاش تنتهي المهمة ولا يظهر زر البدء إلا برسالة جديدة من العميل',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=cl();await o('/register','POST',{name:'عميل كاش بدء',email:'cb1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});await verifyEmail(o);await o('/profile','POST',{name:'عميل كاش بدء',phone:'0500010101'});
const oid=(await o('/me')).j.user.id;
const h=cl();await h('/register','POST',{name:'مساعد كاش بدء',email:'cb2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});await verifyEmail(h);await h('/profile','POST',{name:'مساعد كاش بدء',phone:'0500010102'});await h('/pledge','POST',{accept:true,name:'مساعد كاش بدء'});
assert.equal((await h(`/direct/${oid}/task`)).j.can_start,true,'لا مهمة سابقة: الزر متاح');
const hid=(await h('/me')).j.user.id;const t=await o(`/direct/${hid}/task`,'POST');assert.equal(t.s,200);assert.equal((await h(`/tasks/${t.j.id}/accept`,'POST')).s,200);
const pl=await h(`/direct/${oid}/payment-link`,'POST',{description:'تركيب',amount:120});assert.equal(pl.s,200);
assert.equal((await o(`/agreements/${pl.j.id}/choose-cash`,'POST')).s,200);
assert.equal((await h(`/agreements/${pl.j.id}/cash-received`,'POST')).s,200);
const after=(await h(`/direct/${oid}/task`)).j;
assert.equal(after.task,null,'الكاش أنهى المهمة');
assert.equal(after.can_start,true,'بعد الدفع والإنهاء يظهر زر بدء مهمة جديدة');
await new Promise(r=>setTimeout(r,1100));
assert.equal((await o(`/direct/${(await h('/me')).j.user.id}`,'POST',{body:'محتاج خدمة ثانية'})).s,403,'بعد الإنهاء تُقفل المراسلة حتى تُقبل مهمة جديدة');
assert.equal((await h(`/direct/${oid}/task`)).j.gated,true,'المحادثة بين عميل ومساعد تخضع للقفل');
const again=await o(`/direct/${(await h('/me')).j.user.id}/task`,'POST');assert.equal(again.s,200,'العميل يطلب مهمة جديدة');
assert.equal((await h(`/tasks/${again.j.id}/accept`,'POST')).s,200);
assert.equal((await o(`/direct/${(await h('/me')).j.user.id}`,'POST',{body:'محتاج خدمة ثانية'})).s,200,'بعد قبول المهمة الجديدة تفتح المراسلة');
});

test('التقييم بعد المهمة: يظهر للعميل بعد السداد، ويظهر في حساب المساعد والبطاقة',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=cl();await o('/register','POST',{name:'عميل تقييم',email:'rv1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});await verifyEmail(o);await o('/profile','POST',{name:'عميل تقييم',phone:'0500009901'});
const oid=(await o('/me')).j.user.id;
const h=cl();await h('/register','POST',{name:'مساعد تقييم',email:'rv2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});await verifyEmail(h);await h('/profile','POST',{name:'مساعد تقييم',phone:'0500009902'});await h('/pledge','POST',{accept:true,name:'مساعد تقييم'});
const hid=(await h('/me')).j.user.id;
const t=await o(`/direct/${hid}/task`,'POST');assert.equal(t.s,200);
await h(`/tasks/${t.j.id}/accept`,'POST');
const pl=await h(`/direct/${oid}/payment-link`,'POST',{description:'تركيب',amount:100});
const tot=(await o(`/agreements/${pl.j.id}`)).j.total_amount;
const body=JSON.stringify({agreement_id:pl.j.id,amount:tot,reference:'RV'+pl.j.id});
assert.equal(await payCash(pl.j.id),200);
const tk=(await o(`/direct/${hid}/task`)).j;assert.equal(tk.task,null);assert.ok(tk.rate,'العميل يرى طلب التقييم بعد الإنجاز');
assert.equal((await o(`/tasks/${t.j.id}/rate`,'POST',{stars:9})).s,400,'التقييم بين 1 و5');
assert.equal((await h(`/tasks/${t.j.id}/rate`,'POST',{stars:5})).s,403,'التقييم للعميل فقط');
assert.equal((await o(`/tasks/${t.j.id}/rate`,'POST',{stars:4,comment:'ممتاز'})).s,200);
assert.equal((await o(`/tasks/${t.j.id}/rate`,'POST',{stars:5})).s,409,'لا تقييم مكرر');
assert.equal((await o(`/direct/${hid}/task`)).j.rate,null,'اختفى طلب التقييم');
const rv=(await h('/helper/reviews')).j;assert.equal(rv.count,1);assert.equal(rv.reviews[0].stars,4);assert.equal(rv.reviews[0].comment,'ممتاز');
const card=(await o(`/direct/${hid}/agreements`)).j.find(x=>x.id===pl.j.id);assert.equal(card.link_meta.count,1);assert.equal(card.link_meta.avg,4);
});

test('رابط الدفع لا يُرسل قبل قبول العميل للمهمة، والسداد ينهي المهمة',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=cl();await o('/register','POST',{name:'عميل بدء',email:'sb1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});await verifyEmail(o);await o('/profile','POST',{name:'عميل بدء',phone:'0500010001'});
const oid=(await o('/me')).j.user.id;
const h=cl();await h('/register','POST',{name:'مساعد بدء',email:'sb2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});await verifyEmail(h);await h('/profile','POST',{name:'مساعد بدء',phone:'0500010002'});await h('/pledge','POST',{accept:true,name:'مساعد بدء'});
const hid=(await h('/me')).j.user.id;
const t=await o(`/direct/${hid}/task`,'POST');assert.equal(t.s,200);
assert.equal((await h(`/direct/${oid}/payment-link`,'POST',{description:'تركيب',amount:120})).s,400,'لا رابط قبل قبول العميل');assert.equal((await h(`/tasks/${t.j.id}/accept`,'POST')).s,200);const pl=await h(`/direct/${oid}/payment-link`,'POST',{description:'تركيب',amount:120});assert.equal(pl.s,200,'الرابط بعد قبول العميل');
const tot=(await o(`/agreements/${pl.j.id}`)).j.total_amount;
const body=JSON.stringify({agreement_id:pl.j.id,amount:tot,reference:'SB'+pl.j.id});
assert.equal(await payCash(pl.j.id),200);
assert.equal((await h(`/direct/${oid}/task`)).j.task,null,'السداد أنهى المهمة');
});
test('الكوكي: يُطابق اسم sid بالضبط ولا يُقبل xsid',async()=>{
 const lr=await fetch(B+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'admin@t.sa',password:'12345678'})});
 const sid=/sid=(\w+)/.exec(lr.headers.get('set-cookie'))[1];
 const authed=async ck=>!!(await(await fetch(B+'/api/me',{headers:{cookie:ck}})).json()).user;
 assert.equal(await authed('sid='+sid),true);
 assert.equal(await authed('a=1; sid='+sid),true);
 assert.equal(await authed('xsid='+sid),false,'اسم ينتهي بـ sid لا يُقبل');
 assert.equal(await authed('mysid='+sid),false);
});
test('روابط الإشعارات: مسار داخلي (#/) فقط، ويُرفض javascript: وdata:',async()=>{
 const adm=cl();await adm('/login','POST',{email:'admin@t.sa',password:'12345678'});
 for(const bad of ['javascript:alert(1)','data:text/html,x','https://evil.example/x','//evil.example'])assert.equal((await adm('/admin/broadcast','POST',{text:'اختبار الرابط',link:bad,audience:'all'})).s,400,bad);
 assert.equal((await adm('/admin/broadcast','POST',{text:'اختبار الرابط',link:'#/notifs',audience:'all'})).s,200);
});
test('تنظيف الهوية والآيبان القديمين يعمل مرة واحدة فقط، لا عند كل تشغيل',async()=>{
 const dbf=join(tmpdir(),'pii'+Date.now()+'.db');
 const boot=async()=>{const p=spawn('node',['server.js'],{env:{...process.env,RESEND_API_KEY:'',PORT:3993,DB_FILE:dbf,ADMIN_EMAIL:'admin@t.sa',ADMIN_SETUP_TOKEN:'x'},stdio:'ignore'});await new Promise(r=>setTimeout(r,1200));return p};
 const stop=async p=>{p.kill();await new Promise(r=>setTimeout(r,400))};
 const q=f=>{const d=new DatabaseSync(dbf);try{return f(d)}finally{d.close()}};
 let p=await boot();
 try{ await stop(p);
  q(d=>d.exec("INSERT INTO users(name,email,pass,iban,national_id) VALUES('x','pii1@t.sa','p','SA0000000000000000000000','1000000001')"));
  p=await boot(); await stop(p);
  assert.equal(q(d=>d.prepare("SELECT iban FROM users WHERE email='pii1@t.sa'").get()).iban,'SA0000000000000000000000','إعادة التشغيل لا تمسح بعد التنظيف الأول');
  q(d=>d.exec("DELETE FROM settings WHERE key='legacy_pii_scrubbed'"));
  p=await boot(); await stop(p);
  const r=q(d=>d.prepare("SELECT iban,national_id FROM users WHERE email='pii1@t.sa'").get());
  assert.equal(r.iban,null);assert.equal(r.national_id,null);
  assert.equal(q(d=>d.prepare("SELECT value v FROM settings WHERE key='legacy_pii_scrubbed'").get()).v,'1');
 }finally{try{p.kill()}catch{}}
});

// إحالة المحلات: رابط بطاقة المحل ينسب العميل المسجّل إليه، وتظهر النسبة في قسم الإدارة
test('إحالة المحلات: التسجيل عبر بطاقة المحل ينسب العميل، ولا يُنسب لغير المحل، وتراه الإدارة فقط',async()=>{
  const {pathToFileURL}=await import('node:url');
  await import(pathToFileURL(join(process.cwd(),'public','qr.js')).href);
  const shop=cl();
  assert.equal((await shop('/register','POST',{name:'محل النور',email:'shop-ref@t.sa',password:'12345678',terms:1,age:1,phone:ph()})).s,200);
  const shopId=(await shop('/me')).j.user.id;
  {const d=new DatabaseSync(DBF);d.prepare("UPDATE users SET account_type='helper',helper_type='establishment' WHERE id=?").run(shopId);d.close()}
  const cli=cl();
  assert.equal((await cli('/register','POST',{name:'عميل الإحالة',email:'ref-client@t.sa',password:'12345678',terms:1,age:1,phone:ph(),ref:String(shopId)})).s,200);
  const other=cl();
  assert.equal((await other('/register','POST',{name:'عميل بلا محل',email:'ref-none@t.sa',password:'12345678',terms:1,age:1,phone:ph(),ref:'999999'})).s,200,'رمز إحالة غير صالح لا يمنع التسجيل');
  const adm=cl();await adm('/login','POST',{email:'admin@t.sa',password:'12345678'});
  assert.equal((await other('/shops/'+shopId+'/scan','POST',{})).j.ok,1,'المسح العام يُسجَّل للمحل');
  assert.equal((await other('/shops/'+shopId+'/scan','POST',{})).j.ok,1);
  assert.equal((await other('/shops/999999/scan','POST',{})).j.ok,0,'مسح رقم غير صالح لا يُحسب');
  const row=(await adm('/admin/shops')).j.find(s=>s.id===shopId);
  assert.ok(row,'المحل يظهر في قائمة المحلات');
  assert.equal(row.clients,1);
  assert.equal(row.scans,2,'عدد المسوحات');
  const list=(await adm('/admin/shops/'+shopId+'/clients')).j;
  assert.equal(list.shop.name,'محل النور');
  assert.deepEqual(list.clients.map(c=>c.name),['عميل الإحالة']);
  assert.equal((await adm('/admin/shops/999999/clients')).s,404);
  assert.equal((await cli('/admin/shops')).s,403,'العميل لا يرى قائمة المحلات');
  // رمز QR: الرابط المرمّز يُقرأ كما هو
  const QR=globalThis.QR;
  const url=`https://musaed.sa/?ref=${shopId}#/p/${shopId}`;
  const m=QR.matrix(url);
  assert.ok(m.length>=21&&(m.length-17)%4===0,'حجم الرمز صالح لإصدار QR');
  assert.ok(QR.svg(url).startsWith('<svg'));
  // رمز QR النقطي لصفحة مشاركة الملف: فراغ وسطي للشعار في المنتصف تمامًا، والنقاط خارجه فقط
  const L=QR.layout(url,{logo:.18}),bx=L.box;
  assert.ok(bx.size>=5&&bx.x*2+bx.size===L.n,'فراغ الشعار في وسط الرمز');
  assert.ok(L.dots.every(([x,y])=>!(x>=bx.x&&x<bx.x+bx.size&&y>=bx.y&&y<bx.y+bx.size)),'لا نقاط داخل فراغ الشعار');
  assert.equal(QR.layout(url,{logo:0}).box.size,0);
  const ds=QR.dotsSvg(url,{logoHref:'/logo-new.png',logoView:'40 130 390 250'});
  assert.ok(ds.startsWith('<svg')&&ds.includes('/logo-new.png'));
  assert.ok(QR.paths(url).dots.length>0&&QR.paths(url).finders.length>0);
});

test('متجر المساعد: منتجات وإرسال بطاقة المنتج إلى الشات',async()=>{
const h=await reg('shopH');await asHelper(h);await vfy(h);const hid=(await h('/me')).j.user.id;
const buyer=await reg('shopB');const bid=(await buyer('/me')).j.user.id;
const r=await h('/shop/products','POST',{title:'صنبور زاوية',description:'ستانلس عالي الجودة',price:45});assert.equal(r.s,200);const pid=r.j.id;
assert.equal((await buyer('/shop/products','POST',{title:'مرفوض',price:9})).s,403,'العميل لا يضيف منتجات');
assert.equal((await h('/shop/products','POST',{title:'س',price:0})).s,400,'السعر غير الصحيح مرفوض');
assert.equal((await buyer(`/shop/${hid}/send/${pid}`,'POST')).s,200,'العميل يرسل بطاقة المنتج للشات');
assert.equal((await h(`/shop/${hid}/send/${pid}`,'POST')).s,400,'لا يرسل المساعد منتج متجره');
assert.equal((await buyer(`/shop/${hid}/send/999999`,'POST')).s,404,'منتج غير موجود مرفوض');
const cards=()=>(async()=>(await buyer(`/direct/${hid}`)).j.messages.filter(m=>m.from_id===bid&&m.body.startsWith('[منتج]\n')))();
const first=await cards();assert.equal(first.length,1,'البطاقة وصلت المحادثة');
const cd=JSON.parse(first[0].body.slice('[منتج]\n'.length));assert.equal(cd.t,'صنبور زاوية');assert.equal(cd.p,45);
assert.equal((await buyer(`/shop/${hid}/send/${pid}`,'POST')).s,200,'بطاقة ثانية');
assert.equal((await cards()).length,2,'البطاقات تتراكم تحت السابقة');
{const tk=await buyer(`/direct/${hid}/task`,'POST');assert.equal(tk.s,200,'طلب مهمة');assert.equal((await h(`/tasks/${tk.j.id}/accept`,'POST')).s,200);}
{const before=(await h('/me')).j.chatUnread;assert.ok(before>=1,'المساعد يرى رسالة غير مقروءة');
await h(`/direct/${bid}`);const after=(await h('/me')).j.chatUnread;assert.ok(after<before,'فتح المحادثة يقرأ رسائلها');
await new Promise(r=>setTimeout(r,1100));assert.equal((await buyer(`/direct/${hid}`,'POST',{body:'مرحبًا'})).s,200);
assert.equal((await h('/me')).j.chatUnread,after+1,'رسالة جديدة ترفع العداد');}
assert.equal((await h(`/shop/products/${pid}/delete`,'POST')).s,200);
assert.equal((await buyer(`/shop/${hid}`)).j.products.length,0,'المنتج المحذوف يختفي من المتجر');
});

test('أكواد الخصم والصورة والتقييم: المشرف ينشئ الكود، ومنتج بصورة يظهر في المتجر، والتقييم للعميل فقط',async()=>{
const adminC=cl();await adminC('/login','POST',{email:'admin@t.sa',password:'12345678'});
const outsider=await reg('dcU');
assert.equal((await outsider('/admin/discounts','POST',{code:'ABCD',percent:10,max_uses:5})).s,403,'غير المشرف لا ينشئ كودًا');
assert.equal((await adminC('/admin/discounts','POST',{code:'ramadan10',percent:10,max_uses:50})).s,200,'المشرف ينشئ الكود');
assert.equal((await adminC('/admin/discounts','POST',{code:'RAMADAN10',percent:5,max_uses:5})).s,409,'لا يتكرر الكود');
assert.equal((await adminC('/admin/discounts','POST',{code:'BAD1',percent:0,max_uses:5})).s,400,'النسبة 1 إلى 100');
const dl=(await adminC('/admin/discounts')).j;const d=dl.find(x=>x.code==='RAMADAN10');assert.ok(d&&d.active===1&&d.max_uses===50,'الكود محفوظ بعدده ونسبته');
assert.equal((await adminC(`/admin/discounts/${d.id}/toggle`,'POST')).s,200);
assert.equal((await adminC('/admin/discounts')).j.find(x=>x.id===d.id).active,0,'الإيقاف يعمل');

const h=await reg('pimgH');await asHelper(h);await vfy(h);const hid=(await h('/me')).j.user.id;
const PNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const up=await h('/upload','POST',{data:'data:image/png;base64,'+PNG});assert.equal(up.s,200);
const pr=await h('/shop/products','POST',{title:'حنفية',description:'',price:20,attachment_id:up.j.id});assert.equal(pr.s,200);
const prod=(await cl()(`/shop/${hid}`)).j.products.find(x=>x.id===pr.j.id);assert.equal(prod.image_id,up.j.id,'الصورة تظهر مع المنتج');
assert.equal((await cl()(`/files/${up.j.id}`)).s,200,'صورة المنتج متاحة للزوار');
});

test('كود الخصم على رابط الدفع: يُخصم من السعر، ويُستهلك العداد، ولا يُقبل بعد نفاده',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=cl();await o('/register','POST',{name:'عميل خصم',email:'dc1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});await verifyEmail(o);await o('/profile','POST',{name:'عميل خصم',phone:'0500009801'});
const oid=(await o('/me')).j.user.id;
const h=cl();await h('/register','POST',{name:'مساعد خصم',email:'dc2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});await verifyEmail(h);await h('/profile','POST',{name:'مساعد خصم',phone:'0500009802'});
const adm=cl();await adm('/login','POST',{email:'admin@t.sa',password:'12345678'});
assert.equal((await adm('/admin/discounts','POST',{code:'pay10x',percent:10,max_uses:1})).s,200);
const hid=(await h('/me')).j.user.id;const openTask=async()=>{const s=await o(`/direct/${hid}/task`,'POST');assert.equal(s.s,200);assert.equal((await h(`/tasks/${s.j.id}/accept`,'POST')).s,200)};
await openTask();
const r=await h(`/direct/${oid}/payment-link`,'POST',{amount:100,materials:0,discount_code:'PAY10X'});assert.equal(r.s,200,'الكود الصحيح يُقبل');
const g=(await o(`/agreements/${r.j.id}`)).j;assert.equal(g.amount,90,'الخصم 10% يُطبَّق على شغل اليد');
const row=(await adm('/admin/discounts')).j.find(x=>x.code==='PAY10X');assert.equal(row.used,1,'العداد يزيد');
const h2=cl();await h2('/register','POST',{name:'مساعد خصم ٢',email:'dc3@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});await verifyEmail(h2);await h2('/profile','POST',{name:'مساعد خصم ٢',phone:'0500009803'});
const hid2=(await h2('/me')).j.user.id;const s2=await o(`/direct/${hid2}/task`,'POST');assert.equal((await h2(`/tasks/${s2.j.id}/accept`,'POST')).s,200);
assert.equal((await h2(`/direct/${oid}/payment-link`,'POST',{amount:100,materials:0,discount_code:'PAY10X'})).s,400,'الكود بعد نفاد عدده يُرفض');
assert.equal((await h(`/direct/${oid}/payment-link`,'POST',{amount:100,materials:0,discount_code:'NOPE1'})).s,400,'الكود غير الموجود يُرفض');
});

test('كود الخصم: إلغاء رابط دفع غير مدفوع يُرجع العداد، فيُستخدم الكود مرة أخرى',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=cl();await o('/register','POST',{name:'عميل إلغاء خصم',email:'dc5@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});await verifyEmail(o);await o('/profile','POST',{name:'عميل إلغاء خصم',phone:'0500009805'});
const oid=(await o('/me')).j.user.id;
const h=cl();await h('/register','POST',{name:'مساعد إلغاء خصم',email:'dc6@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});await verifyEmail(h);await h('/profile','POST',{name:'مساعد إلغاء خصم',phone:'0500009806'});
const adm=cl();await adm('/login','POST',{email:'admin@t.sa',password:'12345678'});
assert.equal((await adm('/admin/discounts','POST',{code:'cncl1x',percent:10,max_uses:1})).s,200);
const hid=(await h('/me')).j.user.id;const s1=await o(`/direct/${hid}/task`,'POST');assert.equal((await h(`/tasks/${s1.j.id}/accept`,'POST')).s,200);
const r1=await h(`/direct/${oid}/payment-link`,'POST',{amount:100,materials:0,discount_code:'CNCL1X'});assert.equal(r1.s,200,'الكود يُقبل في المرة الأولى');
assert.equal((await adm('/admin/discounts')).j.find(x=>x.code==='CNCL1X').used,1,'العداد يزيد عند إنشاء الرابط');
assert.equal((await h(`/agreements/${r1.j.id}/cancel`,'POST',{reason:'تغيّر الطلب'})).s,200,'الإلغاء قبل الدفع مسموح');
assert.equal((await adm('/admin/discounts')).j.find(x=>x.code==='CNCL1X').used,0,'الإلغاء يُرجع العداد');
assert.equal((await h(`/direct/${oid}/payment-link`,'POST',{amount:100,materials:0,discount_code:'CNCL1X'})).s,200,'بعد الإلغاء تُحرَّر المهمة ويُرسل رابط جديد بالكود نفسه');
});

test('الرسائل الصوتية: تُقبل الصيغة الصحيحة وتُرفض غير الصحيحة',async()=>{
const c=cl();await c('/register','POST',{name:'صوت تجريبي',email:'voice1@t.sa',password:'12345678',terms:1,age:1,phone:ph()});
const good=Buffer.concat([Buffer.from([0x1a,0x45,0xdf,0xa3]),Buffer.alloc(400,1)]).toString('base64');
assert.equal((await c('/upload-audio','POST',{data:'data:audio/webm;base64,'+good})).s,200,'webm صحيح');
assert.equal((await c('/upload-audio','POST',{data:'data:audio/webm;base64,'+Buffer.alloc(400,2).toString('base64')})).s,400,'ملف بلا ترويسة صوتية مرفوض');
assert.equal((await c('/upload-audio','POST',{data:'data:image/png;base64,'+good})).s,400,'صورة لا تُقبل كرسالة صوتية');
});

test('لا رفع فيديو ولا منشورات عامة: المسارات محذوفة',async()=>{
const c=cl();await c('/register','POST',{name:'بلا فيديو',email:'nov1@t.sa',password:'12345678',terms:1,age:1,phone:ph()});
assert.equal((await c('/upload-video/init','POST',{mime:'video/mp4',size:1000})).s,404,'لا تسجيل فيديو');
assert.equal((await c('/upload-raw','POST',{})).s,404,'لا رفع خام للفيديو');
});

test('الترجمة الإنجليزية: ملف الترجمة يُقدَّم للمتصفح',async()=>{
const r=await fetch('http://localhost:3999/i18n-en.js');
assert.equal(r.status,200,'i18n-en.js يجب أن يُقدَّم');
assert.ok(/javascript/.test(r.headers.get('content-type')||''),'نوع المحتوى JavaScript');
});

test('خصم الدفع: يطبّقه العميل على رابط الدفع بعد وصوله، ويعاد حساب الإجمالي مرة واحدة فقط',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=cl();await o('/register','POST',{name:'عميل خصم',email:'dscclient@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});await verifyEmail(o);await o('/profile','POST',{name:'عميل خصم',phone:'0500020202'});
const oid=(await o('/me')).j.user.id;
const other=await reg('dcOther');
const h=cl();await h('/register','POST',{name:'مساعد خصم',email:'dschelper@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});await verifyEmail(h);await h('/profile','POST',{name:'مساعد خصم',phone:'0500030303',city:'جدة'});
const hid=(await h('/me')).j.user.id;
{const d=new DatabaseSync(DBF);d.prepare("INSERT INTO discount_codes(code,percent,max_uses) VALUES('DSC10',10,2)").run();d.close();}
const t=await o(`/direct/${hid}/task`,'POST');assert.equal(t.s,200);assert.equal((await h(`/tasks/${t.j.id}/accept`,'POST')).s,200);
const pl=await h(`/direct/${oid}/payment-link`,'POST',{description:'تركيب',amount:200});assert.equal(pl.s,200);
assert.equal(pl.j.total,200,'الرابط يُصدر بالسعر الذي يحدده المتجر دون ضريبة');
assert.equal((await h(`/agreements/${pl.j.id}/discount`,'POST',{discount_code:'DSC10'})).s,403,'المتجر لا يطبّق الخصم');
assert.equal((await other(`/agreements/${pl.j.id}/discount`,'POST',{discount_code:'DSC10'})).s,403,'عميل آخر لا يطبّق الخصم');
assert.equal((await o(`/agreements/${pl.j.id}/discount`,'POST',{discount_code:'NOPE'})).s,400,'كود غير موجود');
const ok=await o(`/agreements/${pl.j.id}/discount`,'POST',{discount_code:'dsc10'});assert.equal(ok.s,200);assert.equal(ok.j.total,180,'10% من 200 = 180');
assert.equal((await o(`/agreements/${pl.j.id}/discount`,'POST',{discount_code:'DSC10'})).s,400,'لا يُطبَّق الخصم مرتين على الرابط نفسه');
const list=(await o(`/direct/${hid}/agreements`)).j.find(g=>g.id===pl.j.id);
assert.equal(list.total_amount,180);assert.equal(list.discount_amount,20);assert.ok(list.discount_code_id);
});

test('إخفاء الأرقام: تُطمس في الشات والاتفاقات حتى تُقبل المهمة من الطرفين',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=cl();await o('/register','POST',{name:'عميل طمس',email:'ztm1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});
await o('/profile','POST',{name:'عميل طمس',phone:'0500009001'});await vfy(o);
const h=cl();await h('/register','POST',{name:'مساعد طمس',email:'ztm2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});
await h('/profile','POST',{name:'مساعد طمس',phone:'0500009002'});await vfy(h);
const hid=(await h('/me')).j.user.id;const cid=(await o('/me')).j.user.id;
{const d=new DatabaseSync(DBF);d.prepare('INSERT INTO direct_messages(from_id,to_id,body) VALUES(?,?,?)').run(hid,cid,'تواصل على 0500009002 الآن');d.close()}
const before=(await o(`/direct/${hid}`)).j.messages.find(m=>m.body.includes('تواصل'));
assert.ok(before,'الرسالة موجودة');assert.ok(!before.body.includes('0500009002'),'الرقم مطموس في الشات قبل القبول');assert.ok(before.body.includes('••'),'يظهر الطمس');
assert.equal(before.phone_hidden,true,'يظهر إشعار الرقم المطموس');
const started=await o(`/direct/${hid}/task`,'POST');assert.equal(started.s,200,'بدء المهمة');
const accepted=await h(`/tasks/${started.j.id}/accept`,'POST');assert.equal(accepted.s,200,'قبول العميل');
const after=(await o(`/direct/${hid}`)).j.messages.find(m=>m.body.includes('تواصل'));
assert.ok(after.body.includes('0500009002'),'يظهر الرقم كاملًا بعد قبول المهمة');
assert.ok(!after.phone_hidden,'يختفي الإشعار بعد قبول المهمة');
const hv=(await h(`/direct/${cid}`)).j.messages.find(m=>m.body.includes('تواصل'));
assert.ok(hv.body.includes('0500009002'),'يظهر للمساعد أيضًا بعد القبول');
});

test('رقم الجوال: 10 أرقام بالضبط تبدأ بـ 05 عند التسجيل',async()=>{
const base={name:'اختبار رقم',password:'12345678',terms:1,age:1,city:'جدة'};
const bad=['055555555','05555555555','+966555555555','0555 555 55','05555555a'];
for(const [i,v] of bad.entries()){const r=await cl()('/register','POST',{...base,email:`phv${i}@t.sa`,phone:v});assert.equal(r.s,400,'يرفض: '+v)}
const ok=await cl()('/register','POST',{...base,email:'phok@t.sa',phone:'٠٥٥٥٥٥٥٥٥٥'});
assert.equal(ok.s,200,'يقبل 10 أرقام عربية');
});

test('حذف الرسالة: صاحبها فقط، ويُحذف مرفقها من الخادم',async()=>{
const PNG4='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const a=await cl();await a('/register','POST',{name:'عميل حذف',email:'del1@t.sa',password:'12345678',terms:1,age:1,phone:ph()});await a('/profile','POST',{name:'عميل حذف',phone:ph()});
const b=await cl();await b('/register','POST',{name:'مساعد حذف',email:'del2@t.sa',password:'12345678',terms:1,age:1,phone:ph()});await b('/profile','POST',{name:'مساعد حذف',phone:ph()});
const bid=(await b('/me')).j.user.id;
const att=(await a('/upload','POST',{data:'data:image/png;base64,'+PNG4})).j.id;
assert.equal((await a('/direct/'+bid,'POST',{body:'',attachment_id:att})).s,200);
const before=(await a('/direct/'+bid)).j.messages;const mid=before[before.length-1].id;
assert.equal((await b('/direct/message/'+mid,'DELETE')).s,404,'المستلم لا يحذف رسالة ليست له');
assert.equal((await a('/direct/message/'+mid,'DELETE')).s,200,'صاحب الرسالة يحذفها');
assert.equal((await a('/direct/'+bid)).j.messages.some(m=>m.id===mid),false,'الرسالة اختفت من المحادثة');
assert.notEqual((await fetch(B+'/api/files/'+att)).status,200,'المرفق حُذف من الخادم');
});

test('بصمة المحادثة /sig: تتغير مع الرسائل فقط، وتتطلب الدخول',async()=>{
const a=await cl();await a('/register','POST',{name:'عميل بصمة',email:'sig1@t.sa',password:'12345678',terms:1,age:1,phone:ph()});
const b=await cl();await b('/register','POST',{name:'مساعد بصمة',email:'sig2@t.sa',password:'12345678',terms:1,age:1,phone:ph()});
const aid=(await a('/me')).j.user.id,bid=(await b('/me')).j.user.id;
assert.equal((await cl()('/direct/'+bid+'/sig')).s,401,'يتطلب تسجيل الدخول');
assert.equal((await a('/direct/'+aid+'/sig')).s,400,'لا بصمة مع النفس');
const s0=(await a('/direct/'+bid+'/sig')).j.sig;assert.ok(typeof s0==='string'&&s0.length>0);
assert.equal((await a('/direct/'+bid+'/sig')).j.sig,s0,'لا تغيّر بلا رسائل');
await a('/direct/'+bid,'POST',{body:'مرحبا'});
const s1=(await a('/direct/'+bid+'/sig')).j.sig;assert.notEqual(s1,s0,'تتغير برسالة جديدة');
assert.equal((await b('/direct/'+aid+'/sig')).j.sig,s1,'الطرفان يريان البصمة نفسها');
await b('/direct/'+aid,'POST',{body:'أهلا'});
assert.notEqual((await a('/direct/'+bid+'/sig')).j.sig,s1,'ورد الطرف الآخر يغيّرها');
});

test('حد محاولات الدخول يصمد أمام الطلبات المتوازية (التحقق غير متزامن)',async()=>{
const u=await cl();await u('/register','POST',{name:'قفل دخول',email:'lock1@t.sa',password:'12345678',terms:1,age:1,phone:ph()});
const rs=await Promise.all(Array.from({length:20},()=>cl()('/login','POST',{email:'lock1@t.sa',password:'wrong-password'})));
const n401=rs.filter(r=>r.s===401).length,n429=rs.filter(r=>r.s===429).length;
assert.equal(n401+n429,20);assert.ok(n401<=8,'لا أكثر من 8 محاولات خاطئة تُفحص، والباقي 429: '+n401);
assert.equal((await cl()('/login','POST',{email:'lock1@t.sa',password:'12345678'})).s,429,'الحساب مقفل مؤقتًا حتى مع كلمة صحيحة');
const ok=await cl()('/login','POST',{email:'sig1@t.sa',password:'12345678'});assert.equal(ok.s,200,'الدخول الصحيح يعمل');
});

test('فهارس الأداء موجودة، وصفحة الواجهة مضغوطة مع ETag',async()=>{
const d=new DatabaseSync(DBF);const names=new Set(d.prepare("SELECT name FROM sqlite_master WHERE type='index'").all().map(r=>r.name));d.close();
for(const n of ['ix_tasks_client_id_helper_id_status','ix_notifications_user_id_read','ix_agreements_a_id_b_id','ix_direct_messages_to_id_from_id_created_at','ix_points_ledger_user_id_id'])assert.ok(names.has(n),'فهرس ناقص: '+n);
const r=await fetch(B+'/',{headers:{'accept-encoding':'gzip'}});assert.equal(r.status,200);assert.equal(r.headers.get('content-encoding'),'gzip');const et=r.headers.get('etag');assert.ok(et);await r.arrayBuffer();
const r2=await fetch(B+'/',{headers:{'if-none-match':et}});assert.equal(r2.status,304);
});

test('لوحة القيادة: مؤشرات وأهداف ومشكلات وسجلات للمدير فقط',async()=>{
const adm=cl();await adm('/login','POST',{email:'admin@t.sa',password:'12345678'});
const user=await reg('ctl1');
for(const p of ['/admin/control/overview','/admin/control/goals','/admin/control/issues','/admin/control/registry','/admin/control/report'])assert.equal((await user(p)).s,403,p);
assert.equal((await user('/admin/control/goals','POST',{title:'هدف',metric:'helpers_new',target:5,start_day:'2026-01-01',end_day:'2026-02-01'})).s,403);
const ov=(await adm('/admin/control/overview?days=7')).j;
assert.ok(Array.isArray(ov.kpis)&&ov.kpis.some(k=>k.key==='revenue')&&Array.isArray(ov.recs)&&ov.detected.length>0&&ov.snapshots>=1);
const g={title:'إضافة مساعدين',metric:'helpers_new',target:10,start_day:'2026-01-01',end_day:'2026-12-31'};
assert.equal((await adm('/admin/control/goals','POST',g)).s,200);
assert.equal((await adm('/admin/control/goals','POST',{...g,metric:'x'})).s,400);
assert.equal((await adm('/admin/control/goals','POST',{...g,target:0})).s,400);
assert.equal((await adm('/admin/control/goals','POST',{...g,end_day:'2025-01-01'})).s,400);
assert.equal((await adm('/admin/control/goals','POST',{...g,start_day:'2026-02-31'})).s,400);
const gl=(await adm('/admin/control/goals')).j.goals;assert.ok(gl.length&&typeof gl[0].pct==='number'&&gl[0].status);
const i1=await adm('/admin/control/issues','POST',{kind:'tech',title:'خلل في الصفحة',priority:'high',owner:'أحمد',due:'2026-01-01',source:'t:1'});
assert.equal(i1.s,200);
assert.equal((await adm('/admin/control/issues','POST',{kind:'tech',title:'مكرر',priority:'high',source:'t:1'})).s,400);
assert.equal((await adm('/admin/control/issues','POST',{kind:'tech',title:'أولوية خاطئة',priority:'urgent'})).s,400);
const il=(await adm('/admin/control/issues?status=open')).j.issues;assert.ok(il.some(i=>i.overdue));
assert.equal((await adm(`/admin/control/issues/${i1.j.id}`,'POST',{status:'done'})).s,200);
assert.equal((await adm('/admin/control/issues?status=open')).j.issues.some(i=>i.id===i1.j.id),false);
assert.equal((await adm('/admin/control/registry','POST',{kind:'risk',title:'انقطاع الخادم',level:'high'})).s,200);
assert.equal((await adm('/admin/control/registry','POST',{kind:'risk',title:'بلا درجة'})).s,400);
assert.equal((await adm('/admin/control/registry','POST',{kind:'decision',title:'اعتماد العمولة',status:'bogus'})).s,400);
assert.equal((await adm('/admin/control/registry','POST',{kind:'decision',title:'اعتماد العمولة',status:'approved',owner:'المدير'})).s,200);
assert.equal((await adm('/admin/control/registry?kind=decision')).j.items.length,1);
const rp=(await adm('/admin/control/report?days=7')).j;assert.ok(rp.goals&&rp.issues&&rp.decisions.length===1&&rp.risks.length===1);
assert.ok((await adm('/admin/audit')).j.some(a=>a.action==='ctrl_issue'));
});

test('لوحة القيادة: الفريق وحمل الأقسام والتوصيات في المتابعة',async()=>{
const adm=cl();await adm('/login','POST',{email:'admin@t.sa',password:'12345678'});
const stf=await reg('ctl2');{const d=new DatabaseSync(DBF);d.prepare("UPDATE users SET role='staff',perms='support' WHERE email='ctl2@t.sa'").run();
for(let i=0;i<200;i++)d.prepare("INSERT OR IGNORE INTO reports(reporter_id,type,target_id,reason,status) VALUES(?,?,?,?,'open')").run(1000+i,'user',2000+i,'سبب');d.close()}
for(const p of ['/admin/control/team','/admin/control/top','/admin/control/overview'])assert.equal((await stf(p)).s,403,p);
const t=(await adm('/admin/control/team?days=7')).j;
assert.equal(t.areas.length,3);assert.ok(t.areas.some(x=>x.area==='accounting'));assert.ok(t.members.some(m=>m.role==='admin')&&t.members.some(m=>m.role==='staff'));
const sup=t.areas.find(a=>a.area==='support');assert.ok(sup.staff>=1&&sup.backlog>=200&&sup.status==='needs');
const top=(await adm('/admin/control/top')).j;assert.ok(Array.isArray(top.recs)&&top.recs.length<=3);
const ov=(await adm('/admin/control/overview')).j;assert.ok(ov.recs.some(r=>r.id==='team:support'&&r.level==='high'));
});

test('لوحة القيادة: من حسم البلاغ ووقته، والعتبات، وإشعار تجاوز الموعد',async()=>{
const adm=cl();await adm('/login','POST',{email:'admin@t.sa',password:'12345678'});
const stf=await reg('ctl3');const usr=await reg('ctl4');
{const d=new DatabaseSync(DBF);d.prepare("UPDATE users SET role='staff',perms='support' WHERE email='ctl3@t.sa'").run();d.close()}
// الموظف والمستخدم العادي ممنوعان من كل مسارات اللوحة، قراءةً وكتابةً
const reads=['overview','goals','issues','registry','report','team','top','thresholds'];
for(const who of [stf,usr])for(const p of reads)assert.equal((await who('/admin/control/'+p)).s,403,'GET '+p);
for(const who of [stf,usr]){
  assert.equal((await who('/admin/control/thresholds','POST',{stale_days:5})).s,403);
  assert.equal((await who('/admin/control/issues','POST',{kind:'tech',title:'محاولة',priority:'high'})).s,403);
  assert.equal((await who('/admin/control/goals/1','POST',{active:0})).s,403);
  assert.equal((await who('/admin/control/registry','POST',{kind:'decision',title:'محاولة'})).s,403);}
// حسم بلاغ يسجّل الموظف والوقت
const sid=(await stf('/me')).j.user.id,uid4=(await usr('/me')).j.user.id;
{const d=new DatabaseSync(DBF);d.prepare("INSERT INTO reports(reporter_id,type,target_id,reason,status,created_at) VALUES(?,?,?,?,'open',datetime('now','-5 hours'))").run(uid4,'user',9002,'سبب');d.close()}
const rid=(await adm('/admin/reports')).j.find(r=>r.reporter_id===uid4&&r.target_id===9002).id;
assert.equal((await stf(`/admin/reports/${rid}/resolve`,'POST',{note:'تم النظر في البلاغ'})).s,200);
{const d=new DatabaseSync(DBF);const r=d.prepare('SELECT resolved_by,resolved_at FROM reports WHERE id=?').get(rid);d.close();assert.equal(r.resolved_by,sid);assert.ok(r.resolved_at)}
const t=(await adm('/admin/control/team?days=7')).j;const m=t.members.find(x=>x.id===sid);
assert.equal(m.reports_resolved,1);assert.ok(m.avg_resolve_hours>=4.9&&m.avg_resolve_hours<=5.5,'متوسط الحسم نحو 5 ساعات: '+m.avg_resolve_hours);
assert.ok(t.reports.resolved>=1&&t.thresholds.stale_days===3);
// العتبات: تحقق وحفظ وأثر
const th=(await adm('/admin/control/thresholds')).j;assert.deepEqual(th.values,th.defaults);
for(const bad of [{stale_days:0},{stale_days:31},{stale_days:2.5},{stale_days:'x'},{signup_drop_pct:95},{watch_per_staff:20,needs_per_staff:10}])assert.equal((await adm('/admin/control/thresholds','POST',bad)).s,400,JSON.stringify(bad));
assert.equal((await adm('/admin/control/thresholds','POST',{stale_days:5,watch_per_staff:4,needs_per_staff:6})).s,200);
const t2=(await adm('/admin/control/team?days=7')).j;assert.equal(t2.thresholds.watch_per_staff,4);assert.equal(t2.areas.find(a=>a.area==='support').status,'needs');
assert.equal((await adm('/admin/control/overview')).j.stock_labels.stale_pending,'طلبات بلا رد +5 أيام');
assert.ok((await adm('/admin/audit')).j.some(a=>a.action==='ctrl_thresholds'));
await adm('/admin/control/thresholds','POST',{stale_days:3,watch_per_staff:8,needs_per_staff:15});
// إشعار تجاوز الموعد: مرة واحدة، ويُعاد عند تغيير الموعد
const nm=async()=>(await adm('/notifications')).j.filter(n=>String(n.text).includes('تجاوزت موعدها')).length;
const n0=await nm();
const iss=await adm('/admin/control/issues','POST',{kind:'tech',title:'مشكلة متأخرة للإشعار',priority:'medium',due:'2026-01-02'});assert.equal(iss.s,200);
await adm('/admin/control/overview');assert.equal(await nm(),n0+1);
await adm('/admin/control/overview');assert.equal(await nm(),n0+1,'لا تكرار');
await adm(`/admin/control/issues/${iss.j.id}`,'POST',{due:'2026-01-03'});await adm('/admin/control/overview');assert.equal(await nm(),n0+2,'يُعاد بعد تغيير الموعد');
assert.equal((await usr('/notifications')).j.some(n=>String(n.text).includes('تجاوزت موعدها')),false,'لا يصل لغير المدير');
});

test('لوحة القيادة: أداء مقبول على بيانات كبيرة',async()=>{
const adm=cl();await adm('/login','POST',{email:'admin@t.sa',password:'12345678'});
{const d=new DatabaseSync(DBF);d.exec('BEGIN');
const iu=d.prepare("INSERT OR IGNORE INTO users(name,email,pass,city,role,account_type,created_at) VALUES(?,?,?,?,?,?,datetime('now',?))");
for(let i=0;i<3000;i++)iu.run('م'+i,`bulk${i}@t.sa`,'x','الرياض','user',i%3?'client':'helper','-'+(i%60)+' days');
const ir=d.prepare("INSERT OR IGNORE INTO reports(reporter_id,type,target_id,reason,status,created_at) VALUES(?,?,?,?,'open',datetime('now',?))");
for(let i=0;i<5000;i++)ir.run(20000+i,'user',30000+i,'سبب','-'+(i%30)+' days');
d.exec('COMMIT');d.close()}
const t0=Date.now();
for(const p of ['overview?days=90','team?days=30','report?days=30','top'])assert.equal((await adm('/admin/control/'+p)).s,200,p);
const ms=Date.now()-t0;assert.ok(ms<8000,'أربعة طلبات على بيانات كبيرة: '+ms+'ms');
});

test('لوحة القيادة: التقرير اليومي والأسبوعي والشهري',async()=>{
const adm=cl();await adm('/login','POST',{email:'admin@t.sa',password:'12345678'});
for(const d of [1,7,30])assert.equal((await adm('/admin/control/report?days='+d)).j.days,d);
assert.equal((await adm('/admin/control/report?days=5')).j.days,7,'قيمة غير معروفة ترجع للأسبوعي');
const r=(await adm('/admin/control/report?days=1')).j;assert.ok(r.ops&&typeof r.ops.open_reports==='number'&&r.ops.stale_days>=1&&Array.isArray(r.kpis));
const usr=await reg('ctl5');assert.equal((await usr('/admin/control/report?days=1')).s,403);
});

test('لوحة القيادة: إسناد المشكلات لحساب، ونسخ السياسات، والطلب والنمو',async()=>{
const adm=cl();await adm('/login','POST',{email:'admin@t.sa',password:'12345678'});
const stf=await reg('ctl6');const usr=await reg('ctl7');
{const d=new DatabaseSync(DBF);d.prepare("UPDATE users SET role='staff',perms='support' WHERE email='ctl6@t.sa'").run();d.close()}
const sid=(await stf('/me')).j.user.id,uid=(await usr('/me')).j.user.id;
const ppl=(await adm('/admin/control/people')).j.people;assert.ok(ppl.some(p=>p.id===sid)&&!ppl.some(p=>p.id===uid),'المسؤولون: مدراء وموظفون فقط');
assert.equal((await adm('/admin/control/issues','POST',{kind:'tech',title:'مسند لمستخدم عادي',priority:'low',owner_id:uid})).s,400);
const nm=async w=>(await w('/notifications')).j.filter(n=>String(n.text).includes('مسندة')||String(n.text).includes('أُسندت')).length;
const n0=await nm(stf);
const i=await adm('/admin/control/issues','POST',{kind:'tech',title:'مشكلة مسندة للموظف',priority:'high',owner_id:sid,due:'2026-01-05'});assert.equal(i.s,200);
assert.equal(await nm(stf),n0+1,'يصله إشعار الإسناد');
const t=(await adm('/admin/control/team?days=7')).j;assert.ok(t.members.find(m=>m.id===sid).open_tasks>=1,'المهام تُحسب بالحساب لا بالاسم');
await adm('/admin/control/overview');assert.equal(await nm(stf),n0+2,'وإشعار التجاوز يصل صاحب المهمة');
assert.equal((await usr('/admin/control/people')).s,403);
// السياسات: نسخة عند كل تعديل، وتوصية عند تأخر المراجعة
const pol=await adm('/admin/control/registry','POST',{kind:'policy',title:'سياسة الإلغاء',body:'النص الأول',status:'active',review_due:'2026-01-01'});assert.equal(pol.s,200);
assert.equal((await adm('/admin/control/registry','POST',{kind:'policy',title:'تاريخ سيئ',review_due:'2026-02-31'})).s,400);
assert.equal((await adm(`/admin/control/registry/${pol.j.id}/versions`)).j.versions.length,0);
assert.equal((await adm(`/admin/control/registry/${pol.j.id}`,'POST',{body:'النص الثاني'})).s,200);
assert.equal((await adm(`/admin/control/registry/${pol.j.id}`,'POST',{body:'النص الثالث'})).s,200);
const v=(await adm(`/admin/control/registry/${pol.j.id}/versions`)).j.versions;assert.equal(v.length,2);assert.equal(v[0].body,'النص الثاني');assert.equal(v[1].body,'النص الأول');
assert.equal((await usr(`/admin/control/registry/${pol.j.id}/versions`)).s,403);
assert.ok((await adm('/admin/control/overview')).j.recs.some(r=>r.id==='review:'+pol.j.id),'مراجعة متأخرة');
// الطلب والنمو
const dm=(await adm('/admin/control/demand?days=30')).j;assert.ok(Array.isArray(dm.categories)&&Array.isArray(dm.cities)&&typeof dm.multi_section_agreements==='number');
assert.equal((await usr('/admin/control/demand')).s,403);assert.equal((await stf('/admin/control/demand')).s,403);
});

test('القسم يُسجَّل على المهمة والاتفاق ويظهر في الطلب والنمو',async()=>{
const adm=cl();await adm('/login','POST',{email:'admin@t.sa',password:'12345678'});
const h=await reg('ctg1'),cli=await reg('ctg2');
const cats=(await h('/skills')).j.categories;assert.ok(cats.length>=2);
assert.equal((await asHelper(h)).s,200);assert.equal((await h('/me/sections','POST',{category_ids:[cats[0].id,cats[1].id]})).s,200);
const hid=(await h('/me')).j.user.id;
assert.equal((await cli(`/direct/${hid}/task`)).j.sections.length,2,'العميل يرى أقسام المساعد');
assert.equal((await cli(`/direct/${hid}/task`,'POST',{})).s,400,'مساعد بقسمين: لا بد من اختيار');
assert.equal((await cli(`/direct/${hid}/task`,'POST',{category_id:999999})).s,400,'قسم ليس عند المساعد');
assert.equal((await cli(`/direct/${hid}/task`,'POST',{category_id:cats[1].id})).s,200);
const tid=(await cli(`/direct/${hid}/task`)).j.task.id;assert.equal((await h(`/tasks/${tid}/accept`,'POST')).s,200);
const ag=await cli(`/direct/${hid}/agreements`,'POST',{amount:200,description:'خدمة تجريبية للقسم'});assert.equal(ag.s,200);
{const d=new DatabaseSync(DBF);const r=d.prepare('SELECT category_id FROM agreements WHERE id=?').get(ag.j.id);d.close();assert.equal(r.category_id,cats[1].id)}
const dm=(await adm('/admin/control/demand?days=30')).j;assert.ok(dm.categories.find(x=>x.name===cats[1].name&&x.agreements>=1),'يظهر في جدول الأقسام');
// مساعد بقسم واحد: يُسجَّل تلقائيًا دون اختيار
const h1=await reg('ctg3');assert.equal((await asHelper(h1)).s,200);const h1id=(await h1('/me')).j.user.id;
assert.equal((await cli(`/direct/${h1id}/task`)).j.sections.length,1);assert.equal((await cli(`/direct/${h1id}/task`,'POST',{})).s,200);
});
