// صفحة الشكاوى في الإدارة: تعرض كل أنواع البلاغات (حساب، تقييم، رسالة) ولا تتعطل بسبب بلاغ واحد
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes, createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {waitForHealth} from './itest/wait-ready.mjs';

const PORT = 3989, DBF = join(tmpdir(), `reports-page-${Date.now()}.db`);
const env = {...process.env, RESEND_API_KEY: '', PORT, DB_FILE: DBF, BACKUP_DIR: join(tmpdir(), 'reports-page-b'), ADMIN_EMAIL: 'owner@t.sa', APP_SECRET: 'reports-page-test'};
const start = () => spawn('node', ['server.js'], {env, stdio: 'ignore'});
const stop = s => new Promise(r => { s.once('exit', r); s.kill(); });
const db = f => { const d = new DatabaseSync(DBF); d.exec('PRAGMA busy_timeout=5000'); try { return f(d); } finally { d.close(); } };
const ids = {}, tok = {};
let srv;

const call = async (who, path, method = 'GET', body) => {
  const r = await fetch(`http://localhost:${PORT}/api${path}`, {method, headers: {'content-type': 'application/json', cookie: 'sid=' + tok[who]}, body: body ? JSON.stringify(body) : undefined});
  return {s: r.status, j: await r.json().catch(() => ({}))};
};

before(async () => {
  const s = start(); await waitForHealth(PORT, s); await stop(s);
  db(d => {
    const add = d.prepare("INSERT INTO users(name,email,pass,city,role,account_type,helper_type,perms,email_verified,age_ok) VALUES(?,?,'x:y','الدمام',?,?,?,?,1,1)");
    for (const [k, name, role, type, perms] of [['owner', 'صاحب المنصة', 'admin', 'client', ''], ['support', 'موظف الدعم', 'staff', 'client', 'support'], ['cust', 'سارة', 'user', 'client', ''], ['shop', 'محل النور', 'user', 'helper', '']]) {
      ids[k] = Number(add.run(name, k + '@t.sa', role, type, type === 'helper' ? 'establishment' : '', perms).lastInsertRowid);
      tok[k] = randomBytes(32).toString('hex');
      d.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(tok[k]).digest('hex'), ids[k], Date.now() + 3600e3);
    }
    ids.job = Number(d.prepare("INSERT INTO agreements(a_id,b_id,amount,description,status) VALUES(?,?,100,'صيانة','completed')").run(ids.cust, ids.shop).lastInsertRowid);
    ids.msg = Number(d.prepare("INSERT INTO direct_messages(from_id,to_id,body) VALUES(?,?,'حوّل لي المبلغ مباشرة')").run(ids.shop, ids.cust).lastInsertRowid);
    ids.rate = Number(d.prepare("INSERT INTO ratings(agreement_id,rater_id,ratee_id,stars,comment) VALUES(?,?,?,1,'تأخر كثيرًا')").run(ids.job, ids.cust, ids.shop).lastInsertRowid);
  });
  srv = start(); await waitForHealth(PORT, srv);
});
after(async () => { if (srv) await stop(srv); });

test('بلاغ عن رسالة أو تقييم أو حساب: تظهر كلها للمدير وموظف الدعم', async () => {
  for (const [who, type, id] of [['cust', 'message', ids.msg], ['shop', 'rating', ids.rate], ['cust', 'user', ids.shop]]) assert.equal((await call(who, '/report', 'POST', {type, id, reason: 'سبب البلاغ'})).s, 200, type);
  for (const who of ['owner', 'support']) {
    const r = await call(who, '/admin/reports'); assert.equal(r.s, 200, who);
    assert.deepEqual(Object.fromEntries(r.j.map(x => [x.type, x.info])), {message: 'رسالة من محل النور', rating: 'تقييم 1 من 5 على محل النور: تأخر كثيرًا', user: 'محل النور'});
    assert.ok(!JSON.stringify(r.j).includes('حوّل لي المبلغ'), 'نص الرسالة يُقرأ من صفحة المحادثة فقط، وفتحها يُسجَّل');
  }
  assert.equal((await call('cust', '/admin/reports')).s, 403);
});

test('فتح المحادثة المبلَّغ عنها يُسجَّل، والبلاغ يبقى ظاهرًا إذا حُذف ما يخصه', async () => {
  const id = (await call('owner', '/admin/reports')).j.find(x => x.type === 'message').id;
  assert.equal((await call('support', `/admin/reports/${id}/conversation`)).j.messages[0].body, 'حوّل لي المبلغ مباشرة');
  assert.equal(db(d => d.prepare("SELECT detail t FROM audit_log WHERE action='chat_view' ORDER BY id DESC").get().t), 'report:' + id);
  db(d => { d.prepare('DELETE FROM direct_messages WHERE id=?').run(ids.msg); d.prepare('DELETE FROM ratings WHERE id=?').run(ids.rate); });
  const r = await call('owner', '/admin/reports'); assert.equal(r.s, 200); assert.equal(r.j.length, 3);
});
