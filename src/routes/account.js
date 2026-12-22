
import {cityGate, cityStatus, openedCities, autoOpenCity, cityRecheck} from '../core.js';
import {SA_CITIES} from '../saudi-cities.js';
import {openRegion, attachShop, supAssignments} from '../regions.js';
import {DatabaseSync} from 'node:sqlite';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {pushEndpointOk} from '../push-crypto.js';
import {notifySignup, hashAsync, checkAsync, pushTest, pushCfg, pushKeyProblem, macOf, route, PORT, db, all, normAr, seedSkills, seedSections, err, tx, hash, check, notify, chatUnreadOf, bal, award, audit, startSession, userOf, need, adm, str, num, R, ADMIN, get, run, SET, restricted, PV, TERMS_VERSION, VERIFY_REQUIRED, cleanSections, hesc, issueVerify, own, pledgeBody, resolveSkills, saveSections, saveSpecialties, sendMail, sha, hitOr429, hx, otpCode, otpLocked, otpFail} from '../core.js';

const normPhoneInput=v=>String(v||'').replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-0x660)).replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-0x6f0)).replace(/[\s-]/g,'');
const checkPhone=v=>{const p=normPhoneInput(v);if(!/^\d+$/.test(p))throw err(400,'رقم الجوال يجب أن يحتوي على أرقام فقط');if(p.length!==10)throw err(400,'رقم الجوال يجب أن يكون 10 أرقام بالضبط');if(!p.startsWith('05'))throw err(400,'رقم الجوال يجب أن يبدأ بـ 05');return p};
// رسالة واحدة للجوال والبريد المكررين: لا تؤكد لمن يجرّب أن الرقم أو البريد له حساب
const DUP='تعذّر إنشاء الحساب بهذه البيانات. إن كان لديك حساب فسجّل الدخول أو استعد كلمة المرور';
// السجل التجاري اختياري وقت التسجيل، ويبقى «قيد المراجعة» حتى توثّقه الإدارة
const crNumber=v=>{const n=normPhoneInput(v);if(!n)return null;if(!/^\d{10}$/.test(n))throw err(400,'السجل التجاري يتكون من 10 أرقام');return n};
export {checkPhone, crNumber};
// region: رمز المنطقة من بطاقة المشرف. يجعل الحساب حساب محل، ويحدد مدينته، وينسبه إلى المنطقة ومشرفها
route('POST','/register',async c=>{hitOr429('reg|'+c.ip,+(process.env.REGISTER_PER_HOUR)||20);const b=c.b,region=b.region?openRegion(b.region):null,name=str(b.name,2,60,'الاسم'),email=str(b.email,5,120,'البريد').toLowerCase(),city=region?region.city:str(b.city||'',0,60,'المدينة');if(cityGate()&&!city.trim())throw err(400,'اختر مدينتك');
if(!/^\S+@\S+\.\S+$/.test(email))throw err(400,'البريد غير صالح');str(b.password,8,100,'كلمة المرور');if(!/^[^\s@<>\"'`]+@[^\s@<>\"'`]+\.[^\s@<>\"'`]+$/.test(email))throw err(400,'البريد الإلكتروني غير صالح');if(!b.terms)throw err(400,'يجب قبول الشروط وسياسة الخصوصية');if(!b.age)throw err(400,'التسجيل متاح لمن عمره 18 سنة فأكثر');
const acct=region||b.account_type==='helper'?'helper':'client',cr=acct==='helper'?crNumber(b.cr_number):null,spec=b.skill_ids!==undefined?resolveSkills(b.skill_ids):null,secIds=spec?spec.catIds:cleanSections(b.category_ids);if(acct==='helper'&&!secIds.length)throw err(400,'اختر قسمًا واحدًا على الأقل لتقديم الخدمات');if(acct==='client'&&secIds.length)throw err(400,'الأقسام للمساعدين فقط');const hty=['establishment','company'].includes(b.helper_type)?b.helper_type:null;if(acct==='helper'&&!hty)throw err(400,'التسجيل متاح للمؤسسات والشركات فقط');const phone=checkPhone(b.phone);if(get('SELECT 1 x FROM users WHERE phone=?',phone))throw err(400,DUP);const passHash=await hashAsync(String(b.password));let id;try{id=Number(run('INSERT INTO users(name,email,pass,city,role,account_type,email_verified,marketing_opt_in,marketing_opt_in_at) VALUES(?,?,?,?,?,?,?,?,?)',name,email,passHash,city,'user',acct,VERIFY_REQUIRED?0:1,b.marketing?1:0,b.marketing?new Date().toISOString():null).lastInsertRowid)}catch{throw err(400,DUP)}
if(acct==='helper'){run('UPDATE users SET helper_type=?,cr_number=? WHERE id=?',hty,cr,id)}
// نسبة العميل إلى المحل الذي مسح بطاقته QR: المحل يجب أن يكون مساعدًا مفعّلًا، ولا يمنع رمز غير صالح التسجيل
const shopRow=/^\d{1,9}$/.test(String(b.ref||''))?get("SELECT id FROM users WHERE id=? AND account_type='helper' AND active=1",Number(b.ref)):null;
if(shopRow&&shopRow.id!==id)run("UPDATE users SET referred_by=?,referred_at=datetime('now') WHERE id=?",shopRow.id,id);
run("UPDATE users SET age_ok=1,terms_version=?,terms_at=datetime('now') WHERE id=?",TERMS_VERSION,id);try{run('UPDATE users SET phone=? WHERE id=?',phone,id)}catch{run('DELETE FROM users WHERE id=?',id);throw err(400,DUP)}if(spec)saveSpecialties(id,spec.skillIds,spec.catIds);else saveSections(id,secIds);if(region)attachShop(id,region);notifySignup(id);autoOpenCity(id);if(VERIFY_REQUIRED)issueVerify(id,email).then(ok=>{if(!ok)console.error('verify: تعذّر إرسال رابط التفعيل عند التسجيل، المستخدم',id)}).catch(e=>console.error('verify:',e.message));startSession(c.res,id);return{ok:1}});
// مسح بطاقة محل: عام (بلا تسجيل دخول)، ويُحدّ لكل عنوان حتى لا يُرفع الإحصاء بالتكرار
route('POST','/shops/(\\d+)/scan',c=>{hitOr429('scan|'+c.ip,120);const shop=get("SELECT id FROM users WHERE id=? AND account_type='helper' AND active=1",+c.p[0]);if(shop)run('INSERT INTO shop_scans(shop_id) VALUES(?)',shop.id);return{ok:shop?1:0}});
route('POST','/login',async c=>{const email=String(c.b.email||'').toLowerCase(),k=c.ip+'|'+email;let f=get('SELECT n,t FROM login_attempts WHERE k=?',k)||{n:0,t:Date.now()};if(Date.now()-f.t>9e5)f={n:0,t:Date.now()};
if(f.n>=8)throw err(429,'محاولات كثيرة، حاول بعد قليل');const ipK=c.ip+'|*',fi=get('SELECT n,t FROM login_attempts WHERE k=?',ipK);if(fi&&fi.n>=40&&Date.now()-fi.t<9e5)throw err(429,'محاولات كثيرة من هذا الجهاز، حاول بعد قليل');const u=get('SELECT * FROM users WHERE email=?',email);
// نحجز المحاولة قبل التحقق: التحقق غير متزامن، فبدون الحجز المسبق يمكن لطلبات متوازية تجاوز حد المحاولات
const fi2=fi&&Date.now()-fi.t<9e5?fi:{n:0,t:Date.now()};run('INSERT INTO login_attempts(k,n,t) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET n=excluded.n,t=excluded.t',k,f.n+1,f.t);run('INSERT INTO login_attempts(k,n,t) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET n=excluded.n,t=excluded.t',ipK,fi2.n+1,fi2.t);
if(!u||!(await checkAsync(String(c.b.password||''),u.pass)))throw err(401,'البريد أو كلمة المرور غير صحيحة');
run('UPDATE login_attempts SET n=MAX(0,n-1) WHERE k=?',ipK); // نجح الدخول: لا يُحسب على عداد العنوان
if(!u.active)throw err(403,'الحساب معطّل');run('DELETE FROM login_attempts WHERE k=?',k);startSession(c.res,u.id);return{ok:1}});
route('POST','/logout',c=>{run('DELETE FROM sessions WHERE token=?',sha(c.tok||''));return{ok:1}});
route('GET','/me',c=>{const cities={gate:cityGate(),open:openedCities(),all:SA_CITIES};return c.u?{user:c.u,supervisor:supAssignments(c.u).length>0,unread:get('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND read=0',c.u.id).n,chatUnread:chatUnreadOf(c.u.id),city_status:cityStatus(c.u),cities}:{user:null,cities}});
route('POST','/me/location',c=>{const u=need(c);if(c.b.clear){run('UPDATE users SET lat=NULL,lng=NULL WHERE id=?',u.id);if(u.account_type==='helper')run('UPDATE users SET map_url=NULL WHERE id=?',u.id);return{ok:1,cleared:1}}
const lat=Number(c.b.lat),lng=Number(c.b.lng);if(!Number.isFinite(lat)||!Number.isFinite(lng)||lat<-90||lat>90||lng<-180||lng>180)throw err(400,'إحداثيات الموقع غير صالحة');
const la=Math.round(lat*1e5)/1e5,ln=Math.round(lng*1e5)/1e5;run('UPDATE users SET lat=?,lng=? WHERE id=?',la,ln,u.id);
if(u.account_type==='helper')run('UPDATE users SET map_url=? WHERE id=?','https://www.google.com/maps?q='+la+','+ln,u.id);return{ok:1,lat:la,lng:ln}});
route('POST','/me/city',c=>{const u=need(c),city=str(c.b.city||'',1,60,'المدينة').trim();if(!city)throw err(400,'اختر مدينتك');run('UPDATE users SET city=? WHERE id=?',city,u.id);cityRecheck(u.id,u.city);return{ok:1,city,city_status:cityStatus({...u,city})}});
route('POST','/profile',c=>{const u=need(c),ph=String(c.b.phone||'').replace(/[\s-]/g,'');
let phone=null;if(normPhoneInput(ph)){phone=checkPhone(ph)}
const ad=str(c.b.address||'',0,200,'العنوان');
let mu;if(c.b.map_url!==undefined){mu=String(c.b.map_url||'').trim();if(mu){let x;try{x=new URL(mu)}catch{throw err(400,'رابط الموقع غير صالح')}const okH=['google.com','www.google.com','maps.google.com','google.com.sa','www.google.com.sa','maps.app.goo.gl','goo.gl'].includes(x.hostname);if(x.protocol!=='https:'||!okH||mu.length>500)throw err(400,'ألصق رابط موقعك من خرائط قوقل (يبدأ بـ https://maps.app.goo.gl أو https://www.google.com/maps)')}}
let sa;if(c.b.short_address!==undefined){sa=String(c.b.short_address||'').replace(/\s/g,'').toUpperCase();if(sa&&!/^[A-Z]{4}\d{4}$/.test(sa))throw err(400,'العنوان المختصر: 4 أحرف إنجليزية ثم 4 أرقام مثل ABCD1234')}
run('UPDATE users SET name=?,city=COALESCE(?,city),phone=COALESCE(?,phone),address=COALESCE(?,address) WHERE id=?',str(c.b.name,2,60,'الاسم'),c.b.city===undefined?null:str(c.b.city,0,60,'المدينة'),phone,ad||null,u.id);if(sa!==undefined)run('UPDATE users SET short_address=? WHERE id=?',sa||null,u.id);if(mu!==undefined)run('UPDATE users SET map_url=? WHERE id=?',mu||null,u.id);if(c.b.city!==undefined)cityRecheck(u.id,u.city);return{ok:1}});
route('GET','/pledge',c=>{const u=need(c),s=SET();return{ready:!!(s.org_name&&s.org_cr&&s.dispute_clause),accepted:!!get('SELECT 1 x FROM pledges WHERE user_id=? AND version=?',u.id,PV),org:s.org_name||'',org_cr:s.org_cr||'',body:pledgeBody(s)}});
route('POST','/pledge',c=>{const u=need(c),s=SET();if(!(s.org_name&&s.org_cr&&s.dispute_clause))throw err(400,'التعهد غير مفعّل بعد، تواصل مع الإدارة');if(!c.b.accept)throw err(400,'يجب تحديد الموافقة');
if(get('SELECT 1 x FROM pledges WHERE user_id=? AND version=?',u.id,PV))return{ok:1};
const name=str(c.b.name,2,60,'الاسم');
const text=`تعهد والتزام بسداد عمولة المنصة\n\nالمتعهِّد: ${name}.\nلصالح: ${s.org_name}، سجل تجاري رقم ${s.org_cr}، مالكة منصة «مُصلح».\n\n﴿وَأَوْفُوا بِالْعَهْدِ إِنَّ الْعَهْدَ كَانَ مَسْئُولًا﴾\n\n${pledgeBody(s)}`;
tx(()=>{run('UPDATE users SET name=? WHERE id=?',name,u.id);run('INSERT INTO pledges(user_id,version,ip,ua,text) VALUES(?,?,?,?,?)',u.id,PV,`${c.ip}`,String(c.ua||'').slice(0,200),text)});return{ok:1}});
route('POST','/me/account-type',c=>tx(()=>{const u=need(c),t=c.b.type;if(!['client','helper'].includes(t))throw err(400,'نوع غير صالح');
if(t==='helper'){const ht=['establishment','company'].includes(c.b.helper_type)?c.b.helper_type:null;if(!ht)throw err(400,'التسجيل متاح للمؤسسات والشركات فقط');run('UPDATE users SET helper_type=? WHERE id=?',ht,u.id);if(c.b.skill_ids!==undefined){const sp=resolveSkills(c.b.skill_ids);if(!sp.skillIds.length)throw err(400,'اختر تخصصًا واحدًا على الأقل');run("UPDATE users SET account_type='helper' WHERE id=?",u.id);saveSpecialties(u.id,sp.skillIds,sp.catIds);return{ok:1,opened_city:autoOpenCity(u.id)}}const ids=cleanSections(c.b.category_ids);if(!ids.length)throw err(400,'اختر قسمًا واحدًا على الأقل لتقديم الخدمات');run("UPDATE users SET account_type='helper' WHERE id=?",u.id);saveSections(u.id,ids);return{ok:1,opened_city:autoOpenCity(u.id)}}
run("UPDATE users SET account_type='client' WHERE id=?",u.id);run('DELETE FROM user_sections WHERE user_id=?',u.id);return{ok:1,closed_city:cityRecheck(u.id,u.city)}}));
const ownImage=(u,id)=>{const a=own(u,id);if(!a)throw err(400,'أرفق صورة');if(!/^image\//.test(get('SELECT mime FROM attachments WHERE id=?',a).mime))throw err(400,'يجب أن تكون الشهادة صورة');return a};
route('POST','/me/cr',c=>tx(()=>{const u=need(c);const h=get('SELECT account_type,helper_type FROM users WHERE id=?',u.id);if(!h||h.account_type!=='helper'||!['establishment','company'].includes(h.helper_type))throw err(403,'السجل التجاري متاح للمؤسسات والشركات فقط');const cn=String(c.b.cr_number||'').replace(/\s/g,'');if(!/^\d{10}$/.test(cn))throw err(400,'السجل التجاري يتكون من 10 أرقام');run('UPDATE users SET cr_number=?,cr_verified=0 WHERE id=?',cn,u.id);return{ok:1}}));
route('GET','/me/export',c=>{const u=need(c);return{exported_at:new Date().toISOString(),profile:get('SELECT name,email,city,phone,address,bio,role,account_type,created_at,terms_version,terms_at FROM users WHERE id=?',u.id),
direct_messages:all('SELECT * FROM direct_messages WHERE from_id=? OR to_id=?',u.id,u.id),pledges:all('SELECT version,text,accepted_at FROM pledges WHERE user_id=?',u.id),points:all('SELECT * FROM points_ledger WHERE user_id=?',u.id),
specialties:all('SELECT s.name FROM user_skills us JOIN skills s ON s.id=us.skill_id WHERE us.user_id=?',u.id).map(x=>x.name)}});
route('GET','/me/specialties',c=>{const u=need(c);return all('SELECT skill_id FROM user_skills WHERE user_id=?',u.id).map(x=>x.skill_id)});
route('GET','/me/sections',c=>{const u=need(c);return all('SELECT category_id FROM user_sections WHERE user_id=?',u.id).map(x=>x.category_id)});
route('POST','/me/sections',c=>tx(()=>{const u=need(c);if(u.account_type!=='helper')throw err(403,'الأقسام للمساعدين فقط');if(c.b.skill_ids!==undefined){const sp=resolveSkills(c.b.skill_ids);if(!sp.skillIds.length)throw err(400,'اختر تخصصًا واحدًا على الأقل');saveSpecialties(u.id,sp.skillIds,sp.catIds);return{ok:1}}const ids=cleanSections(c.b.category_ids);if(!ids.length)throw err(400,'اختر قسمًا واحدًا على الأقل');saveSections(u.id,ids);return{ok:1}}));
route('POST','/me/bio',c=>{const u=need(c);run('UPDATE users SET bio=? WHERE id=?',str(c.b.bio||'',0,500,'النبذة')||null,u.id);return{ok:1}});
const saveExtra=(uid,kind,number,att)=>run("INSERT INTO helper_extra(user_id,kind,number,attachment_id,updated_at) VALUES(?,?,?,?,datetime('now')) ON CONFLICT(user_id,kind) DO UPDATE SET number=excluded.number,attachment_id=excluded.attachment_id,updated_at=excluded.updated_at",uid,kind,number,att);
route('POST','/me/extra',c=>tx(()=>{const u=need(c);const h=get('SELECT account_type FROM users WHERE id=?',u.id);if(h?.account_type!=='helper')throw err(403,'الأوراق الرسمية للمساعدين فقط');const kind=c.b.kind;if(!['logo','org'].includes(kind))throw err(400,'نوع ورقة غير صالح');const prev=get('SELECT attachment_id FROM helper_extra WHERE user_id=? AND kind=?',u.id,kind);const att=c.b.attachment_id?ownImage(u,c.b.attachment_id):(prev?prev.attachment_id:null);
if(kind==='org'){const name=str(c.b.number,2,120,'اسم المؤسسة أو الشركة');saveExtra(u.id,kind,name,null);return{ok:1}}
if(!att)throw err(400,'أرفق شعار المساعد');
if(kind==='logo'){saveExtra(u.id,kind,null,att);return{ok:1}}
}));
// العرض المميز للمساعد: 3 صور ومقطع فيديو واحد. يُخزَّن في الإعدادات، وتُوسَّع الحصص لاحقًا من هنا فقط.
const SHOW_LIMIT={photo:3};
const showKey=uid=>'showcase:'+uid;
const showList=uid=>{const r=get('SELECT value FROM settings WHERE key=?',showKey(uid));try{return JSON.parse(r?.value||'[]')}catch{return[]}};
const showKind=()=>'photo';
const showSave=(uid,list)=>run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",showKey(uid),JSON.stringify(list));
route('POST','/me/showcase',c=>{const u=need(c);const h=get('SELECT account_type FROM users WHERE id=?',u.id);if(h?.account_type!=='helper')throw err(403,'العرض المميز للمساعدين فقط');const at=own(u,c.b.attachment_id);if(!at)throw err(400,'أرفق صورة');if(!/^image\//.test(get('SELECT mime FROM attachments WHERE id=?',at)?.mime||''))throw err(400,'الملف يجب أن يكون صورة');const list=showList(u.id);if(list.includes(at))return{ok:1};if(list.length>=SHOW_LIMIT.photo)throw err(400,'الحد الأقصى 3 صور في العرض المميز');showSave(u.id,[...list,at]);return{ok:1}});
route('GET','/me/showcase',c=>{const u=need(c);return showList(u.id).map(id=>({attachment_id:id,mime:get('SELECT mime FROM attachments WHERE id=?',id)?.mime||''}))});
route('POST','/me/showcase/delete',c=>{const u=need(c);const at=+c.b.attachment_id;showSave(u.id,showList(u.id).filter(x=>x!==at));return{ok:1}});
route('POST','/me/portfolio',c=>{const u=need(c);if(get('SELECT COUNT(*) n FROM portfolio WHERE user_id=?',u.id).n>=20)throw err(400,'الحد الأقصى 20 صورة');const at=own(u,c.b.attachment_id);if(!at)throw err(400,'أرفق صورة');if(!/^image\//.test(get('SELECT mime FROM attachments WHERE id=?',at).mime||''))throw err(400,'المعرض للصور فقط');const cap=str(c.b.caption||'',0,120,'الوصف');run('INSERT INTO portfolio(user_id,attachment_id,caption,kind) VALUES(?,?,?,?)',u.id,at,cap||null,'photo');return{ok:1}});
route('POST','/me/avatar',c=>{const u=need(c);const at=own(u,c.b.attachment_id);if(!at)throw err(400,'أرفق صورة');const mime=get('SELECT mime FROM attachments WHERE id=?',at).mime;if(!/^image\//.test(mime))throw err(400,'الصورة الشخصية يجب أن تكون صورة');run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value','avatar:'+u.id,String(at));return{ok:1}});
route('POST','/me/cover',c=>{const u=need(c);const at=own(u,c.b.attachment_id);if(!at)throw err(400,'أرفق صورة');const mime=get('SELECT mime FROM attachments WHERE id=?',at).mime;if(!/^image\//.test(mime))throw err(400,'صورة الغلاف يجب أن تكون صورة');run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value','cover:'+u.id,String(at));return{ok:1}});
route('POST','/me/avatar/delete',c=>{const u=need(c);run('DELETE FROM settings WHERE key=?','avatar:'+u.id);return{ok:1}});
route('POST','/me/portfolio/(\\d+)/delete',c=>{const u=need(c);run('DELETE FROM portfolio WHERE id=? AND user_id=?',+c.p[0],u.id);return{ok:1}});
route('POST','/me/delete',c=>tx(()=>{const u=need(c),pw=String(c.b.password||'');if(c.b.confirm!=='حذف')throw err(400,'اكتب كلمة «حذف» للتأكيد');
if(!check(pw,get('SELECT pass FROM users WHERE id=?',u.id).pass))throw err(403,'كلمة المرور غير صحيحة');
if(get("SELECT 1 x FROM agreements WHERE (a_id=? OR b_id=?) AND status NOT IN ('completed','cancelled')",u.id,u.id)||get("SELECT 1 x FROM agreement_commissions WHERE helper_id=? AND status='due'",u.id))throw err(409,'لا يمكن حذف الحساب وعليك اتفاقات أو مهام مفتوحة أو عمولات مستحقة. أكملها أو تواصل مع الدعم أولًا.');
run('DELETE FROM helper_docs WHERE user_id=?',u.id);run('DELETE FROM portfolio WHERE user_id=?',u.id);run('DELETE FROM settings WHERE key=?','avatar:'+u.id);run('DELETE FROM settings WHERE key=?','cover:'+u.id);run('DELETE FROM user_skills WHERE user_id=?',u.id);run('DELETE FROM sessions WHERE user_id=?',u.id);run('DELETE FROM notifications WHERE user_id=?',u.id);run('DELETE FROM direct_messages WHERE from_id=? OR to_id=?',u.id,u.id);run('DELETE FROM user_sections WHERE user_id=?',u.id);

run("DELETE FROM attachments WHERE user_id=? AND id NOT IN (SELECT attachment_id FROM direct_messages WHERE attachment_id IS NOT NULL)",u.id);
run("UPDATE users SET name='مستخدم محذوف',email='deleted-'||id||'@deleted.invalid',pass=?,city=NULL,phone=NULL,national_id=NULL,address=NULL,short_address=NULL,map_url=NULL,iban=NULL,bio=NULL,active=0,flagged=0,suspended_until=NULL,role='user' WHERE id=?",hash(crypto.randomBytes(24).toString('hex')),u.id);
cityRecheck(u.id,u.city);audit(u.id,'account_delete',`user:${u.id}`);return{ok:1}}));
route('POST','/forgot',async c=>{const email=String(c.b.email||'').trim().toLowerCase();const u=email?get('SELECT id,name,email FROM users WHERE email=? AND active=1',email):null;
try{hitOr429('fgip|'+(c.ip||'x'),10)}catch{throw err(429,'محاولات كثيرة، حاول بعد قليل')}
let allowed=false;if(u&&!otpLocked('reset',u.id)){try{hitOr429('fg|'+u.id,3);allowed=true}catch{}}
if(allowed){const code=otpCode();run("INSERT OR REPLACE INTO reset_codes(user_id,code_hash,expires_at,attempts,created_at) VALUES(?,?,datetime('now','+10 minutes'),0,datetime('now'))",u.id,macOf(code+':'+u.id));
sendMail(u.email,'رمز استعادة كلمة المرور - مُصلح',`<div dir="rtl"><p>أهلًا ${hx(u.name)}،</p><p>رمز استعادة كلمة المرور:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p>الرمز صالح لمدة 10 دقائق، ويُستخدم مرة واحدة. إذا لم تطلب ذلك فتجاهل هذه الرسالة.</p></div>`).catch(()=>{})}
return{ok:1}});
route('POST','/reset-code',c=>{const email=String(c.b.email||'').trim().toLowerCase(),code=String(c.b.code||'').trim();const bad=()=>{throw err(400,'الرمز غير صحيح أو منتهي، اطلب رمزًا جديدًا')};
const u=email?get('SELECT id FROM users WHERE email=? AND active=1',email):null;if(!u)bad();
const r=get('SELECT code_hash,attempts,datetime(expires_at)>datetime(\'now\') AS fresh FROM reset_codes WHERE user_id=?',u.id);if(otpLocked('reset',u.id))throw err(429,'محاولات خاطئة كثيرة اليوم، حاول بعد 24 ساعة');
if(!r||!r.fresh||r.attempts>=5)bad();
if(r.code_hash!==macOf(code+':'+u.id)){run('UPDATE reset_codes SET attempts=attempts+1 WHERE user_id=?',u.id);if(otpFail('reset',u.id)){run('DELETE FROM reset_codes WHERE user_id=?',u.id);const m=get('SELECT email FROM users WHERE id=?',u.id);if(m)sendMail(m.email,'محاولات استعادة كثيرة - مُصلح','<div dir="rtl"><p>أُدخل رمز استعادة كلمة المرور لحسابك خطأً عدة مرات اليوم، فأوقفنا الاستعادة 24 ساعة.</p><p>إذا لم تكن أنت، فحسابك ما زال آمنًا، ولا حاجة لأي إجراء.</p></div>').catch(()=>{})}bad()}
run('DELETE FROM reset_codes WHERE user_id=?',u.id);const tok=crypto.randomBytes(32).toString('hex');run("INSERT INTO password_resets(user_id,token_hash,expires_at) VALUES(?,?,datetime('now','+15 minutes'))",u.id,sha(tok));return{token:tok}});
route('POST','/verify-email',c=>tx(()=>{const tok=String(c.b.token||'');if(!/^[0-9a-f]{64}$/.test(tok))throw err(400,'الرابط غير صالح أو منتهي');const r=get("SELECT user_id FROM verify_tokens WHERE token_hash=? AND used=0 AND expires_at>datetime('now')",sha(tok));if(!r)throw err(400,'الرابط غير صالح أو منتهي');run('UPDATE users SET email_verified=1 WHERE id=?',r.user_id);run('UPDATE verify_tokens SET used=1 WHERE user_id=?',r.user_id);return{ok:1}}));
route('POST','/me/marketing',c=>{const u=need(c);const on=!!c.b.enabled;run('UPDATE users SET marketing_opt_in=?,marketing_opt_in_at=? WHERE id=?',on?1:0,on?new Date().toISOString():null,u.id);return{ok:1,marketing:on}});
route('POST','/me/notify',c=>{const u=need(c);run('UPDATE users SET notify_email=? WHERE id=?',c.b.enabled?1:0,u.id);return{ok:1}});
route('POST','/me/email',async c=>{const u=need(c),email=String(c.b.email||'').trim().toLowerCase();
if(!check(String(c.b.password||''),get('SELECT pass FROM users WHERE id=?',u.id).pass))throw err(401,'كلمة المرور غير صحيحة');
if(!/^[^\s@<>\"'`]+@[^\s@<>\"'`]+\.[^\s@<>\"'`]+$/.test(email))throw err(400,'البريد الإلكتروني غير صالح');
if(email===u.email)return{ok:1};
if(get('SELECT 1 x FROM users WHERE email=? AND id!=?',email,u.id))throw err(409,'البريد مسجّل مسبقًا');
tx(()=>{run('UPDATE users SET email=?,email_verified=? WHERE id=?',email,VERIFY_REQUIRED?0:1,u.id);run('DELETE FROM sessions WHERE user_id=? AND token!=?',u.id,sha(c.tok||''));run('UPDATE verify_tokens SET used=1 WHERE user_id=?',u.id)});
const oldEmail=u.email;sendMail(oldEmail,'تم تغيير بريد حسابك - مُصلح','<div dir="rtl"><p>تم تغيير البريد الإلكتروني لحسابك في مُصلح.</p><p>إذا لم تكن أنت من قام بذلك، تواصل مع الدعم فورًا.</p></div>').catch(()=>{});
const mailed=VERIFY_REQUIRED?await issueVerify(u.id,email):true;return{ok:1,mailed}});
route('POST','/me/resend-verification',async c=>{const u=need(c);if(u.email_verified)return{ok:1};if(otpLocked('verify',u.id))throw err(429,'محاولات خاطئة كثيرة اليوم، حاول بعد 24 ساعة');try{hitOr429('vr|'+u.id,3)}catch{throw err(429,'طلبت الرمز كثيرًا، جرّب لاحقًا')}if(!await issueVerify(u.id,u.email))throw err(503,'تعذّر إرسال البريد الآن، حاول بعد قليل');return{ok:1}});
route('POST','/reset',c=>tx(()=>{const tok=String(c.b.token||''),pw=str(c.b.password,8,100,'كلمة المرور');if(!/^[0-9a-f]{64}$/.test(tok))throw err(400,'الرابط غير صالح أو منتهي');
const r=get("SELECT id,user_id FROM password_resets WHERE token_hash=? AND used=0 AND expires_at>datetime('now')",sha(tok));if(!r)throw err(400,'الرابط غير صالح أو منتهي');
run('UPDATE users SET pass=? WHERE id=?',hash(pw),r.user_id);run('UPDATE password_resets SET used=1 WHERE user_id=?',r.user_id);run('DELETE FROM sessions WHERE user_id=?',r.user_id);audit(r.user_id,'password_reset_self',`user:${r.user_id}`);return{ok:1}}));
route('POST','/verify-code',c=>{const u=need(c),code=String(c.b.code||'').trim();const bad=()=>{throw err(400,'الرمز غير صحيح أو منتهي، اطلب رمزًا جديدًا')};
if(u.email_verified)return{ok:1};if(otpLocked('verify',u.id))throw err(429,'محاولات خاطئة كثيرة اليوم، حاول بعد 24 ساعة');const r=get("SELECT code_hash,attempts,datetime(expires_at)>datetime('now') AS fresh FROM verify_codes WHERE user_id=?",u.id);if(!r||!r.fresh||r.attempts>=5)bad();
if(r.code_hash!==macOf(code+':'+u.id)){run('UPDATE verify_codes SET attempts=attempts+1 WHERE user_id=?',u.id);if(otpFail('verify',u.id))run('DELETE FROM verify_codes WHERE user_id=?',u.id);bad()}
run('UPDATE users SET email_verified=1 WHERE id=?',u.id);run('DELETE FROM verify_codes WHERE user_id=?',u.id);run('UPDATE verify_tokens SET used=1 WHERE user_id=?',u.id);return{ok:1}});

route('POST','/me/password',c=>{const u=need(c),cur=String(c.b.current||''),nw=String(c.b.password||'');try{hitOr429('pw|'+u.id,10)}catch{throw err(429,'محاولات كثيرة، جرّب لاحقًا')}
if(!check(cur,get('SELECT pass FROM users WHERE id=?',u.id).pass))throw err(401,'كلمة المرور الحالية غير صحيحة');
if(nw.length<8||nw.length>100)throw err(400,'كلمة المرور الجديدة 8 أحرف على الأقل');if(nw===cur)throw err(400,'اختر كلمة مرور مختلفة عن الحالية');
run('UPDATE users SET pass=? WHERE id=?',hash(nw),u.id);run('DELETE FROM sessions WHERE user_id=? AND token!=?',u.id,sha(c.tok||''));return{ok:1}});

route('POST','/contact',async c=>{try{hitOr429('ct|'+c.ip,5)}catch{throw err(429,'أرسلت رسائل كثيرة، جرّب لاحقًا')}
const name=str(c.b.name,2,60,'الاسم'),email=str(c.b.email,5,120,'البريد').toLowerCase(),body=str(c.b.body,10,2000,'الرسالة');
if(!/^[^\s@<>"'`]+@[^\s@<>"'`]+\.[^\s@<>"'`]+$/.test(email))throw err(400,'البريد الإلكتروني غير صالح');
run('INSERT INTO contact_messages(name,email,body) VALUES(?,?,?)',name,email,body);
for(const a of all("SELECT id FROM users WHERE role='admin' AND active=1"))notify(a.id,`رسالة جديدة في «تواصل معنا» من ${name}`,'#/manage/contact',{mail:false});
const s=SET();if(s.support_email)sendMail(s.support_email,'رسالة جديدة من نموذج التواصل - مُصلح',`<div dir="rtl"><p>من: ${hx(name)} (${hx(email)})</p><p>${hx(body)}</p></div>`).catch(()=>{});
return{ok:1}});

route('POST','/me/helper-type-request',c=>{const u=need(c);if(u.account_type!=='helper')throw err(400,'للمساعدين فقط');const ht=c.b.helper_type;if(!['establishment','company'].includes(ht))throw err(400,'نوع غير صالح');if(ht===u.helper_type)throw err(400,'هذا هو نوعك الحالي');run('UPDATE users SET helper_type_request=? WHERE id=?',ht,u.id);return{ok:1,pending:ht}});

route('GET','/push/key',c=>({key:pushKeyProblem()?null:(pushCfg()?.publicKey||null)}));
route('POST','/push/subscribe',c=>{const u=need(c),ep=c.b.endpoint,k=c.b.keys||{};if(typeof ep!=='string'||ep.length>2000||!pushEndpointOk(ep))throw err(400,'اشتراك غير صالح');if(typeof k.p256dh!=='string'||typeof k.auth!=='string'||k.p256dh.length>200||k.auth.length>100)throw err(400,'مفاتيح الاشتراك غير صالحة');run('INSERT INTO push_subscriptions(user_id,endpoint,p256dh,auth) VALUES(?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth',u.id,ep,k.p256dh,k.auth);run('UPDATE users SET push_enabled=1 WHERE id=?',u.id);return{ok:1}});
route('POST','/push/unsubscribe',c=>{const u=need(c);run('DELETE FROM push_subscriptions WHERE user_id=? AND endpoint=?',u.id,String(c.b.endpoint||''));return{ok:1}});
route('POST','/push/test',async c=>{const u=need(c);return await pushTest(u.id)});
route('POST','/push/pref',c=>{const u=need(c);run('UPDATE users SET push_enabled=? WHERE id=?',c.b.enabled?1:0,u.id);return{ok:1}});
