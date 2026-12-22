// الثغرات المفتوحة من المراجعة: حماية حسابات الإدارة، المحادثة المحظورة، بحث الدعم، رقم الجوال المكرر
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes, createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {waitForHealth} from './itest/wait-ready.mjs';

const PORT = 3993, B = `http://localhost:${PORT}`;
const DBF = join(tmpdir(), 'open-vulns-' + Date.now() + '.db');
const env = {...process.env, RESEND_API_KEY: '', PORT, DB_FILE: DBF, ADMIN_EMAIL: 'owner@t.sa', EMAIL_VERIFY_REQUIRED: '0', APP_SECRET: 'open-test', REGISTER_PER_HOUR: '1000'};
const start = () => spawn('node', ['server.js'], {env, stdio: 'ignore'});
const stop = srv => new Promise(r => { srv.once('exit', r); srv.kill(); });
const sha = s => createHash('sha256').update(s).digest('hex');
let srv, ids = {}, tok = {};

const call = (who, path, method = 'GET', body) => fetch(B + '/api' + path, {
  method, headers: {'content-type': 'application/json', ...(tok[who] ? {cookie: 'sid=' + tok[who]} : {})},
  body: body ? JSON.stringify(body) : undefined,
}).then(async r => ({s: r.status, j: await r.json().catch(() => ({}))}));

before(async () => {
  let s = start(); await waitForHealth(PORT, s); await stop(s);
  const db = new DatabaseSync(DBF); db.exec('PRAGMA busy_timeout=5000');
  const mk = (key, name, email, role, phone, perms = '') => {
    const id = Number(db.prepare("INSERT INTO users(name,email,pass,city,role,account_type,email_verified,phone,perms) VALUES(?,?,'x:y','',?,'client',1,?,?)").run(name, email, role, phone, perms).lastInsertRowid);
    const t = randomBytes(32).toString('hex');
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(t), id, Date.now() + 3600e3);
    ids[key] = id; tok[key] = t;
  };
  mk('A', 'مدير أول', 'a@t.sa', 'admin', '0500000001');
  mk('B', 'مدير ثانٍ', 'b@t.sa', 'admin', '0500000002');
  mk('O', 'صاحب المنصة', 'owner@t.sa', 'admin', '0500000007');
  mk('D', 'مدير ثالث', 'd@t.sa', 'admin', '0500000008');
  mk('S', 'دعم', 's@t.sa', 'staff', '0500000003', 'support');
  mk('C', 'عميل', 'c@t.sa', 'user', '0500000004');
  mk('P', 'محظِر', 'p@t.sa', 'user', '0500000005');
  mk('Q', 'محظور', 'q@t.sa', 'user', '0500000006');
  db.prepare("INSERT INTO direct_messages(from_id,to_id,body) VALUES(?,?,'رسالة قبل الحظر')").run(ids.Q, ids.P);
  db.prepare('INSERT INTO blocks(blocker_id,blocked_id) VALUES(?,?)').run(ids.P, ids.Q);
  db.prepare("INSERT INTO reports(reporter_id,type,target_id,reason) VALUES(?,?,?,?)").run(ids.C, 'user', ids.B, 'بلاغ اختباري');
  db.close();
  srv = start(); await waitForHealth(PORT, srv);
});
after(async () => { if (srv) await stop(srv); });

test('لا يغيّر مدير كلمة مرور مدير آخر', async () => {
  const r = await call('A', `/admin/users/${ids.B}/password`, 'POST', {password: 'newpass123', reason: 'اختبار'});
  assert.equal(r.s, 403);
});

test('صاحب المنصة وحده يغيّر كلمة مرور مدير آخر', async () => {
  const r = await call('O', `/admin/users/${ids.D}/password`, 'POST', {password: 'ownerset123', reason: 'استعادة حساب مدير'});
  assert.equal(r.s, 200);
});

test('لا يعطّل مدير حسابًا إداريًا آخر من مسار التفعيل', async () => {
  const r = await call('A', `/admin/users/${ids.B}/active`, 'POST', {active: false, reason: 'اختبار'});
  assert.equal(r.s, 403);
  const db = new DatabaseSync(DBF); const u = db.prepare('SELECT active FROM users WHERE id=?').get(ids.B); db.close();
  assert.equal(u.active, 1);
});

test('إخفاء البلاغ لا يعطّل حسابًا إداريًا', async () => {
  const db = new DatabaseSync(DBF); const rep = db.prepare('SELECT id FROM reports WHERE target_id=?').get(ids.B); db.close();
  const r = await call('A', `/admin/reports/${rep.id}/resolve`, 'POST', {note: 'ملاحظة', hide: true});
  assert.equal(r.s, 403);
  const d2 = new DatabaseSync(DBF); const u = d2.prepare('SELECT active FROM users WHERE id=?').get(ids.B); d2.close();
  assert.equal(u.active, 1);
});

test('المحظِر لا يرى رسائل من حظره', async () => {
  const r = await call('P', `/direct/${ids.Q}`);
  assert.equal(r.s, 200);
  assert.deepEqual(r.j.messages, []);
});

test('بحث الدعم لا يعيد قائمة شاملة من حرف واحد', async () => {
  const r = await call('S', '/admin/users?q=a');
  assert.equal(r.s, 200);
  assert.equal(r.j.length, 0);
});

test('رقم جوال مكرر يعيد رسالة عامة لا تكشف وجود الرقم', async () => {
  const r = await call('A', '/register', 'POST', {name: 'جديد', email: 'new@t.sa', password: 'password123', city: '', phone: '0500000004', terms: true, age: true, account_type: 'client'});
  assert.equal(r.s, 400);
  assert.ok(!String(r.j.error).includes('مسجّل'), 'الرسالة لا يجوز أن تؤكد وجود الرقم');
});

test('المدير يستطيع تغيير كلمة مرور مستخدم عادي، وتبقى المسارات السليمة تعمل', async () => {
  const r = await call('A', `/admin/users/${ids.C}/password`, 'POST', {password: 'newpass123', reason: 'اختبار مشروع'});
  assert.equal(r.s, 200);
  const d = await call('S', '/admin/users?q=عميل');
  assert.equal(d.s, 200);
  assert.ok(d.j.find(u => u.email === 'c@t.sa'), 'البحث بثلاثة أحرف يعمل');
});

test('لا ينزع مدير صلاحية مدير آخر، وصاحب المنصة يستطيع', async () => {
  const r = await call('A', `/admin/users/${ids.B}/role`, 'POST', {role: 'user', reason: 'اختبار'});
  assert.equal(r.s, 403, 'وإلا نُزعت صلاحيته ثم غُيّرت كلمة مروره');
  const db = new DatabaseSync(DBF); const u = db.prepare('SELECT role FROM users WHERE id=?').get(ids.B); db.close();
  assert.equal(u.role, 'admin');
  assert.equal((await call('O', `/admin/users/${ids.D}/role`, 'POST', {role: 'user', reason: 'إنهاء الصلاحية'})).s, 200);
});

test('استعادة نسخة احتياطية لصاحب المنصة فقط', async () => {
  assert.equal((await call('A', '/admin/restore/preview', 'POST', {data: 'eA=='})).s, 403);
  assert.equal((await call('A', '/admin/restore/apply', 'POST', {confirm: 'استعادة'})).s, 403);
  assert.equal((await call('O', '/admin/restore/apply', 'POST', {confirm: 'خطأ'})).s, 400, 'صاحب المنصة يصل إلى خطوة التأكيد');
});

test('الدعم لا يستعرض كل المستخدمين ببحث فارغ، والمدير يراهم', async () => {
  assert.deepEqual((await call('S', '/admin/users?q=')).j, []);
  assert.deepEqual((await call('S', '/admin/users')).j, []);
  assert.ok((await call('A', '/admin/users?q=')).j.length >= 8);
});

test('بريد مكرر يعيد الرسالة العامة نفسها', async () => {
  const body = {name: 'جديد', password: 'password123', city: '', terms: true, age: true, account_type: 'client'};
  const mail = await call('A', '/register', 'POST', {...body, email: 'c@t.sa', phone: '0500000099'});
  const phone = await call('A', '/register', 'POST', {...body, email: 'new2@t.sa', phone: '0500000004'});
  assert.equal(mail.s, 400);
  assert.equal(mail.j.error, phone.j.error);
});

test('المحظور لا تصله الرسائل أيضًا، وتعود للطرفين بعد رفع الحظر', async () => {
  const q = await call('Q', `/direct/${ids.P}`);
  assert.equal(q.j.blocked, true);
  assert.deepEqual(q.j.messages, []);
  const list = async who => (await call(who, '/chats')).j[0].body;
  assert.deepEqual([await list('P'), await list('Q')], ['', ''], 'ولا في سطر المعاينة بقائمة المحادثات');
  assert.equal((await call('P', '/block', 'POST', {user_id: ids.Q, blocked: false})).s, 200);
  assert.equal((await call('P', `/direct/${ids.Q}`)).j.messages.length, 1, 'الرسائل محفوظة ولم تُحذف');
  assert.equal(await list('P'), 'رسالة قبل الحظر');
});

test('قائمة المحادثات تخفي رقم الجوال قبل الاتفاق كما تخفيه المحادثة، وتظهره بعده', async () => {
  const db = new DatabaseSync(DBF); db.exec('PRAGMA busy_timeout=5000');
  db.prepare('INSERT INTO direct_messages(from_id,to_id,body) VALUES(?,?,?)').run(ids.C, ids.P, 'رقمي 0555123456');
  const seen = async () => { const l = (await call('P', '/chats')).j.find(x => x.peer === ids.C), d = (await call('P', `/direct/${ids.C}`)).j.messages.at(-1); assert.equal(l.body, d.body, 'المعاينة مثل المحادثة'); return l.body; };
  assert.ok(!(await seen()).includes('0555123456'));
  db.prepare("INSERT INTO agreements(a_id,b_id,amount,description,status) VALUES(?,?,100,'اتفاق','agreed')").run(ids.C, ids.P); db.close();
  assert.ok((await seen()).includes('0555123456'));
});
