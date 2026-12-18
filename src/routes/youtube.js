// نشر مقاطع مُصلح القصيرة (Shorts) على قناة يوتيوب الرسمية وجدولتها. للمشرف (admin) فقط.
// يُفعَّل عند ضبط YOUTUBE_CLIENT_ID وYOUTUBE_CLIENT_SECRET وAPP_URL في الاستضافة. لا يحتوي الكود على أي سر.
// رابط الرجوع المسجّل في Google Cloud: APP_URL + /api/youtube/callback
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {route, get, all, run, err, adm, audit, hitOr429, notify, FILES_DIR} from '../core.js';
import {nextSlots, parseKsa} from '../tiktok-slots.js';
import {tmpVideoPath} from './tiktok.js';

const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/youtube/v3';
const UPLOAD = 'https://www.googleapis.com/upload/youtube/v3/videos';
const SCOPE_UP = 'https://www.googleapis.com/auth/youtube.upload';
const SCOPES = SCOPE_UP + ' https://www.googleapis.com/auth/youtube.readonly';
const MAX_VIDEO = 60 * 1048576;

const cfg = () => ({id: process.env.YOUTUBE_CLIENT_ID || '', secret: process.env.YOUTUBE_CLIENT_SECRET || '', base: (process.env.APP_URL || '').replace(/\/$/, '')});
const ready = () => {const c = cfg(); return !!(c.id && c.secret && c.base)};
const redirectUri = () => cfg().base + '/api/youtube/callback';
const setting = k => {const r = get('SELECT value FROM settings WHERE key=?', k); if (!r) return null; try {return JSON.parse(r.value)} catch {return null}};
const save = (k, v) => run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', k, JSON.stringify(v));
const drop = k => run('DELETE FROM settings WHERE key=?', k);
const form = o => new URLSearchParams(o).toString();

// أسباب الرفض الشائعة من قوقل ويوتيوب بالعربي
const YT_ERRORS = {
  quotaExceeded: 'انتهت حصة يوتيوب المجانية لهذا اليوم، أعد جدولة المقطع ليوم آخر',
  uploadLimitExceeded: 'وصلت القناة إلى حد الرفع اليومي في يوتيوب، أعد جدولة المقطع ليوم آخر',
  invalid_grant: 'انتهى الربط مع يوتيوب، اربط القناة من جديد',
  authError: 'انتهى الربط مع يوتيوب، اربط القناة من جديد',
  insufficientPermissions: 'القناة لم تمنح صلاحية رفع المقاطع، اربطها من جديد ووافق على كل الصلاحيات',
  youtubeSignupRequired: 'حساب قوقل هذا ليس له قناة يوتيوب، أنشئ القناة أولًا ثم اربطها',
  accessNotConfigured: 'واجهة YouTube Data API v3 غير مفعّلة في مشروع Google Cloud',
  rateLimitExceeded: 'طلبات كثيرة إلى يوتيوب، انتظر دقيقة ثم حاول',
  invalidTitle: 'عنوان المقطع غير مقبول في يوتيوب',
  invalidDescription: 'وصف المقطع غير مقبول في يوتيوب',
  invalid_client: 'مفاتيح يوتيوب في إعدادات الخادم غير صحيحة',
};

// أي رد خطأ يتحول إلى رسالة عربية واضحة دون كشف الرمز. 4xx لا 5xx حتى لا يستبدلها Cloudflare
const fail = (r, j, url) => {
  const e = j && j.error;
  const reason = (e && e.errors && e.errors[0] && e.errors[0].reason) || (typeof e === 'string' ? e : '') || (e && e.status) || '';
  const msg = (e && e.message) || (j && j.error_description) || ('HTTP ' + r.status);
  console.error('youtube:', String(url).replace(/\?.*/, ''), reason, msg);
  if (reason === 'invalid_grant') drop('youtube:token');
  const known = YT_ERRORS[reason] || (r.status === 401 ? YT_ERRORS.authError : '');
  return err(r.status === 401 || reason === 'invalid_grant' ? 409 : 422, known || 'رفض يوتيوب الطلب (' + String(reason || r.status).slice(0, 60) + '): ' + String(msg).slice(0, 160));
};

async function yt(url, opt = {}, ms = 20000) {
  let r;
  try {r = await fetch(url, {...opt, signal: AbortSignal.timeout(ms)})}
  catch {throw err(424, 'تعذّر الاتصال بيوتيوب، حاول بعد قليل')}
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw fail(r, j, url);
  return j;
}

const keepToken = (j, prev = {}) => save('youtube:token', {access_token: j.access_token, refresh_token: j.refresh_token || prev.refresh_token, scope: j.scope || prev.scope, expires_at: Date.now() + (+j.expires_in || 0) * 1000});

// رمز وصول صالح: يُجدَّد تلقائيًا قبل انتهائه بخمس دقائق
async function accessToken() {
  const t = setting('youtube:token');
  if (!t) throw err(409, 'اربط قناة يوتيوب أولًا');
  if (Date.now() < t.expires_at - 300e3) return t.access_token;
  if (!t.refresh_token) {drop('youtube:token'); throw err(409, 'انتهى الربط مع يوتيوب، اربط القناة من جديد')}
  const c = cfg();
  const j = await yt(TOKEN, {method: 'POST', headers: {'content-type': 'application/x-www-form-urlencoded'}, body: form({client_id: c.id, client_secret: c.secret, grant_type: 'refresh_token', refresh_token: t.refresh_token})});
  keepToken(j, t);
  return j.access_token;
}
const bearer = async () => ({authorization: 'Bearer ' + await accessToken()});

// صورة القناة تُجلب من الخادم وتُرسل data URL، لأن سياسة أمان الموقع تمنع الصور الخارجية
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

route('GET', '/admin/youtube/status', async c => {
  adm(c);
  const out = {configured: ready(), connected: false, redirect_uri: cfg().base ? redirectUri() : null};
  const e = setting('youtube:last_error'); if (e) {out.error = e.msg; drop('youtube:last_error')}
  if (!out.configured || !setting('youtube:token')) return out;
  const j = await yt(API + '/channels?part=snippet,statistics&mine=true', {headers: await bearer()});
  const ch = (j.items || [])[0];
  if (!ch) return {...out, connected: true, channel: null, error: YT_ERRORS.youtubeSignupRequired};
  const s = ch.snippet || {}, th = s.thumbnails || {};
  return {...out, connected: true, channel: {title: s.title || '', handle: s.customUrl || '', subscribers: ch.statistics?.hiddenSubscriberCount ? null : +(ch.statistics?.subscriberCount || 0), avatar: await avatarData((th.default || th.medium || {}).url)}};
});

route('POST', '/admin/youtube/connect', c => {
  const u = adm(c);
  if (!ready()) throw err(409, 'أضف YOUTUBE_CLIENT_ID وYOUTUBE_CLIENT_SECRET وAPP_URL في إعدادات الاستضافة أولًا');
  hitOr429('ytc|' + u.id, 30);
  const state = crypto.randomBytes(24).toString('hex');
  save('youtube:state', {state, uid: u.id, at: Date.now()});
  // offline + consent: حتى يرسل قوقل رمز التجديد فيبقى الربط قائمًا دون تسجيل دخول متكرر
  return {url: AUTH + '?' + form({client_id: cfg().id, redirect_uri: redirectUri(), response_type: 'code', scope: SCOPES, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state})};
});

// قوقل يعيد المشرف إلى هنا بعد الموافقة. نتحقق من state ومن أنه نفس المشرف، ثم نستبدل الرمز
route('GET', '/youtube/callback', async c => {
  const back = {redirect: '/#/manage/youtube'};
  const bad = msg => {save('youtube:last_error', {msg}); return back};
  const u = c.u;
  const s = setting('youtube:state'); drop('youtube:state');
  if (!u || u.role !== 'admin') return {redirect: '/#/admin-login'};
  if (!s || !c.q.state || c.q.state.length !== s.state.length || !crypto.timingSafeEqual(Buffer.from(c.q.state), Buffer.from(s.state)) || s.uid !== u.id || Date.now() - s.at > 600e3) return bad('انتهت محاولة الربط أو لم تكتمل، حاول مرة أخرى');
  if (c.q.error || !c.q.code) return bad(c.q.error === 'access_denied' ? 'ألغيت الموافقة في قوقل' : 'لم يكتمل الربط مع يوتيوب');
  try {
    const k = cfg();
    const j = await yt(TOKEN, {method: 'POST', headers: {'content-type': 'application/x-www-form-urlencoded'}, body: form({client_id: k.id, client_secret: k.secret, code: c.q.code, grant_type: 'authorization_code', redirect_uri: redirectUri()})});
    if (!String(j.scope || '').split(' ').includes(SCOPE_UP)) return bad('لم تمنح صلاحية رفع المقاطع، اربط من جديد وفعّل كل الصلاحيات');
    if (!j.refresh_token) return bad('لم يرسل قوقل رمز التجديد، اربط القناة من جديد');
    keepToken(j);
    audit(u.id, 'youtube_connect', '');
  } catch (e) {return bad(e.message)}
  return back;
});

route('POST', '/admin/youtube/disconnect', async c => {
  const u = adm(c);
  const t = setting('youtube:token');
  if (t) {
    try {await fetch('https://oauth2.googleapis.com/revoke', {method: 'POST', headers: {'content-type': 'application/x-www-form-urlencoded'}, body: form({token: t.refresh_token || t.access_token}), signal: AbortSignal.timeout(10000)})} catch {}
    drop('youtube:token');
    audit(u.id, 'youtube_disconnect', '');
  }
  return {ok: 1};
});

// ---- العنوان والوصف ----
// يوتيوب يرفض < و> في العنوان والوصف، والعنوان حتى 100 حرف. #Shorts يضمن ظهور المقطع في قسم Shorts
const clean = s => String(s ?? '').replace(/[<>]/g, '').replace(/\r/g, '').trim();
export function ytText(title, description) {
  let d = clean(description).slice(0, 4800);
  let t = clean(title).replace(/\s+/g, ' ');
  if (!t) t = (d.split('\n').map(x => x.replace(/#\S+/g, '').trim()).find(Boolean) || 'مُصلح').replace(/\s+/g, ' ');
  if (!/#shorts/i.test(t + ' ' + d)) d = (d ? d + '\n\n' : '') + '#Shorts';
  return {title: t.slice(0, 100), description: d};
}

// يرفع المقطع إلى يوتيوب برفع قابل للاستئناف: طلب أول بالبيانات، ثم الملف دفعة واحدة
async function uploadVideo(video, meta) {
  const url = UPLOAD + '?uploadType=resumable&part=snippet,status&notifySubscribers=' + (meta.notify ? 'true' : 'false');
  const body = {snippet: {title: meta.title, description: meta.description, categoryId: meta.category_id || '26', defaultLanguage: 'ar', defaultAudioLanguage: 'ar'}, status: {privacyStatus: meta.privacy, selfDeclaredMadeForKids: !!meta.made_for_kids, embeddable: true}};
  let r;
  try {r = await fetch(url, {method: 'POST', headers: {...await bearer(), 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-type': 'video/mp4', 'x-upload-content-length': String(video.length)}, body: JSON.stringify(body), signal: AbortSignal.timeout(20000)})}
  catch {throw err(424, 'تعذّر الاتصال بيوتيوب، حاول بعد قليل')}
  if (!r.ok) throw fail(r, await r.json().catch(() => ({})), url);
  const loc = r.headers.get('location') || '';
  if (!/^https:\/\/www\.googleapis\.com\//.test(loc)) throw err(422, 'لم يرسل يوتيوب رابط الرفع');
  let up;
  try {up = await fetch(loc, {method: 'PUT', headers: {'content-type': 'video/mp4', 'content-length': String(video.length)}, body: video, signal: AbortSignal.timeout(600e3)})}
  catch {throw err(424, 'انقطع رفع المقطع إلى يوتيوب، حاول مرة أخرى')}
  const j = await up.json().catch(() => ({}));
  if (!up.ok || !j.id) throw fail(up, j, loc);
  return {id: String(j.id).slice(0, 40), privacy: j.status?.privacyStatus || meta.privacy, upload: j.status?.uploadStatus || ''};
}

// ================= جدول النشر =================
// المشرف (أو أداة tools/youtube-queue-add.mjs على الخادم) يضيف المقاطع بمواعيدها، والخادم يرفعها وحده في وقتها.
// النشر التلقائي متوقف حتى يفعّله المشرف من لوحة الإدارة بعد ربط القناة.
const QDIR = path.join(path.dirname(FILES_DIR), 'youtube-queue');
const qFile = id => path.join(QDIR, 'y' + id + '.mp4');
const LATE_MS = 2 * 3600e3;
const PRIVACY = ['public', 'unlisted', 'private'];
const QSET0 = {enabled: false, privacy: 'public', made_for_kids: false, notify: true, category_id: '26'};
const qset = () => ({...QSET0, ...(setting('youtube:queue') || {})});
const takenSlots = () => all("SELECT post_at FROM youtube_queue WHERE status IN ('scheduled','posting','posted')").map(r => r.post_at);
const STATUS_AR = {scheduled: 'مجدول', posting: 'جارٍ الرفع', posted: 'نُشر', failed: 'فشل', missed: 'فات موعده', cancelled: 'ملغى'};
const whenOf = v => {const at = !v || v === 'auto' ? nextSlots(1, takenSlots())[0] : parseKsa(v); if (!at) throw err(400, 'موعد النشر غير صالح'); if (at < Date.now() + 60e3) throw err(400, 'اختر موعدًا في المستقبل'); return at};

route('GET', '/admin/youtube/queue', c => {
  adm(c);
  const items = all("SELECT id,title,description,post_at,status,size,source,video_id,yt_status,privacy,error,posted_at FROM youtube_queue WHERE status<>'cancelled' OR created_at>datetime('now','-7 days') ORDER BY post_at,id LIMIT 300");
  return {settings: qset(), configured: ready(), connected: !!setting('youtube:token'), slots: nextSlots(6, takenSlots()), now: Date.now(), status_labels: STATUS_AR, items};
});

// إضافة مقطع رُفع أجزاءً عبر /admin/tiktok/chunk. keep=true ينسخ الملف ولا ينقله، حتى يُضاف المقطع نفسه إلى جدول تيك توك بعده
route('POST', '/admin/youtube/queue', c => {
  const u = adm(c);
  const b = c.b, src = tmpVideoPath(String(b.id || ''));
  if (!src) throw err(400, 'ارفع المقطع أولًا');
  const size = fs.statSync(src).size;
  if (size > MAX_VIDEO) throw err(413, 'المقطع أكبر من 60MB');
  const {title, description} = ytText(b.title, b.description);
  const at = whenOf(b.post_at);
  fs.mkdirSync(QDIR, {recursive: true, mode: 0o700});
  const qid = Number(run("INSERT INTO youtube_queue(title,description,post_at,size,source) VALUES(?,?,?,?,'admin')", title, description, at, size).lastInsertRowid);
  try {if (b.keep === true) fs.copyFileSync(src, qFile(qid)); else fs.renameSync(src, qFile(qid))}
  catch {run('DELETE FROM youtube_queue WHERE id=?', qid); throw err(500, 'تعذّر حفظ المقطع')}
  audit(u.id, 'youtube_queue_add', qid + ':' + at);
  return {id: qid, post_at: at, title};
});

const editable = id => {const r = get('SELECT * FROM youtube_queue WHERE id=?', id); if (!r) throw err(404, 'المقطع غير موجود'); if (!['scheduled', 'failed', 'missed'].includes(r.status)) throw err(409, 'لا يمكن تعديل مقطع حالته: ' + (STATUS_AR[r.status] || r.status)); return r};

route('POST', '/admin/youtube/queue/(\\d+)', c => {
  const u = adm(c), r = editable(+c.p[0]);
  const {title, description} = ytText(c.b.title === undefined ? r.title : c.b.title, c.b.description === undefined ? r.description : c.b.description);
  const at = c.b.post_at === undefined ? r.post_at : whenOf(c.b.post_at);
  if (!fs.existsSync(qFile(r.id))) throw err(409, 'ملف المقطع غير موجود على الخادم، أضفه من جديد');
  run("UPDATE youtube_queue SET title=?,description=?,post_at=?,status='scheduled',error=NULL WHERE id=?", title, description, at, r.id);
  audit(u.id, 'youtube_queue_edit', r.id + ':' + at);
  return {ok: 1, post_at: at};
});

route('POST', '/admin/youtube/queue/(\\d+)/cancel', c => {
  const u = adm(c), r = editable(+c.p[0]);
  run("UPDATE youtube_queue SET status='cancelled' WHERE id=?", r.id);
  try {fs.unlinkSync(qFile(r.id))} catch {}
  audit(u.id, 'youtube_queue_cancel', String(r.id));
  return {ok: 1};
});

route('POST', '/admin/youtube/queue/respread', c => {
  const u = adm(c);
  const rows = all("SELECT id FROM youtube_queue WHERE status IN ('missed','failed') OR (status='scheduled' AND post_at<?) ORDER BY post_at,id", Date.now() + 60e3);
  const slots = nextSlots(rows.length, takenSlots().filter(t => t >= Date.now()));
  rows.forEach((r, i) => run("UPDATE youtube_queue SET post_at=?,status='scheduled',error=NULL WHERE id=?", slots[i], r.id));
  if (rows.length) audit(u.id, 'youtube_queue_respread', String(rows.length));
  return {moved: rows.length};
});

route('POST', '/admin/youtube/queue-settings', c => {
  const u = adm(c), b = c.b, next = {...qset()};
  if (b.privacy !== undefined) {if (!PRIVACY.includes(b.privacy)) throw err(400, 'اختر من يمكنه مشاهدة المقاطع'); next.privacy = b.privacy}
  for (const k of ['made_for_kids', 'notify']) if (b[k] !== undefined) next[k] = b[k] === true;
  if (b.enabled !== undefined) {
    next.enabled = b.enabled === true;
    if (next.enabled && !(ready() && setting('youtube:token'))) throw err(409, 'اربط قناة يوتيوب أولًا، ثم فعّل النشر التلقائي');
  }
  save('youtube:queue', next);
  audit(u.id, 'youtube_queue_settings', JSON.stringify(next).slice(0, 300));
  return next;
});

// ---- الناشر الخلفي: كل دقيقة يرفع مقطعًا واحدًا حان موعده، ويتابع معالجة آخر مقطع رُفع ----
run("UPDATE youtube_queue SET status='failed',error='انقطع الرفع بإعادة تشغيل الخادم. تأكد من القناة قبل إعادة الجدولة، حتى لا يتكرر المقطع' WHERE status='posting'");
const ownerId = () => get("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1")?.id;
const PRIVATE_NOTE = 'رُفع «خاصًا» لأن قوقل لم تعتمد تطبيق الربط بعد. بعد الاعتماد تُنشر المقاطع عامة';
let qBusy = false;
async function queueTick() {
  if (qBusy) return;
  qBusy = true;
  try {
    if (!(ready() && setting('youtube:token'))) return;
    // متابعة معالجة مقطع رُفع خلال آخر يومين ولم تُعرف نتيجته النهائية بعد
    const p = get("SELECT id,video_id FROM youtube_queue WHERE status='posted' AND video_id IS NOT NULL AND (yt_status IS NULL OR yt_status NOT IN ('processed','failed','rejected','deleted')) AND posted_at>? ORDER BY id LIMIT 1", Date.now() - 2 * 864e5);
    if (p) try {
      const j = await yt(API + '/videos?part=status&id=' + encodeURIComponent(p.video_id), {headers: await bearer()});
      const st = (j.items || [])[0]?.status;
      const v = st ? st.uploadStatus : 'deleted';
      const bad = v === 'failed' || v === 'rejected';
      if (bad) run('UPDATE youtube_queue SET yt_status=?,error=? WHERE id=?', v, 'رفضه يوتيوب بعد الرفع: ' + String(st.failureReason || st.rejectionReason || '').slice(0, 200), p.id);
      else run('UPDATE youtube_queue SET yt_status=? WHERE id=?', v, p.id);
      if (bad) {const o = ownerId(); if (o) notify(o, 'يوتيوب رفض مقطعًا مجدولًا بعد رفعه، راجع جدول يوتيوب', '#/manage/youtube', {mail: true})}
    } catch {}
    const s = qset();
    if (!s.enabled) return;
    const now = Date.now();
    run("UPDATE youtube_queue SET status='missed',error='فات موعد النشر بأكثر من ساعتين، فلم يُرفع تلقائيًا' WHERE status='scheduled' AND post_at<?", now - LATE_MS);
    const due = get("SELECT * FROM youtube_queue WHERE status='scheduled' AND post_at<=? ORDER BY post_at,id LIMIT 1", now);
    if (!due) return;
    if (!run("UPDATE youtube_queue SET status='posting',attempts=attempts+1 WHERE id=? AND status='scheduled'", due.id).changes) return;
    try {
      if (!fs.existsSync(qFile(due.id))) throw err(409, 'ملف المقطع غير موجود على الخادم');
      const r = await uploadVideo(fs.readFileSync(qFile(due.id)), {title: due.title, description: due.description, privacy: s.privacy, made_for_kids: s.made_for_kids, notify: s.notify, category_id: s.category_id});
      run("UPDATE youtube_queue SET status='posted',video_id=?,privacy=?,yt_status=?,posted_at=?,error=? WHERE id=?", r.id, r.privacy, r.upload || null, Date.now(), r.privacy !== s.privacy && r.privacy === 'private' ? PRIVATE_NOTE : null, due.id);
      try {fs.unlinkSync(qFile(due.id))} catch {}
      audit(null, 'youtube_queue_post', due.id + ':' + r.id);
    } catch (e) {
      run("UPDATE youtube_queue SET status='failed',error=? WHERE id=?", String(e.message || e).slice(0, 300), due.id);
      console.error('youtube queue:', due.id, e.message);
      const o = ownerId(); if (o) notify(o, 'تعذّر نشر مقطع مجدول على يوتيوب: ' + String(e.message || '').slice(0, 120), '#/manage/youtube', {mail: true});
    }
  } catch (e) {console.error('youtube queue tick:', e.message)}
  finally {qBusy = false}
}
setTimeout(queueTick, 40e3).unref();
setInterval(queueTick, 60e3).unref();
