// البنود 5 و6 و7 من المراجعة الأمنية
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {createHmac} from 'node:crypto';
import {waitForHealth} from './itest/wait-ready.mjs';

const SECRET = 'sec-test-secret';
const PORT = 3995, B = `http://localhost:${PORT}`;
const DBF = join(tmpdir(), 'sec567-' + Date.now() + '.db');
const env = {...process.env, RESEND_API_KEY: '', PORT, DB_FILE: DBF, ADMIN_EMAIL: '', EMAIL_VERIFY_REQUIRED: '0', APP_SECRET: SECRET, REGISTER_PER_HOUR: '1000'};
const start = () => spawn('node', ['server.js'], {env, stdio: 'ignore'});
const stop = srv => new Promise(r => { srv.once('exit', r); srv.kill(); });
const macFor = s => createHmac('sha256', SECRET).update(s).digest('hex');
const post = (p, b) => fetch(B + '/api' + p, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(b)});

test('5: طلب رمز جديد لا يُصفّر عداد المحاولات الخاطئة', async () => {
  let srv = start(); await waitForHealth(PORT, srv); await stop(srv);
  const db = new DatabaseSync(DBF); db.exec('PRAGMA busy_timeout=5000');
  const uid = Number(db.prepare("INSERT INTO users(name,email,pass,city,role,account_type,email_verified) VALUES('r','r@t.sa','x:y','','user','client',1)").run().lastInsertRowid);
  db.close();
  srv = start(); await waitForHealth(PORT, srv);
  try {
    await post('/forgot', {email: 'r@t.sa'});
    const d = new DatabaseSync(DBF); d.exec('PRAGMA busy_timeout=5000');
    d.prepare("UPDATE reset_codes SET code_hash=? WHERE user_id=?").run(macFor('7777:' + uid), uid); d.close();
    for (let i = 0; i < 5; i++) await post('/reset-code', {email: 'r@t.sa', code: '0000'});
    await post('/forgot', {email: 'r@t.sa'});
    const d2 = new DatabaseSync(DBF); d2.exec('PRAGMA busy_timeout=5000');
    d2.prepare("UPDATE reset_codes SET code_hash=? WHERE user_id=?").run(macFor('7777:' + uid), uid); d2.close();
    const r = await post('/reset-code', {email: 'r@t.sa', code: '7777'});
    assert.equal(r.status, 400, 'بعد 5 محاولات خاطئة لا يُقبل الرمز حتى لو طُلب رمز جديد');
  } finally { await stop(srv); }
});

test('6: تسجيل بريد مسجّل مسبقًا يعيد خطأ مفهوم لا 500', async () => {
  let srv = start(); await waitForHealth(PORT, srv);
  try {
    const body = {name: 'تكرار', email: 'dup@t.sa', password: 'password123', city: '', phone: '0555555555', terms: true, age: true, account_type: 'client'};
    const a = await post('/register', body);
    assert.equal(a.status, 200);
    const b = await post('/register', {...body, phone: '0566666666'});
    assert.notEqual(b.status, 500);
    assert.equal(b.status, 400);
  } finally { await stop(srv); }
});

test('7: الطلبات غير المسجّلة محدودة بحد أدنى أقل', async () => {
  let srv = start(); await waitForHealth(PORT, srv);
  try {
    let last = 0;
    for (let i = 0; i < 620; i++) { const r = await fetch(B + '/api/skills'); last = r.status; if (last === 429) break; }
    assert.equal(last, 429, 'يجب أن يظهر 429 قبل 620 طلبًا من زائر غير مسجّل');
  } finally { await stop(srv); }
});
