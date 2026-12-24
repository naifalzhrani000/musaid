// إشعار المالك عند كل تسجيل جديد: يصل لبريد SIGNUP_NOTIFY_EMAIL (وإلا ADMIN_EMAIL) دون أن يعطّل التسجيل
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

process.env.DB_FILE = join(tmpdir(), 'sm' + Date.now() + '.db');
process.env.RESEND_API_KEY = 'test-key';
process.env.ADMIN_EMAIL = 'fallback@t.sa';
process.env.SIGNUP_NOTIFY_EMAIL = 'owner@t.sa';
const sent = [];
globalThis.fetch = async (url, o) => { sent.push({url: String(url), body: JSON.parse(o.body)}); return {ok: true, status: 200}; };
const core = await import('./src/core.js');

test('إشعار تسجيل عميل ومؤسسة يصل للمالك بالمعلومات الصحيحة وبدون حقن HTML', async () => {
  let n = 0; const mk = (email, name, type, ht) => Number(core.run("INSERT INTO users(name,email,pass,city,role,account_type,helper_type,phone) VALUES(?,?,?,?,?,?,?,?)", name, email, 'x', 'الرياض', 'user', type, ht, '050000000' + (++n)).lastInsertRowid);
  const c = mk('c@t.sa', 'عميل <b>تجربة</b>', 'client', '');
  const h = mk('h@t.sa', 'مؤسسة النور', 'helper', 'establishment');
  core.notifySignup(c); core.notifySignup(h, 'google');
  await new Promise(r => setTimeout(r, 200));
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[0].body.to, ['owner@t.sa']);
  assert.match(sent[0].body.subject, /عميل/);
  assert.ok(!sent[0].body.html.includes('<b>تجربة'), 'يجب تهريب HTML في الاسم');
  assert.match(sent[1].body.subject, /مؤسسة/);
  assert.match(sent[1].body.html, /Google/);
});

test('بلا مستلم أو بلا مفتاح بريد لا ينكسر شيء', () => {
  assert.doesNotThrow(() => core.notifySignup(999999));
});

test('زائر راسل باسمه وجواله: يصل المالك جواله، بلا بريد وهمي', async () => {
  const id = Number(core.run("INSERT INTO users(name,email,pass,city,role,account_type,phone) VALUES('زائر','guest-ab12@guest.invalid','!','الدمام','user','client','0555555501')").lastInsertRowid), before = sent.length;
  core.notifySignup(id, 'guest'); await new Promise(r => setTimeout(r, 200));
  const html = sent[before].body.html; assert.match(html, /0555555501/); assert.match(html, /الاسم والجوال فقط/); assert.doesNotMatch(html, /invalid/);
});
