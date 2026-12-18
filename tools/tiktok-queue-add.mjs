// إضافة مقطع إلى جدول نشر تيك توك من سطر الأوامر على الخادم (تستخدمه مهمة المقاطع اليومية عبر SSH).
// الاستخدام (بمستخدم الخدمة حتى تبقى الملفات بملكيته):
//   sudo -u musleh node tools/tiktok-queue-add.mjs <مقطع.mp4> <الوصف.txt> [auto | "YYYY-MM-DDTHH:MM" بتوقيت السعودية]
// يقرأ DB_FILE وFILES_DIR من البيئة، وإن لم تُضبط فمن /etc/musleh.env (هذان المتغيران فقط).
// يطبع سطر JSON: {id, post_at, ksa, duplicate}. لا يلمس أي جدول آخر.
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {nextSlots, parseKsa} from '../src/tiktok-slots.js';

const die = m => {console.error('خطأ: ' + m); process.exit(1)};
const [video, titleFile, when = 'auto'] = process.argv.slice(2);
if (!video || !titleFile) die('الاستخدام: node tools/tiktok-queue-add.mjs <مقطع.mp4> <الوصف.txt> [auto|YYYY-MM-DDTHH:MM]');

const envFile = k => {try {const m = new RegExp('^' + k + '=(.*)$', 'm').exec(fs.readFileSync('/etc/musleh.env', 'utf8')); return m ? m[1].trim() : ''} catch {return ''}};
const DB = process.env.DB_FILE || envFile('DB_FILE') || 'data.db';
const FILES = process.env.FILES_DIR || envFile('FILES_DIR') || path.join(path.dirname(path.resolve(DB)), 'files');
const QDIR = path.join(path.dirname(FILES), 'tiktok-queue');

const buf = fs.readFileSync(video);
if (buf.length < 12 || buf.toString('latin1', 4, 8) !== 'ftyp') die('الملف ليس مقطع MP4');
if (buf.length > 60 * 1048576) die('المقطع أكبر من 60MB');
const title = fs.readFileSync(titleFile, 'utf8').trim().slice(0, 2200);

const db = new DatabaseSync(DB);
db.exec('PRAGMA busy_timeout=5000');
if (!db.prepare("SELECT 1 x FROM sqlite_master WHERE type='table' AND name='tiktok_queue'").get()) die('جدول tiktok_queue غير موجود، شغّل الإصدار الجديد من الموقع أولًا');

// إعادة تشغيل المهمة لا تكرر المقطع: نفس الوصف ونفس الحجم في الجدول يعني أنه أُضيف مسبقًا
const dup = db.prepare("SELECT id,post_at FROM tiktok_queue WHERE title=? AND size=? AND status IN ('scheduled','posting','posted','missed','failed')").get(title, buf.length);
const ksa = ms => new Date(ms + 3 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
if (dup) {console.log(JSON.stringify({id: dup.id, post_at: dup.post_at, ksa: ksa(dup.post_at), duplicate: true})); process.exit(0)}

const taken = db.prepare("SELECT post_at FROM tiktok_queue WHERE status IN ('scheduled','posting','posted')").all().map(r => r.post_at);
const at = when === 'auto' ? nextSlots(1, taken)[0] : parseKsa(when);
if (!at) die('موعد النشر غير صالح');
if (at < Date.now() + 60e3) die('الموعد في الماضي');

fs.mkdirSync(QDIR, {recursive: true, mode: 0o700});
const id = Number(db.prepare("INSERT INTO tiktok_queue(title,post_at,size,source) VALUES(?,?,?,'cli')").run(title, at, buf.length).lastInsertRowid);
try {fs.writeFileSync(path.join(QDIR, 'q' + id + '.mp4'), buf, {mode: 0o600})}
catch (e) {db.prepare('DELETE FROM tiktok_queue WHERE id=?').run(id); die('تعذّر حفظ المقطع: ' + e.message)}
db.prepare('INSERT INTO audit_log(admin_id,action,detail) VALUES(NULL,?,?)').run('tiktok_queue_add_cli', id + ':' + at);
db.close();
console.log(JSON.stringify({id, post_at: at, ksa: ksa(at), duplicate: false}));
