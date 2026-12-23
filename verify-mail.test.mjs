// رمز تأكيد البريد: مربوط بالعنوان الذي أُرسل إليه، والعنوان الخاطئ يُكتشف ويُعدَّل
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {waitForHealth} from './itest/wait-ready.mjs';

const PORT = 3986, B = `http://localhost:${PORT}`, PASS = 'Sahih-Pass-1';
const DBF = join(tmpdir(), 'vmail' + Date.now() + '.db'), MAILS = DBF + '.mails';
const hook = 'data:text/javascript,' + encodeURIComponent(`import{appendFileSync}from'node:fs';globalThis.fetch=async(u,o)=>{const b=JSON.parse(o.body);appendFileSync(${JSON.stringify(MAILS)},JSON.stringify({to:b.to[0],subject:b.subject,text:b.text,reply_to:b.reply_to})+'\\n');return new Response('{}',{status:200})}`);
let srv, db, seq = 0;
const mails = to => existsSync(MAILS) ? readFileSync(MAILS, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(m => m.to === to) : [];
const until = async f => { for (let i = 0; i < 100; i++) { const v = f(); if (v) return v; await new Promise(r => setTimeout(r, 30)); } return f(); };
const codeOf = async (to, n = 1) => { const list = await until(() => { const l = mails(to).filter(m => /رمز تفعيل/.test(m.subject)); return l.length >= n && l; }); assert.ok(list, `لم تُرسل ${n} رسالة إلى ${to}`); return /\b(\d{6})\b/.exec(list[n - 1].text)[1]; };
const client = () => { let cookie = ''; return async (path, method = 'GET', body) => { const r = await fetch(B + '/api' + path, {method, headers: {'content-type': 'application/json', ...(cookie ? {cookie} : {})}, body: body && JSON.stringify(body)}); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; return {s: r.status, j: await r.json().catch(() => ({}))}; }; };
const join1 = async email => { const c = client(), n = ++seq, r = await c('/register', 'POST', {name: 'مجرّب ' + n, email, password: PASS, terms: 1, age: 1, phone: '05' + (71000000 + n), city: 'الدمام'}); return {c, r}; };

before(async () => {
  srv = spawn(process.execPath, ['--import', hook, 'server.js'], {env: {...process.env, NODE_ENV: 'test', PORT: String(PORT), DB_FILE: DBF, APP_SECRET: 'vmail-secret', RESEND_API_KEY: 'k', EMAIL_VERIFY_REQUIRED: '1', ADMIN_EMAIL: '', SIGNUP_NOTIFY_EMAIL: '', REGISTER_PER_HOUR: '200'}, stdio: 'ignore'});
  await waitForHealth(PORT, srv); db = new DatabaseSync(DBF);
});
after(() => { try { db.close(); } catch {} srv.kill(); });

test('رمز أُرسل إلى بريد لا يؤكد بريدًا آخر بعد تغييره', async () => {
  const {c, r} = await join1('mine@v.sa'); assert.equal(r.s, 200);
  const first = await codeOf('mine@v.sa');
  assert.equal((await c('/me/email', 'POST', {email: 'someone-else@v.sa', password: PASS})).s, 200);
  const second = await codeOf('someone-else@v.sa');
  assert.notEqual(second, first, 'البريد الجديد له رمز جديد');
  assert.equal((await c('/verify-code', 'POST', {code: first})).s, 400, 'الرمز القديم باطل');
  assert.equal((await c('/me')).j.user.email_verified, 0);
  assert.equal((await c('/verify-code', 'POST', {code: second})).s, 200);
  assert.equal((await c('/me')).j.user.email_verified, 1);
});

test('إعادة الإرسال إلى البريد نفسه خلال دقيقتين تعيد الرمز نفسه', async () => {
  const {c} = await join1('same@v.sa'), a = await codeOf('same@v.sa');
  assert.equal((await c('/me/resend-verification', 'POST')).s, 200);
  assert.equal(await codeOf('same@v.sa', 2), a);
  assert.equal((await c('/verify-code', 'POST', {code: a})).s, 200);
});

test('من كتب بريده خطأ يعدّله من صفحة التأكيد ويكمل، ولا يصل تنبيه لصاحب العنوان الخاطئ', async () => {
  const {c} = await join1('wrnog@v.sa'); await codeOf('wrnog@v.sa');
  assert.equal((await c('/me/email', 'POST', {email: 'right@v.sa', password: 'not-my-pass'})).s, 401);
  assert.equal((await c('/me/email', 'POST', {email: 'right@v.sa', password: PASS})).s, 200);
  assert.equal((await c('/verify-code', 'POST', {code: await codeOf('right@v.sa')})).s, 200);
  assert.equal(mails('wrnog@v.sa').filter(m => /تم تغيير بريد/.test(m.subject)).length, 0);
  // بعد التأكيد يبقى التنبيه يصل إلى البريد القديم
  assert.equal((await c('/me/email', 'POST', {email: 'third@v.sa', password: PASS})).s, 200);
  assert.ok(await until(() => mails('right@v.sa').some(m => /تم تغيير بريد/.test(m.subject))));
});

test('تغيير البريد محدود حتى لا يُستخدم لإرسال رسائل إلى غرباء', async () => {
  const {c} = await join1('limit@v.sa'); let ok = 0, stop = 0;
  for (let i = 0; i < 8; i++) { const s = (await c('/me/email', 'POST', {email: `limit${i}@v.sa`, password: PASS})).s; s === 200 ? ok++ : s === 429 ? stop++ : assert.fail('رد غير متوقع ' + s); }
  assert.equal(ok, 5); assert.equal(stop, 3);
});

test('خطأ شائع في نطاق البريد يُرفض مع اقتراح الصحيح، والنطاقات السليمة تمر', async () => {
  for (const [bad, good] of [['a1@gnail.com', 'a1@gmail.com'], ['A2@GAMIL.com', 'a2@gmail.com'], ['a3@iclod.com', 'a3@icloud.com'], ['a4@hotmial.com', 'a4@hotmail.com']]) {
    const {r} = await join1(bad); assert.equal(r.s, 400); assert.ok(r.j.error.includes(good), r.j.error);
  }
  for (const good of ['b1@gmail.com', 'b2@icloud.com', 'b3@hotmail.com', 'b4@yahoo.co.uk', 'b5@company.sa']) assert.equal((await join1(good)).r.s, 200, good);
  const {c} = await join1('b6@gmail.com');
  assert.equal((await c('/me/email', 'POST', {email: 'b7@gnail.com', password: PASS})).s, 400);
});

test('رسالة «تواصل معنا» تصل إلى بريد الدعم، وزر الرد فيها يذهب إلى الزائر', async () => {
  db.prepare("INSERT INTO settings VALUES('support_email','support@v.sa') ON CONFLICT(key) DO UPDATE SET value=excluded.value").run();
  const write = async email => assert.equal((await client()('/contact', 'POST', {name: 'زائر', email, body: 'رسالة تجربة طويلة'})).s, 200);
  await write('visitor@v.sa'); await write('a..b@v.sa');
  const got = await until(() => { const l = mails('support@v.sa'); return l.length === 2 && l; });
  assert.equal(got.find(m => m.text.includes('visitor@v.sa')).reply_to, 'visitor@v.sa');
  assert.equal(got.find(m => m.text.includes('a..b@v.sa')).reply_to, undefined, 'بريد غير سليم لا يعطّل وصول الرسالة');
  await join1('plain@v.sa'); await codeOf('plain@v.sa');
  assert.equal(mails('plain@v.sa')[0].reply_to, undefined, 'رسائل الموقع الأخرى كما كانت');
});
