// الزائر يسجّل بعد «إنهاء المهمة»: بحساب Google أو ببريد وكلمة مرور، ومحادثته ومهمته تبقيان معه
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import {generateKeyPairSync, sign} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {waitForHealth} from './itest/wait-ready.mjs';

const PORT = 3982, B = `http://localhost:${PORT}`, PASS = 'Sahih-Pass-1', OK = {terms: true, age: true};
const DBF = join(tmpdir(), 'gsign' + Date.now() + '.db'), MAILS = DBF + '.mails';
const {publicKey, privateKey} = generateKeyPairSync('rsa', {modulusLength: 2048}), KEYS = {keys: [{...publicKey.export({format: 'jwk'}), kid: 'k1', alg: 'RS256'}]};
const hook = 'data:text/javascript,' + encodeURIComponent(`import{appendFileSync}from'node:fs';globalThis.fetch=async(u,o)=>{if(String(u).includes('/oauth2/v3/certs'))return Response.json(${JSON.stringify(KEYS)});const b=JSON.parse(o.body);appendFileSync(${JSON.stringify(MAILS)},JSON.stringify({to:b.to[0],text:b.text})+'\\n');return new Response('{}',{status:200})}`);
const google = (email, sub = 'g-' + email) => { const e = o => Buffer.from(JSON.stringify(o)).toString('base64url'), h = e({alg: 'RS256', kid: 'k1'}) + '.' + e({iss: 'https://accounts.google.com', aud: 'cid', sub, email, email_verified: true, name: 'اسم Google', exp: Date.now() / 1000 + 600}); return h + '.' + sign('sha256', Buffer.from(h), privateKey).toString('base64url'); };
let srv, db, seq = 0;
const one = (s, ...a) => db.prepare(s).get(...a);
const client = () => { let cookie = ''; return async (path, method = 'GET', body) => { const r = await fetch(B + '/api' + path, {method, headers: {'content-type': 'application/json', ...(cookie ? {cookie} : {})}, body: body && JSON.stringify(body)}); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; return {s: r.status, j: await r.json().catch(() => ({}))}; }; };
const me = async c => (await c('/me')).j.user;
const code = async to => { for (let i = 0; i < 100; i++) { const l = existsSync(MAILS) ? readFileSync(MAILS, 'utf8').split('\n').filter(Boolean).map(x => JSON.parse(x)).filter(m => m.to === to).map(m => /\b(\d{6})\b/.exec(m.text)?.[1]).filter(Boolean) : []; if (l.length) return l.at(-1); await new Promise(r => setTimeout(r, 30)); } };
const full = async (email, extra = '') => { const c = client(); assert.equal((await c('/register', 'POST', {name: 'حساب كامل', email, password: PASS, ...OK, phone: '05' + (73000000 + ++seq), city: 'الدمام'})).s, 200); db.prepare(`UPDATE users SET email_verified=1${extra} WHERE email=?`).run(email); return {c, id: (await me(c)).id}; };
const shop = key => full(key + '@s.sa', ",account_type='helper',helper_type='establishment'");
// زائر راسل المحل، والمحل بدأ ووصل، والزائر أنهى المهمة
const finished = async (s, phone = '05' + (74000000 + ++seq)) => {
  const c = client(); assert.equal((await c('/register', 'POST', {guest: 1, name: 'زائر', phone, ...OK, city: 'الدمام'})).s, 200); const id = (await me(c)).id;
  assert.equal((await c('/direct/' + s.id, 'POST', {body: 'رسالة الزائر ' + id})).s, 200); assert.equal((await me(c)).must_signup, false, 'لا تُطلب قبل إنهاء المهمة');
  const t = (await s.c(`/direct/${id}/start-task`, 'POST')).j.id; await s.c(`/agreements/${t}/arrived`, 'POST'); assert.equal((await c(`/agreements/${t}/finish-task`, 'POST')).s, 200);
  assert.equal((await me(c)).must_signup, true); return {c, id, t, phone};
};

before(async () => {
  srv = spawn(process.execPath, ['--import', hook, 'server.js'], {env: {...process.env, NODE_ENV: 'test', PORT: String(PORT), DB_FILE: DBF, APP_SECRET: 'gsign', RESEND_API_KEY: 'k', EMAIL_VERIFY_REQUIRED: '1', GOOGLE_CLIENT_ID: 'cid', ADMIN_EMAIL: '', SIGNUP_NOTIFY_EMAIL: '', REGISTER_PER_HOUR: '200'}, stdio: 'ignore'});
  await waitForHealth(PORT, srv); db = new DatabaseSync(DBF); db.exec('PRAGMA busy_timeout=5000');
});
after(() => { try { db.close(); } catch {} srv.kill(); });

test('Google جديد: يكمل حساب الزائر نفسه بعد الموافقة، ثم يقيّم المحل دون رمز', async () => {
  const s = await shop('g1'), g = await finished(s), cred = google('new1@g.sa');
  assert.equal((await g.c('/auth/google', 'POST', {credential: cred})).j.consent_required, true); assert.equal((await me(g.c)).guest, 1, 'لا شيء قبل الموافقة');
  assert.equal((await g.c('/auth/google', 'POST', {credential: cred, ...OK, marketing: true})).s, 200);
  const u = await me(g.c); assert.deepEqual([u.id, u.guest, u.email, u.email_verified, u.name, u.phone, u.must_signup], [g.id, 0, 'new1@g.sa', 1, 'زائر', g.phone, undefined]);
  assert.equal(one('SELECT marketing_opt_in m FROM users WHERE id=?', g.id).m, 1); assert.equal(one('SELECT COUNT(*) n FROM sessions WHERE user_id=?', g.id).n, 1);
  await s.c(`/agreements/${g.t}/labor`, 'POST', {labor: 100}); assert.equal((await g.c(`/agreements/${g.t}/rate`, 'POST', {stars: 5})).s, 200);
  const again = client(); assert.equal((await again('/auth/google', 'POST', {credential: google('new1@g.sa')})).s, 200); assert.equal((await me(again)).id, g.id);
});

test('Google لصاحب حساب سابق: محادثته ومهمته تنتقلان إليه، ويُحذف حساب الزائر', async () => {
  const s = await shop('g2'), old = await full('old2@g.sa'), g = await finished(s);
  assert.equal((await s.c(`/direct/${g.id}`, 'POST', {body: 'رد المحل'})).s, 200);
  assert.equal((await g.c('/auth/google', 'POST', {credential: google('old2@g.sa')})).s, 200); assert.equal((await me(g.c)).id, old.id);
  assert.equal(one('SELECT 1 x FROM users WHERE id=?', g.id), undefined);
  const chat = JSON.stringify((await g.c('/direct/' + s.id)).j); assert.match(chat, new RegExp('رسالة الزائر ' + g.id)); assert.match(chat, /رد المحل/);
  await s.c(`/agreements/${g.t}/labor`, 'POST', {labor: 100}); assert.equal((await g.c(`/agreements/${g.t}/rate`, 'POST', {stars: 4})).s, 200);
  assert.deepEqual({...one('SELECT rater_id r,ratee_id e FROM ratings WHERE agreement_id=?', g.t)}, {r: old.id, e: s.id});
});

test('بالبيانات: العمر والشروط لازمان والإعلانات اختيارية، ثم رمز البريد', async () => {
  const s = await shop('g3'), g = await finished(s), body = {email: 'man3@g.sa', password: PASS};
  for (const bad of [{}, {terms: true}, {age: true}]) assert.equal((await g.c('/me/email', 'POST', {...body, ...bad})).s, 400);
  assert.equal((await g.c('/me/email', 'POST', {...body, ...OK, marketing: false})).s, 200); const u = await me(g.c); assert.deepEqual([u.id, u.guest, u.email_verified, u.must_signup], [g.id, 0, 0, undefined]);
  assert.equal(one('SELECT marketing_opt_in m FROM users WHERE id=?', g.id).m, 0);
  assert.equal((await g.c('/verify-code', 'POST', {code: await code('man3@g.sa')})).s, 200); assert.equal((await me(g.c)).email_verified, 1);
});

test('بالبيانات لصاحب حساب سابق: كلمة مروره الصحيحة تنقل المحادثة، والخاطئة لا تغيّر شيئًا وعددها محدود', async () => {
  const s = await shop('g4'), old = await full('old4@g.sa'), g = await finished(s), go = password => g.c('/me/email', 'POST', {email: 'old4@g.sa', password, ...OK});
  const no = await go('Wrong-Pass-9'); assert.equal(no.s, 401); assert.match(no.j.error, /كلمة مروره/); assert.equal((await me(g.c)).id, g.id);
  assert.equal((await go(PASS)).s, 200); assert.equal((await me(g.c)).id, old.id); assert.equal(one('SELECT b_id b FROM agreements WHERE id=?', g.t).b, old.id);
  const h = await finished(s), got = []; for (let i = 0; i < 9; i++) got.push((await h.c('/me/email', 'POST', {email: 'old4@g.sa', password: 'Guess-Pass-' + i, ...OK})).s); assert.equal(got.at(-1), 429, 'التخمين يقف عند حد الدخول نفسه');
});

test('حساب المحل نفسه لا يستلم محادثة الزائر معه، والدخول العادي ينقل محادثة الزائر', async () => {
  const s = await shop('g5'), g = await finished(s), r = await g.c('/auth/google', 'POST', {credential: google('g5@s.sa')}); assert.equal(r.s, 409); assert.equal((await me(g.c)).id, g.id);
  const old = await full('old5@g.sa'), k = await finished(s); assert.equal((await k.c('/login', 'POST', {email: 'old5@g.sa', password: PASS})).s, 200); assert.equal((await me(k.c)).id, old.id); assert.equal(one('SELECT b_id b FROM agreements WHERE id=?', k.t).b, old.id);
});

test('جوال الزائر سُجّل في حساب مكتمل قبله: يسجّل دون الرقم، فلا تحبسه النافذة', async () => {
  const s = await shop('g6'), g = await finished(s), own = client(); assert.equal((await own('/register', 'POST', {name: 'صاحب الرقم', email: 'own6@g.sa', password: PASS, ...OK, phone: g.phone, city: 'الدمام'})).s, 200);
  assert.equal((await g.c('/me/email', 'POST', {email: 'late6@g.sa', password: PASS, ...OK})).s, 200); const u = await me(g.c); assert.deepEqual([u.guest, u.phone], [0, null]);
});

test('كل جدول يشير إلى حساب مذكور في النقل، أو خاص بالمحلات', async () => {
  process.env.DB_FILE = DBF + '.schema'; const {GUEST_MOVES, GUEST_DROPS} = await import('./src/routes/account.js');
  const shops = ['agreement_commissions', 'helper_docs', 'helper_extra', 'platform_invoices', 'portfolio', 'shop_products', 'shop_scans', 'sup_shares', 'user_sections', 'user_skills', 'tasks.helper_id'];
  const refs = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().flatMap(t => db.prepare(`PRAGMA foreign_key_list("${t.name}")`).all().filter(k => k.table === 'users').map(k => [t.name, t.name + '.' + k.from]));
  assert.ok(refs.length > 15); assert.deepEqual(refs.filter(([t, c]) => !GUEST_MOVES.includes(c) && !GUEST_DROPS.includes(t) && !shops.includes(t) && !shops.includes(c)).map(x => x[1]), []);
});
