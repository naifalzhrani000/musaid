// مشرفو المناطق: منطق مشترك بين التسجيل وصفحة المشرف وقسم الإدارة.
// المشرف ليس مديرًا: يُعرف من بريده المفعّل المطابق لبريد مشرف حالي، ويبقى دوره «user» فترفضه كل مسارات /admin.
import crypto from 'node:crypto';
import {all, get, run, err, notify, VERIFY_REQUIRED} from './core.js';

const r2=n=>Math.round((Number(n)||0)*100)/100;
// أرقام عربية أو فارسية أو لاتينية، بلا مسافات
const latin=v=>String(v??'').replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-0x660)).replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-0x6f0)).replace(/٫/g,'.').replace(/\s/g,'');

const regionByCode=v=>{const code=latin(v);return /^\d{5}$/.test(code)?get('SELECT * FROM sup_regions WHERE code=?',code):undefined};
// رمز خاطئ أو متوقف يوقف التسجيل برسالة واضحة، بدل أن يُسجَّل المحل دون أن يُحسب للمشرف
const openRegion=v=>{const r=regionByCode(v);if(!r)throw err(400,'رمز المنطقة غير صحيح. تأكد من الأرقام الخمسة المكتوبة على البطاقة');if(!r.active)throw err(400,'هذا الرمز متوقف حاليًا. يمكنك تسجيل محلك من صفحة التسجيل العادية');return r};
const newCode=()=>{for(let i=0;i<200;i++){const code=String(crypto.randomInt(10000,100000));if(!get('SELECT 1 x FROM sup_regions WHERE code=?',code))return code}throw err(500,'تعذّر إنشاء رمز للمنطقة، حاول مرة أخرى')};
const currentSup=rid=>get('SELECT * FROM sup_assignments WHERE region_id=? AND end_at IS NULL',rid);

// بريد المشرف لا يُعتدّ به إلا بعد تفعيله، ومع إيقاف التفعيل على الخادم لا تُفتح الصفحة لأحد (وإلا سجّل أي شخص ببريد المشرف ودخلها)
const supAssignments=u=>VERIFY_REQUIRED&&u&&u.email_verified===1?all("SELECT id,region_id,name,phone,pct,start_at FROM sup_assignments WHERE email=? AND email<>'' AND end_at IS NULL ORDER BY id",String(u.email||'').toLowerCase()):[];
const notifySup=(aid,text)=>{try{const a=VERIFY_REQUIRED&&aid?get("SELECT email FROM sup_assignments WHERE id=? AND end_at IS NULL AND email<>''",aid):null;const u=a?get('SELECT id FROM users WHERE email=? AND email_verified=1 AND active=1',a.email):null;if(u)notify(u.id,text,'#/supervisor',{mail:false})}catch(e){console.error('supervisor notify:',e.message)}};

// ينسب محلًا جديدًا إلى المنطقة ومشرفها الحالي (مرة واحدة، ولا يغيّرها بعد ذلك إلا صاحب المنصة).
// sup_at وقت التسجيل بالرمز، ويبقى فارغًا لمحل أضافه صاحب المنصة: يُحسب بتاريخ تسجيله في المنصة، ولا يُكشف للمشرف جواله لأن صاحبه لم يسجّل ببطاقته
const attachShop=(uid,region)=>{const a=currentSup(region.id);if(!run("UPDATE users SET sup_region_id=?,sup_assignment_id=?,sup_at=datetime('now') WHERE id=? AND sup_region_id IS NULL",region.id,a?a.id:null,uid).changes)return;
if(a)notifySup(a.id,`سجّل محل جديد عن طريقك في منطقة ${region.name}: ${get('SELECT name FROM users WHERE id=?',uid).name}`)};

// رصيد المشرف: «قيد التحصيل» حتى يسدد المحل عمولة المنصة، ثم «مستحق»، ويُطرح منه ما صُرف. الملغى والمسترد لا يُحسب
const supMoney=aid=>{const s=get("SELECT COALESCE(SUM(CASE WHEN ac.status IN ('due','on_hold') THEN s.amount END),0) pending,COALESCE(SUM(CASE WHEN ac.status IN ('paid','settled') THEN s.amount END),0) earned FROM sup_shares s JOIN agreement_commissions ac ON ac.agreement_id=s.agreement_id WHERE s.assignment_id=?",aid),paid=get('SELECT COALESCE(SUM(amount),0) s FROM sup_payouts WHERE assignment_id=?',aid).s;
return{pending:r2(s.pending),earned:r2(s.earned),paid:r2(paid),payable:Math.max(0,r2(s.earned-paid))}};
const supPayableTotal=()=>r2(all('SELECT id FROM sup_assignments').reduce((t,a)=>t+supMoney(a.id).payable,0));

// المحلات المحسوبة: الحسابات القائمة فقط. الشهر بتاريخ التسجيل وبتوقيت السعودية
const SHOP="u.active=1 AND u.account_type='helper'",AT='COALESCE(u.sup_at,u.created_at)',MONTH=`strftime('%Y-%m',${AT},'+3 hours')=strftime('%Y-%m','now','+3 hours')`;
const SECTIONS="(SELECT GROUP_CONCAT(c.name,'، ') FROM user_sections us JOIN skill_categories c ON c.id=us.category_id WHERE us.user_id=u.id) sections";
const regionCounts=rid=>({scans:get('SELECT COUNT(*) n FROM sup_scans WHERE region_id=?',rid).n,...get(`SELECT COUNT(*) total,COALESCE(SUM(u.cr_verified=1),0) verified,COALESCE(SUM(${MONTH}),0) month_total,COALESCE(SUM(${MONTH} AND u.cr_verified=1),0) month_verified FROM users u WHERE u.sup_region_id=? AND ${SHOP}`,rid)});
const shopState=u=>u.cr_verified===1?'verified':u.cr_verified===2?'rejected':u.email_verified!==1?'email':u.cr_number?'review':'missing';
const regionShops=rid=>all(`SELECT u.id,u.name,u.city,u.phone,${AT} at,u.sup_at IS NULL by_admin,u.sup_assignment_id aid,u.cr_verified,u.cr_number,u.email_verified,${SECTIONS},
  (SELECT COUNT(*) FROM agreements g WHERE g.status='completed' AND (g.a_id=u.id OR g.b_id=u.id)) completed
  FROM users u WHERE u.sup_region_id=? AND ${SHOP} ORDER BY at DESC,u.id DESC LIMIT 1000`,rid).map(({cr_verified,cr_number,email_verified,...s})=>({...s,sections:s.sections||'',state:shopState({cr_verified,cr_number,email_verified})}));
// محلات يمكن إضافتها إلى حساب المشرف الحالي: التي بلا منطقة، ومحلات منطقته التي سجّلت قبله. محلات مدينته أولًا
// shortcut: أول 1000 محل والبحث في المتصفح، ويُنقل البحث إلى الخادم إذا زادت المحلات عن ذلك
const freeShops=(r,s)=>all(`SELECT u.id,u.name,u.city,u.phone,u.sup_region_id IS NOT NULL here,${SECTIONS} FROM users u WHERE ${SHOP} AND (u.sup_region_id IS NULL OR (u.sup_region_id=? AND u.sup_assignment_id IS NOT ?)) ORDER BY u.city=? DESC,u.id DESC LIMIT 1000`,r.id,s.id,r.city);

export {freeShops, r2, latin, regionByCode, openRegion, newCode, currentSup, supAssignments, notifySup, attachShop, supMoney, supPayableTotal, regionCounts, regionShops};
