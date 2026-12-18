// إضافة مقطع إلى جدول رفع يوتيوب من سطر الأوامر على الخادم (تستخدمه مهمة المقاطع اليومية عبر SSH).
// الاستخدام (بمستخدم الخدمة حتى تبقى الملفات بملكيته):
//   sudo -u musleh node tools/youtube-queue-add.mjs <مقطع.mp4> <الوصف.txt> [auto | "YYYY-MM-DDTHH:MM" بتوقيت السعودية]
// العنوان يؤخذ من أول سطر في الوصف (دون الهاشتاقات)، ويُضاف #Shorts إن لم يوجد.
// يقرأ DB_FILE وFILES_DIR من البيئة، وإن لم تُضبط فمن /etc/musleh.env (هذان المتغيران فقط).
// يطبع سطر JSON: {id, post_at, ksa, title, duplicate}. لا يلمس أي جدول آخر.
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {nextSlots, parseKsa} from '../src/tiktok-slots.js';

const die = m => {console.error('خطأ: ' + m); process.exit(1)};
const [video, textFile, when = 'auto'] = process.argv.slice(2);
if (!video || !textFile) die('الاستخدام: node tools/youtube-queue-add.mjs <مقطع.mp4> <الوصف.txt> [auto|YYYY-MM-DDTHH:MM]');

const envFile = k => {try {const m = new RegExp('^' + k + '=(.*)$', 'm').exec(fs.readFileSync('/etc/musleh.env', 'utf8')); return m ? m[1].trim() : ''} catch {return ''}};
const DB = process.env.DB_FILE || envFile('DB_FILE') || 'data.db';
const FILES = process.env.FILES_DIR || envFile('FILES_DIR') || path.join(path.dirname(path.resolve(DB)), 'files');
const QDIR = path.join(path.dirname(FILES), 'youtube-queue');

const buf = fs.readFileSync(video);
if (buf.length < 12 || buf.toString('latin1', 4, 8) !== 'ftyp') die('الملف ليس مقطع MP4');
if (buf.length > 60 * 1048576) die('المقطع أكبر من 60MB');

// نفس قواعد الموقع (src/routes/youtube.js ytText): لا < ولا >، العنوان حتى 100 حرف، و#Shorts في الوصف
const clean = s => String(s ?? '').replace(/[<>]/g, '').replace(/\r/g, '').trim();
let description = clean(fs.readFileSync(textFile, 'utf8')).slice(0, 4800);
const title = ((description.split('\n').map(x => x.replace(/#\S+/g, '').trim()).find(Boolean) || 'مُصلح').replace(/\s+/g, ' ')).slice(0, 100);
if (!/#shorts/i.test(title + ' ' + description)) description = (description ? description + '\n\n' : '') + '#Shorts';

const db = new DatabaseSync(DB);
db.exec('PRAGMA busy_timeout=5000');
if (!db.prepare("SELECT 1 x FROM sqlite_master WHERE type='table' AND name='youtube_queue'").get()) die('جدول youtube_queue غير موجود، شغّل الإصدار الجديد من الموقع أولًا');

// إعادة تشغيل المهمة لا تكرر المقطع: نفس الوصف ونفس الحجم يعني أنه أُضيف مسبقًا
const ksa = ms => new Date(ms + 3 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
const dup = db.prepare("SELECT id,post_at FROM youtube_queue WHERE description=? AND size=? AND status IN ('scheduled','posting','posted','missed','failed')").get(description, buf.length);
if (dup) {console.log(JSON.stringify({id: dup.id, post_at: dup.post_at, ksa: ksa(dup.post_at), title, duplicate: true})); process.exit(0)}

const taken = db.prepare("SELECT post_at FROM youtube_queue WHERE status IN ('scheduled','posting','posted')").all().map(r => r.post_at);
const at = when === 'auto' ? nextSlots(1, taken)[0] : parseKsa(when);
if (!at) die('موعد النشر غير صالح');
if (at < Date.now() + 60e3) die('الموعد في الماضي');

fs.mkdirSync(QDIR, {recursive: true, mode: 0o700});
const id = Number(db.prepare("INSERT INTO youtube_queue(title,description,post_at,size,source) VALUES(?,?,?,?,'cli')").run(title, description, at, buf.length).lastInsertRowid);
try {fs.writeFileSync(path.join(QDIR, 'y' + id + '.mp4'), buf, {mode: 0o600})}
catch (e) {db.prepare('DELETE FROM youtube_queue WHERE id=?').run(id); die('تعذّر حفظ المقطع: ' + e.message)}
db.prepare('INSERT INTO audit_log(admin_id,action,detail) VALUES(NULL,?,?)').run('youtube_queue_add_cli', id + ':' + at);
db.close();
console.log(JSON.stringify({id, post_at: at, ksa: ksa(at), title, duplicate: false}));
