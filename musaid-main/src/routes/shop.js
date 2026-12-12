import {route, all, get, run, err, need, str, hitOr429} from '../core.js';

// متجر المساعد: فنيوه فقط. الفني لا يدخل التطبيق، ويديره المتجر. لا منتجات ولا بطاقات منتجات.
const TECH_MAX=50;
const isHelper=u=>!!u&&u.account_type==='helper';
const helperExists=id=>!!get("SELECT 1 x FROM users WHERE id=? AND active=1 AND account_type='helper'",id);
const phoneOk=p=>{const d=String(p||'').replace(/[\s-]/g,'');return /^\+?\d{9,15}$/.test(d)?d:null};

// عرض المتجر للعملاء: الفنيون النشطون بالاسم والتخصص والصورة، بلا أرقام
route('GET','/shop/(\\d+)',c=>{const hid=+c.p[0];if(!helperExists(hid))throw err(404,'المتجر غير موجود');
return{technicians:all('SELECT id,name,specialty,photo_id FROM store_technicians WHERE store_id=? AND active=1 ORDER BY id',hid)}});

// قائمة فنيي المتجر للمتجر نفسه، مع الأرقام
route('GET','/shop/technicians',c=>{const u=need(c);if(!isHelper(u))throw err(403,'المتجر للمساعدين فقط');
return all('SELECT id,name,phone,specialty,photo_id FROM store_technicians WHERE store_id=? AND active=1 ORDER BY id',u.id)});

route('POST','/shop/technicians',c=>{const u=need(c);if(!isHelper(u))throw err(403,'المتجر للمساعدين فقط');
if(get('SELECT COUNT(*) n FROM store_technicians WHERE store_id=? AND active=1',u.id).n>=TECH_MAX)throw err(400,`وصلت للحد الأقصى من الفنيين (${TECH_MAX})`);
const name=str(c.b.name,2,60,'اسم الفني');const phone=phoneOk(c.b.phone);if(!phone)throw err(400,'أدخل رقم جوال الفني صحيحًا');
const specialty=String(c.b.specialty||'').trim().slice(0,60);
const photoId=c.b.attachment_id?+c.b.attachment_id:null;if(photoId&&!get("SELECT 1 x FROM attachments WHERE id=? AND user_id=? AND mime LIKE 'image/%'",photoId,u.id))throw err(400,'الصورة غير صالحة');
const id=Number(run('INSERT INTO store_technicians(store_id,name,phone,specialty,photo_id) VALUES(?,?,?,?,?)',u.id,name,phone,specialty||null,photoId).lastInsertRowid);
return{id}});

// إلغاء تفعيل الفني بدل الحذف: الاتفاقات القديمة تحتفظ بمرجع إليه
route('POST','/shop/technicians/(\\d+)/delete',c=>{const u=need(c),id=+c.p[0];const t=get('SELECT store_id FROM store_technicians WHERE id=? AND active=1',id);
if(!t)throw err(404,'الفني غير موجود');if(t.store_id!==u.id)throw err(403,'غير مسموح');
run('UPDATE store_technicians SET active=0 WHERE id=?',id);return{ok:1}});
