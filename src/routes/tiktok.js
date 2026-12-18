// نشر مقاطع مُصلح على حساب تيك توك الرسمي. للمشرف (admin) فقط.
// يُفعَّل عند ضبط TIKTOK_CLIENT_KEY وTIKTOK_CLIENT_SECRET وAPP_URL في الاستضافة. لا يحتوي الكود على أي سر.
// رابط الرجوع المسجّل في تيك توك: APP_URL + /api/tiktok/callback
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {route, get, all, run, err, adm, audit, hitOr429, notify, FILES_DIR} from '../core.js';
import {nextSlots, parseKsa} from '../tiktok-slots.js';

const API = 'https://open.tiktokapis.com/v2';
const SCOPES = 'user.info.basic,video.upload,video.publish';
const MAX_VIDEO = 60 * 1048576; // أقل من 64MB حتى يُرفع المقطع دفعة واحدة
const MAX_CHUNK = 3 * 1048576;  // حجم كل جزء يرسله المتصفح إلى خادمنا
const TMP = path.join(path.dirname(FILES_DIR), 'tiktok-tmp');

const cfg = () => ({key: process.env.TIKTOK_CLIENT_KEY || '', secret: process.env.TIKTOK_CLIENT_SECRET || '', base: (process.env.APP_URL || '').replace(/\/$/, '')});
const ready = () => {const c = cfg(); return !!(c.key && c.secret && c.base)};
const redirectUri = () => cfg().base + '/api/tiktok/callback';
const setting = k => {const r = get('SELECT value FROM settings WHERE key=?', k); if (!r) return null; try {return JSON.parse(r.value)} catch {return null}};
const save = (k, v) => run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', k, JSON.stringify(v));
const drop = k => run('DELETE FROM settings WHERE key=?', k);

// أسباب الرفض الشائعة من تيك توك بالعربي، حتى يعرف المشرف ماذا يفعل
const TT_ERRORS = {
  unaudited_client_can_only_post_to_private_accounts: 'قبل اعتماد التطبيق من تيك توك، لا يُسمح بالنشر إلا على حساب خاص: في تطبيق تيك توك افتح الإعدادات ← الخصوصية ← فعّل «حساب خاص»، واختر «أنا فقط» في من يشاهد المقطع',
  spam_risk_too_many_posts: 'تجاوزت عدد المنشورات المسموح اليوم، حاول غدًا',
  spam_risk_user_banned_from_posting: 'تيك توك أوقف النشر مؤقتًا من هذا الحساب',
  privacy_level_option_mismatch: 'خيار المشاهدة غير متاح لهذا الحساب، اختر خيارًا آخر',
  access_token_invalid: 'انتهى الربط مع تيك توك، اضغط «قطع الاتصال» ثم اربط الحساب من جديد',
  scope_not_authorized: 'الحساب لم يمنح صلاحية النشر، اربطه من جديد ووافق على كل الصلاحيات',
  rate_limit_exceeded: 'طلبات كثيرة إلى تيك توك، انتظر دقيقة ثم حاول',
  url_ownership_unverified: 'الدومين غير موثّق في إعدادات تطبيق تيك توك',
};

// طلب إلى تيك توك مع مهلة. أي رد خطأ يتحول إلى رسالة عربية واضحة دون كشف الرمز.
// نرجع 4xx لا 5xx: Cloudflare يستبدل ردود 502 بصفحته، فتضيع رسالة الخطأ عن المشرف
async function tt(url, opt = {}, ms = 20000) {
  let r;
  try {r = await fetch(url, {...opt, signal: AbortSignal.timeout(ms)})}
  catch {throw err(424, 'تعذّر الاتصال بتيك توك، حاول بعد قليل')}
  const j = await r.json().catch(() => ({}));
  const code = j?.error?.code ?? j?.error;
  if (!r.ok || (code && code !== 'ok')) {
    const msg = j?.error?.message || j?.error_description || ('HTTP ' + r.status);
    console.error('tiktok:', url.replace(/\?.*/, ''), code, msg);
    throw err(422, TT_ERRORS[code] || 'رفض تيك توك الطلب (' + String(code || r.status).slice(0, 60) + '): ' + String(msg).slice(0, 160));
  }
  return j;
}

const form = o => new URLSearchParams(o).toString();
const keepToken = (j, prev = {}) => save('tiktok:token', {
  access_token: j.access_token, refresh_token: j.refresh_token || prev.refresh_token, open_id: j.open_id || prev.open_id, scope: j.scope || prev.scope,
  expires_at: Date.now() + (+j.expires_in || 0) * 1000, refresh_expires_at: Date.now() + (+j.refresh_expires_in || 0) * 1000,
});

// رمز وصول صالح: يُجدَّد تلقائيًا قبل انتهائه بخمس دقائق
async function accessToken() {
  const t = setting('tiktok:token');
  if (!t) throw err(409, 'اربط حساب تيك توك أولًا');
  if (Date.now() < t.expires_at - 300e3) return t.access_token;
  if (!t.refresh_token || Date.now() > t.refresh_expires_at) {drop('tiktok:token'); throw err(409, 'انتهت صلاحية الربط، اربط حساب تيك توك من جديد')}
  const c = cfg();
  const j = await tt(API + '/oauth/token/', {method: 'POST', headers: {'content-type': 'application/x-www-form-urlencoded'}, body: form({client_key: c.key, client_secret: c.secret, grant_type: 'refresh_token', refresh_token: t.refresh_token})});
  keepToken(j, t);
  return j.access_token;
}

const bearer = async () => ({authorization: 'Bearer ' + await accessToken(), 'content-type': 'application/json; charset=UTF-8'});

// صورة الحساب تُجلب من الخادم وتُرسل data URL، لأن سياسة أمان الموقع تمنع الصور الخارجية
async function avatarData(url) {
  try {
    if (!/^https:\/\//.test(url || '')) return null;
    const r = await fetch(url, {signal: AbortSignal.timeout(8000)});
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !/^image\/(jpeg|png|webp)/.test(type)) return null;
    const b = Buffer.from(await r.arrayBuffer());
    return b.length < 300e3 ? `data:${type.split(';')[0]};base64,${b.toString('base64')}` : null;
  } catch {return null}
}

route('GET', '/admin/tiktok/status', async c => {
  adm(c);
  const out = {configured: ready(), connected: false, redirect_uri: ready() ? redirectUri() : null};
  const e = setting('tiktok:last_error'); if (e) {out.error = e.msg; drop('tiktok:last_error')}
  if (!out.configured || !setting('tiktok:token')) return out;
  const j = await tt(API + '/user/info/?fields=open_id,avatar_url,display_name', {headers: await bearer()});
  const u = j.data?.user || {};
  return {...out, connected: true, user: {display_name: u.display_name || '', avatar: await avatarData(u.avatar_url)}};
});

route('POST', '/admin/tiktok/connect', c => {
  const u = adm(c);
  if (!ready()) throw err(409, 'أضف TIKTOK_CLIENT_KEY وTIKTOK_CLIENT_SECRET وAPP_URL في إعدادات الاستضافة أولًا');
  hitOr429('ttc|' + u.id, 30);
  const state = crypto.randomBytes(24).toString('hex');
  save('tiktok:state', {state, uid: u.id, at: Date.now()});
  const q = form({client_key: cfg().key, scope: SCOPES, response_type: 'code', redirect_uri: redirectUri(), state});
  return {url: 'https://www.tiktok.com/v2/auth/authorize/?' + q};
});

// تيك توك يعيد المشرف إلى هنا بعد الموافقة. نتحقق من state ومن أنه نفس المشرف، ثم نستبدل الرمز
route('GET', '/tiktok/callback', async c => {
  const back = {redirect: '/#/manage/tiktok'};
  const fail = msg => {save('tiktok:last_error', {msg}); return back};
  const u = c.u;
  const s = setting('tiktok:state'); drop('tiktok:state');
  if (!u || u.role !== 'admin') return {redirect: '/#/admin-login'};
  if (!s || !c.q.state || c.q.state.length !== s.state.length || !crypto.timingSafeEqual(Buffer.from(c.q.state), Buffer.from(s.state)) || s.uid !== u.id || Date.now() - s.at > 600e3) return fail('انتهت محاولة الربط أو لم تكتمل، حاول مرة أخرى');
  if (c.q.error || !c.q.code) return fail(c.q.error === 'access_denied' ? 'ألغيت الموافقة في تيك توك' : 'لم يكتمل الربط مع تيك توك');
  try {
    const k = cfg();
    const j = await tt(API + '/oauth/token/', {method: 'POST', headers: {'content-type': 'application/x-www-form-urlencoded'}, body: form({client_key: k.key, client_secret: k.secret, code: c.q.code, grant_type: 'authorization_code', redirect_uri: redirectUri()})});
    keepToken(j);
    audit(u.id, 'tiktok_connect', 'open_id:' + String(j.open_id || '').slice(0, 64));
  } catch (e) {return fail(e.message)}
  return back;
});

route('POST', '/admin/tiktok/disconnect', async c => {
  const u = adm(c);
  const t = setting('tiktok:token');
  if (t) {
    const k = cfg();
    try {await tt(API + '/oauth/revoke/', {method: 'POST', headers: {'content-type': 'application/x-www-form-urlencoded'}, body: form({client_key: k.key, client_secret: k.secret, token: t.access_token})})} catch {}
    drop('tiktok:token');
    audit(u.id, 'tiktok_disconnect', '');
  }
  return {ok: 1};
});

// معلومات صاحب الحساب قبل كل نشر: الاسم، وخيارات الخصوصية المتاحة، وهل التعليق والدويت والستيتش مقفلة
route('GET', '/admin/tiktok/creator', async c => {
  adm(c);
  const j = await tt(API + '/post/publish/creator_info/query/', {method: 'POST', headers: await bearer(), body: '{}'});
  const d = j.data || {};
  return {nickname: d.creator_nickname || '', username: d.creator_username || '', avatar: await avatarData(d.creator_avatar_url), privacy_level_options: d.privacy_level_options || [], comment_disabled: !!d.comment_disabled, duet_disabled: !!d.duet_disabled, stitch_disabled: !!d.stitch_disabled, max_video_post_duration_sec: d.max_video_post_duration_sec || 0};
});

// المتصفح يرسل المقطع أجزاء صغيرة (base64)، والخادم يجمعها في ملف مؤقت
const tmpFile = id => path.join(TMP, id + '.mp4');
// مسار مقطع مؤقت رُفع أجزاءً، يستخدمه جدول يوتيوب أيضًا
export const tmpVideoPath = id => /^[a-f0-9]{32}$/.test(id) && fs.existsSync(tmpFile(id)) ? tmpFile(id) : null;
const sweepTmp = () => {try {for (const f of fs.readdirSync(TMP)) {const p = path.join(TMP, f); if (Date.now() - fs.statSync(p).mtimeMs > 3600e3) fs.unlinkSync(p)}} catch {}};

route('POST', '/admin/tiktok/chunk', c => {
  adm(c);
  const seq = +c.b.seq;
  const data = Buffer.from(String(c.b.data || ''), 'base64');
  if (!Number.isInteger(seq) || seq < 0 || !data.length || data.length > MAX_CHUNK) throw err(400, 'جزء غير صالح');
  let id = String(c.b.id || '');
  if (seq === 0) {
    if (data.length < 12 || data.toString('latin1', 4, 8) !== 'ftyp') throw err(400, 'الملف ليس مقطع MP4');
    fs.mkdirSync(TMP, {recursive: true, mode: 0o700}); sweepTmp();
    id = crypto.randomBytes(16).toString('hex');
    fs.writeFileSync(tmpFile(id), data, {mode: 0o600});
  } else {
    if (!/^[a-f0-9]{32}$/.test(id) || !fs.existsSync(tmpFile(id))) throw err(400, 'انتهت جلسة الرفع، ابدأ من جديد');
    const size = fs.statSync(tmpFile(id)).size;
    if (size !== seq * MAX_CHUNK) throw err(400, 'ترتيب الأجزاء غير صحيح، ابدأ من جديد');
    if (size + data.length > MAX_VIDEO) {fs.unlinkSync(tmpFile(id)); throw err(413, 'المقطع أكبر من 60MB')}
    fs.appendFileSync(tmpFile(id), data);
  }
  return {id, size: fs.statSync(tmpFile(id)).size};
});

const PRIVACY = ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'FOLLOWER_OF_CREATOR', 'SELF_ONLY'];

// يرفع المقطع إلى تيك توك دفعة واحدة. post_info=null يرسله إلى مسودات تيك توك بدل النشر المباشر
async function publishVideo(video, post_info) {
  const size = video.length;
  const source_info = {source: 'FILE_UPLOAD', video_size: size, chunk_size: size, total_chunk_count: 1};
  const body = post_info ? {post_info, source_info} : {source_info};
  const init = await tt(API + (post_info ? '/post/publish/video/init/' : '/post/publish/inbox/video/init/'), {method: 'POST', headers: await bearer(), body: JSON.stringify(body)});
  const {publish_id, upload_url} = init.data || {};
  if (!publish_id || !/^https:\/\//.test(upload_url || '')) throw err(422, 'لم يرسل تيك توك رابط الرفع');
  let up;
  try {up = await fetch(upload_url, {method: 'PUT', headers: {'content-type': 'video/mp4', 'content-length': String(size), 'content-range': `bytes 0-${size - 1}/${size}`}, body: video, signal: AbortSignal.timeout(300e3)})}
  catch {throw err(424, 'انقطع رفع المقطع إلى تيك توك، حاول مرة أخرى')}
  if (!up.ok) {console.error('tiktok: upload', up.status); throw err(422, 'رفض تيك توك ملف المقطع (' + up.status + ')')}
  return publish_id;
}

// mode=direct ينشر مباشرة (video.publish)، وmode=draft يرسل إلى صندوق مسودات تيك توك (video.upload)
route('POST', '/admin/tiktok/post', async c => {
  const u = adm(c);
  hitOr429('ttp|' + u.id, 20);
  const b = c.b, id = String(b.id || ''), direct = b.mode === 'direct';
  if (!/^[a-f0-9]{32}$/.test(id) || !fs.existsSync(tmpFile(id))) throw err(400, 'ارفع المقطع أولًا');
  if (direct) {
    if (!PRIVACY.includes(b.privacy_level)) throw err(400, 'اختر من يمكنه مشاهدة المقطع');
    if (b.brand_content_toggle === true && b.privacy_level === 'SELF_ONLY') throw err(400, 'المحتوى المدعوم لا يمكن أن يكون خاصًا');
  }
  const publish_id = await publishVideo(fs.readFileSync(tmpFile(id)), direct ? {title: String(b.title ?? '').slice(0, 2200), privacy_level: b.privacy_level, disable_comment: b.disable_comment !== false, disable_duet: b.disable_duet !== false, disable_stitch: b.disable_stitch !== false, brand_content_toggle: b.brand_content_toggle === true, brand_organic_toggle: b.brand_organic_toggle === true} : null);
  try {fs.unlinkSync(tmpFile(id))} catch {}
  audit(u.id, direct ? 'tiktok_post' : 'tiktok_draft', 'publish_id:' + String(publish_id).slice(0, 80));
  return {publish_id};
});

route('POST', '/admin/tiktok/progress', async c => {
  adm(c);
  const publish_id = String(c.b.publish_id || '').slice(0, 120);
  if (!publish_id) throw err(400, 'رقم النشر مطلوب');
  const j = await tt(API + '/post/publish/status/fetch/', {method: 'POST', headers: await bearer(), body: JSON.stringify({publish_id})});
  const d = j.data || {};
  return {status: d.status || 'UNKNOWN', fail_reason: d.fail_reason || '', post_ids: d.publicaly_available_post_id || []};
});


// ================= جدول النشر =================
// المشرف (أو أداة tools/tiktok-queue-add.mjs على الخادم) يضيف المقاطع بمواعيدها، والخادم ينشرها وحده في وقتها.
// النشر التلقائي متوقف حتى يفعّله المشرف من لوحة الإدارة بعد ربط الحساب.
const QDIR = path.join(path.dirname(FILES_DIR), 'tiktok-queue');
const qFile = id => path.join(QDIR, 'q' + id + '.mp4');
const LATE_MS = 2 * 3600e3; // مقطع فات موعده بأكثر من ساعتين لا يُنشر تلقائيًا، حتى لا تُنشر مقاطع متراكمة دفعة واحدة
const QSET0 = {enabled: false, privacy_level: 'PUBLIC_TO_EVERYONE', allow_comment: true, allow_duet: false, allow_stitch: false, brand_organic: true};
const qset = () => ({...QSET0, ...(setting('tiktok:queue') || {})});
const takenSlots = () => all("SELECT post_at FROM tiktok_queue WHERE status IN ('scheduled','posting','posted')").map(r => r.post_at);
const STATUS_AR = {scheduled: 'مجدول', posting: 'جارٍ النشر', posted: 'نُشر', failed: 'فشل', missed: 'فات موعده', cancelled: 'ملغى'};

route('GET', '/admin/tiktok/queue', c => {
  adm(c);
  const items = all("SELECT id,title,post_at,status,size,source,tt_status,error,posted_at FROM tiktok_queue WHERE status<>'cancelled' OR created_at>datetime('now','-7 days') ORDER BY post_at,id LIMIT 300");
  return {settings: qset(), configured: ready(), connected: !!setting('tiktok:token'), slots: nextSlots(6, takenSlots()), now: Date.now(), status_labels: STATUS_AR, items};
});

// إضافة مقطع رُفع أجزاءً عبر /admin/tiktok/chunk. post_at: نص بتوقيت السعودية "YYYY-MM-DDTHH:MM"، أو "auto" لأقرب موعد فارغ
route('POST', '/admin/tiktok/queue', c => {
  const u = adm(c);
  const b = c.b, id = String(b.id || '');
  if (!/^[a-f0-9]{32}$/.test(id) || !fs.existsSync(tmpFile(id))) throw err(400, 'ارفع المقطع أولًا');
  const title = String(b.title ?? '').trim().slice(0, 2200);
  const at = !b.post_at || b.post_at === 'auto' ? nextSlots(1, takenSlots())[0] : parseKsa(b.post_at);
  if (!at) throw err(400, 'موعد النشر غير صالح');
  if (at < Date.now() + 60e3) throw err(400, 'اختر موعدًا في المستقبل');
  const size = fs.statSync(tmpFile(id)).size;
  fs.mkdirSync(QDIR, {recursive: true, mode: 0o700});
  const qid = Number(run("INSERT INTO tiktok_queue(title,post_at,size,source) VALUES(?,?,?,'admin')", title, at, size).lastInsertRowid);
  try {fs.renameSync(tmpFile(id), qFile(qid))} catch (e) {run('DELETE FROM tiktok_queue WHERE id=?', qid); throw err(500, 'تعذّر حفظ المقطع')}
  audit(u.id, 'tiktok_queue_add', qid + ':' + at);
  return {id: qid, post_at: at};
});

const editable = id => {const r = get('SELECT * FROM tiktok_queue WHERE id=?', id); if (!r) throw err(404, 'المقطع غير موجود'); if (!['scheduled', 'failed', 'missed'].includes(r.status)) throw err(409, 'لا يمكن تعديل مقطع حالته: ' + (STATUS_AR[r.status] || r.status)); return r};

route('POST', '/admin/tiktok/queue/(\\d+)', c => {
  const u = adm(c), r = editable(+c.p[0]);
  const title = c.b.title === undefined ? r.title : String(c.b.title).trim().slice(0, 2200);
  let at = r.post_at;
  if (c.b.post_at !== undefined) {at = c.b.post_at === 'auto' ? nextSlots(1, takenSlots())[0] : parseKsa(c.b.post_at); if (!at) throw err(400, 'موعد النشر غير صالح'); if (at < Date.now() + 60e3) throw err(400, 'اختر موعدًا في المستقبل')}
  if (!fs.existsSync(qFile(r.id))) throw err(409, 'ملف المقطع غير موجود على الخادم، أضفه من جديد');
  run("UPDATE tiktok_queue SET title=?,post_at=?,status='scheduled',error=NULL WHERE id=?", title, at, r.id);
  audit(u.id, 'tiktok_queue_edit', r.id + ':' + at);
  return {ok: 1, post_at: at};
});

route('POST', '/admin/tiktok/queue/(\\d+)/cancel', c => {
  const u = adm(c), r = editable(+c.p[0]);
  run("UPDATE tiktok_queue SET status='cancelled' WHERE id=?", r.id);
  try {fs.unlinkSync(qFile(r.id))} catch {}
  audit(u.id, 'tiktok_queue_cancel', String(r.id));
  return {ok: 1};
});

// يوزّع المقاطع التي فات موعدها أو فشلت على أقرب المواعيد الفارغة، بالترتيب
route('POST', '/admin/tiktok/queue/respread', c => {
  const u = adm(c);
  const rows = all("SELECT id FROM tiktok_queue WHERE status IN ('missed','failed') OR (status='scheduled' AND post_at<?) ORDER BY post_at,id", Date.now() + 60e3);
  const taken = takenSlots().filter(t => t >= Date.now());
  const slots = nextSlots(rows.length, taken);
  rows.forEach((r, i) => run("UPDATE tiktok_queue SET post_at=?,status='scheduled',error=NULL WHERE id=?", slots[i], r.id));
  if (rows.length) audit(u.id, 'tiktok_queue_respread', String(rows.length));
  return {moved: rows.length};
});

route('POST', '/admin/tiktok/queue-settings', c => {
  const u = adm(c), b = c.b, cur = qset();
  const next = {...cur};
  if (b.privacy_level !== undefined) {if (!PRIVACY.includes(b.privacy_level)) throw err(400, 'اختر من يمكنه مشاهدة المقاطع'); next.privacy_level = b.privacy_level}
  for (const k of ['allow_comment', 'allow_duet', 'allow_stitch', 'brand_organic']) if (b[k] !== undefined) next[k] = b[k] === true;
  if (b.enabled !== undefined) {
    next.enabled = b.enabled === true;
    if (next.enabled && !(ready() && setting('tiktok:token'))) throw err(409, 'اربط حساب تيك توك أولًا، ثم فعّل النشر التلقائي');
  }
  save('tiktok:queue', next);
  audit(u.id, 'tiktok_queue_settings', JSON.stringify(next).slice(0, 300));
  return next;
});

// ---- الناشر الخلفي: كل دقيقة ينشر مقطعًا واحدًا حان موعده، ويتابع حالة آخر مقطع نُشر ----
run("UPDATE tiktok_queue SET status='failed',error='انقطع النشر بإعادة تشغيل الخادم. تأكد من حساب تيك توك قبل إعادة الجدولة، حتى لا يتكرر المقطع' WHERE status='posting'");
const ownerId = () => get("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1")?.id;
let qBusy = false;
async function queueTick() {
  if (qBusy) return;
  qBusy = true;
  try {
    const linked = ready() && !!setting('tiktok:token');
    if (!linked) return;
    // متابعة حالة مقطع نُشر خلال آخر يوم ولم تُعرف نتيجته النهائية بعد
    const p = get("SELECT id,publish_id FROM tiktok_queue WHERE status='posted' AND publish_id IS NOT NULL AND (tt_status IS NULL OR tt_status NOT IN ('PUBLISH_COMPLETE','FAILED','SEND_TO_USER_INBOX')) AND posted_at>? ORDER BY id LIMIT 1", Date.now() - 864e5);
    if (p) try {
      const j = await tt(API + '/post/publish/status/fetch/', {method: 'POST', headers: await bearer(), body: JSON.stringify({publish_id: p.publish_id})});
      const st = j.data?.status || null;
      run('UPDATE tiktok_queue SET tt_status=?,error=? WHERE id=?', st, st === 'FAILED' ? 'رفضه تيك توك بعد الرفع: ' + String(j.data?.fail_reason || '').slice(0, 200) : null, p.id);
      if (st === 'FAILED') {const o = ownerId(); if (o) notify(o, 'تيك توك رفض مقطعًا مجدولًا بعد رفعه، راجع جدول المقاطع', '#/manage/tiktok', {mail: true})}
    } catch {}
    const s = qset();
    if (!s.enabled) return;
    const now = Date.now();
    run("UPDATE tiktok_queue SET status='missed',error='فات موعد النشر بأكثر من ساعتين، فلم يُنشر تلقائيًا' WHERE status='scheduled' AND post_at<?", now - LATE_MS);
    const due = get("SELECT * FROM tiktok_queue WHERE status='scheduled' AND post_at<=? ORDER BY post_at,id LIMIT 1", now);
    if (!due) return;
    if (!run("UPDATE tiktok_queue SET status='posting',attempts=attempts+1 WHERE id=? AND status='scheduled'", due.id).changes) return;
    try {
      if (!fs.existsSync(qFile(due.id))) throw err(409, 'ملف المقطع غير موجود على الخادم');
      const cr = (await tt(API + '/post/publish/creator_info/query/', {method: 'POST', headers: await bearer(), body: '{}'})).data || {};
      if (!(cr.privacy_level_options || []).includes(s.privacy_level)) throw err(409, 'خيار المشاهدة المحفوظ في إعدادات الجدول غير متاح لهذا الحساب، غيّره من جدول المقاطع');
      const publish_id = await publishVideo(fs.readFileSync(qFile(due.id)), {title: due.title, privacy_level: s.privacy_level, disable_comment: !s.allow_comment || !!cr.comment_disabled, disable_duet: !s.allow_duet || !!cr.duet_disabled, disable_stitch: !s.allow_stitch || !!cr.stitch_disabled, brand_content_toggle: false, brand_organic_toggle: !!s.brand_organic});
      run("UPDATE tiktok_queue SET status='posted',publish_id=?,posted_at=?,error=NULL WHERE id=?", String(publish_id).slice(0, 120), Date.now(), due.id);
      try {fs.unlinkSync(qFile(due.id))} catch {}
      audit(null, 'tiktok_queue_post', due.id + ':' + String(publish_id).slice(0, 80));
    } catch (e) {
      run("UPDATE tiktok_queue SET status='failed',error=? WHERE id=?", String(e.message || e).slice(0, 300), due.id);
      console.error('tiktok queue:', due.id, e.message);
      const o = ownerId(); if (o) notify(o, 'تعذّر نشر مقطع مجدول على تيك توك: ' + String(e.message || '').slice(0, 120), '#/manage/tiktok', {mail: true});
    }
  } catch (e) {console.error('tiktok queue tick:', e.message)}
  finally {qBusy = false}
}
setTimeout(queueTick, 30e3).unref();
setInterval(queueTick, 60e3).unref();
