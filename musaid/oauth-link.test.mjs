// اختبار ربط حساب جوجل: لا يُربط بريد جوجل بحساب محلي غير مفعّل
import {test, before} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

process.env.DB_FILE = join(tmpdir(), 'oauth-link-' + Date.now() + '.db');
process.env.EMAIL_VERIFY_REQUIRED = '1';

let core, oauth;
before(async () => {
  core = await import('./src/core.js');
  oauth = await import('./src/routes/oauth.js');
});

const addUser = (email, verified) => core.run(
  "INSERT INTO users(name,email,pass,city,role,account_type,email_verified) VALUES(?,?,?,?,?,?,?)",
  'مستخدم', email, 'x:y', '', 'user', 'client', verified ? 1 : 0
).lastInsertRowid;

test('بريد جوجل لا يُربط بحساب محلي غير مفعّل', async () => {
  const email = 'victim-unverified@test.sa';
  const id = addUser(email, false);
  const res = await oauth.resolveGoogleUser({sub: 'g-unv-1', email, name: 'ضحية'}, {}).catch(e => e);
  assert.ok(res instanceof Error && res.s === 403, 'يجب رفض الربط بحساب غير مفعّل');
  const link = core.get("SELECT value FROM settings WHERE key='oauth:google:g-unv-1'");
  assert.equal(link, undefined, 'لا يُحفظ أي ربط');
  assert.equal(core.get('SELECT email_verified v FROM users WHERE id=?', id).v, 0);
});

test('حساب محلي مفعّل يُربط بجوجل كالعادة', async () => {
  const email = 'verified-user@test.sa';
  const id = addUser(email, true);
  const u = await oauth.resolveGoogleUser({sub: 'g-ver-1', email, name: 'مستخدم'}, {});
  assert.equal(u.id, id);
  assert.equal(core.get("SELECT value FROM settings WHERE key='oauth:google:g-ver-1'").value, String(id));
});

test('مستخدم جديد يحتاج موافقة ثم يُنشأ مفعّلًا', async () => {
  const email = 'brand-new@test.sa';
  const first = await oauth.resolveGoogleUser({sub: 'g-new-1', email, name: 'جديد'}, {});
  assert.equal(first.consent_required, true);
  const u = await oauth.resolveGoogleUser({sub: 'g-new-1', email, name: 'جديد'}, {age: true, terms: true});
  assert.equal(u.email_verified, 1);
  assert.equal(u.account_type, 'client');
});
