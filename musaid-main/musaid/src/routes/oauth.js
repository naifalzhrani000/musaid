// تسجيل الدخول عبر Google. يُفعَّل فقط عند ضبط GOOGLE_CLIENT_ID على الخادم، ولا يحتوي الكود على أي سر.
import crypto from 'node:crypto';
import {route, get, run, err, str, hitOr429, hashAsync, startSession, TERMS_VERSION} from '../core.js';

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

// منطق اختيار الحساب بعد التحقق من الرمز: مُصدَّر لاختباره
export async function resolveGoogleUser(p, body) {
  const key = 'oauth:google:' + p.sub;
  const link = get('SELECT value FROM settings WHERE key=?', key);
  let u = link ? get('SELECT * FROM users WHERE id=?', +link.value) : null;
  if (!u) {
    const email = String(p.email).toLowerCase();
    u = get('SELECT * FROM users WHERE email=?', email);
    if (u) {
      // جوجل يثبت ملكية البريد، لكن الحساب المحلي القائم قد يكون أنشأه غيرك ببريدك دون تفعيل:
      // لا نربطه إلا بعد أن يثبت صاحب الحساب ملكيته (تفعيل البريد)
      if (!u.email_verified) throw err(403, 'هذا البريد مسجّل بحساب غير مفعّل. استعد كلمة المرور من «نسيت كلمة المرور» ثم فعّل بريدك، وبعدها يعمل الدخول بجوجل');
      run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', key, String(u.id));
    } else {
      // لا يُنشأ الحساب قبل موافقة المستخدم: الواجهة تعرض نافذة التأكيد ثم تعيد الطلب
      if (body.age !== true || body.terms !== true) return {consent_required: true};
      // حساب عميل جديد: الاسم من Google، وكلمة مرور عشوائية لا يعرفها أحد، والموافقة على الشروط عند الدخول
      let name = String(p.name || '').trim().slice(0, 60);
      if (name.length < 2) name = String(p.email).split('@')[0].slice(0, 60);
      if (name.length < 2) name = 'مستخدم';
      const pass = await hashAsync(crypto.randomBytes(32).toString('hex'));
      const id = Number(run('INSERT INTO users(name,email,pass,city,role,account_type,email_verified) VALUES(?,?,?,?,?,?,?)', name, email, pass, '', 'user', 'client', 1).lastInsertRowid);
      run("UPDATE users SET age_ok=1,terms_version=?,terms_at=datetime('now') WHERE id=?", TERMS_VERSION, id);
      run('UPDATE users SET marketing_opt_in=?,marketing_opt_in_at=? WHERE id=?', body.marketing === true ? 1 : 0, body.marketing === true ? new Date().toISOString() : null, id);
      run('INSERT INTO settings(key,value) VALUES(?,?)', key, String(id));
      u = get('SELECT * FROM users WHERE id=?', id);
    }
  }
  return u;
}

route('POST', '/auth/google', async c => {
  hitOr429('gg|' + c.ip, 30);
  const p = await verifyGoogle(c.b.credential);
  const u = await resolveGoogleUser(p, c.b);
  if (u.consent_required) return u;
  if (!u.active) throw err(403, 'الحساب معطّل');
  startSession(c.res, u.id);
  return {ok: 1};
});
