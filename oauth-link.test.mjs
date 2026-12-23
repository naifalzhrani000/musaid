// اختبار ربط حساب جوجل: حساب محلي غير مفعّل يتسلّمه صاحب البريد، ولا يبقى لمن أنشأه أي وصول
import {test, before} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

process.env.DB_FILE = join(tmpdir(), 'oauth-link-' + Date.now() + '.db');
process.env.EMAIL_VERIFY_REQUIRED = '1';
process.env.LAUNCH_CITIES = 'الدمام';

let core, oauth;
before(async () => {
  core = await import('./src/core.js');
  oauth = await import('./src/routes/oauth.js');
});

const addUser = (email, verified) => core.run(
  "INSERT INTO users(name,email,pass,city,role,account_type,email_verified) VALUES(?,?,?,?,?,?,?)",
  'مستخدم', email, 'x:y', '', 'user', 'client', verified ? 1 : 0
).lastInsertRowid;

test('حساب محلي غير مفعّل: يتسلّمه صاحب بريد جوجل، وينقطع من أنشأه', async () => {
  const email = 'victim-unverified@test.sa';
  const id = addUser(email, false);
  core.run('INSERT INTO sessions VALUES(?,?,?)', 'old-session', id, Date.now() + 3600e3);
  core.run('INSERT INTO push_subscriptions(user_id,endpoint,p256dh,auth) VALUES(?,?,?,?)', id, 'https://fcm.googleapis.com/old', 'a', 'b');
  const u = await oauth.resolveGoogleUser({sub: 'g-unv-1', email, name: 'ضحية'}, {});
  assert.equal(u.id, id);
  const row = core.get('SELECT pass,email_verified v FROM users WHERE id=?', id);
  assert.equal(row.v, 1);
  assert.notEqual(row.pass, 'x:y', 'كلمة مرور من أنشأ الحساب لم تعد تعمل');
  assert.equal(core.get('SELECT COUNT(*) n FROM sessions WHERE user_id=?', id).n, 0, 'أُلغيت جلساته');
  assert.equal(core.get('SELECT COUNT(*) n FROM push_subscriptions WHERE user_id=?', id).n, 0, 'لا تصله الإشعارات');
  assert.ok(core.get("SELECT 1 x FROM audit_log WHERE action='google_claim_unverified' AND admin_id=?", id), 'العملية مسجّلة');
});

test('حساب موقوف لا يُفتح بجوجل، مفعّلًا كان أو لا', async () => {
  for (const [i, v] of [false, true].entries()) {
    const email = `stopped-${i}@test.sa`, id = addUser(email, v);
    core.run('UPDATE users SET active=0 WHERE id=?', id);
    const res = await oauth.resolveGoogleUser({sub: 'g-stop-' + i, email, name: 'موقوف'}, {}).catch(e => e);
    assert.ok(res instanceof Error && res.s === 403);
    assert.equal(core.get('SELECT email_verified v FROM users WHERE id=?', id).v, v ? 1 : 0);
  }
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

test('محل أكّد بريده بجوجل يفتح مدينته كما لو أكّده بالرمز', async () => {
  const email = 'shop-city@test.sa', id = addUser(email, false);
  core.run("UPDATE users SET account_type='helper',helper_type='establishment',city='الخبر' WHERE id=?", id);
  assert.equal(core.autoOpenCity(id), null, 'قبل التأكيد لا تُفتح'); assert.ok(!core.openCityOf('الخبر'));
  await oauth.resolveGoogleUser({sub: 'g-city-1', email, name: 'محل'}, {});
  assert.ok(core.openCityOf('الخبر'), 'بعد التأكيد تُفتح');
});
