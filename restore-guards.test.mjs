// حمايات الاستعادة والإشعارات: لا يُستعاد إلا ملف سليم فيه مدير، وتُلغى الجلسات بعده، ولا يُرسل الخادم إلا لخدمات إشعارات معروفة
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes, createHash} from 'node:crypto';
import {readFileSync, writeFileSync, readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {waitForHealth} from './itest/wait-ready.mjs';

const PORT = 3988, B = `http://localhost:${PORT}`, STAMP = Date.now();
const DBF = join(tmpdir(), `restore-guards-${STAMP}.db`), BACKUPS = join(tmpdir(), `restore-guards-${STAMP}`);
const env = {...process.env, RESEND_API_KEY: '', PORT, DB_FILE: DBF, BACKUP_DIR: BACKUPS, ADMIN_EMAIL: 'owner@t.sa', EMAIL_VERIFY_REQUIRED: '1', APP_SECRET: 'guards-test', PUSH_ALLOWED_HOSTS: ''};
const start = () => spawn('node', ['server.js'], {env, stdio: 'ignore'});
const stop = s => new Promise(r => { s.once('exit', r); s.kill(); });
const tok = randomBytes(32).toString('hex');
let srv, backup;

const raw = (path, method = 'GET', body) => fetch(B + '/api' + path, {method, headers: {'content-type': 'application/json', cookie: 'sid=' + tok}, body: body ? JSON.stringify(body) : undefined});
const call = async (...a) => { const r = await raw(...a); return {s: r.status, j: await r.json().catch(() => ({}))}; };
const preview = buf => call('/admin/restore/preview', 'POST', {data: buf.toString('base64')});
const open = () => { const d = new DatabaseSync(DBF); d.exec('PRAGMA busy_timeout=5000'); return d; };
const addUser = (d, name, email, role) => Number(d.prepare("INSERT INTO users(name,email,pass,city,role,account_type,email_verified) VALUES(?,?,'x:y','',?,'client',1)").run(name, email, role).lastInsertRowid);

before(async () => {
  const s = start(); await waitForHealth(PORT, s); await stop(s);
  const d = open(), id = addUser(d, 'صاحب المنصة', 'owner@t.sa', 'admin');
  d.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(tok).digest('hex'), id, Date.now() + 3600e3);
  d.close();
  srv = start(); await waitForHealth(PORT, srv);
  backup = Buffer.from(await (await raw('/admin/backup')).arrayBuffer());
});
after(async () => { if (srv) await stop(srv); });

test('عناوين الإشعارات: خدمات المتصفحات المعروفة فقط', async () => {
  const {pushEndpointOk, sendWebPush} = await import('./src/push-crypto.js');
  for (const ep of ['https://fcm.googleapis.com/fcm/send/a', 'https://jmt17.google.com/fcm/send/a', 'https://web.push.apple.com/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://wns2-par02p.notify.windows.com/w/?token=a']) assert.equal(pushEndpointOk(ep), true, ep);
  for (const ep of ['http://fcm.googleapis.com/a', 'https://127.0.0.1/a', 'https://[::1]/a', 'https://localhost/a', 'https://fcm.googleapis.com.evil.test/a', 'https://evilfcm.googleapis.com.test/a', 'https://xfcm.googleapis.com/a', 'https://u:p@fcm.googleapis.com/a', 'https://fcm.googleapis.com:8443/a', 'not a url', '', null]) assert.equal(pushEndpointOk(ep), false, String(ep));
  await assert.rejects(sendWebPush({endpoint: 'https://127.0.0.1/a', p256dh: 'a', auth: 'b'}, 'x', {}), /غير مسموح/, 'اشتراك قديم محفوظ لا يُرسل إليه');
  const keys = {p256dh: 'a', auth: 'b'};
  assert.equal((await call('/push/subscribe', 'POST', {endpoint: 'https://169.254.169.254/latest', keys})).s, 400);
  assert.equal((await call('/push/subscribe', 'POST', {endpoint: 'https://jmt17.google.com/fcm/send/abc', keys})).s, 200);
});

test('استعادة: ملف تالف أو ناقص أو بلا مدير يُرفض', async () => {
  const broken = Buffer.from(backup); broken.fill(0xff, 4096 * 3, 4096 * 9);
  const r = await preview(broken);
  assert.equal(r.s, 400); assert.match(r.j.error, /تالف/);
  const variant = (name, sql) => { const f = join(tmpdir(), `restore-guards-${STAMP}-${name}.db`); writeFileSync(f, backup); const d = new DatabaseSync(f); d.exec(sql); d.close(); return readFileSync(f); };
  const noAdmin = await preview(variant('no-admin', "UPDATE users SET role='user',email='x'||id||'@t.sa'"));
  assert.equal(noAdmin.s, 400); assert.match(noAdmin.j.error, /حساب مدير/);
  assert.equal((await preview(variant('no-audit', 'DROP TABLE audit_log'))).s, 400);
  assert.equal((await call('/admin/restore/apply', 'POST', {confirm: 'استعادة'})).s, 400, 'لا يُعتمد ملف مرفوض');
});

test('استعادة سليمة: تعود البيانات وتُلغى الجلسات القديمة', async () => {
  const d = open(); addUser(d, 'بعد النسخة', 'later@t.sa', 'user'); d.close();
  assert.equal((await call('/admin/stats')).s, 200);
  const p = await preview(backup);
  assert.equal(p.s, 200); assert.equal(p.j.counts.users, 1);
  const gone = new Promise(r => srv.once('exit', r));
  assert.equal((await call('/admin/restore/apply', 'POST', {confirm: 'استعادة'})).s, 200);
  await gone;
  srv = start(); await waitForHealth(PORT, srv);
  assert.equal((await call('/admin/stats')).s, 401, 'الجلسة موجودة داخل النسخة لكنها أُلغيت');
  const e = open();
  assert.equal(e.prepare('SELECT COUNT(*) n FROM users').get().n, 1, 'عادت بيانات النسخة');
  assert.equal(e.prepare('SELECT COUNT(*) n FROM sessions').get().n, 0);
  e.close();
  assert.ok(readdirSync(BACKUPS).some(f => f.startsWith('pre-restore-')), 'حُفظت نسخة أمان قبل الاستعادة');
});
