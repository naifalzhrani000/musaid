// نسخة الإدارة الاحتياطية لا يجوز أن تُخزَّن في المتصفح
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes, createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {waitForHealth} from './itest/wait-ready.mjs';

const PORT = 3998, B = `http://localhost:${PORT}`;
const DBF = join(tmpdir(), 'backup-cache-' + Date.now() + '.db');
const env = {...process.env, RESEND_API_KEY: '', PORT, DB_FILE: DBF, ADMIN_EMAIL: '', EMAIL_VERIFY_REQUIRED: '0'};
const start = () => spawn('node', ['server.js'], {env, stdio: 'ignore'});
const stop = srv => new Promise(r => { srv.once('exit', r); srv.kill(); });

test('نسخة الإدارة تُرسل بـ no-store', async () => {
  // تشغيل أولي لإنشاء الجداول، ثم إضافة مدير وجلسة مباشرة
  let srv = start(); await waitForHealth(PORT, srv); await stop(srv);
  const db = new DatabaseSync(DBF);
  db.exec('PRAGMA busy_timeout=5000');
  const uid = Number(db.prepare("INSERT INTO users(name,email,pass,city,role,account_type,email_verified) VALUES('admin','admin@t.sa','x:y','','admin','client',1)").run().lastInsertRowid);
  const tok = randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(tok).digest('hex'), uid, Date.now() + 3600e3);
  db.close();

  srv = start(); await waitForHealth(PORT, srv);
  try {
    const r = await fetch(B + '/api/admin/backup', {headers: {cookie: 'sid=' + tok}});
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.ok((await r.arrayBuffer()).byteLength > 1000, 'الملف يحوي قاعدة بيانات');
    const csv = await fetch(B + '/api/admin/export?type=users', {headers: {cookie: 'sid=' + tok}});
    assert.equal(csv.status, 200);
    assert.equal(csv.headers.get('cache-control'), 'no-store', 'ملفات التصدير تحمل بيانات المستخدمين');
    const w = new DatabaseSync(DBF); w.exec('PRAGMA busy_timeout=5000');
    const fid = Number(w.prepare("INSERT INTO attachments(user_id,mime,data) VALUES(?,'image/png',?)").run(uid, Buffer.from('صورة')).lastInsertRowid); w.close();
    const img = await fetch(B + '/api/files/' + fid, {headers: {cookie: 'sid=' + tok}});
    assert.equal(img.status, 200);
    assert.equal(img.headers.get('cache-control'), 'private, no-cache', 'الصورة الخاصة يُسأل عنها الخادم كل مرة');
  } finally { await stop(srv); }
});
