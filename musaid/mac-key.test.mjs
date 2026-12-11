// مفتاح HMAC للرموز لا يُحفظ في قاعدة البيانات (فيدخل في النسخ الاحتياطية)
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {waitForHealth} from './itest/wait-ready.mjs';

const PORT = 3996, B = `http://localhost:${PORT}`;
const DBF = join(tmpdir(), 'mac-key-' + Date.now() + '.db');
const env = {...process.env, RESEND_API_KEY: '', PORT, DB_FILE: DBF, ADMIN_EMAIL: '', EMAIL_VERIFY_REQUIRED: '0', APP_SECRET: ''};
const start = () => spawn('node', ['server.js'], {env, stdio: 'ignore'});
const stop = srv => new Promise(r => { srv.once('exit', r); srv.kill(); });

test('لا يُخزَّن مفتاح HMAC في جدول الإعدادات', async () => {
  let srv = start(); await waitForHealth(PORT, srv); await stop(srv);
  const db = new DatabaseSync(DBF);
  db.exec('PRAGMA busy_timeout=5000');
  db.prepare("INSERT INTO users(name,email,pass,city,role,account_type,email_verified) VALUES('u','u@t.sa','x:y','','user','client',1)").run();
  db.close();

  srv = start(); await waitForHealth(PORT, srv);
  try {
    // طلب استعادة كلمة المرور يُنشئ رمزًا موقّعًا بالمفتاح
    const r = await fetch(B + '/api/forgot', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({email: 'u@t.sa'})});
    assert.equal(r.status, 200);
  } finally { await stop(srv); }

  const check = new DatabaseSync(DBF);
  const row = check.prepare("SELECT value FROM settings WHERE key='mac_key'").get();
  check.close();
  assert.equal(row, undefined, 'مفتاح HMAC لا يجوز أن يُحفظ في القاعدة');
});
