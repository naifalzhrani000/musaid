import {sendWebPush,vapidProblem,cleanKey,pushFailure} from './push-crypto.js';
import {SKILL_SEED, ASSIST_CITIES, CANCEL_REASONS, CATALOG, EXTRA_KEYWORDS, NEW_CATALOG} from '../data.js';
import {SA_CITIES} from './saudi-cities.js';
import {DatabaseSync} from 'node:sqlite';
import * as SQLITE from 'node:sqlite';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';
import fs from 'node:fs';
const PORT=+process.env.PORT||3000,ADMINS=new Set((process.env.ADMIN_EMAIL||'').split(/[\s,;،]+/).map(s=>s.trim().toLowerCase()).filter(Boolean)),ADMIN=[...ADMINS][0]||'';
const DB_PATH=(()=>{const p=process.env.DB_FILE||'data.db';const d=path.dirname(path.resolve(p));if(fs.existsSync(d))return p;console.warn('تحذير: مجلد DB_FILE غير موجود ('+d+')، تم استخدام data.db داخل التطبيق مؤقتًا');return 'data.db'})(),RESTORE_PENDING=DB_PATH+'.restore';
let RESTORED=false;if(fs.existsSync(RESTORE_PENDING)){for(const x of [DB_PATH+'-wal',DB_PATH+'-shm'])if(fs.existsSync(x))fs.unlinkSync(x);fs.renameSync(RESTORE_PENDING,DB_PATH);RESTORED=true;console.log('restore: تم تطبيق الاستعادة من نسخة احتياطية')}
const db=new DatabaseSync(DB_PATH);
// بعد الاستعادة تُلغى كل الجلسات والرموز المؤقتة، حتى لا تعود جلسة أُلغيت بعد تاريخ النسخة. الكل يسجّل الدخول من جديد
if(RESTORED){for(const t of ['sessions','password_resets','verify_tokens','reset_codes','verify_codes'])try{db.exec('DELETE FROM '+t)}catch{}console.log('restore: أُلغيت الجلسات والرموز المؤقتة')}
// كاش للاستعلامات المحضّرة: كل نص SQL يُحضَّر مرة واحدة فقط بدل كل طلب (يغطي كل من يستدعي db.prepare مباشرة)
{const rawPrepare=db.prepare.bind(db),cache=new Map();db.prepare=sql=>{let s=cache.get(sql);if(s)return s;s=rawPrepare(sql);if(cache.size>=500)cache.clear();cache.set(sql,s);return s}}
// إعدادات الأداء: synchronous=NORMAL آمن مع WAL (لا تلف في القاعدة، وأسوأ حالة فقدان آخر عمليات عند انقطاع كهرباء الجهاز نفسه). للإبقاء على FULL اضبط DB_SYNCHRONOUS=FULL
const SYNC=/^(FULL|NORMAL)$/i.test(process.env.DB_SYNCHRONOUS||'')?process.env.DB_SYNCHRONOUS.toUpperCase():'NORMAL';
db.exec(`PRAGMA busy_timeout=5000;PRAGMA synchronous=${SYNC};PRAGMA cache_size=-16000;PRAGMA temp_store=MEMORY;PRAGMA mmap_size=67108864;PRAGMA journal_size_limit=67108864;`);
db.exec(`PRAGMA foreign_keys=ON;PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT NOT NULL,email TEXT UNIQUE NOT NULL,pass TEXT NOT NULL,city TEXT,role TEXT NOT NULL DEFAULT 'user',active INT NOT NULL DEFAULT 1,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id INT NOT NULL REFERENCES users(id),exp INT NOT NULL);
CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY,user_id INT NOT NULL,text TEXT NOT NULL,link TEXT,read INT DEFAULT 0,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS push_subscriptions(id INTEGER PRIMARY KEY,user_id INT NOT NULL,endpoint TEXT UNIQUE NOT NULL,p256dh TEXT NOT NULL,auth TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS reward_rules(key TEXT PRIMARY KEY,points INT NOT NULL DEFAULT 0 CHECK(points>=0));
CREATE TABLE IF NOT EXISTS points_ledger(id INTEGER PRIMARY KEY,user_id INT NOT NULL,delta INT NOT NULL,reason TEXT NOT NULL,ref TEXT UNIQUE NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS audit_log(id INTEGER PRIMARY KEY,admin_id INT,action TEXT,detail TEXT,at TEXT DEFAULT CURRENT_TIMESTAMP);
INSERT OR IGNORE INTO reward_rules(key,points) VALUES('complete_requester',0),('complete_helper',0);`);
db.exec(`CREATE TABLE IF NOT EXISTS attachments(id INTEGER PRIMARY KEY,user_id INT NOT NULL,mime TEXT NOT NULL,data BLOB NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY,reporter_id INT NOT NULL,type TEXT NOT NULL,target_id INT NOT NULL,reason TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'open',note TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(reporter_id,type,target_id));
CREATE TABLE IF NOT EXISTS blocks(blocker_id INT NOT NULL,blocked_id INT NOT NULL,PRIMARY KEY(blocker_id,blocked_id));
CREATE TABLE IF NOT EXISTS pledges(id INTEGER PRIMARY KEY,user_id INT NOT NULL,version INT NOT NULL,ip TEXT,ua TEXT,text TEXT NOT NULL,accepted_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(user_id,version));
CREATE TABLE IF NOT EXISTS expenses(id INTEGER PRIMARY KEY,title TEXT NOT NULL,amount REAL NOT NULL CHECK(amount>0),category TEXT,by_id INT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS skill_categories(id INTEGER PRIMARY KEY,name TEXT UNIQUE NOT NULL,sort INT DEFAULT 0);
CREATE TABLE IF NOT EXISTS skills(id INTEGER PRIMARY KEY,category_id INT NOT NULL REFERENCES skill_categories(id),name TEXT UNIQUE NOT NULL,status TEXT NOT NULL DEFAULT 'pending',suggested_by INT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS skill_keywords(id INTEGER PRIMARY KEY,skill_id INT NOT NULL REFERENCES skills(id),word TEXT NOT NULL,UNIQUE(skill_id,word));
CREATE TABLE IF NOT EXISTS user_skills(user_id INT NOT NULL REFERENCES users(id),skill_id INT NOT NULL REFERENCES skills(id),PRIMARY KEY(user_id,skill_id));
CREATE TABLE IF NOT EXISTS portfolio(id INTEGER PRIMARY KEY,user_id INT NOT NULL REFERENCES users(id),attachment_id INT NOT NULL REFERENCES attachments(id),caption TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS direct_messages(id INTEGER PRIMARY KEY,from_id INT NOT NULL REFERENCES users(id),to_id INT NOT NULL REFERENCES users(id),body TEXT NOT NULL,attachment_id INT REFERENCES attachments(id),created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS ix_direct ON direct_messages(from_id,to_id);
CREATE TABLE IF NOT EXISTS password_resets(id INTEGER PRIMARY KEY,user_id INT NOT NULL REFERENCES users(id),token_hash TEXT NOT NULL UNIQUE,expires_at TEXT NOT NULL,used INT NOT NULL DEFAULT 0,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS store_visits(id INTEGER PRIMARY KEY,store_id INT NOT NULL,viewer_id INT,at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_store_visits ON store_visits(store_id,at);
CREATE TABLE IF NOT EXISTS bookings(id INTEGER PRIMARY KEY,client_id INT NOT NULL,helper_id INT NOT NULL,slot TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',proposed_slot TEXT,reminders INT NOT NULL DEFAULT 0,last_reminder_at INT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_bookings_helper ON bookings(helper_id,status);`);
// pass='!' حساب بلا كلمة مرور: محذوف، أو زائر بدأ باسمه وجواله ولم يكمل حسابه. جوال الزائر غير مؤكد، فالرقم لا يتكرر بين الحسابات المكتملة فقط
for(const s of ['ALTER TABLE users ADD COLUMN iban TEXT','ALTER TABLE users ADD COLUMN national_id TEXT','ALTER TABLE users ADD COLUMN phone TEXT','ALTER TABLE users ADD COLUMN address TEXT','ALTER TABLE users ADD COLUMN short_address TEXT','ALTER TABLE users ADD COLUMN map_url TEXT','ALTER TABLE users ADD COLUMN suspended_until TEXT','ALTER TABLE users ADD COLUMN flagged INT DEFAULT 0','ALTER TABLE users ADD COLUMN bio TEXT','ALTER TABLE users ADD COLUMN email_verified INT NOT NULL DEFAULT 1','ALTER TABLE users ADD COLUMN notify_email INT NOT NULL DEFAULT 1','ALTER TABLE users ADD COLUMN marketing_opt_in INT NOT NULL DEFAULT 0','ALTER TABLE users ADD COLUMN marketing_opt_in_at TEXT','ALTER TABLE users ADD COLUMN push_enabled INT NOT NULL DEFAULT 1','ALTER TABLE users ADD COLUMN age_ok INT NOT NULL DEFAULT 1','ALTER TABLE users ADD COLUMN terms_version TEXT','ALTER TABLE users ADD COLUMN terms_at TEXT','ALTER TABLE users ADD COLUMN account_type TEXT NOT NULL DEFAULT \'client\'','CREATE UNIQUE INDEX IF NOT EXISTS ux_users_nid ON users(national_id) WHERE national_id IS NOT NULL','DROP INDEX IF EXISTS ux_users_phone','CREATE UNIQUE INDEX IF NOT EXISTS ux_users_phone_full ON users(phone) WHERE phone IS NOT NULL AND pass<>\'!\''])try{db.exec(s)}catch{}
const all=(s,...a)=>db.prepare(s).all(...a),get=(s,...a)=>db.prepare(s).get(...a),run=(s,...a)=>db.prepare(s).run(...a);
const normAr=s=>String(s||'').normalize('NFKC').replace(/[\u064B-\u065F\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').toLowerCase().trim();

const seedSkills=()=>{if(get('SELECT COUNT(*) n FROM skill_categories').n>0)return;SKILL_SEED.forEach(([cn,skills],ci)=>{const cid=Number(run('INSERT INTO skill_categories(name,sort) VALUES(?,?)',cn,ci).lastInsertRowid);skills.forEach(([sn,kws])=>{const sid=Number(run("INSERT INTO skills(category_id,name,status) VALUES(?,?,'approved')",cid,sn).lastInsertRowid);for(const k of new Set([normAr(sn),...kws.map(normAr)]))run('INSERT OR IGNORE INTO skill_keywords(skill_id,word) VALUES(?,?)',sid,k)})})};
seedSkills();
db.exec(`CREATE TABLE IF NOT EXISTS section_keywords(category_id INT NOT NULL REFERENCES skill_categories(id),word TEXT NOT NULL,PRIMARY KEY(category_id,word));
CREATE TABLE IF NOT EXISTS user_sections(user_id INT NOT NULL REFERENCES users(id),category_id INT NOT NULL REFERENCES skill_categories(id),PRIMARY KEY(user_id,category_id));
CREATE TABLE IF NOT EXISTS verify_tokens(token_hash TEXT PRIMARY KEY,user_id INT NOT NULL REFERENCES users(id),expires_at TEXT NOT NULL,used INT NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS login_attempts(k TEXT PRIMARY KEY,n INT NOT NULL,t INT NOT NULL);
CREATE TABLE IF NOT EXISTS agreements(id INTEGER PRIMARY KEY,a_id INT NOT NULL REFERENCES users(id),b_id INT NOT NULL REFERENCES users(id),amount INT NOT NULL,description TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS agreement_commissions(id INTEGER PRIMARY KEY,agreement_id INT UNIQUE NOT NULL REFERENCES agreements(id),helper_id INT NOT NULL REFERENCES users(id),amount REAL NOT NULL,status TEXT NOT NULL DEFAULT 'due',created_at TEXT DEFAULT CURRENT_TIMESTAMP,paid_at TEXT);
CREATE TABLE IF NOT EXISTS reset_codes(user_id INT PRIMARY KEY REFERENCES users(id),code_hash TEXT NOT NULL,expires_at TEXT NOT NULL,attempts INT NOT NULL DEFAULT 0,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS verify_codes(user_id INT PRIMARY KEY REFERENCES users(id),code_hash TEXT NOT NULL,expires_at TEXT NOT NULL,attempts INT NOT NULL DEFAULT 0,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS ratings(id INTEGER PRIMARY KEY,agreement_id INT NOT NULL REFERENCES agreements(id),rater_id INT NOT NULL REFERENCES users(id),ratee_id INT NOT NULL REFERENCES users(id),stars INT NOT NULL CHECK(stars BETWEEN 1 AND 5),comment TEXT,hidden INT NOT NULL DEFAULT 0,created_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(agreement_id,rater_id));
CREATE TABLE IF NOT EXISTS agreement_cancellations(id INTEGER PRIMARY KEY,agreement_id INT NOT NULL REFERENCES agreements(id),by_id INT NOT NULL REFERENCES users(id),reason TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS contact_messages(id INTEGER PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL,body TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS helper_docs(user_id INT NOT NULL REFERENCES users(id),kind TEXT NOT NULL CHECK(kind IN ('cr','vat','address')),number TEXT NOT NULL,attachment_id INT NOT NULL REFERENCES attachments(id),updated_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,kind));CREATE TABLE IF NOT EXISTS helper_extra(user_id INT NOT NULL REFERENCES users(id),kind TEXT NOT NULL CHECK(kind IN ('iban','logo','org')),number TEXT,attachment_id INT REFERENCES attachments(id),updated_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,kind));
CREATE TABLE IF NOT EXISTS failed_searches(id INTEGER PRIMARY KEY,text TEXT NOT NULL,at TEXT DEFAULT CURRENT_TIMESTAMP);`);
const seedSections=()=>{if(get('SELECT COUNT(*) n FROM section_keywords').n>0)return;db.exec("INSERT OR IGNORE INTO section_keywords(category_id,word) SELECT s.category_id,k.word FROM skill_keywords k JOIN skills s ON s.id=k.skill_id WHERE s.status='approved'");for(const c of all('SELECT id,name FROM skill_categories'))run('INSERT OR IGNORE INTO section_keywords(category_id,word) VALUES(?,?)',c.id,normAr(c.name))};
seedSections();

if(!db.prepare("SELECT 1 x FROM pragma_table_info('portfolio') WHERE name='kind'").get())db.exec("ALTER TABLE portfolio ADD COLUMN kind TEXT NOT NULL DEFAULT 'post'");
if(!db.prepare("SELECT 1 x FROM pragma_table_info('users') WHERE name='perms'").get())db.exec("ALTER TABLE users ADD COLUMN perms TEXT NOT NULL DEFAULT ''");
for(const [col,def] of [['reason',"TEXT NOT NULL DEFAULT 'no_category'"],['city','TEXT'],['category_id','INT']]){if(!db.prepare("SELECT 1 x FROM pragma_table_info('failed_searches') WHERE name=?").get(col))db.exec(`ALTER TABLE failed_searches ADD COLUMN ${col} ${def}`)}
for(const [col,def] of [['completion_requested_at','TEXT'],['completion_by','INT'],['completed_at','TEXT'],['disputed_at','TEXT'],['accepted_at','TEXT']]){if(!db.prepare("SELECT 1 x FROM pragma_table_info('agreements') WHERE name=?").get(col))db.exec(`ALTER TABLE agreements ADD COLUMN ${col} ${def}`)}
for(const [col,def] of [['dispute_decision','TEXT'],['dispute_note','TEXT'],['dispute_by','INT'],['dispute_decided_at','TEXT'],['dispute_review_by','INT'],['dispute_final','INT']]){if(!db.prepare("SELECT 1 x FROM pragma_table_info('agreements') WHERE name=?").get(col))db.exec(`ALTER TABLE agreements ADD COLUMN ${col} ${def}`)}
for(const [col,def] of [['vat_status',"TEXT NOT NULL DEFAULT ''"],['vat_number','TEXT']]){if(!db.prepare("SELECT 1 x FROM pragma_table_info('users') WHERE name=?").get(col))db.exec(`ALTER TABLE users ADD COLUMN ${col} ${def}`)}
for(const [col,def] of [['paid_at','TEXT']]){if(!db.prepare("SELECT 1 x FROM pragma_table_info('agreements') WHERE name=?").get(col))db.exec(`ALTER TABLE agreements ADD COLUMN ${col} ${def}`)}
if(!db.prepare("SELECT 1 x FROM pragma_table_info('attachments') WHERE name='ext_key'").get())db.exec("ALTER TABLE attachments ADD COLUMN ext_key TEXT");
for(const [col,def] of [['helper_type',"TEXT NOT NULL DEFAULT ''"],['vat_verified','INT NOT NULL DEFAULT 0'],['helper_type_request','TEXT']]){if(!db.prepare("SELECT 1 x FROM pragma_table_info('users') WHERE name=?").get(col))db.exec(`ALTER TABLE users ADD COLUMN ${col} ${def}`)}
for(const col of ['lat','lng']){if(!db.prepare("SELECT 1 x FROM pragma_table_info('users') WHERE name=?").get(col))db.exec(`ALTER TABLE users ADD COLUMN ${col} REAL`)}
for(const [col,def] of [['cash_hold','INT NOT NULL DEFAULT 0']]){if(!db.prepare("SELECT 1 x FROM pragma_table_info('users') WHERE name=?").get(col))db.exec(`ALTER TABLE users ADD COLUMN ${col} ${def}`)}
// إحالة المحلات: العميل المسجّل عبر بطاقة QR محل (مؤسسة/شركة) يُنسب إليه، ويُحفظ أول تسجيل فقط
for(const [col,def] of [['referred_by','INT'],['referred_at','TEXT']]){if(!db.prepare("SELECT 1 x FROM pragma_table_info('users') WHERE name=?").get(col))db.exec(`ALTER TABLE users ADD COLUMN ${col} ${def}`)}
for(const s of ["ALTER TABLE users ADD COLUMN cr_number TEXT","ALTER TABLE users ADD COLUMN cr_verified INT NOT NULL DEFAULT 0","ALTER TABLE contact_messages ADD COLUMN status TEXT NOT NULL DEFAULT 'new'","ALTER TABLE contact_messages ADD COLUMN reply TEXT","ALTER TABLE contact_messages ADD COLUMN replied_at TEXT","ALTER TABLE contact_messages ADD COLUMN replied_by INT"])try{db.exec(s)}catch{}
for(const [col,def] of [['vat_amount','REAL'],['total_amount','REAL'],['helper_net','REAL'],['payment_ref','TEXT'],['paid_via','TEXT'],['materials','REAL']]){if(!db.prepare("SELECT 1 x FROM pragma_table_info('agreements') WHERE name=?").get(col))db.exec(`ALTER TABLE agreements ADD COLUMN ${col} ${def}`)}
// أعمدة vat_* وجدول helper_hala لم تعد مستخدمة في الكود (ألغيت الضريبة وبوابة هلا)، وأُبقيت في القاعدة حفاظًا على البيانات
// مقدم الخدمة في الاتفاق: من أنشأ المهمة أو رابط الدفع، ثم من سُجّلت عليه العمولة، ثم نوع الحساب. فلا ينقلب الطرفان إذا تغيّر نوع الحساب لاحقًا
const helperOf=a=>{if(a.source==='task'||a.source==='link')return a.a_id;const m=a.id==null?null:get('SELECT helper_id FROM agreement_commissions WHERE agreement_id=?',a.id);if(m)return m.helper_id;const h=get("SELECT id FROM users WHERE id=? AND account_type='helper'",a.a_id);return h?a.a_id:a.b_id};
db.exec("DROP TABLE IF EXISTS invoices"); // إلغاء نظام الفواتير: حُذفت السجلات القديمة بموافقة المالك
db.exec("DROP TABLE IF EXISTS chat_invoices");
// مسح بطاقة QR لمحل: سجل واحد لكل مسح (بلا هوية الزائر)، يُستخدم لإحصاء المسح ونسبة التسجيل
db.exec("CREATE TABLE IF NOT EXISTS shop_scans(id INTEGER PRIMARY KEY,shop_id INT NOT NULL REFERENCES users(id),at TEXT DEFAULT CURRENT_TIMESTAMP);CREATE INDEX IF NOT EXISTS ix_shop_scans ON shop_scans(shop_id)");
// ---- مشرفو المناطق ----
// الرمز (5 أرقام) للمنطقة لا للشخص: إذا تغيّر المشرف بقيت البطاقات المطبوعة صالحة، وتُنسب التسجيلات الجديدة إلى المشرف الجديد.
// sup_assignments: من تولّى المنطقة ومتى (مشرف حالي واحد لكل منطقة). sup_shares: نصيب المشرف من عمولة كل مهمة، يُثبَّت لحظة إنشائها. sup_payouts: ما صرفته الإدارة له.
db.exec(`CREATE TABLE IF NOT EXISTS sup_regions(id INTEGER PRIMARY KEY,name TEXT NOT NULL,city TEXT NOT NULL,code TEXT UNIQUE NOT NULL,target INT NOT NULL DEFAULT 0,active INT NOT NULL DEFAULT 1,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sup_assignments(id INTEGER PRIMARY KEY,region_id INT NOT NULL REFERENCES sup_regions(id),name TEXT NOT NULL,phone TEXT NOT NULL,email TEXT NOT NULL DEFAULT '',pct REAL NOT NULL DEFAULT 2,start_at TEXT DEFAULT CURRENT_TIMESTAMP,end_at TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS ux_sup_active ON sup_assignments(region_id) WHERE end_at IS NULL;
CREATE TABLE IF NOT EXISTS sup_shares(agreement_id INTEGER PRIMARY KEY REFERENCES agreements(id),region_id INT NOT NULL REFERENCES sup_regions(id),assignment_id INT NOT NULL REFERENCES sup_assignments(id),shop_id INT NOT NULL REFERENCES users(id),pct REAL NOT NULL,amount REAL NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sup_payouts(id INTEGER PRIMARY KEY,assignment_id INT NOT NULL REFERENCES sup_assignments(id),region_id INT NOT NULL REFERENCES sup_regions(id),amount REAL NOT NULL CHECK(amount>0),note TEXT,expense_id INT,by_id INT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sup_scans(id INTEGER PRIMARY KEY,region_id INT NOT NULL REFERENCES sup_regions(id),at TEXT DEFAULT CURRENT_TIMESTAMP);`);
for(const [col,def] of [['sup_region_id','INT'],['sup_assignment_id','INT'],['sup_at','TEXT']]){if(!db.prepare("SELECT 1 x FROM pragma_table_info('users') WHERE name=?").get(col))db.exec(`ALTER TABLE users ADD COLUMN ${col} ${def}`)}
db.exec("CREATE TABLE IF NOT EXISTS platform_invoices(id INTEGER PRIMARY KEY,number TEXT UNIQUE NOT NULL,helper_id INT NOT NULL REFERENCES users(id),amount REAL NOT NULL,commission_ids TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'unpaid',issued_at TEXT DEFAULT CURRENT_TIMESTAMP,paid_at TEXT,paid_note TEXT)");
if(!db.prepare("SELECT 1 x FROM pragma_table_info('platform_invoices') WHERE name='vat_amount'").get())db.exec("ALTER TABLE platform_invoices ADD COLUMN vat_amount REAL NOT NULL DEFAULT 0");
db.exec("CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY,client_id INT NOT NULL REFERENCES users(id),helper_id INT NOT NULL REFERENCES users(id),status TEXT NOT NULL,agreement_id INT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP)");
if(!db.prepare("SELECT 1 x FROM pragma_table_info('tasks') WHERE name='rated'").get())db.exec("ALTER TABLE tasks ADD COLUMN rated INT NOT NULL DEFAULT 0");
// فنيو المتجر: سجلات يديرها المتجر فقط، ولا يدخل الفني التطبيق. الرقم لا يظهر إلا للطرفين بعد الموافقة على الاتفاق.
db.exec("DROP INDEX IF EXISTS store_technicians_store;DROP TABLE IF EXISTS store_technicians");
if(!db.prepare("SELECT 1 x FROM pragma_table_info('agreements') WHERE name='source'").get())db.exec('ALTER TABLE agreements ADD COLUMN source TEXT');if(db.prepare("SELECT 1 x FROM pragma_table_info('agreements') WHERE name='technician_id'").get())db.exec('ALTER TABLE agreements DROP COLUMN technician_id');
db.exec("CREATE TABLE IF NOT EXISTS agreement_notes(agreement_id INTEGER PRIMARY KEY REFERENCES agreements(id),notes TEXT NOT NULL DEFAULT '',updated_at TEXT)");
// المتابعة
db.exec(`CREATE TABLE IF NOT EXISTS user_follows(follower_id INT NOT NULL REFERENCES users(id),followed_id INT NOT NULL REFERENCES users(id),created_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(follower_id,followed_id));`);
// متجر المساعد: منتجات بسعر تعريفي، وسلة لكل زوج (عميل، متجر). السعر النهائي يحدده رابط الدفع لا السلة.
db.exec("CREATE TABLE IF NOT EXISTS shop_products(id INTEGER PRIMARY KEY,helper_id INT NOT NULL REFERENCES users(id),title TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',price REAL NOT NULL CHECK(price>0),active INT NOT NULL DEFAULT 1,created_at TEXT DEFAULT CURRENT_TIMESTAMP);CREATE INDEX IF NOT EXISTS ix_shop_products_helper ON shop_products(helper_id);");
db.exec("CREATE TABLE IF NOT EXISTS discount_codes(id INTEGER PRIMARY KEY,code TEXT UNIQUE NOT NULL,percent INT NOT NULL CHECK(percent BETWEEN 1 AND 100),max_uses INT NOT NULL CHECK(max_uses>0),used INT NOT NULL DEFAULT 0,active INT NOT NULL DEFAULT 1,created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
for(const [col,def] of [['task_state','TEXT'],['task_started_at','TEXT'],['arrived_at','TEXT'],['finish_requested_at','TEXT'],['labor_amount','REAL'],['platform_fee','REAL'],['labor_at','TEXT']]){if(!db.prepare("SELECT 1 x FROM pragma_table_info('agreements') WHERE name=?").get(col))db.exec(`ALTER TABLE agreements ADD COLUMN ${col} ${def}`)}
for(const [col,def] of [['discount_code_id','INT'],['discount_amount','REAL']]){if(!db.prepare("SELECT 1 x FROM pragma_table_info('agreements') WHERE name=?").get(col))db.exec(`ALTER TABLE agreements ADD COLUMN ${col} ${def}`)}
if(!db.prepare("SELECT 1 x FROM pragma_table_info('shop_products') WHERE name='image_id'").get())db.exec('ALTER TABLE shop_products ADD COLUMN image_id INT REFERENCES attachments(id)');

db.exec("DELETE FROM settings WHERE key='commission_percent'"); // تنظيف: حذف أي نسبة قديمة مخزّنة
const COMMISSION_PCT=10; // نسبة عمولة المنصة الثابتة (10%)
const commissionPctFor=()=>COMMISSION_PCT;
// نصيب مشرف المنطقة من عمولة المنصة (2% من شغل اليد = خُمس العمولة): فقط لمحل سجّل عن طريق مشرف ما زال على رأس منطقته.
const supShare=aid=>{const c=get('SELECT helper_id,amount FROM agreement_commissions WHERE agreement_id=?',aid);if(!c||!(c.amount>0))return;
const s=get('SELECT s.id,s.region_id,s.pct FROM users u JOIN sup_assignments s ON s.id=u.sup_assignment_id WHERE u.id=? AND s.end_at IS NULL AND s.pct>0',c.helper_id);if(!s)return;
run('INSERT OR IGNORE INTO sup_shares(agreement_id,region_id,assignment_id,shop_id,pct,amount) VALUES(?,?,?,?,?,?)',aid,s.region_id,s.id,c.helper_id,s.pct,Math.round(c.amount*s.pct/COMMISSION_PCT*100)/100)};
// كل عمولة تُنشأ من هنا فقط، حتى يُحسب معها نصيب المشرف في اللحظة نفسها
const addCommission=(aid,hid,amount,status)=>{if(run("INSERT OR IGNORE INTO agreement_commissions(agreement_id,helper_id,amount,status,paid_at) VALUES(?,?,?,?,CASE WHEN ?='paid' THEN datetime('now') END)",aid,hid,amount,status,status).changes)supShare(aid)};
const ensureCommission=(id)=>{const a=get('SELECT * FROM agreements WHERE id=?',id);if(!a||!a.paid_at)return;const pct=commissionPctFor(helperOf(a));addCommission(id,helperOf(a),Math.round(a.amount*pct)/100,'paid')};
const clientOf=a=>helperOf(a)===a.a_id?a.b_id:a.a_id;
const CATALOG_VERSION='4';
const applyCatalog=()=>{const v=get("SELECT value FROM settings WHERE key='catalog_version'");if(v&&v.value===CATALOG_VERSION)return;
db.exec("DELETE FROM section_keywords;DELETE FROM user_sections;DELETE FROM user_skills;DELETE FROM skill_keywords;DELETE FROM skills;DELETE FROM skill_categories;");
CATALOG.forEach((c,i)=>{const id=Number(run('INSERT INTO skill_categories(name,sort) VALUES(?,?)',c.name,i+1).lastInsertRowid);for(const w of [c.name,...c.words])run('INSERT OR IGNORE INTO section_keywords(category_id,word) VALUES(?,?)',id,normAr(w))});
run("INSERT OR REPLACE INTO settings(key,value) VALUES('catalog_version',?)",CATALOG_VERSION)};
applyCatalog();
const addNewCatalog=()=>{let sort=get('SELECT COALESCE(MAX(sort),0) m FROM skill_categories').m;for(const nc of NEW_CATALOG){if(get('SELECT 1 x FROM skill_categories WHERE name=?',nc.name))continue;const id=Number(run('INSERT INTO skill_categories(name,sort) VALUES(?,?)',nc.name,++sort).lastInsertRowid);for(const w of [nc.name,...nc.words])run('INSERT OR IGNORE INTO section_keywords(category_id,word) VALUES(?,?)',id,normAr(w))}};
addNewCatalog();
const addExtraKeywords=()=>{for(const [name,words] of Object.entries(EXTRA_KEYWORDS)){const c=get('SELECT id FROM skill_categories WHERE name=?',name);if(!c)continue;for(const w of words)run('INSERT OR IGNORE INTO section_keywords(category_id,word) VALUES(?,?)',c.id,normAr(w))}};
addExtraKeywords();
try{db.exec("ALTER TABLE skill_categories ADD COLUMN mode TEXT NOT NULL DEFAULT 'onsite'");db.exec("UPDATE skill_categories SET mode='online' WHERE name='تقنية وتصميم'")}catch{}
db.exec("UPDATE users SET account_type='helper' WHERE account_type='client' AND id IN (SELECT user_id FROM user_sections)");
// تنظيف لمرة واحدة: الهوية والآيبان القديمان في users (النسخة الفعلية للآيبان في helper_extra). يُسجَّل في settings فلا يتكرر عند كل تشغيل
if(!get("SELECT 1 x FROM settings WHERE key='legacy_pii_scrubbed'")){db.exec("UPDATE users SET iban=NULL,national_id=NULL");run("INSERT OR REPLACE INTO settings(key,value) VALUES('legacy_pii_scrubbed','1')")}
// ---- فهارس الأداء: كلها IF NOT EXISTS ولا تمس البيانات. كل فهرس في try حتى لا يوقف التشغيل لو غاب جدول أو عمود ----
for(const s of [
 'direct_messages(from_id,to_id,id)','direct_messages(to_id,from_id,created_at)','direct_messages(to_id,from_id,id)',
 'direct_messages(attachment_id) WHERE attachment_id IS NOT NULL',
 'tasks(client_id,helper_id,status)','tasks(helper_id,client_id,status)','tasks(agreement_id)',
 'notifications(user_id,read)','notifications(user_id,id)',
 'agreements(a_id,b_id)','agreements(b_id,a_id)','agreements(status)','agreements(paid_at)','agreements(created_at)',
 'points_ledger(user_id,id)','push_subscriptions(user_id)','ratings(ratee_id,hidden)',
 'user_sections(category_id)','users(role)','users(account_type,active)','users(created_at)','users(referred_by)','users(sup_region_id)','sup_shares(assignment_id)','sup_shares(shop_id)','sup_payouts(assignment_id)','sup_assignments(email)','sup_scans(region_id)',
 'sessions(user_id)','sessions(exp)','agreement_commissions(helper_id,status)','agreement_commissions(status)',
 'reports(status)','blocks(blocked_id)','attachments(user_id,created_at)','portfolio(user_id)','portfolio(attachment_id)',
 'user_follows(followed_id)','audit_log(action)','platform_invoices(helper_id,status)','shop_products(image_id)',
 'failed_searches(at)','login_attempts(t)','helper_extra(attachment_id)','helper_docs(attachment_id)','section_keywords(word)','notifications(created_at)'
]){const name='ix_'+s.replace(/ WHERE.*$/,'').replace(/[^a-z_]+/gi,'_').replace(/_+$/,'');try{db.exec(`CREATE INDEX IF NOT EXISTS ${name} ON ${s}`)}catch(e){console.warn('index:',name,e.message)}}
try{db.exec('PRAGMA analysis_limit=400;ANALYZE')}catch{}
const err=(s,m)=>Object.assign(new Error(m),{s});
const tx=f=>{db.exec('BEGIN IMMEDIATE');try{const r=f();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}};
// ---- ملفات المرفقات على القرص (بدل حفظ محتواها داخل القاعدة) ----
// في الإنتاج: /var/data/musleh/files | محليًا: مجلد files بجانب القاعدة. القاعدة تحفظ النوع والحجم والمالك فقط.
// جدول نشر مقاطع تيك توك: post_at بالملّي ثانية (UTC). الحالات: scheduled, posting, posted, failed, missed, cancelled
db.exec(`CREATE TABLE IF NOT EXISTS tiktok_queue(id INTEGER PRIMARY KEY,title TEXT NOT NULL DEFAULT '',post_at INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'scheduled',size INT,source TEXT,publish_id TEXT,tt_status TEXT,error TEXT,attempts INT NOT NULL DEFAULT 0,created_at TEXT DEFAULT CURRENT_TIMESTAMP,posted_at INTEGER);
CREATE INDEX IF NOT EXISTS tiktok_queue_due ON tiktok_queue(status,post_at);`);
db.exec(`CREATE TABLE IF NOT EXISTS youtube_queue(id INTEGER PRIMARY KEY,title TEXT NOT NULL DEFAULT '',description TEXT NOT NULL DEFAULT '',post_at INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'scheduled',size INT,source TEXT,video_id TEXT,yt_status TEXT,privacy TEXT,error TEXT,attempts INT NOT NULL DEFAULT 0,created_at TEXT DEFAULT CURRENT_TIMESTAMP,posted_at INTEGER);
CREATE INDEX IF NOT EXISTS youtube_queue_due ON youtube_queue(status,post_at);`);
const FILES_DIR=process.env.FILES_DIR||path.join(path.dirname(path.resolve(DB_PATH)),'files');
fs.mkdirSync(FILES_DIR,{recursive:true,mode:0o700});
for(const [c,t] of [['size','INT'],['on_disk','INT NOT NULL DEFAULT 0']])if(!db.prepare("SELECT 1 x FROM pragma_table_info('attachments') WHERE name=?").get(c))db.exec(`ALTER TABLE attachments ADD COLUMN ${c} ${t}`);
const fileAt=id=>path.join(FILES_DIR,String(+id));
// كتابة آمنة: ملف مؤقت ثم fsync ثم إعادة تسمية، فلا يبقى ملف نصف مكتوب باسم نهائي
const writeFileSafe=(id,buf)=>{const f=fileAt(id),t=f+'.tmp';const fd=fs.openSync(t,'w',0o600);try{fs.writeSync(fd,buf);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}fs.renameSync(t,f)};
const saveFile=(uid,mime,buf)=>{const id=Number(run('INSERT INTO attachments(user_id,mime,data,size,on_disk) VALUES(?,?,?,?,1)',uid,mime,Buffer.alloc(0),buf.length).lastInsertRowid);try{writeFileSafe(id,buf)}catch(e){run('DELETE FROM attachments WHERE id=?',id);throw e}return id};
const readFile=a=>a.on_disk?fs.readFileSync(fileAt(a.id)):a.data;
// نقل المرفقات القديمة من القاعدة إلى القرص، صفًّا صفًّا. لا يُفرَّغ محتوى الصف إلا بعد أن يُكتب الملف ويُقرأ ويطابق.
const migrateFiles=()=>{let n=0;for(const a of all("SELECT id,data FROM attachments WHERE on_disk=0 AND LENGTH(data)>0")){try{writeFileSafe(a.id,a.data);if(!fs.readFileSync(fileAt(a.id)).equals(a.data))throw new Error('عدم تطابق');run('UPDATE attachments SET on_disk=1,size=?,data=? WHERE id=? AND on_disk=0',a.data.length,Buffer.alloc(0),a.id);n++}catch(e){console.error('files: تعذر نقل المرفق',a.id,e.message)}}if(n)console.log('files: نُقل',n,'مرفقًا من القاعدة إلى',FILES_DIR);return n};
migrateFiles();
// حذف الملفات اليتيمة: ملف على القرص لا صف له في القاعدة (بعد حذف حساب أو رسالة)، ومضى عليه ساعة على الأقل
// ---- قناة SSE: اتصال واحد مفتوح لكل جهاز، والخادم يُعلمه فور تغيّر محادثة. المحتوى لا يُرسل هنا، فقط «تغيّرت المحادثة مع فلان»، والواجهة تجلبه بطلباتها المعتادة ----
const SSE=new Map();let sseN=0;const SSE_PER_USER=5,SSE_MAX=+process.env.SSE_MAX||5000;
const ssePush=(uid,ev,data)=>{const s=SSE.get(+uid);if(!s)return 0;for(const res of s){try{res.write(`event: ${ev}\ndata: ${String(data).replace(/[\r\n]/g,'')}\n\n`)}catch{}}return s.size};
const sseOpen=(uid,res)=>{uid=+uid;const s=SSE.get(uid)||new Set();if(sseN>=SSE_MAX)throw err(429,'اتصالات مفتوحة كثيرة');if(s.size>=SSE_PER_USER){const[old]=s;s.delete(old);old.destroy()}/* قناة جوال أُغلق فجأة تبقى معلّقة دقائق: الجديدة تحل محل الأقدم، وإلا لا يرنّ التطبيق المفتوح */res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store, no-transform','X-Accel-Buffering':'no',Connection:'keep-alive'});res.write('retry: 5000\n: open\n\n');s.add(res);SSE.set(uid,s);sseN++;const hb=setInterval(()=>{try{res.write(': hb\n\n')}catch{}},25000);hb.unref();res.on('close',()=>{clearInterval(hb);s.delete(res);sseN--;if(!s.size)SSE.delete(uid)})};
const sseCount=()=>sseN;
const sweepFiles=()=>{let n=0;const cut=Date.now()-3600e3;for(const x of fs.readdirSync(FILES_DIR)){const m=/^(\d+)(\.tmp)?$/.exec(x);if(!m)continue;const p=path.join(FILES_DIR,x);let st;try{st=fs.statSync(p)}catch{continue}if(st.mtimeMs>cut)continue;if(m[2]||!get('SELECT 1 x FROM attachments WHERE id=?',+m[1])){try{fs.unlinkSync(p);n++}catch{}}}return n};
const hash=p=>{const s=crypto.randomBytes(16).toString('hex');return s+':'+crypto.scryptSync(p,s,64).toString('hex')};
const check=(p,h)=>{try{const [s,x]=String(h||'').split(':');if(!s||!x)return false;const a=crypto.scryptSync(p,s,64),b=Buffer.from(x,'hex');return b.length===a.length&&crypto.timingSafeEqual(a,b)}catch{return false}};
// scrypt غير المتزامن يعمل في خيوط النظام فلا يجمّد الخادم أثناء موجات الدخول والتسجيل؛ ونحدّ عدد العمليات المتوازية وطابور الانتظار
const SCRYPT_MAX=Math.max(1,+process.env.SCRYPT_CONCURRENCY||2),SCRYPT_QUEUE=+process.env.SCRYPT_QUEUE||60;let scryptRun=0;const scryptWait=[];
const scryptSlot=()=>new Promise((ok,no)=>{if(scryptRun<SCRYPT_MAX){scryptRun++;return ok()}if(scryptWait.length>=SCRYPT_QUEUE)return no(err(503,'الخادم مشغول الآن، حاول بعد لحظات'));scryptWait.push(ok)});
const scryptDone=()=>{const n=scryptWait.shift();if(n)n();else scryptRun--};
const scryptAsync=(p,s)=>new Promise((ok,no)=>crypto.scrypt(p,s,64,(e,k)=>e?no(e):ok(k)));
const hashAsync=async p=>{await scryptSlot();try{const s=crypto.randomBytes(16).toString('hex');return s+':'+(await scryptAsync(p,s)).toString('hex')}finally{scryptDone()}};
const checkAsync=async(p,h)=>{const [s,x]=String(h||'').split(':');if(!s||!x)return false;await scryptSlot();try{const a=await scryptAsync(p,s),b=Buffer.from(x,'hex');return b.length===a.length&&crypto.timingSafeEqual(a,b)}catch(e){if(e&&e.s)throw e;return false}finally{scryptDone()}};
const notify=(u,t,l,{mail=true,tag}={})=>{l=safeLink(l);const r=run('INSERT INTO notifications(user_id,text,link) VALUES(?,?,?)',u,t,l??null);pushTo(u,t,l,{tag});if(mail)notifyEmail(u,'إشعار جديد',t,l&&l.startsWith('#/')?l.slice(1):'/notifs');return r};
const pushHits=new Map();
const vapidSubject=()=>{const ok=v=>v&&/^(mailto:[^@\s]+@[^@\s]+\.[^@\s]+|https:\/\/[^\s]+)$/.test(v)&&!/example\.(com|org|net)/i.test(v);const e=process.env.VAPID_SUBJECT,a=ADMIN?'mailto:'+ADMIN:'',u=(process.env.APP_URL||'').replace(/\/$/,'');return ok(e)?e:ok(a)?a:ok(u)?u:e||'mailto:admin@example.com'};
const pushCfg=()=>{const publicKey=cleanKey(process.env.VAPID_PUBLIC_KEY),privateKey=cleanKey(process.env.VAPID_PRIVATE_KEY);return publicKey&&privateKey?{publicKey,privateKey,subject:vapidSubject()}:null};
const pushKeyProblem=()=>{const c=pushCfg();return c?vapidProblem(c):''};
// يعيد عدد الأجهزة. ttl: مكالمة ترن الآن، فلا يصل إشعارها بعد انتهائها، ولا يمنعها حد 10 إشعارات في 10 دقائق. tag: إشعار يحل محل سابقه
const pushTo=(uid,title,link,{ttl,tag}={})=>{const cfg=pushCfg();if(!cfg||vapidProblem(cfg))return 0;const pref=get('SELECT push_enabled FROM users WHERE id=?',uid);if(!pref||!pref.push_enabled)return 0;if(!ttl){const nowT=Date.now(),hits=(pushHits.get(uid)||[]).filter(t=>nowT-t<600000);if(hits.length>=10){pushHits.set(uid,hits);return 0}hits.push(nowT);pushHits.set(uid,hits)}const cnt=get('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND read=0',uid).n;const subs=all('SELECT id,endpoint,p256dh,auth FROM push_subscriptions WHERE user_id=?',uid);for(const sub of subs)sendWebPush(sub,JSON.stringify({title:'مُصلح',body:String(title),url:'/'+(link||''),count:cnt,tag,ring:ttl?1:undefined}),cfg,ttl).then(async r=>{if(r.ok)return;const f=await pushFailure(r);if(f.dead)run('DELETE FROM push_subscriptions WHERE id=?',sub.id);if(f.status!==404&&f.status!==410)console.error('push: '+f.status+' '+f.reason+(f.dead?' (حُذف الاشتراك القديم)':''))}).catch(e=>console.error('push: '+e.message));return subs.length};
const pushTestAt=new Map();
const pushTest=async uid=>{
const cfg=pushCfg();if(!cfg)return{sent:0,reason:'مفاتيح VAPID غير مضبوطة على الخادم'};
const bad=vapidProblem(cfg);if(bad)return{sent:0,reason:'مفاتيح VAPID غير صالحة: '+bad};
const last=pushTestAt.get(uid)||0;if(Date.now()-last<15000)return{sent:0,reason:'انتظر قليلًا ثم أعد المحاولة'};pushTestAt.set(uid,Date.now());if(pushTestAt.size>5000)pushTestAt.clear();
const subs=all('SELECT id,endpoint,p256dh,auth FROM push_subscriptions WHERE user_id=?',uid);if(!subs.length)return{sent:0,reason:'لا يوجد جهاز مشترك. فعّل إشعارات الدفع من هذا الجهاز أولًا'};
const cnt=get('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND read=0',uid).n;let ok=0,dead=0,st=0,why='',ex='';
for(const s of subs){try{const r=await sendWebPush(s,JSON.stringify({title:'مُصلح',body:'إشعار تجريبي: إذا ظهر لك هذا فالإشعارات تعمل',url:'/#/notifs',count:cnt}),cfg);if(r.ok)ok++;else{const f=await pushFailure(r);st=f.status;why=f.reason;console.error('push test: '+f.status+' '+f.reason);if(f.dead){dead++;run('DELETE FROM push_subscriptions WHERE id=?',s.id)}}}catch(e){ex=e.message;console.error('push test: '+e.message)}}
if(ok)return{sent:ok};
if(dead){pushTestAt.delete(uid);return{sent:0,stale:1,reason:'كان اشتراك هذا الجهاز قديمًا أو مرتبطًا بمفتاح إشعارات سابق، وأُعيد ربطه الآن. اضغط «إرسال إشعار تجريبي» مرة أخرى'}}
if(st)return{sent:0,reason:'رفضت خدمة الدفع الإرسال (الحالة '+st+(why?'، السبب: '+why:'')+')'+(st===401||st===403?'. تحقق من VAPID_SUBJECT (بريد حقيقي) ومن المفاتيح في الاستضافة':'. أعد تفعيل الإشعارات من هذا الجهاز')};
return{sent:0,reason:'تعذر الاتصال بخدمة الدفع'+(ex?': '+ex:'')}};
const bal=u=>get('SELECT COALESCE(SUM(delta),0) b FROM points_ledger WHERE user_id=?',u).b;
const award=(u,key,ref)=>{const p=get('SELECT points FROM reward_rules WHERE key=?',key)?.points||0;if(p>0&&run('INSERT OR IGNORE INTO points_ledger(user_id,delta,reason,ref) VALUES(?,?,?,?)',u,p,key,ref).changes)notify(u,`أُضيفت ${p} نقطة إلى محفظتك`,'#/profile')};
const audit=(a,act,d)=>run('INSERT INTO audit_log(admin_id,action,detail) VALUES(?,?,?)',a,act,d);
// رابط الإشعار يجب أن يكون مسارًا داخليًا (#/...) فقط، وإلا يُهمل
const safeLink=l=>{const s=String(l??'');return s.length<=200&&/^#\/[A-Za-z0-9_\-\/.?=&%#]*$/.test(s)?s:null};
// نسخة احتياطية بصلاحية 0600 من لحظة الإنشاء: يُنشأ ملف فارغ مقيّد أولًا ثم يُملأ بـ VACUUM INTO
const vacuumTo=f=>{fs.writeFileSync(f,'',{mode:0o600,flag:'wx'});try{db.exec(`VACUUM INTO '${f.replace(/'/g,"''")}'`);fs.chmodSync(f,0o600)}catch(e){try{fs.unlinkSync(f)}catch{}throw e}};
// نسخة احتياطية دورية دون تجميد الخادم: backup() يعمل على دفعات (متوفر من Node 22.16)، وإلا نرجع إلى VACUUM INTO المتزامن
// تُكتب النسخة باسم مؤقت (.part) ثم تُعاد تسميتها بعد اكتمالها، فلا يظهر ملف نسخة ناقص باسم نهائي
const backupTo=async f=>{if(typeof SQLITE.backup!=='function')return vacuumTo(f);const tmp=f+'.part';fs.writeFileSync(tmp,'',{mode:0o600,flag:'wx'});try{await SQLITE.backup(db,tmp,{rate:64});fs.chmodSync(tmp,0o600);fs.renameSync(tmp,f)}catch(e){try{fs.unlinkSync(tmp)}catch{}throw e}};
// إزالة السلة والفواتير المؤقتة مرة واحدة (بطلب المالك): نسخة احتياطية أولًا، ثم حذف الفواتير وجدول السلة
{const cartTbl=db.prepare("SELECT 1 x FROM sqlite_master WHERE type='table' AND name='shop_cart'").get();
const tmpInv=db.prepare("SELECT COUNT(*) n FROM direct_messages WHERE body LIKE '[فاتورة المتجر]%'").get().n;
if(cartTbl||tmpInv){const dir=process.env.BACKUP_DIR||path.join(path.dirname(path.resolve(DB_PATH)),'backups');fs.mkdirSync(dir,{recursive:true});
const bak=path.join(dir,`backup-before-cart-removal-${Date.now()}.db`);vacuumTo(bak);
db.exec("DELETE FROM direct_messages WHERE body LIKE '[فاتورة المتجر]%'");db.exec("DROP TABLE IF EXISTS shop_cart");
console.log(`إزالة السلة: حذف ${tmpInv} فاتورة مؤقتة. النسخة الاحتياطية: ${bak}`)}}
// تفريغ نصي الشروط والخصوصية المحفوظين من لوحة الإدارة مرة واحدة (بطلب المالك) ليظهر النص من الكود: نسخة احتياطية ثم تفريغ، مع علامة تمنع التكرار
{const done=db.prepare("SELECT 1 x FROM settings WHERE key='legal_text_reset_v1'").get();
const saved=db.prepare("SELECT key FROM settings WHERE key IN ('terms_text','privacy_text') AND TRIM(value)<>''").all();
if(!done){const dir=process.env.BACKUP_DIR||path.join(path.dirname(path.resolve(DB_PATH)),'backups');fs.mkdirSync(dir,{recursive:true});
if(saved.length){const bak=path.join(dir,`backup-before-legal-reset-${Date.now()}.db`);vacuumTo(bak);db.exec("DELETE FROM settings WHERE key IN ('terms_text','privacy_text')");console.log(`تفريغ نصوص الشروط والخصوصية المحفوظة (${saved.length}). النسخة الاحتياطية: ${bak}`)}
db.exec("INSERT OR REPLACE INTO settings(key,value) VALUES('legal_text_reset_v1','1')")}}
// جهاز معروف: كوكي موقّعة تُعطى مع كل دخول ناجح (بلا بيانات شخصية). محاولات الغرباء الخاطئة على حساب لا تقفل صاحبه على جهازه
const devMark=uid=>uid+'.'+macOf('dev:'+uid).slice(0,32);
const devMarks=cookie=>(/(?:^|;\s*)kd=([\w.~]{1,400})/.exec(cookie||'')?.[1]||'').split('~').filter(Boolean);
const knownDevice=(c,uid)=>devMarks(c.hdr?.cookie).includes(devMark(uid));
const secureFlag=res=>((process.env.APP_URL||'').startsWith('https')||res.req.headers['x-forwarded-proto']==='https')?'; Secure':'';
const devCookie=(res,uid)=>{const m=devMark(uid);return `kd=${[m,...devMarks(res.req.headers.cookie).filter(x=>x!==m)].slice(0,4).join('~')}; HttpOnly; SameSite=Lax; Path=/api; Max-Age=31536000${secureFlag(res)}`};
const startSession=(res,uid)=>{const t=crypto.randomBytes(32).toString('hex'),w=get('SELECT role,pass FROM users WHERE id=?',uid),ttl=['admin','staff'].includes(w?.role)?432e5:w?.pass==='!'?2592e6:6048e5;run('INSERT INTO sessions VALUES(?,?,?)',sha(t),uid,Date.now()+ttl);res.setHeader('Set-Cookie',[`sid=${t}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${ttl/1000}${secureFlag(res)}`,devCookie(res,uid)])};
// مالكو المنصة: كل حساب ببريد من ADMIN_EMAIL (أكثر من بريد مفصول بفاصلة) يصير مديرًا تلقائيًا، بشرط أن يكون البريد موثّقًا برمز التفعيل (ولا يعمل إذا عُطّل التحقق)
const ownerPromote=u=>{if(u&&ADMINS.size&&VERIFY_REQUIRED&&u.email_verified===1&&u.role!=='admin'&&ADMINS.has(String(u.email).toLowerCase())){run("UPDATE users SET role='admin' WHERE id=?",u.id);audit(u.id,'owner_admin',`user:${u.id}`);u.role='admin'}return u};
const userOf=t=>ownerPromote(t?get('SELECT u.id,u.name,CASE WHEN u.pass=\'!\' THEN \'\' ELSE u.email END email,(u.pass=\'!\') guest,u.city,u.role,u.active,u.account_type,u.phone,u.address,u.short_address,u.map_url,u.lat,u.lng,u.email_verified,u.notify_email,u.push_enabled,u.perms,u.helper_type,u.cr_number,u.cr_verified FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.exp>? AND u.active=1',sha(t),Date.now()):undefined);
const need=c=>{if(!c.u)throw err(401,'سجّل الدخول أولًا');return c.u};
const verified=c=>{const u=need(c);if(!u.email_verified&&VERIFY_REQUIRED)throw err(403,u.guest?'أكمل حسابك ببريدك أولًا':'فعّل بريدك الإلكتروني أولًا');return u};
const adm=c=>{if(need(c).role!=='admin')throw err(403,'غير مصرح');return c.u};
// اكتمال بيانات المحل: لعداد الواجهة ولتذكير مركز الذكاء. السجل التجاري اختياري، فلا يدخل في النسبة
export const shopDone=id=>{const x=get("SELECT account_type t,helper_type ht,cr_number cr,phone,city,lat,TRIM(COALESCE(bio,'')) bio,(SELECT value FROM settings WHERE key='avatar:'||u.id) logo,(SELECT COUNT(*) FROM user_sections WHERE user_id=u.id) specs FROM users u WHERE id=?",id);if(x?.t!=='helper')return null;
const has={logo:x.logo,bio:x.bio,loc:x.lat!=null,phone:x.phone,city:x.city,specs:x.specs},K=Object.keys(has),left=K.filter(k=>!has[k]);return{pct:Math.round(100-left.length*100/K.length),left,cr:!x.cr&&['establishment','company'].includes(x.ht)}};
// صاحب المنصة: مدير بريده الموثّق ضمن ADMIN_EMAIL. لا يغيّر حساب مدير آخر (كلمة المرور أو الدور أو الإيقاف) ولا يستعيد نسخة إلا هو
export const isOwner=u=>!!u&&u.role==='admin'&&u.email_verified===1&&ADMINS.has(String(u.email).toLowerCase());
export const guardAdmin=(a,t)=>{if(t&&t.role==='admin'&&t.id!==a.id&&!isOwner(a))throw err(403,'حساب مدير آخر لا يغيّره إلا صاحب المنصة')};
export const ownerOnly=c=>{const a=adm(c);if(ADMINS.size&&!isOwner(a))throw err(403,'استعادة النسخ لصاحب المنصة فقط');return a};
const can=(c,area)=>{const u=need(c);if(u.role==='admin')return u;if(u.role==='staff'&&(u.perms||'').split(',').includes(area))return u;throw err(403,'لا تملك صلاحية لهذا القسم')};
const str=(v,min,max,n)=>{v=String(v??'').trim();if(v.length<min||v.length>max)throw err(400,`${n}: الطول بين ${min} و${max} حرفًا`);return v};
const num=(v,n)=>{if(v===''||v==null)return null;v=Number(v);if(!(v>=0)||v>1e7)throw err(400,n+' غير صالح');return v};
const R=[],route=(m,p,f)=>R.push([m,new RegExp('^/api'+p+'$'),f]);


const SET=()=>Object.fromEntries(all("SELECT key,value FROM settings WHERE (key<'chatread:' OR key>='chatread;') AND (key<'voice:' OR key>='voice;')").map(r=>[r.key,r.value]));
// الحساب الموقوف يكمل ما بدأه فقط: لا يبدأ محادثة ولا اتفاقًا ولا مهمة ولا رابط دفع ولا موعدًا حتى يُرفع الإيقاف
const restrictedWhy=uid=>{const x=get("SELECT flagged,cash_hold,CASE WHEN suspended_until>datetime('now') THEN date(suspended_until,'+3 hours') END till FROM users WHERE id=?",uid);
if(x?.flagged)return 'حسابك قيد مراجعة الإدارة. أكمل مهامك المفتوحة، ولا يمكنك بدء تعامل جديد حتى تنتهي المراجعة';
if(x?.till)return `حسابك موقوف مؤقتًا حتى ${x.till}. أكمل مهامك المفتوحة، ولا يمكنك بدء تعامل جديد`;
if(x?.cash_hold)return 'حسابك موقوف مؤقتًا حتى تسدّد عمولات المنصة المستحقة. أكمل مهامك المفتوحة، ولا يمكنك بدء تعامل جديد';return ''};
const restricted=uid=>{const w=restrictedWhy(uid);if(w)throw err(403,w)};
// بينهما تعامل سابق: رسالة أو اتفاق أو موعد
const related=(a,b)=>!!(get('SELECT 1 x FROM direct_messages WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?) LIMIT 1',a,b,b,a)||get('SELECT 1 x FROM agreements WHERE (a_id=? AND b_id=?) OR (a_id=? AND b_id=?) LIMIT 1',a,b,b,a)||get('SELECT 1 x FROM bookings WHERE (client_id=? AND helper_id=?) OR (client_id=? AND helper_id=?) LIMIT 1',a,b,b,a));
// ملف مقدم الخدمة عام. حساب العميل لا يراه إلا هو والإدارة ومن بينه وبينه تعامل
const mayView=(u,p)=>p.account_type==='helper'||(!!u&&(u.id===p.id||['admin','staff'].includes(u.role)||related(u.id,p.id)));
// من يجوز مراسلته: مقدم الخدمة لأي حساب، والعميل لمن راسله من قبل. الرد واحد لرقم غير موجود ولعميل لا علاقة لك به
const reach=(u,peer)=>{const p=get('SELECT id,account_type FROM users WHERE id=? AND active=1',peer);if(!p)throw err(404,'المستخدم غير موجود');if(blocked(u.id,p.id))throw err(403,'لا يمكن التواصل مع هذا المستخدم');if(!mayView(u,p))throw err(404,'المستخدم غير موجود');return p};
// بينهما مهمة مفتوحة، أو اكتملت خلال 7 أيام: يبقى التواصل بشأنها متاحًا حتى للحساب الموقوف
const openDeal=(a,b)=>!!get("SELECT 1 x FROM agreements WHERE ((a_id=? AND b_id=?) OR (a_id=? AND b_id=?)) AND (status IN ('agreed','completion_requested','disputed') OR (status='completed' AND COALESCE(completed_at,updated_at)>datetime('now','-7 days'))) LIMIT 1",a,b,b,a);
// اتفاق مفتوح أو عمولة مستحقة: يمنع حذف الحساب وتغيير نوعه
const openDues=uid=>!!(get("SELECT 1 x FROM agreements WHERE (a_id=? OR b_id=?) AND status NOT IN ('completed','cancelled','closed_disputed') LIMIT 1",uid,uid)||get("SELECT 1 x FROM agreement_commissions WHERE helper_id=? AND status='due' LIMIT 1",uid));
const own=(u,id)=>{if(!id)return null;if(!get('SELECT 1 x FROM attachments WHERE id=? AND user_id=?',+id,u.id))throw err(400,'المرفق غير صالح');return +id};
const PV=4;
const pledgeBody=s=>[
`1. أقرّ بأنني اطلعت على شروط المنصة وسياسة الخصوصية، وأن هذا التعهد ملزم لي نظامًا.`,
`2. ألتزم بسداد عمولة للمنصة قدرها ${COMMISSION_PCT}% من السعر النهائي المتفق عليه في كل مهمة أو اتفاق يتم عبر المنصة (طلب أو محادثة)، سواء تم الدفع بالتحويل المباشر أو بأي وسيلة أخرى.`,
`3. يدفع العميل قيمة المهمة للمساعد مباشرة كاش، ولا تستلم المنصة أي مبلغ من قيمة المهمة. تُستحق عمولة المنصة على المتجر الذي يعمل المساعد تحت مظلته عند تأكيد استلام المبلغ، ويسدّدها المتجر بتحويل بنكي إلى حساب المنصة. ولا تُستحق عن المهمة الملغاة أو المعترض عليها أو الجزء غير المنفَّذ.`,
`4. ألتزم بعدم التحايل على المنصة، فلا أتفق مع طالب المساعدة على إتمام المهمة أو الدفع خارجها لتفادي العمولة. وإذا ثبت ذلك استحقت المنصة العمولة كاملة، مع حقها في المطالبة بالتعويض عما لحقها من ضرر أمام الجهة المختصة.`,
`5. عند التأخر عن السداد يحق للمنصة: (أ) إيقاف حسابي أو منعي من التقدم لمهام جديدة، (ب) مطالبتي بالمبلغ المستحق، (ج) اللجوء إلى الجهات القضائية والتنفيذية والتحكيمية المختصة في المملكة لاستيفاء حقها.`,
`6. أتحمل ما تتكبده المنصة في سبيل التحصيل من رسوم ومصاريف تقاضٍ أو تحكيم وتنفيذ وأتعاب محاماة، وفق ما يقرره المحكم أو الجهة المختصة.`,
`7. تعد سجلات المنصة حجة عليّ، وهي: المحادثات، وصور التحويلات، والسعر المعتمد، وحالة المهمة، وسجلات الدخول والموافقة، ما لم أثبت خلاف ذلك.`,
`8. أقرّ بأن موافقتي الإلكترونية على هذا التعهد تعد توقيعًا إلكترونيًا معتبرًا نظامًا، وأن بياناتي المدخلة صحيحة وأتحمل مسؤولية صحتها.`,
`9. أوافق على إفصاح المنصة عن بياناتي للجهات القضائية والرسمية والتحكيمية بالقدر اللازم لتحصيل حقها.`,
`10. يخضع هذا التعهد لأنظمة المملكة العربية السعودية. ${s.dispute_clause}`,
`11. يسري هذا التعهد على جميع المهام التي أنجزها عبر المنصة، وتبقى التزاماتي قائمة بعد إغلاق حسابي فيما استحق قبل ذلك.`].join('\n');
const resolveSkills=raw=>{const ids=[...new Set((Array.isArray(raw)?raw:[]).map(Number).filter(Number.isInteger))];if(ids.length>15)throw err(400,'يمكن اختيار 15 تخصصًا كحد أقصى');
const rows=ids.length?all(`SELECT id,category_id FROM skills WHERE status='approved' AND id IN (${ids.map(()=>'?').join(',')})`,...ids):[];if(rows.length!==ids.length)throw err(400,'التخصص غير صالح');
const catIds=[...new Set(rows.map(r=>r.category_id))];if(catIds.length>2)throw err(400,'يمكن اختيار قسمين كحد أقصى');return{skillIds:ids,catIds}};
const saveSpecialties=(uid,skillIds,catIds)=>{run('DELETE FROM user_skills WHERE user_id=?',uid);for(const id of skillIds)run('INSERT INTO user_skills(user_id,skill_id) VALUES(?,?)',uid,id);saveSections(uid,catIds)};
const cleanSections=raw=>{const ids=[...new Set((Array.isArray(raw)?raw:[]).map(Number).filter(Number.isInteger))];if(ids.length>2)throw err(400,'اختر قسمًا أو قسمين كحد أقصى لخدماتك');for(const id of ids)if(!get('SELECT 1 x FROM skill_categories WHERE id=?',id))throw err(400,'القسم غير صالح');return ids};
const saveSections=(uid,ids)=>{run('DELETE FROM user_sections WHERE user_id=?',uid);for(const id of ids)run('INSERT INTO user_sections(user_id,category_id) VALUES(?,?)',uid,id)};
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
// مفتاح HMAC للرموز القصيرة: من APP_SECRET. من دونه مفتاح عشوائي في الذاكرة فقط، لا يُحفظ في القاعدة كي لا يدخل النسخ الاحتياطية. أثره: الرموز الصادرة قبل إعادة التشغيل تبطل، وصلاحيتها 10 دقائق أصلًا
let _macKey=null;const macKey=()=>{if(_macKey)return _macKey;if(process.env.APP_SECRET){_macKey=process.env.APP_SECRET;return _macKey}console.warn('تحذير: APP_SECRET غير مضبوط، والرموز القصيرة تستخدم مفتاحًا مؤقتًا في الذاكرة. اضبطه في إعدادات الخادم');_macKey=crypto.randomBytes(32).toString('hex');return _macKey};
const macOf=s=>crypto.createHmac('sha256',macKey()).update(s).digest('hex');
const hesc=s=>String(s).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const mailTry=async(key,to,subject,html,replyTo)=>{ // يرجع {ok,transient}: transient=عطل مؤقت يستحق إعادة المحاولة
try{const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},signal:AbortSignal.timeout(+process.env.EXT_TIMEOUT_MS||8000),body:JSON.stringify({from:process.env.MAIL_FROM||'مُصلح <onboarding@resend.dev>',to:[to],reply_to:replyTo,subject,html,text:html.replace(/<a href="([^"]+)"[^>]*>([^<]*)<\/a>/g,'$2: $1').replace(/<\/p>/g,'\n').replace(/<[^>]+>/g,'').trim()})});if(!r.ok){console.error('mail: Resend رفض الطلب، الحالة',r.status);return{ok:false,transient:r.status===429||r.status>=500}}return{ok:true}}catch(e){console.error('mail: خطأ في الاتصال',e.message);return{ok:false,transient:true}}};
// إعادة محاولة في الذاكرة (لا جدول): بعد 5ث ثم 30ث للأعطال المؤقتة فقط، بحد أقصى 200 رسالة معلّقة. تُفقد عند إعادة التشغيل.
const MAIL_RETRY_MS=(process.env.MAIL_RETRY_MS||'5000,30000').split(',').map(Number).filter(n=>n>0);let mailPending=0;
const mailRetry=(key,to,subject,html,replyTo,n)=>{setTimeout(async()=>{const r=await mailTry(key,to,subject,html,replyTo);if(r.ok){mailPending--;return console.log('mail: نجحت إعادة المحاولة رقم',n+1)}if(r.transient&&n+1<MAIL_RETRY_MS.length)return mailRetry(key,to,subject,html,replyTo,n+1);mailPending--;console.error('mail: توقفت إعادة المحاولة، الرسالة لم تصل')},MAIL_RETRY_MS[n]).unref()};
// بريد ينتهي بـ .invalid وهمي (حساب محذوف أو زائر لم يضف بريده): لا يُعرض ولا يُراسَل
const realMail=e=>/\.invalid$/i.test(e||'')?'':e;
const sendMail=async(to,subject,html,replyTo)=>{if(!realMail(to))return false;const key=process.env.RESEND_API_KEY;if(!key){console.error('mail: RESEND_API_KEY غير مضبوط، لم تُرسل الرسالة');return false}
const r=await mailTry(key,to,subject,html,replyTo);if(r.ok)return true;if(r.transient&&MAIL_RETRY_MS.length){if(mailPending>=200)console.error('mail: طابور الإعادة ممتلئ، أُسقطت رسالة');else{mailPending++;mailRetry(key,to,subject,html,replyTo,0)}}return false};
// إشعار المالك بكل تسجيل جديد (عميل أو مؤسسة/شركة خدمات). المستلمون من SIGNUP_NOTIFY_EMAIL وإلا ADMIN_EMAIL. لا يعطّل التسجيل أبدًا.
const notifySignup=(uid,via)=>{try{const to=(process.env.SIGNUP_NOTIFY_EMAIL||process.env.ADMIN_EMAIL||"").split(/[\s,;،]+/).map(s=>s.trim()).filter(Boolean);if(!to.length||!rateOk('signup-mail',60))return;const u=get("SELECT u.name,u.email,u.phone,u.city,u.account_type,u.helper_type,r.name region,a.name sup FROM users u LEFT JOIN sup_regions r ON r.id=u.sup_region_id LEFT JOIN sup_assignments a ON a.id=u.sup_assignment_id WHERE u.id=?",uid);if(!u)return;const kind=u.account_type==="helper"?(u.helper_type==="company"?"شركة (فني/متجر)":"مؤسسة (فني/متجر)"):"عميل";const row=(k,v)=>"<tr><td style=\"padding:4px 12px;color:#777\">"+k+"</td><td style=\"padding:4px 12px\">"+hx(v||"—")+"</td></tr>";const html="<div dir=\"rtl\"><p>تسجيل جديد في مُصلح:</p><table>"+row("النوع",kind)+row("الاسم",u.name)+row("المدينة",u.city)+row("الجوال",u.phone)+row("البريد",realMail(u.email))+row("طريقة التسجيل",via==="google"?"Google":via==="guest"?"الاسم والجوال فقط":"البريد وكلمة المرور")+(u.region?row("عن طريق مشرف المنطقة",u.region+(u.sup?" - "+u.sup:"")):"")+"</table></div>";for(const t of to)sendMail(t,"تسجيل جديد: "+kind+" - مُصلح",html).catch(()=>{})}catch(e){console.error("signup-mail:",e.message)}};
const chatUnreadOf=uid=>get("SELECT COUNT(*) n FROM direct_messages m WHERE m.to_id=? AND m.created_at>COALESCE((SELECT value FROM settings WHERE key='chatread:'||CAST(? AS INTEGER)||':'||m.from_id),'')",uid,uid).n;
const MAIL_PER_HOUR=Math.max(1,+process.env.MAIL_PER_HOUR||40);
const notifyEmail=(uid,subject,text,path)=>{const x=get('SELECT name,email,notify_email FROM users WHERE id=?',uid);if(!x||!x.notify_email||!x.email||!rateOk('mail|'+uid,MAIL_PER_HOUR))return;const base=(process.env.APP_URL||'').replace(/\/$/,'');sendMail(x.email,subject+' - مُصلح',`<div dir="rtl"><p>أهلًا ${hx(x.name)}،</p><p>${hx(text)}</p><p><a href="${base}/#${path}">${path.startsWith('/direct/')?'افتح المحادثة':'فتح المنصة'}</a></p><p style="color:#777;font-size:12px">لإيقاف هذه الرسائل عدّل إعدادات الإشعارات في حسابك.</p></div>`).catch(()=>{})};
const TERMS_VERSION='2026-12';
const VERIFY_REQUIRED=process.env.EMAIL_VERIFY_REQUIRED!=='0';
const recentCodes=new Map(); // إعادة الإرسال خلال دقيقتين تعيد نفس الرمز كي لا يُبطَل رمز وصل فعلًا والرد ضاع
// الرمز مربوط بالبريد الذي أُرسل إليه: عند تغيير البريد يصدر رمز جديد ويبطل القديم، وإلا أكّد صاحب الحساب بريدًا لا يملكه برمز وصله على بريده السابق
const issueVerify=async(uid,email)=>{const now=Date.now();for(const[k,v]of recentCodes)if(now-v.t>=120000)recentCodes.delete(k);const rc=recentCodes.get(uid);let code;if(rc&&rc.email===email&&get("SELECT 1 x FROM verify_codes WHERE user_id=? AND attempts<5 AND expires_at>datetime('now')",uid)){code=rc.code}else{code=otpCode();run("INSERT OR REPLACE INTO verify_codes(user_id,code_hash,expires_at,attempts,created_at) VALUES(?,?,datetime('now','+10 minutes'),0,datetime('now'))",uid,macOf(code+':'+uid));recentCodes.set(uid,{code,email,t:now})}const u=get('SELECT name FROM users WHERE id=?',uid);return sendMail(email,'رمز تفعيل البريد - مُصلح',`<div dir="rtl"><p>أهلًا ${hx(u?u.name:'')}،</p><p>رمز تفعيل بريدك الإلكتروني:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p>الرمز صالح لمدة 10 دقائق. إذا لم تطلب ذلك فتجاهل هذه الرسالة.</p></div>`)};
const ACT={start:['helper',['helper_chosen'],'in_progress'],complete:['owner',['in_progress'],'completed'],cancel:['owner',['draft','published','negotiating'],'cancelled'],publish:['owner',['draft'],'published'],dispute:['party',['helper_chosen','in_progress'],'disputed']};
const blocked=(a,b)=>!!get('SELECT 1 x FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)',a,b,b,a);
// قاعدة الإلغاء: 15 إلغاءً خلال 7 أيام، أو 5 إلغاءات متتالية دون أي طلب مكتمل بينها ← إغلاق 7 أيام
const applyPenalty=uid=>{
  const weekly=get("SELECT COUNT(*) n FROM agreement_cancellations WHERE by_id=? AND created_at>datetime('now','-7 days')",uid).n;
  const last5=all("SELECT created_at FROM agreement_cancellations WHERE by_id=? ORDER BY id DESC LIMIT 5",uid);
  let streak=false;
  if(last5.length===5){const since=last5[4].created_at;streak=!get("SELECT 1 x FROM agreements WHERE status='completed' AND (a_id=? OR b_id=?) AND completed_at>=?",uid,uid,since)}
  if(weekly>=15||streak){
    run("UPDATE users SET suspended_until=datetime('now','+7 days') WHERE id=?",uid);
    notify(uid,'أُغلق حسابك 7 أيام بسبب تكرار الإلغاء');
  }
};

// الطلبات الكاش: 3 طلبات كاش لم تُسدَّد عمولاتها ← إيقاف مؤقت حتى السداد
const CASH_HOLD_AT=3;
const syncCashHold=uid=>{
  const n=get("SELECT COUNT(*) n FROM agreement_commissions ac JOIN agreements a ON a.id=ac.agreement_id WHERE ac.helper_id=? AND ac.status='due' AND (a.paid_via='cash' OR a.task_state='done')",uid).n;
  const want=n>=CASH_HOLD_AT?1:0;
  const cur=(get('SELECT cash_hold FROM users WHERE id=?',uid)||{}).cash_hold||0;
  if(want!==cur){
    run('UPDATE users SET cash_hold=? WHERE id=?',want,uid);
    if(want)notify(uid,`أُوقف حسابك مؤقتًا لوجود ${n} طلبات كاش لم تُسدَّد عمولاتها، ويُفعَّل بعد السداد`,'#/wallet');
  }
};
const likeEsc=v=>String(v).replace(/[\\%_]/g,m=>'\\'+m);
const cleanSearch=t=>String(t).replace(/\+?[\d\u0660-\u0669][\d\u0660-\u0669\s-]{7,}[\d\u0660-\u0669]/g,'[\u0631\u0642\u0645]').replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g,'[\u0628\u0631\u064a\u062f]').trim().slice(0,200);
const stripAl=w=>w.length>3&&w.startsWith('ال')?w.slice(2):w;
const toksOf=t=>normAr(t).split(/[\s,،.!?؟:;()\-\/]+/).filter(Boolean);
const matchSections=text=>{const toks=toksOf(text),padded=' '+toks.join(' ')+' ',set=new Set(toks.flatMap(x=>[x,stripAl(x)]));const hit=new Map();for(const r of all('SELECT c.id,c.name,k.word FROM skill_categories c JOIN section_keywords k ON k.category_id=c.id')){const w=r.word;if(!w||w.length<2)continue;const ok=w.includes(' ')?padded.includes(' '+w+' '):(set.has(w)||set.has(stripAl(w)));if(ok){const h=hit.get(r.id)||{id:r.id,name:r.name,score:0};h.score++;hit.set(r.id,h)}}return[...hit.values()].sort((a,b)=>b.score-a.score)};
const hx=v=>String(v).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
// بريد واحد لكل موضوع خلال المدة، حتى لا يُغرَق صندوق أحد. الإشعار داخل المنصة وإشعار الجوال لا يتأثران
const msgMailAt=new Map();
const mailGate=(key,ms=15*60e3)=>{const now=Date.now();if((msgMailAt.get(key)||0)>now)return false;if(msgMailAt.size>50000)for(const[k,t]of msgMailAt)if(t<=now||msgMailAt.size>40000)msgMailAt.delete(k);msgMailAt.set(key,now+ms);return true};
// بريد الرسائل: مرة كل 15 دقيقة لكل محادثة
const notifyMessageMail=(toId,from,first)=>{const u=get('SELECT name,email,notify_email FROM users WHERE id=?',toId);if(!u||!u.email||!u.notify_email||!mailGate('msg|'+toId+'|'+from.id)||!rateOk('mail|'+toId,MAIL_PER_HOUR))return;
const base=(process.env.APP_URL||'').replace(/\/$/,'');sendMail(u.email,first?'طلب جديد من عميل - مُصلح':from.account_type==='helper'?'رسالة جديدة من المحل - مُصلح':'رسالة جديدة من عميل - مُصلح',`<div dir="rtl"><p>أهلًا ${hx(u.name)}،</p><p>${first?`وصلك طلب جديد من العميل ${hx(from.name)} على منصة مُصلح.`:`وصلتك رسالة جديدة من ${hx(from.name)} على المنصة.`}</p><p><a href="${base}/#/direct/${from.id}">افتح المحادثة والرد</a></p><p style="color:#777;font-size:12px">لإيقاف هذه الرسائل عدّل إعدادات الإشعارات في حسابك.</p></div>`).catch(()=>{})};

const RATE=new Map();
// رموز التحقق (تفعيل البريد واستعادة كلمة المرور): 6 أرقام، وحد يومي للمحاولات الخاطئة لكل حساب محفوظ في القاعدة (لا يُصفَّر بإعادة التشغيل)
const OTP_DAILY=Math.max(1,+process.env.OTP_DAILY_FAILS||10);
const otpCode=()=>String(crypto.randomInt(0,1000000)).padStart(6,'0');
const otpState=(kind,uid)=>{const k='otp:'+kind+':'+uid,f=get('SELECT n,t FROM login_attempts WHERE k=?',k);return !f||Date.now()-f.t>864e5?{k,n:0,t:Date.now()}:{k,n:f.n,t:f.t}};
const otpLocked=(kind,uid)=>otpState(kind,uid).n>=OTP_DAILY;
const otpFail=(kind,uid)=>{const f=otpState(kind,uid);run('INSERT INTO login_attempts(k,n,t) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET n=excluded.n,t=excluded.t',f.k,f.n+1,f.t);return f.n+1>=OTP_DAILY};
// عند الامتلاء تُحذف العدادات المنتهية ثم الأقدم، ولا تُصفَّر كلها، حتى لا يصفّر المهاجم حدوده بملئها
const rateTrim=now=>{for(const[k,r]of RATE)if(now-r.t>r.w)RATE.delete(k);let x=RATE.size-40000;for(const k of RATE.keys()){if(x--<=0)break;RATE.delete(k)}};
// يحسب محاولة ويرجع true ما دامت ضمن الحد. rateFull يفحص دون أن يحسب
const rateOk=(key,limit,windowMs=3600e3)=>{const now=Date.now();if(RATE.size>50000)rateTrim(now);const r=RATE.get(key)||{n:0,t:now};if(now-r.t>windowMs){r.n=0;r.t=now}r.n++;r.w=windowMs;RATE.set(key,r);return r.n<=limit};
const rateFull=(key,limit,windowMs=3600e3)=>{const r=RATE.get(key);return !!r&&Date.now()-r.t<=windowMs&&r.n>=limit};
const hitOr429=(key,limit,windowMs=3600e3)=>{if(!rateOk(key,limit,windowMs))throw err(429,'محاولات كثيرة، حاول بعد قليل')};
// عنوان الزائر لحدود المحاولات: مشترك IPv6 يملك مدى /64 كاملًا ويغيّر عنوانه متى شاء، فيُعدّ المدى كله زائرًا واحدًا
const netKey=ip=>{const a=String(ip||'').trim().toLowerCase().replace(/%.*$/,'');if(net.isIP(a)!==6)return a||'?';
const part=x=>x?x.split(':').flatMap(g=>g.includes('.')?(([p,q,r,s])=>[((+p<<8)|+q).toString(16),((+r<<8)|+s).toString(16)])(g.split('.')):[g]):[];
const[h,t]=a.split('::'),H=part(h),T=part(t),n=(t===undefined?H:[...H,...Array(Math.max(0,8-H.length-T.length)).fill('0'),...T]).map(x=>parseInt(x,16)||0);
if(n.slice(0,5).every(x=>!x)&&n[5]===0xffff)return[n[6]>>8,n[6]&255,n[7]>>8,n[7]&255].join('.');return n.slice(0,4).map(x=>x.toString(16)).join(':')+'::/64'};
// فتح المدينة للخدمات الحضورية: مساعد واحد نشط على الأقل في 80% من التخصصات الحضورية
const CITY_OPEN_PCT=0.8;
const cityCoverage=city=>{
  const total=get("SELECT COUNT(*) n FROM skill_categories WHERE mode!='online'").n;
  const covered=get(`SELECT COUNT(DISTINCT us.category_id) n FROM user_sections us
    JOIN skill_categories sc ON sc.id=us.category_id AND sc.mode!='online'
    JOIN users u ON u.id=us.user_id
    WHERE u.city=? AND u.account_type='helper' AND u.active=1 AND u.email_verified=1 AND u.flagged=0`,city).n;
  const pct=total?covered/total:0;
  return{total,covered,pct,open:pct>=CITY_OPEN_PCT};
};
// بعد بلوغ العتبة تبقى المدينة مفتوحة حتى لو انخفض العدد لاحقًا
// إطلاق تدريجي: إذا ضُبط LAUNCH_CITIES (مثل: الدمام) تقتصر الخدمة على المدن المفتوحة. تُفتح المدينة تلقائيًا بأول مساعد نشط فيها (autoOpenCity) أو يدويًا من لوحة الإدارة
const LAUNCH_CITIES=String(process.env.LAUNCH_CITIES||'').split(/[,،]/).map(s=>s.trim()).filter(Boolean);
const cityGate=()=>LAUNCH_CITIES.length>0;
const cityKey=s=>normAr(s).replace(/^ال/,'').replace(/\s+/g,' ');
const openedCities=()=>{let l=[];try{l=JSON.parse(SET().opened_cities||'[]')}catch{}return Array.isArray(l)?l:[]};
// "مكة المكرمة" تطابق "مكة"، و"المدينة المنورة" تطابق "المدينة"
const cityMatch=(userCity,city)=>{const a=cityKey(userCity),b=cityKey(city);return !!a&&!!b&&(a===b||a.startsWith(b+' '))};
const openCityOf=city=>openedCities().find(c=>cityMatch(city,c))||null;
// open: يخدم الآن، soon: مدينته لم تُفتح بعد، unset: لم يحدد مدينته
const cityStatus=u=>{if(!u)return null;if(!cityGate()||u.role==='admin')return 'open';if(!String(u.city||'').trim())return 'unset';return openCityOf(u.city)?'open':'soon'};
// أول تشغيل مع LAUNCH_CITIES: تصبح المدن المفتوحة هي مدن الإطلاق فقط (مرة واحدة، ثم تُدار من لوحة الإدارة)
if(cityGate()&&!get("SELECT 1 x FROM settings WHERE key='city_launch_seeded'")){run("INSERT INTO settings(key,value) VALUES('opened_cities',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",JSON.stringify(LAUNCH_CITIES));run("INSERT INTO settings(key,value) VALUES('city_launch_seeded','1') ON CONFLICT(key) DO NOTHING")}
// فتح تلقائي: أول مساعد (فني أو متجر) نشط يسجّل في مدينة يفتحها فورًا لاستقبال الطلبات.
// المدينة التي أغلقها المشرف يدويًا (closed_cities) لا تُفتح تلقائيًا حتى يفتحها هو.
const closedCities=()=>{let l=[];try{l=JSON.parse(SET().closed_cities||'[]')}catch{}return Array.isArray(l)?l:[]};
const autoOpenCity=uid=>{try{
  if(!cityGate())return null;
  const u=get('SELECT id,city,account_type,active,flagged,email_verified FROM users WHERE id=?',uid);
  if(!u||u.account_type!=='helper'||u.active!==1||u.flagged||(VERIFY_REQUIRED&&u.email_verified!==1))return null;
  const raw=String(u.city||'').trim();if(!raw||openCityOf(raw))return null;
  const city=SA_CITIES.find(c=>cityMatch(raw,c));if(!city)return null;
  if(closedCities().some(c=>cityMatch(city,c)))return null;
  const list=openedCities();if(list.includes(city))return null;list.push(city);
  run("INSERT INTO settings(key,value) VALUES('opened_cities',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",JSON.stringify(list));
  // السكان يُبشَّرون بالمدينة مرة كل 30 يومًا، لا كلما خرج المساعد وعاد. وبريد المدير مرة في اليوم لكل مدينة
  let news={};try{news=JSON.parse(SET().city_news||'{}')||{}}catch{}const fresh=!(Date.now()-news[city]<30*864e5),mail=mailGate('city+|'+city,864e5);
  if(fresh)run("INSERT INTO settings(key,value) VALUES('city_news',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",JSON.stringify({...news,[city]:Date.now()}));
  if(fresh)for(const r of all("SELECT id,role,city FROM users WHERE active=1 AND city IS NOT NULL AND city<>''")){
    if(r.role==='admin'||!cityMatch(r.city,city)||r.id===u.id)continue;
    try{notify(r.id,`أبشر! خدمات مُصلح وصلت إلى ${city}، ويمكنك الآن طلب فني سباكة أو كهرباء موثوق.`,'#/')}catch{}
  }
  for(const a of all("SELECT id FROM users WHERE role='admin'"))try{notify(a.id,`فُتحت مدينة ${city} تلقائيًا بتسجيل أول مساعد فيها`,'#/manage/home',{mail})}catch{}
  return city;
}catch(e){console.error('autoOpenCity',e.message);return null}};
// إغلاق تلقائي: إذا خرج آخر مساعد نشط من مدينة (أطفأ زر المساعد، غيّر مدينته، حُذف أو عُطّل حسابه) تُغلق حتى يفعّل مساعد جديد فيها.
// مدن الإطلاق (LAUNCH_CITIES) لا تُغلق تلقائيًا.
const closeCityIfEmpty=raw=>{try{
  if(!cityGate())return null;const oc=openCityOf(String(raw||'').trim());if(!oc||LAUNCH_CITIES.some(l=>cityMatch(oc,l)))return null;
  if(all("SELECT city,email_verified FROM users WHERE account_type='helper' AND active=1 AND flagged=0 AND city IS NOT NULL AND city<>''").some(r=>(!VERIFY_REQUIRED||r.email_verified===1)&&cityMatch(r.city,oc)))return null;
  run("INSERT INTO settings(key,value) VALUES('opened_cities',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",JSON.stringify(openedCities().filter(c=>c!==oc)));
  const mail=mailGate('city-|'+oc,864e5);for(const a of all("SELECT id FROM users WHERE role='admin'"))try{notify(a.id,`أُغلقت مدينة ${oc} تلقائيًا: لم يعد فيها مساعد نشط`,'#/manage/home',{mail})}catch{}
  return oc;
}catch(e){console.error('closeCityIfEmpty',e.message);return null}};
// بعد أي تغيير على حساب: تُغلق مدينته القديمة إن خلت، وتُفتح مدينته الحالية إن صار مساعدًا نشطًا فيها
const cityRecheck=(uid,oldCity)=>{const c=closeCityIfEmpty(oldCity);autoOpenCity(uid);return c};
const cityOpen=city=>{
  if(cityGate())return !!openCityOf(city);
  let list=[];try{list=JSON.parse(SET().opened_cities||'[]')}catch{}
  if(list.includes(city))return true;
  if(!cityCoverage(city).open)return false;
  list.push(city);
  run("INSERT INTO settings(key,value) VALUES('opened_cities',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",JSON.stringify(list));
  return true;
};

// عند التشغيل: تُفتح مدن المساعدين الحاليين الذين سجّلوا قبل ميزة الفتح التلقائي
if(cityGate())for(const r of all("SELECT id FROM users WHERE account_type='helper' AND active=1 AND flagged=0 AND city IS NOT NULL AND city<>''"))autoOpenCity(r.id);

// مسافة مباشرة بالكيلومتر بين نقطتين (Haversine)، تُقرَّب لأقرب 0.1
const distKm=(a,b,c2,d)=>{if([a,b,c2,d].some(v=>v==null||!Number.isFinite(+v)))return null;const r=x=>x*Math.PI/180,dl=r(c2-a),dn=r(d-b),h=Math.sin(dl/2)**2+Math.cos(r(a))*Math.cos(r(c2))*Math.sin(dn/2)**2;return Math.round(12742*Math.asin(Math.sqrt(h))*10)/10};
export {pushTo, autoOpenCity, closeCityIfEmpty, cityRecheck, closedCities, notifySignup, ssePush, sseOpen, sseCount, fileAt, FILES_DIR, saveFile, readFile, migrateFiles, sweepFiles, distKm,pushCfg,pushKeyProblem,pushTest,verified,cityCoverage,cityOpen,CITY_OPEN_PCT,cityGate,cityKey,cityMatch,openCityOf,openedCities,cityStatus,macOf,DB_PATH, notifyEmail, RESTORE_PENDING, route, PORT, db, all, normAr, seedSkills, seedSections, err, tx, hash, check, notify, chatUnreadOf, bal, award, audit, startSession, userOf, need, adm, str, num, R, ADMIN, get, run, SET, restricted, PV, TERMS_VERSION, VERIFY_REQUIRED, cleanSections, hesc, issueVerify, own, pledgeBody, resolveSkills, saveSections, saveSpecialties, sendMail, realMail, sha, ACT, applyPenalty, blocked, cleanSearch, hx, likeEsc, matchSections, msgMailAt, notifyMessageMail, stripAl, toksOf, hitOr429, rateOk, rateFull, netKey, mailGate, knownDevice, devCookie, restrictedWhy, related, mayView, reach, openDeal, openDues, otpCode, otpLocked, otpFail, can, helperOf, clientOf, ensureCommission, addCommission, commissionPctFor, COMMISSION_PCT, syncCashHold, safeLink, vacuumTo, backupTo, hashAsync, checkAsync};

// تنظيف محاولات الدخول القديمة عند التشغيل (الجدول كان ينمو بلا حد)
try{run('DELETE FROM login_attempts WHERE t<?',Date.now()-864e5)}catch{}
