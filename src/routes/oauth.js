// تسجيل الدخول عبر Google. يُفعَّل فقط عند ضبط GOOGLE_CLIENT_ID على الخادم، ولا يحتوي الكود على أي سر.
import crypto from 'node:crypto';
import {route, get, run, err, str, hitOr429, hashAsync, startSession, TERMS_VERSION, notifySignup, autoOpenCity} from '../core.js';
import {saveAdSource} from './visits.js';
import {completeGuest, mergeGuest} from './account.js';
import {maskText} from '../ai/text.js';

let certCache = {at: 0, keys: []};
const b64u = s => Buffer.from(s, 'base64url');

async function googleKeys() {
  if (Date.now() - certCache.at < 3600e3 && certCache.keys.length) return certCache.keys;
  const r = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!r.ok) throw err(503, 'تعذّر التحقق من Google، حاول لاحقًا');
  const j = await r.json();
  certCache = {at: Date.now(), keys: j.keys || []};
  return certCache.keys;
}

// يتحقق من توقيع رمز الهوية (ID token) وصلاحيته والجهة المصدرة والمستقبِل
async function verifyGoogle(cred) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) throw err(404, 'تسجيل الدخول بجوجل غير مفعّل');
  const parts = String(cred || '').split('.');
  if (parts.length !== 3) throw err(400, 'رمز غير صالح');
  const [h, p, s] = parts;
  let header, payload;
  try { header = JSON.parse(b64u(h).toString()); payload = JSON.parse(b64u(p).toString()); }
  catch { throw err(400, 'رمز غير صالح'); }
  if (header.alg !== 'RS256') throw err(401, 'رمز غير صالح');
  const jwk = (await googleKeys()).find(k => k.kid === header.kid);
  if (!jwk) throw err(401, 'رمز غير صالح');
  const key = crypto.createPublicKey({key: jwk, format: 'jwk'});
  if (!crypto.verify('sha256', Buffer.from(h + '.' + p), key, b64u(s))) throw err(401, 'رمز غير صالح');
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(payload.iss) || payload.aud !== clientId) throw err(401, 'رمز غير صالح');
  if (payload.exp * 1000 < Date.now()) throw err(401, 'انتهت صلاحية الرمز، أعد المحاولة');
  if (!payload.sub || !payload.email || payload.email_verified !== true) throw err(401, 'البريد غير موثّق لدى Google');
  return payload;
}

route('GET', '/auth/config', () => ({google: process.env.GOOGLE_CLIENT_ID || null}));

// اختيار الحساب بعد التحقق من رمز Google. مُصدَّرة كي تُختبر دون اتصال بـ Google
// guest: زائر راسل محلًا باسمه وجواله. حساب Google الجديد يكمل حسابه نفسه، فتبقى محادثته
export async function resolveGoogleUser(p, b, guest) {
  const key = 'oauth:google:' + p.sub;
  const link = get('SELECT value FROM settings WHERE key=?', key);
  let u = link ? get('SELECT * FROM users WHERE id=?', +link.value) : null;
  if (!u) {
    const email = String(p.email).toLowerCase();
    u = get('SELECT * FROM users WHERE email=?', email);
    if (u) {
      // حساب موجود ببريد لم يُوثَّق: قد يكون أنشأه شخص آخر ببريد صاحب Google. صاحب البريد الحقيقي يتسلّمه:
      // كلمة مرور عشوائية جديدة، وحذف كل جلساته وأجهزة إشعاراته، وتوثيق البريد، فلا يبقى لمن أنشأه أي وصول
      if (u.email_verified !== 1) {
        if (!u.active) throw err(403, 'الحساب معطّل');
        const pass = await hashAsync(crypto.randomBytes(32).toString('hex'));
        run('UPDATE users SET pass=?, email_verified=1 WHERE id=?', pass, u.id);
        run('DELETE FROM sessions WHERE user_id=?', u.id);
        run('DELETE FROM push_subscriptions WHERE user_id=?', u.id);
        run('INSERT INTO audit_log(admin_id,action,detail) VALUES(?,?,?)', u.id, 'google_claim_unverified', `user:${u.id}`);
        autoOpenCity(u.id);
        u = get('SELECT * FROM users WHERE id=?', u.id);
      }
      run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', key, String(u.id));
    } else {
      // لا يُنشأ الحساب قبل موافقة المستخدم: الواجهة تعرض نافذة التأكيد ثم تعيد الطلب
      if (b.age !== true || b.terms !== true) return {consent_required: true};
      // حساب عميل جديد: الاسم من Google، وكلمة مرور عشوائية لا يعرفها أحد، والموافقة على الشروط عند الدخول
      let name = String(p.name || '').trim().slice(0, 60);
      if (name.length < 2) name = String(p.email).split('@')[0].slice(0, 60);
      if (name.length < 2) name = 'مستخدم';
      name = maskText(name);
      const pass = await hashAsync(crypto.randomBytes(32).toString('hex'));
      const id = guest ? guest.id : Number(run('INSERT INTO users(name,email,pass,city,role,account_type,email_verified) VALUES(?,?,?,?,?,?,?)', name, email, pass, '', 'user', 'client', 1).lastInsertRowid);
      if (guest) { completeGuest(guest, b, email, pass, 1); run('DELETE FROM sessions WHERE user_id=?', id); }
      else {
        run("UPDATE users SET age_ok=1,terms_version=?,terms_at=datetime('now') WHERE id=?", TERMS_VERSION, id);
        run('UPDATE users SET marketing_opt_in=?,marketing_opt_in_at=? WHERE id=?', b.marketing === true ? 1 : 0, b.marketing === true ? new Date().toISOString() : null, id);
        saveAdSource(id, b);
        notifySignup(id, 'google');
      }
      run('INSERT INTO settings(key,value) VALUES(?,?)', key, String(id));
      u = get('SELECT * FROM users WHERE id=?', id);
    }
  }
  if (!u.active) throw err(403, 'الحساب معطّل');
  return u;
}

route('POST', '/auth/google', async c => {
  hitOr429('gg|' + c.net, 30);
  const guest = c.u?.guest ? c.u : null, u = await resolveGoogleUser(await verifyGoogle(c.b.credential), c.b, guest);
  if (u.consent_required) return u;
  if (guest && u.id !== guest.id) mergeGuest(guest.id, u.id);
  startSession(c.res, u.id);
  return {ok: 1};
});
