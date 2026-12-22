// رئيسية لوحة الإدارة: أرقام الفترة ومقارنتها بتوقيت السعودية، وقائمة ما ينتظر المدير، وملفات اللوحة
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes, createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {waitForHealth} from './itest/wait-ready.mjs';

const PORT = 3988, DBF = join(tmpdir(), `admin-home-${Date.now()}.db`), BASE = `http://localhost:${PORT}`;
const env = {...process.env, RESEND_API_KEY: '', VAPID_PUBLIC_KEY: '', PORT, DB_FILE: DBF, BACKUP_DIR: join(tmpdir(), 'admin-home-none'), ADMIN_EMAIL: 'owner@t.sa', APP_SECRET: 'admin-home-test'};
const start = () => spawn('node', ['server.js'], {env, stdio: 'ignore'});
const stop = s => new Promise(r => { s.once('exit', r); s.kill(); });
const db = f => { const d = new DatabaseSync(DBF); d.exec('PRAGMA busy_timeout=5000'); try { return f(d); } finally { d.close(); } };
const tok = {}, ids = {};
let srv;

const get = (who, path) => fetch(`${BASE}/api${path}`, {headers: who ? {cookie: 'sid=' + tok[who]} : {}});
const ok = async (who, path) => { const r = await get(who, path); assert.equal(r.status, 200, path); return r.json(); };
// يوم السعودية قبل عدد من الأيام، ووقت فيه مكتوبًا كما تحفظه القاعدة (بالتوقيت العالمي)
const day = ago => new Date(Date.now() + 3 * 3600e3 - ago * 864e5).toISOString().slice(0, 10);
const at = (ago, time) => new Date(Date.parse(`${day(ago)}T${time}Z`) - 3 * 3600e3).toISOString().slice(0, 19).replace('T', ' ');
const last = (list, n) => list.slice(-n);

before(async () => {
  const s = start(); await waitForHealth(PORT, s); await stop(s);
  db(d => {
    const user = d.prepare("INSERT INTO users(name,email,pass,city,role,account_type,helper_type,cr_number,cr_verified,email_verified,age_ok,created_at) VALUES(?,?,'x:y','الدمام',?,?,?,?,?,1,1,?)");
    const add = (k, role, type, helper, cr, verified, created) => { ids[k] = Number(user.run(k, k + '@t.sa', role, type, helper, cr, verified, created).lastInsertRowid); };
    add('owner', 'admin', 'client', '', null, 0, at(200, '10:00:00'));
    add('cust', 'user', 'client', '', null, 0, at(8, '10:00:00'));
    add('shop', 'user', 'helper', 'establishment', '1010101010', 1, at(200, '10:00:00'));
    add('waiting', 'user', 'helper', 'establishment', '2020202020', 0, at(0, '00:30:00'));
    add('person', 'user', 'helper', 'freelancer', null, 0, at(1, '23:30:00'));
    for (const k of Object.keys(ids)) {
      tok[k] = randomBytes(32).toString('hex');
      d.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(tok[k]).digest('hex'), ids[k], Date.now() + 3600e3);
    }
    // طلبات على حدود الأيام: نصف ساعة بعد منتصف الليل ونصف ساعة قبله
    const order = d.prepare("INSERT INTO agreements(a_id,b_id,amount,description,status,created_at,updated_at) VALUES(?,?,100,'صيانة',?,?,?)");
    const job = (status, created, updated = created) => Number(order.run(ids.cust, ids.shop, status, created, updated).lastInsertRowid);
    const done = [at(0, '00:30:00'), at(1, '23:30:00'), at(6, '00:00:00'), at(7, '23:59:00'), at(13, '00:00:00'), at(14, '23:59:00')].map(t => job('completed', t));
    // متعثرة: بانتظار القبول 4 أيام، وجارية 15 يومًا، وبانتظار التأكيد 8 أيام. والأخيرة ليست متعثرة
    job('pending', at(100, '10:00:00'), at(4, '10:00:00')); job('agreed', at(100, '10:00:00'), at(16, '10:00:00'));
    job('completion_requested', at(100, '10:00:00'), at(9, '10:00:00')); job('pending', at(100, '10:00:00'), at(1, '10:00:00'));
    const pay = d.prepare('INSERT INTO agreement_commissions(agreement_id,helper_id,amount,status,paid_at) VALUES(?,?,?,?,?)');
    pay.run(done[0], ids.shop, 10.25, 'paid', at(0, '00:10:00')); pay.run(done[1], ids.shop, 2.25, 'settled', at(3, '12:00:00'));
    pay.run(done[3], ids.shop, 7.5, 'paid', at(7, '23:50:00')); pay.run(done[4], ids.shop, 99, 'due', null);
    const visit = d.prepare('INSERT INTO site_visits(day,vid) VALUES(?,?)');
    for (const [ago, n] of [[0, 2], [1, 1], [8, 4]]) for (let i = 0; i < n; i++) visit.run(day(ago), `v${ago}-${i}`);
    const msg = d.prepare("INSERT INTO contact_messages(name,email,body,status) VALUES('زائر','v@t.sa','سؤال',?)");
    msg.run('new'); msg.run('new'); msg.run('replied');
    const find = d.prepare("INSERT INTO ai_findings(manager,kind,title,reason,status,dedupe_key) VALUES('guard','t','حالة','سبب',?,?)");
    find.run('pending', 'k1'); find.run('open', 'k2');
  });
  srv = start(); await waitForHealth(PORT, srv);
});
after(async () => { if (srv) await stop(srv); });

test('اليوم: يبدأ من منتصف الليل بتوقيت السعودية ويُقارن بأمس', async () => {
  const d = await ok('owner', '/admin/dashboard?days=1');
  assert.equal(d.days, 1);
  assert.deepEqual(d.labels, [6, 5, 4, 3, 2, 1, 0].map(day), 'الرسم يعرض آخر سبعة أيام');
  assert.deepEqual(last(d.series.requests, 2), [1, 1], 'طلب 11:30 مساءً لأمس وطلب 12:30 ليلًا لليوم');
  assert.deepEqual([d.totals.new_requests_period, d.prev.requests], [1, 1]);
  assert.deepEqual([d.totals.new_users_period, d.prev.users], [1, 1]);
  assert.deepEqual([d.totals.commissions_period, d.prev.profit], [10.25, 0]);
  assert.deepEqual([d.visitors.total, d.prev.visitors, last(d.series.visitors, 2)], [2, 1, [1, 2]]);
});

test('أسبوع: مجموع الرسم يساوي رقم البطاقة، والمقارنة بالأيام السبعة السابقة', async () => {
  const d = await ok('owner', '/admin/dashboard?days=7'), sum = l => l.reduce((a, b) => a + b, 0);
  assert.equal(d.labels.length, 7);
  assert.deepEqual([d.totals.new_requests_period, d.prev.requests], [3, 2], 'لا يدخل طلب اليوم الرابع عشر');
  assert.deepEqual([d.totals.commissions_period, d.prev.profit], [12.5, 7.5], 'العمولة المستحقة لا تُحسب محصّلة');
  assert.deepEqual([d.visitors.total, d.prev.visitors], [3, 4]);
  assert.deepEqual([sum(d.series.requests), sum(d.series.users), sum(d.series.profit), sum(d.series.visitors)], [d.totals.new_requests_period, d.totals.new_users_period, d.totals.commissions_period, d.visitors.total]);
});

test('الفترات المسموحة فقط، ولا تُفتح الأرقام لغير المدير', async () => {
  assert.equal((await ok('owner', '/admin/dashboard?days=90')).labels.length, 90);
  for (const q of ['', '?days=5', '?days=abc', '?days=-1']) assert.equal((await ok('owner', '/admin/dashboard' + q)).labels.length, 30, q);
  for (const path of ['/admin/dashboard?days=1', '/admin/monitor']) {
    assert.equal((await get('cust', path)).status, 403, path);
    assert.equal((await get('shop', path)).status, 403, path);
    assert.equal((await get(null, path)).status, 401, path);
  }
});

test('ما ينتظر المدير: الأعداد نفسها التي يعرضها كل قسم', async () => {
  const {alerts} = await ok('owner', '/admin/monitor');
  assert.deepEqual([alerts.contact_new, alerts.cr_pending, alerts.ai_pending], [2, 1, 1]);
  const stuck = await ok('owner', '/admin/orders?group=stuck');
  assert.equal(alerts.stuck, 3);
  assert.equal((stuck.rows || stuck).length, alerts.stuck);
  assert.equal((await ok('owner', '/admin/orders/summary')).stuck, alerts.stuck);
});

test('التنبيهات: تنبيهات الخادم منفصلة، وكل رابط يفتح قسمًا موجودًا في القائمة', async () => {
  const m = await ok('owner', '/admin/monitor'), src = readFileSync(new URL('./public/admin.js', import.meta.url), 'utf8');
  const keys = new Set([...src.slice(src.indexOf('const TABS=['), src.indexOf('];', src.indexOf('const TABS=['))).matchAll(/\['([a-z]+)'/g)].map(x => x[1]));
  assert.ok(keys.size >= 28, 'أقسام اللوحة: ' + keys.size);
  const tech = m.alerts_list.filter(x => x.tech).map(x => x.text).join(' | ');
  assert.match(tech, /لا توجد نسخة احتياطية بعد/); assert.match(tech, /البريد الإلكتروني غير مفعّل/);
  assert.ok(m.alerts_list.some(x => !x.tech && x.link === 'orders'), 'الطلبات المتأخرة عمل ينتظر المدير');
  assert.ok(m.events.length > 0);
  for (const x of [...m.alerts_list, ...m.events]) assert.ok(keys.has(x.link), `${x.text}: ${x.link}`);
});

test('ملفات اللوحة: التنسيق يُحمّل عند فتح اللوحة فقط وبرابط يتغير مع محتواه', async () => {
  const page = await (await fetch(BASE + '/')).text(), app = await (await fetch(BASE + '/app.js')).text();
  assert.ok(!page.includes('admin.css') && !page.includes('admin.js'), 'صفحة الزائر لا تحمّل ملفات الإدارة');
  for (const [name, type] of [['css', /text\/css/], ['js', /javascript/]]) {
    const link = app.match(new RegExp(`/admin\\.${name}\\?v=([a-f0-9]+)`));
    assert.ok(link, 'admin.' + name);
    const r = await fetch(BASE + link[0]), body = await r.text();
    assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), type);
    assert.equal(createHash('sha1').update(body).digest('hex').slice(0, 16), link[1]);
  }
});
