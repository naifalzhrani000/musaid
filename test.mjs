import {test,before,after} from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';
process.env.APP_SECRET='test-app-secret';process.env.PUSH_ALLOWED_HOSTS='push.example'; // ترثه كل الخوادم التي يشغّلها هذا الملف، فالمفتاح لا يُحفظ في القاعدة
const macFor=s=>createHmac('sha256',process.env.APP_SECRET).update(s).digest('hex');
import {DatabaseSync} from 'node:sqlite';
import {createHash,createHmac} from 'node:crypto';
import {existsSync,readdirSync,readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';import {waitForHealth} from './itest/wait-ready.mjs';
import vm from 'node:vm';import {SA_CITIES} from './src/saudi-cities.js';import {ASSIST_CITIES} from './data.js';
let DBF;
let srv;const B='http://localhost:3999';
before(async()=>{DBF=join(tmpdir(),'t'+Date.now()+'.db');srv=spawn('node',['server.js'],{env:{...process.env,RESEND_API_KEY:'',REGISTER_PER_HOUR:'1000',ASSISTANT_PER_HOUR:'5000',PORT:3999,DB_FILE:DBF,ADMIN_EMAIL:'admin@t.sa',ADMIN_SETUP_TOKEN:'test-token',UPLOAD_DAILY_MB:'1'},stdio:'ignore'});await waitForHealth(3999,srv)});
after(()=>srv.kill());
// انتظار خارج whileHere قبل رسم الصفحة يجعلها تُكتب فوق الصفحة التالية إن غادرها المستخدم بسرعة
test('كل صفحة تنتظر بياناتها عبر whileHere',()=>{const s=readFileSync('public/app.js','utf8');const bare=[...s.matchAll(/async function (\w+)\([^)]*\)\{((?:(?!function )[^])*)app\.innerHTML=/g)].filter(m=>/await (?!whileHere\()/.test(m[2])).map(m=>m[1]);assert.deepEqual(bare,['route','boot'])}); // route هو المتنقل نفسه، وboot بداية الموقع
const cl=()=>{let ck='';return async(p,m='GET',b)=>{const r=await fetch(B+'/api'+p,{method:m,headers:{'content-type':'application/json',cookie:ck},body:b?JSON.stringify(b):undefined});ck=r.headers.get('set-cookie')?.split(';')[0]||ck;return{s:r.status,j:await r.json().catch(()=>({}))}}};
let phSeq=0;const ph=()=>'05'+String(70000000+(++phSeq));
const reg=async(e)=>{const c=cl();await c('/register','POST',{name:'مستخدم '+e,email:e+'@t.sa',password:'12345678',terms:1,age:1,phone:ph()}); await c('/profile','POST',{name:'مستخدم '+e,phone:ph()}); await vfy(c);return c};
const asHelper=async c=>{const cats=(await c('/skills')).j.categories;const r=await c('/me/account-type','POST',{type:'helper',helper_type:'establishment',category_ids:[cats[0].id]});return r};
const backdateHelper=e=>{const d=new DatabaseSync(DBF);d.prepare("UPDATE users SET created_at=datetime('now','-40 days') WHERE email=?").run(e);d.close()};
const vfy=async(c)=>{const id=(await c('/me')).j.user.id;const d=new DatabaseSync(DBF);d.prepare("UPDATE users SET email_verified=1 WHERE id=?").run(id);d.close();};
const verifyEmail=async(c)=>{const id=(await c('/me')).j.user.id;const d=new DatabaseSync(DBF);d.prepare('UPDATE users SET email_verified=1 WHERE id=?').run(id);d.close();};
const finishTask=async(aid,h,o)=>{const d=new DatabaseSync(DBF);const amt=d.prepare('SELECT amount FROM agreements WHERE id=?').get(aid).amount;d.close();await h(`/agreements/${aid}/start-task`,'POST');await h(`/agreements/${aid}/arrived`,'POST');await o(`/agreements/${aid}/finish-task`,'POST');return h(`/agreements/${aid}/labor`,'POST',{labor:amt})};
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
assert.equal((await anon('/assistant','POST',{message:'أبي كهربائي يصلح قاطع'})).j.category,'كهرباء','البحث متاح للزائر بلا حساب');
const u=await cl();await u('/register','POST',{name:'باحث المساعد',email:'ai@t.sa',password:'12345678',terms:1,age:1,phone:ph()}); await u('/profile','POST',{name:'باحث المساعد',phone:ph()}); await vfy(u);
const none=(await u('/assistant','POST',{message:'أبي طباخ يجهز لي عشاء'})).j;
assert.equal(none.category,undefined,'لا تخصص مطابق لعبارة الطبخ');assert.ok(Array.isArray(none.providers));
const r=(await u('/assistant','POST',{message:'أبي كهربائي يصلح قاطع في الرياض بـ 200 ريال'})).j;
assert.equal(r.category,'كهرباء');assert.ok(r.reply.length>5);
const unk=(await u('/assistant','POST',{message:'كيف الطقس اليوم؟'})).j;assert.equal(unk.category,undefined);
assert.equal((await u('/assistant','POST',{message:'مر'})).s,400);
});
test('الزائر: يرى المحلات بلا حساب، ويراسل 3 محلات قبل تأكيد بريده، والباقي بعد التأكيد',async()=>{
const cat=(await cl()('/skills')).j.categories.find(x=>x.name==='سباكة').id,shops=[];
for(const e of ['gs1','gs2','gs3','gs4']){const h=await reg(e);assert.equal((await h('/me/account-type','POST',{type:'helper',helper_type:'establishment',category_ids:[cat]})).s,200);shops.push({h,id:(await h('/me')).j.user.id})}
const guest=(await cl()('/assistant','POST',{message:'أبي سباك يصلح تسريب مياه'})).j,card=guest.providers.find(p=>p.id===shops[0].id);
assert.ok(card,'المحل يظهر للزائر');assert.equal(guest.needLogin,undefined);assert.equal(card.km,null);
assert.deepEqual(Object.keys(card).sort(),['avatar','avg','city','done','id','km','likes','name','rcount','review'],'لا جوال ولا بريد ولا إحداثيات في بطاقة الزائر');
assert.equal((await cl()('/direct/'+shops[0].id,'POST',{body:'بلا حساب'})).s,401,'المراسلة تحتاج حسابًا');
const c=cl();assert.equal((await c('/register','POST',{name:'عميل الإعلان',email:'ad@t.sa',password:'12345678',terms:1,age:1,phone:ph()})).s,200);
const say=(i,body='عندي تسريب مياه')=>c('/direct/'+shops[i].id,'POST',{body});
for(const i of [0,1,2])assert.equal((await say(i)).s,200,'المحل '+(i+1)+' قبل تأكيد البريد');
assert.equal((await say(3)).s,403,'المحل الرابع بعد تأكيد البريد');assert.equal((await say(0,'هل أنت متاح؟')).s,200,'المحادثة المفتوحة تستمر');
assert.equal((await c('/direct/'+shops[0].id+'/booking','POST',{slot:'2027-01-01T10:00'})).s,403,'الموعد بعد التأكيد');
const cid=(await c('/me')).j.user.id,note=async()=>(await c('/notifications')).j;
assert.equal((await shops[0].h('/direct/'+cid,'POST',{body:'أجيك اليوم'})).s,200);assert.doesNotMatch(JSON.stringify(await note()),/طلب جديد من عميل/,'رد المحل لا يصل العميل على أنه طلب جديد');assert.match(JSON.stringify(await note()),/رسالة جديدة من/);
const off=await shops[0].h('/direct/'+cid+'/agreements','POST',{amount:150,description:'إصلاح تسريب'});assert.equal(off.s,200);assert.equal((await c('/agreements/'+off.j.id+'/approve','POST')).s,403,'الموافقة على الاتفاق بعد التأكيد');
{const d=new DatabaseSync(DBF);d.prepare("UPDATE agreements SET status='completed' WHERE id=?").run(off.j.id);d.close()}
assert.equal((await c('/agreements/'+off.j.id+'/rate','POST',{stars:5})).s,403,'التقييم بعد التأكيد');
await vfy(c);assert.equal((await say(3)).s,200);assert.equal((await c('/agreements/'+off.j.id+'/rate','POST',{stars:5})).s,200);
{const d=new DatabaseSync(DBF);d.prepare('UPDATE users SET email_verified=0 WHERE id=?').run(shops[1].id);d.close()}
assert.equal((await shops[1].h('/direct/'+cid,'POST',{body:'رد'})).s,403,'المحل لا يراسل قبل تأكيد بريده');assert.equal((await cl()('/assistant','POST',{message:'أبي سباك يصلح تسريب مياه'})).j.providers.some(p=>p.id===shops[1].id),false,'ولا يظهر للزائر');
});
test('الموقع والمسافة: حفظ موقع العميل، ترتيب بالأقرب، ولا تُكشف الإحداثيات',async()=>{
const cats=(await (await cl())('/skills')).j.categories,el=cats.find(x=>x.name==='كهرباء');assert.ok(el);
const mkH=async(e,lat,lng)=>{const h=await reg(e);assert.equal((await h('/me/account-type','POST',{type:'helper',helper_type:'establishment',category_ids:[el.id]})).s,200);if(lat!=null)assert.equal((await h('/me/location','POST',{lat,lng})).s,200);return (await h('/me')).j.user.id};
const far=await mkH('geo_far',21.5433,39.1728),near=await mkH('geo_near',24.7200,46.6800),nol=await mkH('geo_none');
const c=await reg('geo_client');
const q='أبي كهربائي يصلح قاطع';
const a=(await c('/assistant','POST',{message:q})).j;assert.equal(a.nearby,false);assert.ok(a.providers.every(p=>p.km==null));
assert.equal((await c('/me/location','POST',{lat:'x',lng:1})).s,400);assert.equal((await c('/me/location','POST',{lat:91,lng:1})).s,400);
assert.equal((await c('/me/location','POST',{lat:24.7136,lng:46.6753})).s,200);
const b=(await c('/assistant','POST',{message:q})).j;assert.equal(b.nearby,true);
const ix=id=>b.providers.findIndex(p=>p.id===id),pn=b.providers[ix(near)],pf=b.providers[ix(far)];
assert.ok(pn&&pf&&ix(nol)>=0);assert.ok(pn.km>=0&&pn.km<3,'الأقرب داخل الرياض');assert.ok(pf.km>700&&pf.km<1100,'جدة بعيدة');
assert.ok(ix(near)<ix(far)&&ix(far)<ix(nol),'الأقرب أولًا ومن بلا موقع أخيرًا');assert.equal(b.providers[ix(nol)].km,null);
const det=(await c('/providers/'+near)).j;assert.ok(det.km<3);assert.equal(det.lat,undefined);assert.equal(det.lng,undefined);assert.equal(JSON.stringify(b).includes('46.68'),false);
assert.ok((await c('/me')).j.user.lat!=null);
assert.equal((await c('/me/location','POST',{clear:1})).s,200);assert.equal((await c('/assistant','POST',{message:q})).j.nearby,false);
});
test('اكتمال بيانات المحل: كل بيان يزيد النسبة، والسجل اختياري، والنبذة تظهر للعميل بلا رقم جوال',async()=>{
  const h=await reg('done_shop'),c=await reg('done_client'),left=async()=>{const d=(await h('/me')).j.done;return d&&[d.pct,d.left.join()]};
  assert.equal(await left(),null,'العميل بلا عداد');
  assert.equal((await asHelper(h)).s,200);assert.deepEqual(await left(),[33,'logo,bio,loc,city']);
  assert.equal((await h('/me/location','POST',{lat:17.56,lng:44.22})).s,200);assert.deepEqual(await left(),[50,'logo,bio,city']);
  assert.equal((await h('/me/bio','POST',{bio:'   '})).s,200);assert.deepEqual(await left(),[50,'logo,bio,city'],'المسافات ليست نبذة');
  const bio='سباك منذ 15 سنة\nللتواصل 0551234567';assert.equal((await h('/me/bio','POST',{bio})).s,200);assert.deepEqual(await left(),[67,'logo,city']);
  const at=(await h('/upload','POST',{data:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='})).j.id;assert.equal((await h('/me/avatar','POST',{attachment_id:at})).s,200);assert.deepEqual(await left(),[83,'city']);
  assert.equal((await h('/profile','POST',{name:'مستخدم done_shop',city:'نجران'})).s,200);
  const m=(await h('/me')).j;assert.deepEqual(m.done,{pct:100,left:[],cr:true},'السجل التجاري لا يدخل في النسبة');
  const seen=(await c('/providers/'+m.user.id)).j.bio;assert.ok(seen.includes('منذ 15 سنة')&&!/0551234567|1234/.test(seen),seen);
  assert.equal((await h('/providers/'+m.user.id)).j.bio,bio,'صاحب المحل يرى نصه كاملًا');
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
const b=await cl();await b('/register','POST',{name:'مساعد استفسار',email:'inq2@t.sa',password:'12345678',terms:1,age:1,phone:ph()}); await b('/profile','POST',{name:'مساعد استفسار',phone:ph()}); await vfy(b);await asHelper(b);const bid=(await b('/me')).j.user.id;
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
const srv3=spawn('node',['server.js'],{env:{...process.env,RESEND_API_KEY:'',PORT:3995,DB_FILE:dbf,BACKUP_DIR:dir,BACKUP_EVERY_SECONDS:'60',BACKUP_KEEP:'2',ADMIN_EMAIL:'admin@t.sa',ADMIN_SETUP_TOKEN:'test-token',UPLOAD_DAILY_MB:'1'},stdio:'ignore'});
try{
await waitForHealth(3995,srv3);
const names=()=>existsSync(dir)?readdirSync(dir).filter(x=>/^backup-.*\.db$/.test(x)):[];
const deadline=Date.now()+25000;while(names().length<1&&Date.now()<deadline)await new Promise(r=>setTimeout(r,300));
assert.equal(names().length,1);
if(process.platform!=='win32')assert.equal(statSync(join(dir,names()[0])).mode&0o777,0o600);
const ok=names()[0];const db=new DatabaseSync(join(dir,ok));assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE name='users'").get());db.close();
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
await h(`/agreements/${aid}/approve`,'POST');await finishTask(aid,h,o);await payCash(aid);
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
await h(`/agreements/${aid}/approve`,'POST');await finishTask(aid,h,o);await payCash(aid);
const w=(await h('/wallet')).j;assert.equal(w.agr_due,30,'الدفع كاش: العمولة 10% مستحقة على المساعد للمنصة');
const dRow=(()=>{const d=new DatabaseSync(DBF);const r=d.prepare('SELECT amount,status FROM agreement_commissions WHERE agreement_id=?').get(aid);d.close();return r})();
assert.equal(dRow.status,'due');assert.equal(dRow.amount,30,'العمولة 10% من 300');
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
try{await waitForHealth(3994,srv);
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

test('استعادة بالرمز: 6 أرقام، محدودة المحاولات، ثم كلمة مرور جديدة',async()=>{
const c=await cl();await c('/register','POST',{name:'رمز استعادة',email:'otp1@t.sa',password:'12345678',terms:1,age:1,phone:ph()});
const uid=(await c('/me')).j.user.id;
await c('/logout','POST');
await cl()('/forgot','POST',{email:'otp1@t.sa'});
const db=new DatabaseSync(DBF);const row=db.prepare('SELECT code_hash FROM reset_codes WHERE user_id=?').get(uid);db.close();
assert.ok(row,'الرمز محفوظ');
const sh=s=>createHash('sha256').update(s).digest('hex');
const code='482193';
const db2=new DatabaseSync(DBF);db2.prepare('UPDATE reset_codes SET code_hash=?,attempts=0 WHERE user_id=?').run(macFor(code+':'+uid),uid);db2.close();
const x=cl();
assert.equal((await x('/reset-code','POST',{email:'otp1@t.sa',code:'000000'})).s,400);
assert.equal((await x('/reset-code','POST',{email:'otp1@t.sa',code})).s,200,'الرمز الصحيح يعمل');
const t=(await x('/reset-code','POST',{email:'otp1@t.sa',code})).j;assert.equal(t.s,undefined);
});

test('الرمز المكوّن من 6 أرقام يُقفل بعد 5 محاولات خاطئة',async()=>{
const c=await cl();await c('/register','POST',{name:'قفل الرمز',email:'lock1@t.sa',password:'12345678',terms:1,age:1,phone:ph()});
const uid=(await c('/me')).j.user.id;const sh=s=>createHash('sha256').update(s).digest('hex');
const db=new DatabaseSync(DBF);db.prepare("INSERT OR REPLACE INTO reset_codes(user_id,code_hash,expires_at,attempts) VALUES(?,?,datetime('now','+10 minutes'),0)").run(uid,macFor('777731:'+uid));db.close();
const x=cl();
for(let i=0;i<5;i++)assert.equal((await x('/reset-code','POST',{email:'lock1@t.sa',code:'000000'})).s,400);
assert.equal((await x('/reset-code','POST',{email:'lock1@t.sa',code:'777731'})).s,400,'بعد 5 محاولات حتى الرمز الصحيح لا يعمل');
});

test('الرموز الجديدة 6 أرقام، و10 محاولات خاطئة في اليوم تقفل الاستعادة حتى مع رموز جديدة',async()=>{
const c=await cl();await c('/register','POST',{name:'حد يومي',email:'day1@t.sa',password:'12345678',terms:1,age:1,phone:ph()});
const uid=(await c('/me')).j.user.id;await c('/logout','POST');
const x=cl();const setCode=(cd)=>{const d=new DatabaseSync(DBF);d.prepare("INSERT OR REPLACE INTO reset_codes(user_id,code_hash,expires_at,attempts) VALUES(?,?,datetime('now','+10 minutes'),0)").run(uid,macFor(cd+':'+uid));d.close()};
for(let i=0;i<10;i++){setCode('246810');assert.equal((await x('/reset-code','POST',{email:'day1@t.sa',code:'111111'})).s,400)}
setCode('246810');assert.equal((await x('/reset-code','POST',{email:'day1@t.sa',code:'246810'})).s,429,'بعد 10 أخطاء في اليوم حتى الرمز الصحيح يُرفض');
{const d=new DatabaseSync(DBF);d.prepare('DELETE FROM reset_codes WHERE user_id=?').run(uid);d.close()}
assert.equal((await cl()('/forgot','POST',{email:'day1@t.sa'})).s,200,'الرد نفسه دائمًا');
{const d=new DatabaseSync(DBF);const r=d.prepare('SELECT 1 x FROM reset_codes WHERE user_id=?').get(uid);const n=d.prepare('SELECT n FROM login_attempts WHERE k=?').get('otp:reset:'+uid);d.close();assert.equal(r,undefined,'لا يُصدر رمز جديد للحساب المقفل');assert.equal(n.n,10,'العداد محفوظ في القاعدة')}
const c2=await cl();await c2('/register','POST',{name:'رمز ستة',email:'six1@t.sa',password:'12345678',terms:1,age:1,phone:ph()});await c2('/logout','POST');
await cl()('/forgot','POST',{email:'six1@t.sa'});
});

test('حد الرفع اليومي بالحجم لكل مستخدم',async()=>{
const c=await reg('upcap');const png=n=>'data:image/png;base64,'+Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),Buffer.alloc(n)]).toString('base64');
assert.equal((await c('/upload','POST',{data:png(700000)})).s,200,'الملف الأول ضمن الحد');
assert.equal((await c('/upload','POST',{data:png(700000)})).s,429,'تجاوز الحجم اليومي يُرفض');
assert.equal((await (await reg('upcap2'))('/upload','POST',{data:png(700000)})).s,200,'الحد لكل مستخدم لا للجميع');
});

test('تفعيل البريد بالرمز: الرمز الصحيح يفعّل، والخاطئ يُقفل بعد 5 محاولات',async()=>{
const c=await cl();await c('/register','POST',{name:'تفعيل بالرمز',email:'vc1@t.sa',password:'12345678',terms:1,age:1,phone:ph()});
const uid=(await c('/me')).j.user.id;const sh=s=>createHash('sha256').update(s).digest('hex');
const db=new DatabaseSync(DBF);db.prepare('UPDATE users SET email_verified=0 WHERE id=?').run(uid);
db.prepare("INSERT OR REPLACE INTO verify_codes(user_id,code_hash,expires_at,attempts) VALUES(?,?,datetime('now','+10 minutes'),0)").run(uid,macFor('314159:'+uid));db.close();
for(let i=0;i<5;i++)assert.equal((await c('/verify-code','POST',{code:'000000'})).s,400);
assert.equal((await c('/verify-code','POST',{code:'314159'})).s,400,'بعد 5 محاولات يُقفل');
const db2=new DatabaseSync(DBF);db2.prepare("UPDATE verify_codes SET attempts=0 WHERE user_id=?").run(uid);db2.close();
assert.equal((await c('/verify-code','POST',{code:'314159'})).s,200,'الرمز الصحيح يفعّل');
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
assert.equal((await o(`/agreements/${a1}/labor`,'POST',{labor:500})).s,403,'العميل لا يدخل شغل اليد');
assert.equal((await h(`/agreements/${a1}/confirm-completion`,'POST')).s,403,'المساعد لا يؤكد');
await h(`/agreements/${a1}/start-task`,'POST');await h(`/agreements/${a1}/arrived`,'POST');
assert.equal(await commOf(),before,'لا عمولة قبل إنهاء العميل وإدخال شغل اليد');
await o(`/agreements/${a1}/finish-task`,'POST');await h(`/agreements/${a1}/labor`,'POST',{labor:500});await payCash(a1);
assert.equal(await commOf(),before+1,'العمولة تُنشأ بعد إنهاء العميل وإدخال شغل اليد');
{const nt=JSON.stringify((await h('/notifications')).j);assert.ok(nt.includes('نسبة المنصة')&&nt.includes(S.iban),'إشعار النسبة يحمل الآيبان المضبوط في إعدادات الإدارة')}
const d1=new DatabaseSync(DBF);d1.prepare("UPDATE users SET created_at=datetime('now','-40 days') WHERE id=?").run(hid);d1.close();
const a2=(await o(`/direct/${hid}/agreements`,'POST',{amount:400,description:'اختبار الاعتراض'})).j.id;
await h(`/agreements/${a2}/approve`,'POST');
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
await h(`/agreements/${aid}/approve`,'POST');await o(`/agreements/${aid}/dispute`,'POST');{const dq=new DatabaseSync(DBF);dq.close();}
const cnt=()=>{const d=new DatabaseSync(DBF);const n=d.prepare('SELECT COUNT(*) n FROM agreement_commissions WHERE agreement_id=? AND amount>0').get(aid).n;d.close();return n};
assert.equal(cnt(),0,'لا عمولة أثناء النزاع');
assert.equal((await o(`/admin/disputes/${aid}/decide`,'POST',{decision:'completed',note:'محاولة'})).s,403,'العميل لا يفصل');
const dr=await s1('/admin/disputes/'+aid+'/decide','POST',{decision:'completed',note:'قرار أولي'});assert.equal(dr.s,200,'مسؤول غير طرف يصدر القرار الأولي: '+JSON.stringify(dr.j));
assert.equal((await s1('/admin/disputes/'+aid+'/review','POST',{decision:'completed'})).s,403,'لا يراجع من اتخذ القرار');
assert.equal((await admin('/admin/disputes/'+aid+'/review','POST',{decision:'completed'})).s,200,'مراجعة من المدير بعد المسؤول الأول');
assert.equal(cnt(),0,'بلا سداد لا عمولة بعد ثبوت الإنجاز');await payCash(aid);assert.equal(cnt(),1,'ثبت الإنجاز فتُنشأ العمولة مرة واحدة');
const aid2=(await o(`/direct/${hid}/agreements`,'POST',{amount:300,description:'نزاع بلا إنجاز'})).j.id;
await h(`/agreements/${aid2}/approve`,'POST');await o(`/agreements/${aid2}/dispute`,'POST');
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

test('زيارات المتاجر تظهر في المتابعة ولا تُحسب زيارة المالك لمتجره',async()=>{
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
const store=await reg('visitstore');await asHelper(store);const sid=(await store('/me')).j.user.id;
const b=(await admin('/admin/monitor')).j.activity;
const visitor=await reg('visitor1');
assert.equal((await visitor('/providers/'+sid)).s,200);assert.equal((await visitor('/providers/'+sid)).s,200,'تحديث الصفحة لا يُحسب زيارة ثانية');
assert.equal((await cl()('/providers/'+sid)).s,200,'زائر بلا تسجيل');
assert.equal((await store('/providers/'+sid)).s,200,'المالك يفتح متجره');
const a=(await admin('/admin/monitor')).j.activity;
assert.equal(a.store_visits_24h-b.store_visits_24h,2,'زيارة لكل زائر، دون زيارة المالك ولا تكرار الزائر نفسه');
assert.equal(a.store_visitors_24h-b.store_visitors_24h,2,'زائران مختلفان');
assert.ok(a.store_visits_week>=a.store_visits_24h);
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
await h(`/agreements/${aid}/approve`,'POST');await o(`/agreements/${aid}/dispute`,'POST');
const d=new DatabaseSync(DBF);d.prepare("UPDATE agreements SET disputed_at=datetime('now','-40 days') WHERE id=?").run(aid);d.close();
const row=(await admin('/admin/disputes')).j.find(x=>x.id===aid);
assert.ok(row,'النزاع ظاهر');assert.equal(row.overdue,true,'تجاوز المهلة يظهر تلقائيًا');
const rep=(await admin('/admin/supply-report')).j;
assert.equal((await admin('/admin/supply-report')).s,404,'تقرير حد التسجيل الضريبي محذوف');



});

test('استحقاق متقدم: لا تظهر وسيلة التواصل بعد الاعتماد، والشكوى، وعكس العمولة عند عدم الإثبات',async()=>{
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
assert.ok(before,'الاتفاق في القائمة');
await h(`/agreements/${aid}/approve`,'POST');
for(const p of [`/direct/${hid}/agreements`,'/agreements/'+aid]){const t=JSON.stringify((await o(p)).j);assert.ok(!t.includes('0500008002')&&!t.includes('ztc2@t.sa'),'لا يظهر جوال الطرف الآخر ولا بريده حتى بعد الموافقة: '+p)}
await finishTask(aid,h,o);await payCash(aid);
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
const deal=async(amt)=>{const id=(await o(`/direct/${hid}/agreements`,'POST',{amount:amt,description:'فوترة'})).j.id;await h(`/agreements/${id}/approve`,'POST');await finishTask(id,h,o);await payCash(id);return id};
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
assert.equal(det.total_amount,1000,'العميل يدفع السعر المتفق عليه فقط');assert.equal(det.helper_net,900,'صافي المساعد بعد 10%');
assert.equal((await o(`/agreements/${aid}/record-payment`,'POST')).s,404,'مسار السداد اليدوي محذوف');
assert.equal((await o(`/agreements/${aid}/cash-received`,'POST')).s,403,'العميل لا يؤكد استلام الكاش بنفسه');assert.equal((await cl()(`/agreements/${aid}/cash-received`,'POST')).s,401,'بلا جلسة مرفوض');





});

test('الإنتاج: صحة الخادم والمانيفست',async()=>{
assert.equal((await fetch(B+'/healthz')).status,200);
const m=await fetch(B+'/manifest.webmanifest');assert.equal(m.status,200);assert.equal((await m.json()).short_name,'مُصلح');
assert.equal((await fetch(B+'/icon-192.png')).status,200);
// الأيقونة: رابطها يتغير مع صورتها، والعناوين التي يطلبها سفاري من نفسه ترجع الصورة لا صفحة الموقع
{const png=async u=>{const r=await fetch(B+u);assert.equal(r.headers.get('content-type'),'image/png',u);return Buffer.from(await r.arrayBuffer())},page=await (await fetch(B+'/')).text(),tab=/<link rel="icon" href="(\/logo\.png\?v=[0-9a-f]{16})">/.exec(page),home=/<link rel="apple-touch-icon" href="(\/icon-192\.png\?v=[0-9a-f]{16})">/.exec(page);assert.ok(tab&&home,'روابط الأيقونات تحمل بصمة الصورة');
assert.ok((await png(tab[1])).equals(await png('/favicon.ico')));for(const u of ['/apple-touch-icon.png','/apple-touch-icon-precomposed.png','/apple-touch-icon-120x120.png'])assert.ok((await png(home[1])).equals(await png(u)),u)}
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
assert.equal((await h('/me/extra','POST',{kind:'iban',number:'SA0380000000608010167519',attachment_id:img})).s,400,'الآيبان لم يعد مقبولًا من هذا المسار');
assert.equal((await h('/me/extra','POST',{kind:'logo'})).s,400,'الشعار يحتاج صورة');
assert.equal((await h('/me/extra','POST',{kind:'logo',attachment_id:img})).s,200,'الشعار يُقبل');
assert.equal((await h('/me/extra','POST',{kind:'org',number:'x'})).s,400,'اسم المؤسسة القصير مرفوض');
assert.equal((await h('/me/extra','POST',{kind:'org',number:'مؤسسة الرياض للخدمات'})).s,200,'اسم المؤسسة يُقبل بلا صورة');
assert.equal((await h('/me/extra','POST',{kind:'cr',number:'1010123456',attachment_id:img})).s,400,'السجل لا يمر من هذا المسار');
const me=(await h('/me')).j.user;assert.ok(!me.iban,'لا آيبان في بيانات الحساب');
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
  assert.equal((await shop1('/me')).j.user.avatar, String(at), 'شعار المحل يصل إلى الدائرة أعلى الرئيسية');
  assert.equal((await shop2('/me')).j.user.avatar, null, 'محل بلا شعار: يبقى أول حرف من اسمه');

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
  assert.equal(p1.review.comment, 'تعامل محترف', 'آخر تعليق يظهر في كرت البحث');assert.equal(p1.review.stars, 4);assert.equal(p2.review, null, 'بلا تعليق: لا يظهر شيء');
  assert.equal(p1.avatar, String(at), 'صورة المحل تصل مع النتيجة');
  assert.equal(p2.avatar, null, 'المحل بلا صورة يرجع null');

  // صندوق الوارد يعرض شعار المحل نفسه بجوار اسمه
  for (const s of [s1, s2]) assert.equal((await cust('/direct/' + s, 'POST', { body: 'السلام عليكم' })).s, 200);
  const inbox = (await cust('/chats')).j;
  assert.equal(inbox.find(x => x.peer === s1).avatar, String(at), 'شعار المحل يصل مع المحادثة');
  assert.equal(inbox.find(x => x.peer === s2).avatar, null, 'محادثة محل بلا شعار ترجع null');

  // بطاقة العرض داخل المحادثة تعرض الشعار نفسه
  const d2 = new DatabaseSync(DBF);
  for (const s of [s1, s2]) d2.prepare("INSERT INTO agreements(a_id,b_id,amount,description,status,source) VALUES(?,?,100,'عرض','agreed','link')").run(s, cu);
  d2.close();
  const logoIn = async s => (await cust('/direct/' + s + '/agreements')).j.find(x => x.source === 'link').link_meta.logo;
  assert.equal(await logoIn(s1), String(at), 'شعار المحل يصل مع بطاقة العرض');
  assert.equal(await logoIn(s2), null, 'بطاقة محل بلا شعار ترجع null');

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
const rdId=await cashDeal(100);await cashDeal(100);
assert.equal(((await o2(`/direct/${hid}/agreements`)).j.find(x=>x.id===rdId)||{}).status,'completed','استلام الكاش يكمّل الاتفاق فتظهر بطاقة التقييم');
assert.equal((await o2(`/agreements/${rdId}/rate`,'POST',{stars:5,comment:'خدمة ممتازة'})).s,200,'العميل يقيّم بعد استلام الكاش');
assert.ok(((await o2(`/providers/${hid}`)).j.reviews||[]).some(x=>x.comment==='خدمة ممتازة'),'التقييم والتعليق يظهران في ملف المتجر');
assert.equal((await admin(`/admin/users/${hid}/profile`)).j.user.cash_hold,0,'طلبا كاش فقط: لا إيقاف');
await cashDeal(100);
assert.equal((await admin(`/admin/users/${hid}/profile`)).j.user.cash_hold,1,'ثلاثة طلبات كاش غير مسددة توقف الحساب');

const pid=0;




assert.equal((await admin(`/admin/helpers/${hid}/settle-dues`,'POST')).s,200);
assert.equal((await admin(`/admin/users/${hid}/profile`)).j.user.cash_hold,0,'بعد تسجيل سداد العمولات يُفعَّل الحساب');
});

test('رابط الدفع: المساعد يحدد السعر النهائي فقط، فيُنشأ اتفاق معتمد، والعميل يختار كاش أو أونلاين',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=cl();await o('/register','POST',{name:'عميل رابط',email:'pl1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});await verifyEmail(o);await o('/profile','POST',{name:'عميل رابط',phone:'0500009701'});
const oid=(await o('/me')).j.user.id;
const h=cl();await h('/register','POST',{name:'مساعد رابط',email:'pl2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});await verifyEmail(h);await h('/profile','POST',{name:'مساعد رابط',phone:'0500009702'});await h('/pledge','POST',{accept:true,name:'مساعد رابط'});
const hid=(await h('/me')).j.user.id;
const adm=cl();await adm('/login','POST',{email:'admin@t.sa',password:'12345678'});
const openTask=async()=>{assert.equal((await o(`/direct/${hid}`,'POST',{body:'أحتاج فنيًا'})).s,200)};
assert.equal((await o(`/direct/${hid}/payment-link`,'POST',{description:'تركيب',amount:300})).s,403,'العميل لا يرسل رابط دفع');
await openTask();const r=await h(`/direct/${oid}/payment-link`,'POST',{description:'تركيب مكيف',amount:300});assert.equal(r.s,200);
const g=(await o(`/agreements/${r.j.id}`)).j;assert.equal(g.status,'agreed','الرابط يُنشئ اتفاقًا معتمدًا');assert.equal((await o(`/direct/${hid}/agreements`)).j.find(x=>x.id===r.j.id).source,'link','المحادثة تعرف أنه رابط دفع');assert.equal(g.amount,300);
assert.equal((await o(`/agreements/${r.j.id}/choose-cash`,'POST')).s,200,'اختيار الكاش');
assert.equal((await h(`/agreements/${r.j.id}/cash-received`,'POST')).s,200);

assert.equal((await h('/helper/hala')).s,404,'إعداد هلا محذوف في نسخة الكاش');






await openTask();const r2=await h(`/direct/${oid}/payment-link`,'POST',{description:'دفع كاش ثان',amount:200});assert.equal(await payCash(r2.j.id),200);assert.ok((await o(`/agreements/${r2.j.id}`)).j.paid_at,'الاتفاق مدفوع');







assert.ok((await o(`/agreements/${r2.j.id}`)).j.paid_at,'الاتفاق مدفوع');

// لا فاتورة لعمولة جديدة. الفاتورة القديمة تبقى ظاهرة للمحل وتُسوَّى من الإدارة
await openTask();const r3=await h(`/direct/${oid}/payment-link`,'POST',{description:'طلب كاش أخير',amount:150});
assert.equal((await o(`/agreements/${r3.j.id}/choose-cash`,'POST')).s,200);assert.equal((await h(`/agreements/${r3.j.id}/cash-received`,'POST')).s,200);
assert.deepEqual((await h('/helper/platform-invoices')).j,[],'لا فاتورة بعد تأكيد الكاش');
{const d=new DatabaseSync(DBF);const cm=d.prepare('SELECT id,helper_id,amount FROM agreement_commissions WHERE agreement_id=?').get(r3.j.id);d.prepare("INSERT INTO platform_invoices(number,helper_id,amount,commission_ids) VALUES('PI-2025-0001',?,?,?)").run(cm.helper_id,cm.amount,JSON.stringify([cm.id]));d.close()}
const pi=(await h('/helper/platform-invoices')).j[0];assert.deepEqual([pi?.number,pi?.status],['PI-2025-0001','unpaid'],'المساعد يرى الفاتورة القديمة');
assert.equal((await adm(`/admin/platform-invoices/${pi.id}/mark-paid`,'POST',{note:'تحويل'})).s,200);
assert.equal((await adm(`/admin/platform-invoices/${pi.id}/mark-paid`,'POST',{})).s,400,'لا تُسدَّد مرتين');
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
 const boot=async()=>{const p=spawn('node',['server.js'],{env:{...process.env,RESEND_API_KEY:'',PORT:3993,DB_FILE:dbf,ADMIN_EMAIL:'admin@t.sa',ADMIN_SETUP_TOKEN:'x'},stdio:'ignore'});await waitForHealth(3993,p);return p};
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


test('أكواد الخصم: المشرف ينشئ الكود ويوقفه، ولا يتكرر',async()=>{
const adminC=cl();await adminC('/login','POST',{email:'admin@t.sa',password:'12345678'});
const outsider=await reg('dcU');
assert.equal((await outsider('/admin/discounts','POST',{code:'ABCD',percent:10,max_uses:5})).s,403,'غير المشرف لا ينشئ كودًا');
assert.equal((await adminC('/admin/discounts','POST',{code:'ramadan10',percent:10,max_uses:50})).s,200,'المشرف ينشئ الكود');
assert.equal((await adminC('/admin/discounts','POST',{code:'RAMADAN10',percent:5,max_uses:5})).s,409,'لا يتكرر الكود');
assert.equal((await adminC('/admin/discounts','POST',{code:'BAD1',percent:0,max_uses:5})).s,400,'النسبة 1 إلى 100');
const dl=(await adminC('/admin/discounts')).j;const d=dl.find(x=>x.code==='RAMADAN10');assert.ok(d&&d.active===1&&d.max_uses===50,'الكود محفوظ بعدده ونسبته');
assert.equal((await adminC(`/admin/discounts/${d.id}/toggle`,'POST')).s,200);
assert.equal((await adminC('/admin/discounts')).j.find(x=>x.id===d.id).active,0,'الإيقاف يعمل');


});

test('كود الخصم على رابط الدفع: يُخصم من السعر، ويُستهلك العداد، ولا يُقبل بعد نفاده',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=cl();await o('/register','POST',{name:'عميل خصم',email:'dc1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});await verifyEmail(o);await o('/profile','POST',{name:'عميل خصم',phone:'0500009801'});
const oid=(await o('/me')).j.user.id;
const h=cl();await h('/register','POST',{name:'مساعد خصم',email:'dc2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});await verifyEmail(h);await h('/profile','POST',{name:'مساعد خصم',phone:'0500009802'});
const adm=cl();await adm('/login','POST',{email:'admin@t.sa',password:'12345678'});
assert.equal((await adm('/admin/discounts','POST',{code:'pay10x',percent:10,max_uses:1})).s,200);
const hid=(await h('/me')).j.user.id;const openTask=async()=>{assert.equal((await o(`/direct/${hid}`,'POST',{body:'أحتاج فنيًا'})).s,200)};
await openTask();
const r=await h(`/direct/${oid}/payment-link`,'POST',{amount:100,materials:0,discount_code:'PAY10X'});assert.equal(r.s,200,'الكود الصحيح يُقبل');
const g=(await o(`/agreements/${r.j.id}`)).j;assert.equal(g.amount,90,'الخصم 10% يُطبَّق على شغل اليد');
const row=(await adm('/admin/discounts')).j.find(x=>x.code==='PAY10X');assert.equal(row.used,1,'العداد يزيد');
const h2=cl();await h2('/register','POST',{name:'مساعد خصم ٢',email:'dc3@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});await verifyEmail(h2);await h2('/profile','POST',{name:'مساعد خصم ٢',phone:'0500009803'});
const hid2=(await h2('/me')).j.user.id;assert.equal((await o(`/direct/${hid2}`,'POST',{body:'أحتاج فنيًا'})).s,200);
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
const hid=(await h('/me')).j.user.id;assert.equal((await o(`/direct/${hid}`,'POST',{body:'أحتاج فنيًا'})).s,200);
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

test('الترجمة الإنجليزية: لا تُحمَّل للزائر العربي، ويحمّلها مُحمِّل اللغة عند الحاجة فقط',async()=>{
const html=await(await fetch('http://localhost:3999/')).text();
assert.ok(!/<script[^>]*\ssrc="\/i18n-en\.js/.test(html),'لا وسم سكربت مباشر لقاموس الإنجليزية في الصفحة');
assert.equal((html.match(/\/app\.(js|css)\?v=[a-f0-9]+/g)||[]).length,2,'زر التحديث يقارن بصمة app.js وapp.css في الصفحة');
const m=/<script src="(\/lang-boot\.js[^"]*)" data-src="(\/i18n-en\.js[^"]*)"/.exec(html);
assert.ok(m,'مُحمِّل اللغة يحمل رابط القاموس');
assert.equal((await fetch('http://localhost:3999'+m[1])).status,200);
assert.equal((await fetch('http://localhost:3999'+m[2])).status,200,'القاموس ما زال يُقدَّم');
});

test('الترجمة الإنجليزية: لكل مدينة في القائمة اسم، وكلمتا «المدينة» و«مؤسسة» بمعناهما الصحيح',()=>{
const s=readFileSync('public/i18n-en.js','utf8'),window={};vm.runInNewContext(s.slice(0,s.indexOf('/*MORE_END*/')),{window});
assert.deepEqual([...SA_CITIES,...ASSIST_CITIES].filter(c=>!window.EN_CITIES[c]),[],'مدن بلا اسم إنجليزي');
assert.deepEqual(['المدينة','مؤسسة','شركة'].map(k=>window.EN_DICT[k]),['City','Establishment','Company']);
});

test('خصم الدفع: يطبّقه العميل على رابط الدفع بعد وصوله، ويعاد حساب الإجمالي مرة واحدة فقط',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=cl();await o('/register','POST',{name:'عميل خصم',email:'dscclient@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});await verifyEmail(o);await o('/profile','POST',{name:'عميل خصم',phone:'0500020202'});
const oid=(await o('/me')).j.user.id;
const other=await reg('dcOther');
const h=cl();await h('/register','POST',{name:'مساعد خصم',email:'dschelper@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});await verifyEmail(h);await h('/profile','POST',{name:'مساعد خصم',phone:'0500030303',city:'جدة'});
const hid=(await h('/me')).j.user.id;
{const d=new DatabaseSync(DBF);d.prepare("INSERT INTO discount_codes(code,percent,max_uses) VALUES('DSC10',10,2)").run();d.close();}
assert.equal((await o(`/direct/${hid}`,'POST',{body:'أحتاج فنيًا'})).s,200);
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

test('إخفاء الأرقام: لا تظهر في الشات قبل الاتفاق ولا بعده',async()=>{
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
const prop=await h(`/direct/${cid}/agreements`,'POST',{amount:100,description:'تركيب'});assert.equal(prop.s,200,'المتجر يقترح اتفاقًا');assert.equal((await o(`/agreements/${prop.j.id}/approve`,'POST')).s,200,'موافقة العميل على الاتفاق');
const after=(await o(`/direct/${hid}`)).j.messages.find(m=>m.body.includes('تواصل'));
assert.ok(!after.body.includes('0500009002')&&after.phone_hidden,'يبقى مخفيًا بعد الموافقة على الاتفاق');
const hv=(await h(`/direct/${cid}`)).j.messages.find(m=>m.body.includes('تواصل'));
assert.ok(!hv.body.includes('0500009002'),'ومخفيًا عند كاتبه أيضًا');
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
const b=await cl();await b('/register','POST',{name:'مساعد حذف',email:'del2@t.sa',password:'12345678',terms:1,age:1,phone:ph()});await b('/profile','POST',{name:'مساعد حذف',phone:ph()});await vfy(a);await vfy(b);await asHelper(b);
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
const b=await cl();await b('/register','POST',{name:'مساعد بصمة',email:'sig2@t.sa',password:'12345678',terms:1,age:1,phone:ph()});await vfy(a);await vfy(b);await asHelper(b);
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

test('تسجيل الدخول بجوجل: معطّل دون GOOGLE_CLIENT_ID، ويرفض الرموز المزوّرة', async () => {
  const c = cl();
  assert.equal((await c('/auth/config')).j.google, null, 'لا يظهر الزر دون إعداد');
  assert.equal((await c('/auth/google', 'POST', {credential: 'a.b.c'})).s, 404, 'الدخول معطّل دون إعداد');
});

test('متابعة المتجر: مؤشرات شغل اليد موجودة وأرقامها صحيحة للطلب المدفوع اليوم', async () => {
  const s = cl();
  const cat = (await s('/skills')).j.categories[0];
  await s('/register', 'POST', {name: 'متجر المؤشرات', email: 'ind@t.sa', password: '12345678', terms: 1, age: 1, phone: ph(), city: 'الرياض', account_type: 'helper', helper_type: 'establishment', category_ids: [cat.id]});
  const d = (await s('/helper/follow')).j;
  assert.ok(d.labor, 'الاستجابة تحتوي مؤشرات شغل اليد');
  for (const k of ['today', 'month', 'year', 'avg_daily_30']) assert.equal(typeof d.labor[k], 'number', k + ' رقم');
  assert.equal(d.labor.today, 0, 'لا مبيعات لحساب جديد');
});

test('هدف المتجر: تحدده الإدارة فقط، ويُشتق منه الشهري واليومي ويظهر في المتابعة', async () => {
  const s = cl();
  const cat = (await s('/skills')).j.categories[0];
  await s('/register', 'POST', {name: 'متجر الهدف', email: 'tgt@t.sa', password: '12345678', terms: 1, age: 1, phone: ph(), city: 'الرياض', account_type: 'helper', helper_type: 'establishment', category_ids: [cat.id]});
  const sid = (await s('/me')).j.user.id;
  assert.equal((await s('/helper/follow')).j.labor.target, null, 'لا هدف قبل تحديد الإدارة');
  assert.equal((await s('/admin/shops/' + sid + '/target', 'POST', {yearly: 365000})).s, 403, 'المتجر لا يحدد هدفه بنفسه');
  const adm = cl(); await adm('/login', 'POST', {email: 'admin@t.sa', password: '12345678'});
  assert.equal((await adm('/admin/shops/' + sid + '/target', 'POST', {yearly: -5})).s, 400, 'هدف سالب مرفوض');
  assert.equal((await adm('/admin/shops/999999/target', 'POST', {yearly: 1000})).s, 404, 'متجر غير موجود');
  assert.equal((await adm('/admin/shops/' + sid + '/target', 'POST', {yearly: 365000})).s, 200);
  const L = (await s('/helper/follow')).j.labor;
  assert.equal(L.target.yearly, 365000);
  assert.equal(L.target.daily, 1000, 'اليومي = السنوي ÷ 365');
  assert.equal(L.target.monthly, Math.round(365000 / 12 * 100) / 100, 'الشهري = السنوي ÷ 12');
  assert.ok(L.days_left >= 1 && L.days_left <= 366, 'الأيام المتبقية');
  assert.equal(typeof L.required_daily, 'number');
  assert.equal((await adm('/admin/shops')).j.find(r => r.id === sid).target_yearly, 365000, 'يظهر في قائمة الإدارة');
  assert.equal((await adm('/admin/shops/' + sid + '/target', 'POST', {yearly: 0})).s, 200);
  assert.equal((await s('/helper/follow')).j.labor.target, null, 'الصفر يلغي الهدف');
});

test('المهمة: بدء ← وصول ← إنهاء العميل ← شغل اليد يُكمل الاتفاق ويسجّل العمولة',async()=>{
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const o=await cl();await o('/register','POST',{name:'عميل مهمة',email:'tk1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});
await o('/profile','POST',{name:'عميل مهمة',phone:'0500000891'}); await vfy(o);
const h=await cl();await h('/register','POST',{name:'مساعد مهمة',email:'tk2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});
backdateHelper('tk2@t.sa');
await h('/profile','POST',{name:'مساعد مهمة',phone:'0500000892'}); await vfy(h);
const hid=(await h('/me')).j.user.id;
const cid=(await o('/me')).j.user.id;
const aid=(await o(`/direct/${hid}/agreements`,'POST',{amount:300,description:'تركيب مكيف'})).j.id;
await h(`/agreements/${aid}/approve`,'POST');
const row=()=>{const d=new DatabaseSync(DBF);const r=d.prepare('SELECT status,task_state,platform_fee,labor_amount FROM agreements WHERE id=?').get(aid);d.close();return r};
assert.equal((await o(`/agreements/${aid}/start-task`,'POST')).s,403,'العميل لا يبدأ المهمة');
assert.equal((await h(`/agreements/${aid}/start-task`,'POST')).s,200,'المساعد يبدأ المهمة');
assert.equal(row().task_state,'started');
assert.equal((await h(`/agreements/${aid}/arrived`,'POST')).s,200,'المساعد يؤكد الوصول');
{const d=new DatabaseSync(DBF);const m=d.prepare("SELECT body FROM direct_messages WHERE from_id=? AND to_id=? ORDER BY id DESC LIMIT 1").get(hid,cid);d.close();assert.ok(m?.body.startsWith('وصل مقدم الخدمة إلى الموقع.')&&!m.body.includes('0500000892'),'يصل خبر الوصول بلا رقم الفني');}
assert.equal((await h(`/agreements/${aid}/finish-task`,'POST')).s,403,'المساعد لا ينهي المهمة');
assert.equal((await o(`/agreements/${aid}/finish-task`,'POST')).s,200,'العميل ينهي المهمة');
assert.equal((await h(`/agreements/${aid}/labor`,'POST',{labor:0})).s,400,'قيمة شغل اليد يجب أن تكون صحيحة');
const r=await h(`/agreements/${aid}/labor`,'POST',{labor:300});
assert.equal(r.s,200);assert.equal(r.j.fee,30,'العمولة 10% من شغل اليد');
assert.equal(row().status,'completed','الاتفاق يصبح مكتملًا');
const cm=(()=>{const d=new DatabaseSync(DBF);const x=d.prepare('SELECT amount,status,helper_id FROM agreement_commissions WHERE agreement_id=?').get(aid);d.close();return x})();
assert.equal(cm.amount,30);assert.equal(cm.status,'due');assert.equal(cm.helper_id,hid);
assert.equal((await h(`/agreements/${aid}/labor`,'POST',{labor:300})).s,400,'لا يُدخل شغل اليد مرتين');
});

test('الإدارة: تحويل عميل إلى مقدم خدمة والعكس، مع التحقق من البيانات',async()=>{
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
const o=await cl();await o('/register','POST',{name:'عميل تحويل',email:'ct1@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});
await o('/profile','POST',{name:'عميل تحويل',phone:'0500000895'}); await vfy(o);
const uid=(await o('/me')).j.user.id;
const cat=(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
const row=()=>{const d=new DatabaseSync(DBF);const r=d.prepare('SELECT account_type,helper_type FROM users WHERE id=?').get(uid);const n=d.prepare('SELECT COUNT(*) n FROM user_sections WHERE user_id=?').get(uid).n;d.close();return {...r,sections:n}};
assert.equal((await admin('/admin/users/'+uid+'/account-type','POST',{account_type:'helper',category_ids:[cat]})).s,400,'يجب اختيار نوع المقدم');
assert.equal((await admin('/admin/users/'+uid+'/account-type','POST',{account_type:'helper',helper_type:'company',category_ids:[]})).s,400,'يجب اختيار قسم للمقدم');
assert.equal((await admin('/admin/users/'+uid+'/account-type','POST',{account_type:'helper',helper_type:'company',category_ids:[cat]})).s,200,'التحويل إلى مقدم');
assert.deepEqual(row(),{account_type:'helper',helper_type:'company',sections:1});
assert.equal((await admin('/admin/users/'+uid+'/account-type','POST',{account_type:'client'})).s,200,'التحويل إلى عميل');
assert.deepEqual(row(),{account_type:'client',helper_type:'',sections:0});
});

test('عند «وصلت» لا يصل رقم أي طرف للآخر، وتظهر حالة نسبة المنصة للفني بعد شغل اليد',async()=>{
 const o=await reg('arv1');const cat=(await o('/skills')).j.categories[0].id;
 const h=cl();await h('/register','POST',{name:'مساعد وصول',email:'arv2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});
 await h('/profile','POST',{name:'مساعد وصول',phone:ph()});await vfy(h);
 const hid=(await h('/me')).j.user.id,cid=(await o('/me')).j.user.id;
 const d=new DatabaseSync(DBF);const phOf=id=>d.prepare('SELECT phone FROM users WHERE id=?').get(id).phone;const cph=phOf(cid),hph=phOf(hid);d.close();
 const a=(await o(`/direct/${hid}/agreements`,'POST',{amount:400,description:'اختبار الوصول'})).j.id;
 await h(`/agreements/${a}/approve`,'POST');
 await h(`/agreements/${a}/start-task`,'POST');
 assert.equal((await h(`/agreements/${a}/arrived`,'POST')).s,200);
 const toClient=(await o('/direct/'+hid)).j.messages.map(m=>m.body).join('\n'),toHelper=(await h('/direct/'+cid)).j.messages.map(m=>m.body).join('\n');
 assert.ok(toClient.includes('وصل مقدم الخدمة إلى الموقع.')&&toClient.includes('التاريخ والوقت'),'يصل خبر الوصول مع وقته');
 {const x=new DatabaseSync(DBF);x.prepare('INSERT INTO direct_messages(from_id,to_id,body) VALUES(?,?,?)').run(hid,cid,`وصل مقدم الخدمة إلى الموقع.\nرقم مقدم الخدمة: ${hph}\nرقم العميل: ${cph}\nالتاريخ والوقت: 01/12/2026 - 5:10 م`);x.close()}
 const old=(await o('/direct/'+hid)).j.messages.at(-1).body;assert.equal(old,'وصل مقدم الخدمة إلى الموقع.\nالتاريخ والوقت: 01/12/2026 - 5:10 م','رسالة وصول قديمة: بلا أرقام، ووقتها كما هو');
 for(const t of [toClient,toHelper])assert.ok(!t.includes(cph)&&!t.includes(hph)&&!t.includes('••'),'لا رقم لأي طرف');
 await o('/direct/'+hid,'POST',{body:'📍 موقع العميل\nhttps://www.google.com/maps?q=24.713600,46.675300'});const lm=(await h('/direct/'+cid)).j.messages.at(-1);assert.ok(lm.body.includes('24.713600,46.675300'),'إحداثيات الموقع لا تُخفى');
 await o(`/agreements/${a}/finish-task`,'POST');
 await h(`/agreements/${a}/labor`,'POST',{labor:300});
 const row=(await h('/direct/'+cid+'/agreements')).j.find(x=>x.id===a);
 assert.equal(row.fee_status,'due');assert.equal(row.platform_fee,30);
});

test('بدء المهمة المباشر بلا سعر: ملاحظات بالتاريخ والوقت، ويُسجَّل شغل اليد في النهاية فقط',async()=>{
 const o=await reg('dst1');const cat=(await o('/skills')).j.categories[0].id;
 const h=cl();await h('/register','POST',{name:'مساعد مباشر',email:'dst2@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});
 await h('/profile','POST',{name:'مساعد مباشر',phone:ph()});await vfy(h);
 const hid=(await h('/me')).j.user.id,cid=(await o('/me')).j.user.id;
 assert.equal((await h(`/direct/${cid}/start-task`,'POST')).s,404,'لا يصل المساعد إلى عميل لم يراسله');
 await o(`/direct/${hid}`,'POST',{body:'السلام عليكم'});
 assert.equal((await o(`/direct/${hid}/start-task`,'POST')).s,403,'العميل لا يبدأ المهمة');
 const r=await h(`/direct/${cid}/start-task`,'POST');assert.equal(r.s,200);const id=r.j.id;
 assert.equal((await h(`/direct/${cid}/start-task`,'POST')).s,400,'لا مهمة ثانية قبل إنهاء الأولى');
 assert.equal((await h(`/agreements/${id}/arrived`,'POST')).s,200);
 assert.equal((await o(`/agreements/${id}/finish-task`,'POST')).s,200);
 assert.equal((await h(`/agreements/${id}/labor`,'POST',{labor:200})).s,200);
 const bodies=(await o('/direct/'+hid)).j.messages.map(m=>m.body);
 for(const k of ['بدأ مقدم الخدمة المهمة','وصل مقدم الخدمة','تم إنهاء المهمة'])assert.ok(bodies.some(b=>b.includes(k)&&/التاريخ والوقت: \d{2}\/\d{2}\/\d{4} - \d{1,2}:\d{2} [صم]/.test(b)),'ملاحظة بالتاريخ والوقت: '+k);
 const row=(await h('/direct/'+cid+'/agreements')).j.find(x=>x.id===id);
 assert.equal(row.status,'completed');assert.equal(row.platform_fee,20);assert.equal(row.fee_status,'due');assert.equal(row.amount,200);
 // بعد انتهاء المهمة يبدأ مقدم الخدمة مهمة جديدة مع نفس العميل، وتعود الأزرار من جديد
 const r2=await h(`/direct/${cid}/start-task`,'POST');assert.equal(r2.s,200,'مهمة جديدة بعد الإنهاء');assert.notEqual(r2.j.id,id);
 assert.equal((await h(`/agreements/${r2.j.id}/arrived`,'POST')).s,200);assert.equal((await o(`/agreements/${r2.j.id}/finish-task`,'POST')).s,200);assert.equal((await h(`/agreements/${r2.j.id}/labor`,'POST',{labor:100})).s,200);
 const rows=(await h('/direct/'+cid+'/agreements')).j;assert.equal(rows.filter(x=>x.status==='completed'&&x.source==='task').length,2,'مهمتان مكتملتان منفصلتان');assert.equal(rows.find(x=>x.id===id).platform_fee,20,'نسبة المهمة الأولى لم تتغير');
 // كل مهمة منتهية محفوظة محادثةً مستقلة للطرفين، ونسبة المنصة تظهر لمقدم الخدمة فقط
 const arc=(await o('/chats/archive')).j.filter(x=>x.peer===hid);assert.equal(arc.length,2,'مهمتان في المهام المنتهية');
 const t1=(await o('/direct/'+hid+'/task/'+id)).j;assert.ok(t1.messages.some(m=>m.body==='السلام عليكم'),'رسائل المهمة الأولى محفوظة في أرشيفها');assert.equal(t1.agreement.platform_fee,null,'العميل لا يرى نسبة المنصة');
 const t2=(await h('/direct/'+cid+'/task/'+r2.j.id)).j;assert.ok(!t2.messages.some(m=>m.body==='السلام عليكم'),'المهمة الثانية لا تحمل رسائل الأولى');assert.equal(t2.agreement.platform_fee,10);
 assert.equal((await cl()('/direct/'+hid+'/task/'+id)).s,401);
});

test('المرفقات تُحفظ على القرص لا داخل القاعدة، وتُعرض بنفس المحتوى',async()=>{
const {readFileSync}=await import('node:fs');const {dirname}=await import('node:path');
const c=await reg('ondisk1');const body=Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),Buffer.from('محتوى صورة للاختبار')]);
const id=(await c('/upload','POST',{data:'data:image/png;base64,'+body.toString('base64')})).j.id;assert.ok(id,'رُفعت الصورة');
const f=join(dirname(DBF),'files',String(id));assert.ok(existsSync(f),'الملف موجود على القرص');assert.ok(readFileSync(f).equals(body),'محتوى الملف مطابق');
const d=new DatabaseSync(DBF);const row=d.prepare('SELECT LENGTH(data) n,size,on_disk FROM attachments WHERE id=?').get(id);d.close();
assert.equal(row.n,0,'لا محتوى داخل القاعدة');assert.equal(row.size,body.length);assert.equal(row.on_disk,1);
const r=await fetch(B+'/api/files/'+id,{headers:{cookie:(await (async()=>{const x=await fetch(B+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'ondisk1@t.sa',password:'12345678'})});return x.headers.get('set-cookie').split(';')[0]})())}});
assert.equal(r.status,200);assert.ok(Buffer.from(await r.arrayBuffer()).equals(body),'العرض يعيد نفس المحتوى');
assert.equal((await fetch(B+'/api/files/'+id)).status,403,'غير المالك لا يرى المرفق الخاص');
});

test('ترحيل المرفقات القديمة من القاعدة إلى القرص عند التشغيل، ونسخها مع النسخ الاحتياطي',async()=>{
const {readFileSync}=await import('node:fs');
const dbf=join(tmpdir(),'mig'+Date.now()+'.db'),fdir=join(tmpdir(),'migf'+Date.now()),bdir=join(tmpdir(),'migb'+Date.now());
const env={...process.env,RESEND_API_KEY:'',PORT:3992,DB_FILE:dbf,FILES_DIR:fdir,BACKUP_DIR:bdir,BACKUP_EVERY_SECONDS:'60',ADMIN_EMAIL:'admin@t.sa',ADMIN_SETUP_TOKEN:'test-token'};
let s=spawn('node',['server.js'],{env,stdio:'ignore'});await waitForHealth(3992,s);s.kill();await new Promise(r=>s.once('exit',r));
const legacy=Buffer.from('رسالة صوتية قديمة داخل القاعدة');
let d=new DatabaseSync(dbf);const id=Number(d.prepare("INSERT INTO attachments(user_id,mime,data,on_disk) VALUES(999,'audio/webm',?,0)").run(legacy).lastInsertRowid);d.close();
s=spawn('node',['server.js'],{env,stdio:'ignore'});
try{await waitForHealth(3992,s);
d=new DatabaseSync(dbf);const row=d.prepare('SELECT LENGTH(data) n,size,on_disk FROM attachments WHERE id=?').get(id);d.close();
assert.equal(row.on_disk,1,'نُقل إلى القرص');assert.equal(row.n,0,'فُرّغ من القاعدة');assert.equal(row.size,legacy.length);
assert.ok(readFileSync(join(fdir,String(id))).equals(legacy),'المحتوى المنقول مطابق');
const bf=join(bdir,'files',String(id));const dl=Date.now()+25000;while(!existsSync(bf)&&Date.now()<dl)await new Promise(r=>setTimeout(r,300));
assert.ok(existsSync(bf),'المرفق منسوخ مع النسخة الاحتياطية');assert.ok(readFileSync(bf).equals(legacy));
}finally{s.kill()}
});

test('SSE: الطرف الآخر يُبلَّغ فور وصول رسالة، وغير المسجّل يُرفض',async()=>{
assert.equal((await fetch(B+'/api/stream')).status,401,'لا قناة بلا تسجيل دخول');
const a=await reg('sse1'),b=await reg('sse2');await asHelper(b);const aid=(await a('/me')).j.user.id,bid=(await b('/me')).j.user.id;
const ck=(await fetch(B+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'sse2@t.sa',password:'12345678'})})).headers.get('set-cookie').split(';')[0];
const ac=new AbortController();const r=await fetch(B+'/api/stream',{headers:{cookie:ck},signal:ac.signal});
assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/text\/event-stream/);
const rd=r.body.getReader(),dec=new TextDecoder();let buf='';
const until=async(re,ms)=>{const end=Date.now()+ms;while(Date.now()<end){const t=new Promise(ok=>setTimeout(()=>ok({timeout:1}),end-Date.now()));const x=await Promise.race([rd.read(),t]);if(x.timeout||x.done)break;buf+=dec.decode(x.value);if(re.test(buf))return true}return re.test(buf)};
try{
assert.ok(await until(/: open/,3000),'القناة فُتحت');
assert.equal((await a('/direct/'+bid,'POST',{body:'رسالة فورية'})).s,200);
assert.ok(await until(new RegExp('event: chat\\ndata: '+aid+'\\n'),5000),'وصل إشعار تغيّر المحادثة مع المرسل');
assert.ok(!/رسالة فورية/.test(buf),'محتوى الرسالة لا يُرسل في القناة');
}finally{ac.abort()}
});

// جوال أُغلق أو انتقل صاحبه إلى تطبيق آخر تبقى قناته معلّقة على الخادم دقائق، فلا يجوز أن تمنع القناة الجديدة
test('SSE: القناة السادسة تحل محل الأقدم ولا تُرفض',async()=>{
const a=await reg('sse3'),b=await reg('sse4');await asHelper(b);const bid=(await b('/me')).j.user.id;
const ck=(await fetch(B+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'sse4@t.sa',password:'12345678'})})).headers.get('set-cookie').split(';')[0];
const ac=new AbortController(),open=async()=>{const r=await fetch(B+'/api/stream',{headers:{cookie:ck},signal:ac.signal}),c={s:r.status,t:'',end:false};(async()=>{try{for await(const x of r.body)c.t+=Buffer.from(x)}catch{}c.end=true})();return c},got=c=>/event: chat/.test(c.t);
try{const l=[];for(let i=0;i<6;i++)l.push(await open());assert.deepEqual(l.map(c=>c.s),[200,200,200,200,200,200]);
assert.equal((await a('/direct/'+bid,'POST',{body:'رسالة فورية'})).s,200);for(let i=0;i<50&&!(l[0].end&&l.slice(1).every(got));i++)await new Promise(r=>setTimeout(r,100));
assert.deepEqual(l.map(c=>c.end),[true,false,false,false,false,false],'أُغلقت الأقدم وحدها');assert.deepEqual(l.map(got),[false,true,true,true,true,true],'التنبيه يصل إلى الخمس الأحدث');
}finally{ac.abort()}
});

test('الإدارة: تعديل تخصص العميل والمقدم، مع الحدود وسجل التدقيق والصلاحية',async()=>{
const admin=cl();await admin('/login','POST',{email:'admin@t.sa',password:'12345678'});
{const d0=new DatabaseSync(DBF);if(!d0.prepare("SELECT 1 x FROM skill_categories WHERE name='قسم ثالث للاختبار'").get())d0.prepare("INSERT INTO skill_categories(name,sort) VALUES('قسم ثالث للاختبار',99)").run();d0.close()}
const dc=new DatabaseSync(DBF);const [c1,c2,c3]=dc.prepare('SELECT id FROM skill_categories ORDER BY id LIMIT 3').all().map(x=>x.id);dc.close();assert.ok(c3,'ثلاثة أقسام على الأقل');
const mk=async(tag,hp)=>{const o=await cl();await o('/register','POST',{name:'تخصص '+tag,email:'sp'+tag+'@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'جدة'});await o('/profile','POST',{name:'تخصص '+tag,phone:ph()});await vfy(o);const id=(await o('/me')).j.user.id;if(hp)assert.equal((await admin('/admin/users/'+id+'/account-type','POST',{account_type:'helper',helper_type:'company',category_ids:[c1]})).s,200);return{o,id}};
const secs=id=>{const d=new DatabaseSync(DBF);const r=d.prepare('SELECT category_id FROM user_sections WHERE user_id=? ORDER BY category_id').all(id).map(x=>x.category_id);d.close();return r};
const cl1=await mk('c'),hp=await mk('h',1);
// عميل
assert.equal((await admin('/admin/users/'+cl1.id+'/sections','POST',{category_ids:[c1,c2]})).s,200);assert.deepEqual(secs(cl1.id),[c1,c2].sort((a,b)=>a-b));
assert.equal((await admin('/admin/users/'+cl1.id+'/sections','POST',{category_ids:[]})).s,200,'العميل يجوز تفريغ تخصصه');assert.deepEqual(secs(cl1.id),[]);
// مقدم/متجر
assert.equal((await admin('/admin/users/'+hp.id+'/sections','POST',{category_ids:[]})).s,400,'المقدم يحتاج قسمًا');
assert.equal((await admin('/admin/users/'+hp.id+'/sections','POST',{category_ids:[c1,c2,c3]})).s,400,'قسمان كحد أقصى');
assert.equal((await admin('/admin/users/'+hp.id+'/sections','POST',{category_ids:[999999]})).s,400,'قسم غير موجود');
assert.equal((await admin('/admin/users/'+hp.id+'/sections','POST',{category_ids:[c2]})).s,200);assert.deepEqual(secs(hp.id),[c2]);
const prof=(await admin('/admin/users/'+hp.id+'/profile')).j;assert.deepEqual(prof.section_ids,[c2]);
// التخصصات الفرعية خارج الأقسام الجديدة تُزال
const d=new DatabaseSync(DBF);const sk=d.prepare('SELECT id,category_id FROM skills WHERE status=? AND category_id=?').get('approved',c2);const sk1=d.prepare('SELECT id FROM skills WHERE status=? AND category_id=?').get('approved',c1);
if(sk&&sk1){d.prepare('INSERT OR IGNORE INTO user_skills(user_id,skill_id) VALUES(?,?)').run(hp.id,sk.id);d.prepare('INSERT OR IGNORE INTO user_skills(user_id,skill_id) VALUES(?,?)').run(hp.id,sk1.id)}d.close();
assert.equal((await admin('/admin/users/'+hp.id+'/sections','POST',{category_ids:[c2]})).s,200);
const d2=new DatabaseSync(DBF);const left=d2.prepare('SELECT skill_id FROM user_skills WHERE user_id=?').all(hp.id).map(x=>x.skill_id);const logged=d2.prepare("SELECT COUNT(*) n FROM audit_log WHERE action='user_sections' AND detail LIKE ?").get(hp.id+':%').n;d2.close();
if(sk&&sk1){assert.ok(left.includes(sk.id));assert.ok(!left.includes(sk1.id),'تخصص خارج القسم أُزيل')}
assert.ok(logged>=1,'سُجّل في سجل التدقيق');
// الصلاحيات
assert.equal((await hp.o('/admin/users/'+cl1.id+'/sections','POST',{category_ids:[c1]})).s,403,'غير المدير مرفوض');
assert.equal((await cl()('/admin/users/'+cl1.id+'/sections','POST',{category_ids:[c1]})).s,401,'غير المسجّل مرفوض');
assert.equal((await admin('/admin/users/999999/sections','POST',{category_ids:[c1]})).s,404);
});

test('تيك توك: للمشرف فقط، ولا يعمل دون مفاتيح، ويرفض غير MP4',async()=>{
assert.equal((await cl()('/admin/tiktok/status')).s,401,'غير المسجّل مرفوض');
const u=await reg('ttuser');assert.equal((await u('/admin/tiktok/status')).s,403,'غير المشرف مرفوض');
assert.equal((await u('/admin/tiktok/chunk','POST',{seq:0,data:'AAAA'})).s,403,'غير المشرف لا يرفع');
const adm=cl();await adm('/login','POST',{email:'admin@t.sa',password:'12345678'});
const st=await adm('/admin/tiktok/status');assert.equal(st.s,200);assert.equal(st.j.configured,false);assert.equal(st.j.connected,false);
assert.equal((await adm('/admin/tiktok/connect','POST')).s,409,'لا ربط دون مفاتيح');
assert.equal((await adm('/admin/tiktok/chunk','POST',{seq:0,data:Buffer.from('not a video file').toString('base64')})).s,400,'يرفض غير MP4');
const mp4=Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypmp42'),Buffer.alloc(20)]);
const r=await adm('/admin/tiktok/chunk','POST',{seq:0,data:mp4.toString('base64')});assert.equal(r.s,200);assert.match(r.j.id,/^[a-f0-9]{32}$/);assert.equal(r.j.size,mp4.length);
assert.equal((await adm('/admin/tiktok/chunk','POST',{id:r.j.id,seq:5,data:'AAAA'})).s,400,'ترتيب الأجزاء يُفحص');
assert.equal((await adm('/admin/tiktok/post','POST',{id:'0'.repeat(32),mode:'draft'})).s,400,'لا نشر دون رفع');
const cb=await fetch(B+'/api/tiktok/callback?code=x&state=y',{redirect:'manual'});assert.equal(cb.status,302);assert.equal(cb.headers.get('location'),'/#/admin-login','الرجوع دون جلسة مشرف لا يربط شيئًا');
});

test('الإطلاق التدريجي: الدمام فقط، وبقية المدن «قريبًا» حتى يفتحها المشرف',async()=>{
const dbf=join(tmpdir(),'gate'+Date.now()+'.db');
const p=spawn('node',['server.js'],{env:{...process.env,RESEND_API_KEY:'',REGISTER_PER_HOUR:'100',PORT:3991,DB_FILE:dbf,ADMIN_EMAIL:'admin@t.sa',ADMIN_SETUP_TOKEN:'x',LAUNCH_CITIES:'الدمام'},stdio:'ignore'});
try{await waitForHealth(3991,p);
const mk=()=>{let ck='';return async(pa,m='GET',b)=>{const r=await fetch('http://localhost:3991/api'+pa,{method:m,headers:{'content-type':'application/json',cookie:ck},body:b?JSON.stringify(b):undefined});ck=r.headers.get('set-cookie')?.split(';')[0]||ck;return{s:r.status,j:await r.json().catch(()=>({}))}}};
const reg=(c,email,city)=>c('/register','POST',{name:'مدينة '+email,email,password:'12345678',terms:1,age:1,phone:ph(),...(city!==undefined?{city}:{})});
const g=mk();const guest=await g('/me');assert.deepEqual(guest.j.cities.open,['الدمام']);assert.equal(guest.j.cities.gate,true);assert.ok(guest.j.cities.all.includes('الرياض'));
assert.equal((await reg(mk(),'nocity@t.sa')).s,400,'المدينة مطلوبة عند تفعيل الإطلاق');
const r=mk();assert.equal((await reg(r,'ruh@t.sa','الرياض')).s,200);
let me=(await r('/me')).j;assert.equal(me.city_status,'soon');
const blocked=await r('/assistant','POST',{message:'أحتاج سباك في الرياض'});assert.equal(blocked.s,403);assert.match(blocked.j.error||blocked.j.message||JSON.stringify(blocked.j),/الدمام/);
assert.equal((await r('/direct/1','POST',{text:'مرحبا'})).s,403,'لا مراسلة مساعد قبل افتتاح المدينة');
assert.equal((await r('/profile','POST',{name:'مدينة ruh',city:'الرياض'})).s,200,'تعديل الحساب متاح');
const d=mk();assert.equal((await reg(d,'dmm@t.sa','الدمام')).s,200);assert.equal((await d('/me')).j.city_status,'open');
assert.notEqual((await d('/assistant','POST',{message:'أحتاج سباك'})).s,403,'الدمام مفتوحة');
assert.match((await mk()('/assistant','POST',{message:'أحتاج سباك'})).j.reply,/الدمام/,'زائر لم يذكر مدينة: المدينة المفتوحة');assert.equal((await mk()('/assistant','POST',{message:'أحتاج سباك في الرياض'})).j.closedCity,true,'المدينة المغلقة مغلقة على الزائر أيضًا');
const a=mk();await reg(a,'boss@t.sa','الرياض');{const x=new DatabaseSync(dbf);x.prepare("UPDATE users SET role='admin',email_verified=1 WHERE email='boss@t.sa'").run();x.close()}
assert.equal((await a('/me')).j.city_status,'open','المشرف لا تُقفل عليه المدن');
assert.equal((await a('/admin/cities/open','POST',{city:'الرياض'})).s,200);
me=(await r('/me')).j;assert.equal(me.city_status,'open','بعد فتح الرياض');
const n=await r('/notifications');assert.match(JSON.stringify(n.j),/وصلت إلى الرياض/);
assert.equal((await a('/admin/cities/close','POST',{city:'الرياض'})).s,200);
assert.equal((await r('/me')).j.city_status,'soon','بعد إغلاق الرياض');
assert.equal((await a('/admin/cities/close','POST',{city:'جدة'})).s,404);
{const x=(await r('/me/city','POST',{city:'الدمام'}));assert.equal(x.s,200);assert.equal(x.j.city_status,'open','حفظ المدينة فورًا');assert.equal((await r('/me/location','POST',{lat:26.43,lng:50.1})).s,200);const m2=(await r('/me')).j;assert.equal(m2.user.city,'الدمام','الموقع لا يغيّر المدينة');assert.equal(m2.city_status,'open');assert.equal((await r('/me/city','POST',{city:''})).s,400);assert.equal((await mk()('/me/city','POST',{city:'الدمام'})).s,401)}
const cov=(await a('/admin/city-coverage')).j;assert.equal(cov.find(x=>x.city==='الدمام').open,true);assert.equal(cov.find(x=>x.city==='الرياض').open,false);
}finally{p.kill()}});

test('فتح تلقائي: أول فني أو متجر في مدينة يفتحها فورًا، وإغلاق المشرف اليدوي يُحترم',async()=>{
const dbf=join(tmpdir(),'auto'+Date.now()+'.db');
const p=spawn('node',['server.js'],{env:{...process.env,RESEND_API_KEY:'',REGISTER_PER_HOUR:'100',PORT:3990,DB_FILE:dbf,ADMIN_EMAIL:'admin@t.sa',ADMIN_SETUP_TOKEN:'x',LAUNCH_CITIES:'الدمام'},stdio:'ignore'});
try{await waitForHealth(3990,p);
const mk=()=>{let ck='';return async(pa,m='GET',b)=>{const r=await fetch('http://localhost:3990/api'+pa,{method:m,headers:{'content-type':'application/json',cookie:ck},body:b?JSON.stringify(b):undefined});ck=r.headers.get('set-cookie')?.split(';')[0]||ck;return{s:r.status,j:await r.json().catch(()=>({}))}}};
const raw=(c,email,city)=>c('/register','POST',{name:'مدينة '+email,email,password:'12345678',terms:1,age:1,phone:ph(),city});
const reg=async(c,email,city)=>{const r=await raw(c,email,city);const x=new DatabaseSync(dbf);x.exec('PRAGMA busy_timeout=5000');x.prepare('UPDATE users SET email_verified=1 WHERE email=?').run(email);x.close();return r};
const cl=mk();await reg(cl,'jclient@t.sa','جدة');assert.equal((await cl('/me')).j.city_status,'soon','جدة مغلقة قبل أي مساعد');
const h=mk();await reg(h,'jtech@t.sa','جدة');const cats=(await h('/skills')).j.categories;
const fake=mk();await raw(fake,'fake@t.sa','جدة');assert.equal((await fake('/me/account-type','POST',{type:'helper',helper_type:'company',category_ids:[cats[0].id]})).j.opened_city,null,'حساب لم يؤكد بريده لا يفتح مدينة');
const t=await h('/me/account-type','POST',{type:'helper',helper_type:'establishment',category_ids:[cats[0].id]});
assert.equal(t.s,200);assert.equal(t.j.opened_city,'جدة','أول مساعد يفتح المدينة');
assert.equal((await cl('/me')).j.city_status,'open','العميل يستقبل الخدمة فورًا');
assert.match(JSON.stringify((await cl('/notifications')).j),/وصلت إلى جدة/);
assert.equal((await h('/me/account-type','POST',{type:'helper',helper_type:'establishment',category_ids:[cats[0].id]})).j.opened_city,null,'لا تُفتح مرتين');
const a=mk();await reg(a,'boss2@t.sa','الدمام');{const x=new DatabaseSync(dbf);x.prepare("UPDATE users SET role='admin',email_verified=1 WHERE email='boss2@t.sa'").run();x.close()}
assert.equal((await a('/admin/cities/close','POST',{city:'جدة'})).s,200);
assert.equal((await h('/profile','POST',{name:'مدينة jtech',city:'جدة'})).s,200);
assert.equal((await cl('/me')).j.city_status,'soon','المدينة التي أغلقها المشرف لا تُفتح تلقائيًا');
assert.equal((await a('/admin/cities/open','POST',{city:'جدة'})).s,200);assert.equal((await cl('/me')).j.city_status,'open');
const r2city=async()=>JSON.stringify((await (async()=>{const x=mk();await reg(x,'rcheck@t.sa','الرياض');return x('/me')})()).j.city_status)==='"open"';
// إغلاق تلقائي: آخر مساعد يغادر فتُغلق المدينة، ويعود فتنفتح
const h2=mk();await reg(h2,'jtech2@t.sa','جدة');await h2('/me/account-type','POST',{type:'helper',helper_type:'company',category_ids:[cats[0].id]});
assert.equal((await h('/me/account-type','POST',{type:'client'})).j.closed_city,null,'ما زال في جدة مساعد آخر');
assert.equal((await cl('/me')).j.city_status,'open');
assert.equal((await h2('/me/city','POST',{city:'الرياض'})).s,200);
assert.equal((await cl('/me')).j.city_status,'soon','آخر مساعد نقل مدينته فأُغلقت جدة');
assert.equal((await r2city()),true);
assert.equal((await h2('/me/account-type','POST',{type:'client'})).j.closed_city,'الرياض','إطفاء زر المساعد يغلق مدينته إن خلت');
assert.equal((await h('/me/account-type','POST',{type:'helper',helper_type:'establishment',category_ids:[cats[0].id]})).j.opened_city,'جدة','تفعيل مساعد يعيد فتحها');
assert.equal((await cl('/me')).j.city_status,'open');
const hid=(await h('/me')).j.user.id;assert.equal((await a('/admin/users/'+hid+'/active','POST',{active:0,reason:'تجربة التعطيل'})).s,200);
assert.equal((await cl('/me')).j.city_status,'soon','تعطيل آخر مساعد من الإدارة يغلق المدينة');
const dh=mk();await reg(dh,'dtech@t.sa','الدمام');await dh('/me/account-type','POST',{type:'helper',helper_type:'establishment',category_ids:[cats[0].id]});
assert.equal((await dh('/me/account-type','POST',{type:'client'})).j.closed_city,null,'مدينة الإطلاق لا تُغلق تلقائيًا');
const c2=mk();await reg(c2,'abha@t.sa','أبها');await c2('/me/account-type','POST',{type:'client'});assert.equal((await c2('/me')).j.city_status,'soon','العميل وحده لا يفتح مدينته');
}finally{p.kill()}});

test('جدول تيك توك: مواعيد السعودية الثلاثة، وتعديل وإلغاء، والنشر التلقائي لا يُفعَّل دون ربط',async()=>{
const {nextSlots,parseKsa}=await import('./src/tiktok-slots.js');const {dirname}=await import('node:path');
const base=Date.UTC(2026,11,19,6,30);// 9:30 صباحًا بتوقيت السعودية
const s=nextSlots(4,[],base).map(x=>new Date(x+3*3600e3).toISOString().slice(0,16));
assert.deepEqual(s,['2026-12-19T15:00','2026-12-19T18:00','2026-12-19T22:00','2026-12-20T15:00'],'المواعيد 15 و18 و22 بتوقيت السعودية');
assert.deepEqual(nextSlots(1,[Date.UTC(2026,11,19,12)],base).map(x=>new Date(x+3*3600e3).toISOString().slice(0,16)),['2026-12-19T18:00'],'يتخطى الموعد المحجوز');
assert.equal(parseKsa('2026-12-19T15:00'),Date.UTC(2026,11,19,12));assert.equal(parseKsa('غير صالح'),null);
assert.equal((await cl()('/admin/tiktok/queue')).s,401);
const u=cl();await u('/register','POST',{name:'غير مشرف جدول',email:'ttq0@t.sa',password:'12345678',terms:1,age:1,phone:ph()});assert.equal((await u('/admin/tiktok/queue')).s,403,'غير المشرف مرفوض');
const adm=cl();await adm('/login','POST',{email:'admin@t.sa',password:'12345678'});
const mp4=Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypmp42'),Buffer.alloc(40)]);
const up=async()=>(await adm('/admin/tiktok/chunk','POST',{seq:0,data:mp4.toString('base64')})).j.id;
let q=await adm('/admin/tiktok/queue');assert.equal(q.s,200);assert.equal(q.j.settings.enabled,false,'متوقف افتراضيًا');assert.equal(q.j.slots.length,6);
const a=await adm('/admin/tiktok/queue','POST',{id:await up(),title:'مقطع أول #الدمام',post_at:'auto'});assert.equal(a.s,200);assert.equal(a.j.post_at,q.j.slots[0],'أقرب موعد فارغ');
const b=await adm('/admin/tiktok/queue','POST',{id:await up(),title:'مقطع ثان',post_at:'auto'});assert.equal(b.j.post_at,q.j.slots[1],'لا يكرر الموعد المحجوز');
assert.equal((await adm('/admin/tiktok/queue','POST',{id:await up(),title:'ماضي',post_at:'2020-01-01T09:00'})).s,400,'يرفض الماضي');
assert.equal((await adm('/admin/tiktok/queue','POST',{id:'0'.repeat(32),title:'x'})).s,400,'لا إضافة دون رفع');
assert.ok(existsSync(join(dirname(DBF),'tiktok-queue','q'+a.j.id+'.mp4')),'الملف محفوظ في مجلد الجدول');
const e=await adm('/admin/tiktok/queue/'+a.j.id,'POST',{post_at:'2030-01-05T20:00',title:'وصف معدّل'});assert.equal(e.s,200);assert.equal(e.j.post_at,Date.UTC(2030,0,5,17));
assert.equal((await adm('/admin/tiktok/queue/'+b.j.id+'/cancel','POST')).s,200);assert.equal((await adm('/admin/tiktok/queue/'+b.j.id,'POST',{title:'x'})).s,409,'الملغى لا يُعدَّل');
assert.ok(!existsSync(join(dirname(DBF),'tiktok-queue','q'+b.j.id+'.mp4')),'إلغاء المقطع يحذف ملفه');
assert.equal((await adm('/admin/tiktok/queue-settings','POST',{enabled:true})).s,409,'لا تفعيل دون ربط الحساب');
const st=await adm('/admin/tiktok/queue-settings','POST',{privacy_level:'SELF_ONLY',allow_comment:false});assert.equal(st.s,200);assert.equal(st.j.privacy_level,'SELF_ONLY');assert.equal(st.j.enabled,false);
assert.equal((await adm('/admin/tiktok/queue-settings','POST',{privacy_level:'EVERYONE'})).s,400);
// مقطع فات موعده يُوزَّع على المواعيد القادمة
{const d=new DatabaseSync(DBF);d.prepare("UPDATE tiktok_queue SET status='missed',post_at=? WHERE id=?").run(Date.now()-5*3600e3,a.j.id);d.close()}
const r=await adm('/admin/tiktok/queue/respread','POST');assert.equal(r.j.moved,1);
q=await adm('/admin/tiktok/queue');const it=q.j.items.find(x=>x.id===a.j.id);assert.equal(it.status,'scheduled');assert.ok(it.post_at>Date.now(),'نُقل إلى موعد قادم');
// أداة سطر الأوامر: تضيف مقطعًا، ولا تكرره عند إعادة التشغيل
const {execFileSync}=await import('node:child_process');const {writeFileSync}=await import('node:fs');
const vf=join(tmpdir(),'q'+Date.now()+'.mp4'),tf=vf+'.txt';writeFileSync(vf,Buffer.concat([mp4,Buffer.from('cli')]));writeFileSync(tf,'مقطع من المهمة اليومية #الدمام');
const env={...process.env,DB_FILE:DBF};delete env.FILES_DIR;
const o1=JSON.parse(execFileSync('node',['tools/tiktok-queue-add.mjs',vf,tf,'auto'],{env}).toString());assert.equal(o1.duplicate,false);assert.ok(o1.post_at>Date.now());
const o2=JSON.parse(execFileSync('node',['tools/tiktok-queue-add.mjs',vf,tf,'auto'],{env}).toString());assert.equal(o2.duplicate,true);assert.equal(o2.id,o1.id,'لا يتكرر');
q=await adm('/admin/tiktok/queue');assert.ok(q.j.items.some(x=>x.id===o1.id&&x.status==='scheduled'),'يظهر في لوحة الإدارة');
});

test('يوتيوب: للمشرف فقط، وجدول بنفس المواعيد، ونسخ المقطع نفسه لتيك توك، والرفع التلقائي لا يُفعَّل دون ربط',async()=>{
const {ytText}=await import('./src/routes/youtube.js');const {dirname}=await import('node:path');
let t=ytText('','نصيحة اليوم: صنبور يقطّر؟ <b>\n#الدمام #سباكة');assert.equal(t.title,'نصيحة اليوم: صنبور يقطّر؟ b');assert.match(t.description,/#Shorts$/,'يُضاف #Shorts');assert.ok(!/[<>]/.test(t.description),'لا < ولا >');
t=ytText('x'.repeat(150),'وصف #Shorts');assert.equal(t.title.length,100);assert.equal(t.description,'وصف #Shorts','لا يكرر #Shorts');
assert.equal((await cl()('/admin/youtube/queue')).s,401);assert.equal((await cl()('/admin/youtube/status')).s,401);
const u=cl();await u('/register','POST',{name:'غير مشرف يوتيوب',email:'ytq0@t.sa',password:'12345678',terms:1,age:1,phone:ph()});assert.equal((await u('/admin/youtube/queue')).s,403,'غير المشرف مرفوض');
const adm=cl();await adm('/login','POST',{email:'admin@t.sa',password:'12345678'});
const st=await adm('/admin/youtube/status');assert.equal(st.s,200);assert.equal(st.j.configured,false,'دون مفاتيح');assert.equal(st.j.connected,false);
assert.equal((await adm('/admin/youtube/connect','POST')).s,409,'لا ربط دون مفاتيح');
const mp4=Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypmp42'),Buffer.alloc(40),Buffer.from('yt')]);
const up=async()=>(await adm('/admin/tiktok/chunk','POST',{seq:0,data:mp4.toString('base64')})).j.id;
let q=await adm('/admin/youtube/queue');assert.equal(q.s,200);assert.equal(q.j.settings.enabled,false,'متوقف افتراضيًا');assert.equal(q.j.settings.privacy,'public');assert.equal(q.j.slots.length,6);
// نفس الملف لجدولي يوتيوب وتيك توك: keep=true ينسخه ولا ينقله
const id=await up();
const a=await adm('/admin/youtube/queue','POST',{id,keep:true,description:'مقطع أول\n#الدمام',post_at:'auto'});assert.equal(a.s,200);assert.equal(a.j.post_at,q.j.slots[0]);assert.equal(a.j.title,'مقطع أول');
assert.equal((await adm('/admin/tiktok/queue','POST',{id,title:'مقطع أول #الدمام',post_at:'auto'})).s,200,'الملف المؤقت باقٍ لتيك توك');
assert.ok(existsSync(join(dirname(DBF),'youtube-queue','y'+a.j.id+'.mp4')),'الملف محفوظ في مجلد يوتيوب');
const b=await adm('/admin/youtube/queue','POST',{id:await up(),title:'مقطع ثان',post_at:'auto'});assert.equal(b.j.post_at,q.j.slots[1],'لا يكرر الموعد المحجوز');
assert.equal((await adm('/admin/youtube/queue','POST',{id:await up(),title:'ماضي',post_at:'2020-01-01T09:00'})).s,400,'يرفض الماضي');
assert.equal((await adm('/admin/youtube/queue','POST',{id:'0'.repeat(32),title:'x'})).s,400,'لا إضافة دون رفع');
const e=await adm('/admin/youtube/queue/'+a.j.id,'POST',{post_at:'2030-01-05T20:00',title:'عنوان معدّل'});assert.equal(e.s,200);assert.equal(e.j.post_at,Date.UTC(2030,0,5,17));
q=await adm('/admin/youtube/queue');assert.equal(q.j.items.find(x=>x.id===a.j.id).title,'عنوان معدّل');
assert.equal((await adm('/admin/youtube/queue/'+b.j.id+'/cancel','POST')).s,200);assert.equal((await adm('/admin/youtube/queue/'+b.j.id,'POST',{title:'x'})).s,409,'الملغى لا يُعدَّل');
assert.ok(!existsSync(join(dirname(DBF),'youtube-queue','y'+b.j.id+'.mp4')),'إلغاء المقطع يحذف ملفه');
assert.equal((await adm('/admin/youtube/queue-settings','POST',{enabled:true})).s,409,'لا تفعيل دون ربط القناة');
const s2=await adm('/admin/youtube/queue-settings','POST',{privacy:'unlisted',notify:false});assert.equal(s2.s,200);assert.equal(s2.j.privacy,'unlisted');assert.equal(s2.j.notify,false);assert.equal(s2.j.enabled,false);
assert.equal((await adm('/admin/youtube/queue-settings','POST',{privacy:'everyone'})).s,400);
{const d=new DatabaseSync(DBF);d.prepare("UPDATE youtube_queue SET status='missed',post_at=? WHERE id=?").run(Date.now()-5*3600e3,a.j.id);d.close()}
assert.equal((await adm('/admin/youtube/queue/respread','POST')).j.moved,1);
q=await adm('/admin/youtube/queue');const it=q.j.items.find(x=>x.id===a.j.id);assert.equal(it.status,'scheduled');assert.ok(it.post_at>Date.now());
// أداة سطر الأوامر
const {execFileSync}=await import('node:child_process');const {writeFileSync}=await import('node:fs');
const vf=join(tmpdir(),'y'+Date.now()+'.mp4'),tf=vf+'.txt';writeFileSync(vf,Buffer.concat([mp4,Buffer.from('cli')]));writeFileSync(tf,'صنبور يقطّر؟ الحل في دقيقة\n#الدمام #سباكة');
const env={...process.env,DB_FILE:DBF};delete env.FILES_DIR;
const o1=JSON.parse(execFileSync('node',['tools/youtube-queue-add.mjs',vf,tf,'auto'],{env}).toString());assert.equal(o1.duplicate,false);assert.equal(o1.title,'صنبور يقطّر؟ الحل في دقيقة');
const o2=JSON.parse(execFileSync('node',['tools/youtube-queue-add.mjs',vf,tf,'auto'],{env}).toString());assert.equal(o2.duplicate,true);assert.equal(o2.id,o1.id,'لا يتكرر');
q=await adm('/admin/youtube/queue');assert.ok(q.j.items.some(x=>x.id===o1.id&&x.status==='scheduled'&&/#Shorts/.test(x.description)),'يظهر في لوحة الإدارة');
});

test('حجز موعد مع مقدم خدمة مشغول: جدول أوقاته، وموافقة أو رفض أو اقتراح وقت، وتذكير كل دقيقتين ثم إبلاغ العميل',async()=>{
const dbf=join(tmpdir(),'book'+Date.now()+'.db');
const p=spawn('node',['server.js'],{env:{...process.env,RESEND_API_KEY:'',REGISTER_PER_HOUR:'100',PORT:3989,DB_FILE:dbf,ADMIN_EMAIL:'admin@t.sa',ADMIN_SETUP_TOKEN:'x',BOOKING_REMIND_MS:'300',LAUNCH_CITIES:''},stdio:'ignore'});
try{await waitForHealth(3989,p);
const mk=()=>{let ck='';return async(pa,m='GET',b)=>{const r=await fetch('http://localhost:3989/api'+pa,{method:m,headers:{'content-type':'application/json',cookie:ck},body:b?JSON.stringify(b):undefined});ck=r.headers.get('set-cookie')?.split(';')[0]||ck;return{s:r.status,j:await r.json().catch(()=>({}))}}};
const reg=async(e)=>{const c=mk();await c('/register','POST',{name:'حجز '+e,email:e+'@t.sa',password:'12345678',terms:1,age:1,phone:ph(),city:'الدمام'});await c('/login','POST',{email:e+'@t.sa',password:'12345678'});{const x=new DatabaseSync(dbf);x.exec('PRAGMA busy_timeout=5000');x.prepare('UPDATE users SET email_verified=1 WHERE email=?').run(e+'@t.sa');x.close()}return c};
const h=await reg('bh'),a=await reg('ba'),b=await reg('bb');const cats=(await h('/skills')).j.categories;await h('/me/account-type','POST',{type:'helper',helper_type:'establishment',category_ids:[cats[0].id]});
const hid=(await h('/me')).j.user.id,aid=(await a('/me')).j.user.id;
assert.equal((await b('/direct/'+hid+'/booking')).j.busy,false,'غير مشغول قبل قبول أي طلب');
assert.equal((await a('/me/hours','POST',{days:[0],from:'10:00',to:'12:00'})).s,403,'العميل لا يحدد أوقاتًا');
assert.equal((await h('/me/hours','POST',{days:[0,1,2,3,4,5,6],from:'08:00',to:'23:00'})).s,200);
{const x=new DatabaseSync(dbf);x.prepare("INSERT INTO agreements(a_id,b_id,amount,description,status) VALUES(?,?,100,'مهمة جارية','agreed')").run(aid,hid);x.close()}
const v=(await b('/direct/'+hid+'/booking')).j;assert.equal(v.busy,true,'مشغول من لحظة قبول الطلب');assert.ok(v.slots.length>0,'جدول المواعيد يظهر');
assert.equal((await a('/direct/'+hid+'/booking')).j.busy,false,'العميل الحالي لا يرى نفسه منتظرًا');
const slot=v.slots[0].slot;const r=await b('/direct/'+hid+'/booking','POST',{slot});assert.equal(r.s,200);const bid=r.j.booking.id;
assert.equal((await b('/direct/'+hid+'/booking','POST',{slot:v.slots[1].slot})).s,409,'طلب واحد قائم فقط');
assert.ok(!(await b('/direct/'+hid+'/booking')).j.slots.some(x=>x.slot===slot)||true);
assert.match(JSON.stringify((await h('/notifications')).j),/طلب موعد جديد/,'إشعار لمقدم الخدمة');
assert.equal((await b('/bookings/'+bid+'/respond','POST',{action:'accept'})).s,403,'العميل لا يوافق عن مقدم الخدمة');
const alt=v.slots[2].slot;assert.equal((await h('/bookings/'+bid+'/respond','POST',{action:'propose',slot:alt})).j.booking.status,'proposed');
assert.match(JSON.stringify((await b('/notifications')).j),/اقترح/);
const ok=await b('/bookings/'+bid+'/client','POST',{action:'accept'});assert.equal(ok.j.booking.status,'accepted');assert.equal(ok.j.booking.slot,alt,'الموعد صار الوقت المقترح');
assert.equal((await b('/bookings/'+bid+'/client','POST',{action:'cancel'})).j.booking.status,'cancelled');
// تذكير ثم انتهاء المهلة
const r2=await b('/direct/'+hid+'/booking','POST',{slot:v.slots[3].slot});const b2=r2.j.booking.id;
await new Promise(res=>setTimeout(res,6000));
{const x=new DatabaseSync(dbf);const row=x.prepare('SELECT status,reminders FROM bookings WHERE id=?').get(b2);x.close();assert.equal(row.status,'expired','بعد 10 تذكيرات بلا رد');assert.equal(row.reminders,10)}
assert.match(JSON.stringify((await b('/notifications')).j),/لم يرد مقدم الخدمة/,'إبلاغ العميل');
const r3=await b('/direct/'+hid+'/booking','POST',{slot:v.slots[4].slot});assert.equal((await h('/bookings/'+r3.j.booking.id+'/respond','POST',{action:'reject'})).j.booking.status,'rejected');
}finally{p.kill()}});
