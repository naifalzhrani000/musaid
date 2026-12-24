// نسبة الزيارة والتسجيل إلى حملة الإعلان: تُحفظ عندنا فقط، ولا تُحسب الزيارة مرتين
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {readFileSync} from 'node:fs';
import {randomBytes, createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {waitForHealth} from './itest/wait-ready.mjs';

const PORT = 3994, DBF = join(tmpdir(), `ad-source-${Date.now()}.db`), BASE = `http://localhost:${PORT}/api`;
const env = {...process.env, RESEND_API_KEY: '', VAPID_PUBLIC_KEY: '', PORT, DB_FILE: DBF, BACKUP_DIR: join(tmpdir(), 'ad-source-none'), APP_SECRET: 'ad-source-test'};
const db = f => { const d = new DatabaseSync(DBF); d.exec('PRAGMA busy_timeout=5000'); try { return f(d); } finally { d.close(); } };
const post = (path, body, ua = 'phone-1') => fetch(BASE + path, {method: 'POST', headers: {'content-type': 'application/json', 'user-agent': ua}, body: JSON.stringify(body)});
const TT = {ad_source: 'tiktok', ad_campaign: 'dammam-1'};
let srv, admin, n = 0;
const register = extra => post('/register', {name: 'عميل إعلان', email: `ad${++n}@t.sa`, password: '12345678', terms: 1, age: 1, phone: '05' + String(10000000 + n), city: 'الدمام', ...extra});
const ads = async () => (await (await fetch(BASE + '/admin/dashboard?days=1', {headers: {cookie: 'sid=' + admin}})).json()).visitors;

before(async () => {
  srv = spawn('node', ['server.js'], {env, stdio: 'ignore'}); await waitForHealth(PORT, srv);
  admin = randomBytes(32).toString('hex');
  db(d => {
    const id = d.prepare("INSERT INTO users(name,email,pass,city,role,email_verified,age_ok) VALUES('مدير','boss@t.sa','x:y','الدمام','admin',1,1)").run().lastInsertRowid;
    d.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(admin).digest('hex'), id, Date.now() + 3600e3);
  });
});
after(() => new Promise(r => { srv.once('exit', r); srv.kill(); }));

test('الزيارة: من رجع من إعلان في اليوم نفسه يُنسب إليه ولا يُعدّ مرتين', async () => {
  await post('/visit', {}); await post('/visit', TT); await post('/visit', {ad_source: 'snapchat', ad_campaign: 'x'});
  await post('/visit', TT, 'phone-2'); await post('/visit', {}, 'phone-3');
  const v = await ads();
  assert.equal(v.total, 3);
  assert.deepEqual(v.ads, [{source: 'tiktok', campaign: 'dammam-1', visits: 2, signups: 0, contacted: 0}]);
});

test('التسجيل: يُنسب إلى حملته، ومن راسل محلًا يُعدّ، والعادي والمحل خارج الحساب', async () => {
  const first = await register(TT), cookie = first.headers.getSetCookie().map(x => x.split(';')[0]).join('; ');
  assert.equal(first.status, 200); assert.equal((await register(TT)).status, 200);
  assert.equal((await (await fetch(BASE + '/me/export', {headers: {cookie}})).json()).profile.ad_campaign, 'dammam-1');   // نسخة بياناته تشمل ما حفظناه
  assert.equal((await register({})).status, 200);
  db(d => {
    const [a, b] = d.prepare("SELECT id FROM users WHERE ad_source='tiktok' ORDER BY id").all().map(r => r.id);
    d.prepare("INSERT INTO direct_messages(from_id,to_id,body) VALUES(?,?,'سلام'),(?,?,'متى تجي؟')").run(a, b, a, b);
    d.prepare("INSERT INTO users(name,email,pass,city,account_type,ad_source) VALUES('محل','shop@t.sa','x:y','الدمام','helper','tiktok')").run();
  });
  assert.deepEqual((await ads()).ads, [{source: 'tiktok', campaign: 'dammam-1', visits: 2, signups: 2, contacted: 1}]);
});

test('رابط عبث به أحد: لا يمنع التسجيل، ولا يُحفظ منه رمز', async () => {
  assert.equal((await register({ad_source: '<script>', ad_campaign: 'x'})).status, 200);
  assert.equal((await register({ad_source: 'Snapchat', ad_campaign: '<b>شتاء</b> ' + 'ط'.repeat(99)})).status, 200);
  const rows = db(d => d.prepare('SELECT ad_source s,ad_campaign c FROM users ORDER BY id DESC LIMIT 2').all());
  assert.equal(rows[0].s, 'snapchat'); assert.equal(rows[0].c.length, 60); assert.doesNotMatch(rows[0].c, /[<>/]/);
  assert.equal(rows[1].s, null);
});

test('الرابط: الحملة فقط تُحسب إعلانًا، لا رابط الحساب في إنستقرام', () => {
  const app = readFileSync(new URL('./public/app.js', import.meta.url), 'utf8');
  const code = app.slice(app.indexOf('const AD_KEY='), app.indexOf('const adInfo='));
  const read = search => new Function('location', 'localStorage', code + ';return adNow')({search}, {setItem() {}});
  assert.deepEqual(read('?utm_source=tiktok&utm_campaign=dammam-1&ttclid=x'), {ad_source: 'tiktok', ad_campaign: 'dammam-1'});
  assert.deepEqual(read('?ttclid=x'), {ad_source: 'tiktok', ad_campaign: ''});
  assert.deepEqual(read('?ScCid=x'), {ad_source: 'snapchat', ad_campaign: ''});
  for (const s of ['', '?ref=5', '?utm_source=ig&utm_medium=social&utm_content=link_in_bio&fbclid=x']) assert.equal(read(s), null);
});
