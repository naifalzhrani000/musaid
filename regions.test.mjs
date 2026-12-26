// مشرفو المناطق: النسبة والتسجيل بالرمز، وصفحة المشرف، ومنعه من لوحة الإدارة، وحساب نصيبه
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {waitForHealth} from './itest/wait-ready.mjs';

const PORT = 3985, B = `http://localhost:${PORT}`, PW = 'test-only-123';
const DBF = join(tmpdir(), 'regions-' + Date.now() + '.db');
const env = {...process.env, RESEND_API_KEY: '', PORT, DB_FILE: DBF, ADMIN_EMAIL: 'admin@t.sa', ADMIN_SETUP_TOKEN: 'x', REGISTER_PER_HOUR: '1000', LAUNCH_CITIES: 'الدمام', APP_URL: 'https://muslh.com/'};
delete env.EMAIL_VERIFY_REQUIRED;
const start = async (more = {}) => { const p = spawn('node', ['server.js'], {env: {...env, ...more}, stdio: 'ignore'}); await waitForHealth(PORT, p); return p; };
const stop = p => new Promise(r => { p.once('exit', r); p.kill(); });
const db = f => { const d = new DatabaseSync(DBF); d.exec('PRAGMA busy_timeout=5000'); try { return f(d); } finally { d.close(); } };
const verify = email => db(d => d.prepare('UPDATE users SET email_verified=1 WHERE email=?').run(email));

let srv, seq = 0, cats;
const phone = () => '05' + String(60000000 + ++seq);
const client = () => { let ck = ''; return async (p, m = 'GET', b) => { const r = await fetch(B + '/api' + p, {method: m, headers: {'content-type': 'application/json', cookie: ck}, body: b ? JSON.stringify(b) : undefined}); ck = r.headers.get('set-cookie')?.split(';')[0] || ck; return {s: r.status, j: await r.json().catch(() => ({}))}; }; };
// ينشئ حسابًا ويفعّل بريده، ويعيد جلسته ونتيجة التسجيل
const signup = async (key, extra = {}, verified = true) => { const c = client(), email = key + '@t.sa'; c.res = await c('/register', 'POST', {name: 'اسم ' + key, email, password: PW, terms: 1, age: 1, phone: phone(), city: 'الدمام', ...extra}); if (verified) verify(email); if (c.res.s === 200) c.id = (await c('/me')).j.user.id; return c; };
const shop = (key, code, extra = {}) => signup(key, {region: code, helper_type: 'establishment', category_ids: [cats[0].id], ...extra});
// مهمة كاملة بين عميل ومحل، والعمولة تصبح مستحقة بعد تسجيل شغل اليد
const job = async (cu, sh, labor) => {
  await cu('/direct/' + sh.id, 'POST', {body: 'السلام عليكم'});
  const r = await sh(`/direct/${cu.id}/start-task`, 'POST'); assert.equal(r.s, 200, JSON.stringify(r.j));
  assert.equal((await sh(`/agreements/${r.j.id}/arrived`, 'POST')).s, 200);
  assert.equal((await cu(`/agreements/${r.j.id}/finish-task`, 'POST')).s, 200);
  const l = await sh(`/agreements/${r.j.id}/labor`, 'POST', {labor}); assert.equal(l.s, 200, JSON.stringify(l.j));
  return r.j.id;
};
let adm;
const addRegion = async (name, sup, more = {}) => { const r = await adm('/admin/regions', 'POST', {name, city: 'الدمام', target: 5, sup_name: 'مشرف ' + name, sup_phone: '0551234567', sup_email: sup ? sup + '@t.sa' : '', pct: 2, ...more}); assert.equal(r.s, 200, JSON.stringify(r.j)); return r.j; };
const regionRow = async id => (await adm('/admin/regions')).j.regions.find(r => r.id === id);
const moneyOf = async c => (await c('/supervisor/regions')).j.regions[0].money;

before(async () => { srv = await start(); adm = await signup('admin'); assert.equal((await adm('/me')).j.user.role, 'admin'); cats = (await adm('/skills')).j.categories; });
after(() => { srv?.kill(); });

test('إضافة منطقة: القيم الافتراضية والأرقام العربية ورفض المدخلات الخاطئة', async () => {
  const base = {name: 'حي الشاطئ', city: 'الدمام', target: '٢٠', sup_name: 'سالم', sup_phone: '0551112223', sup_email: 'One@T.sa', pct: ''};
  const r = await adm('/admin/regions', 'POST', base);
  assert.equal(r.s, 200); assert.match(r.j.code, /^\d{5}$/);
  const row = await regionRow(r.j.id);
  assert.equal(row.target, 20); assert.equal(row.active, 1);
  assert.equal(row.supervisor.pct, 2, 'النسبة 2% إذا تُركت فارغة');
  assert.equal(row.supervisor.email, 'one@t.sa'); assert.equal(row.supervisor.page, 'waiting');
  assert.equal((await adm('/admin/regions')).j.base, 'https://muslh.com');
  for (const [bad, code] of [[{}, 409], [{name: 'أ'}, 400], [{name: 'م1', city: 'مدينة غير موجودة'}, 400], [{name: 'م2', target: -1}, 400], [{name: 'م3', target: 2.5}, 400], [{name: 'م4', sup_phone: '123'}, 400], [{name: 'م5', sup_email: 'ليس بريدًا'}, 400], [{name: 'م6', sup_email: 'a"b<x>@t.sa'}, 400], [{name: 'م7', pct: 11}, 400], [{name: 'م8', pct: -1}, 400], [{name: 'م9', pct: 'abc'}, 400]])
    assert.equal((await adm('/admin/regions', 'POST', {...base, ...bad})).s, code, JSON.stringify(bad));
  assert.equal((await adm('/admin/regions')).j.regions.length, 1, 'لا تُضاف منطقة من طلب مرفوض');
  assert.ok((await adm('/admin/audit')).j.some(x => x.action === 'region_add'));
});

test('صفحة الرمز العامة: اسم المنطقة والمشرف فقط، دون جواله أو بريده', async () => {
  const g = await addRegion('حي العامة', 'pub', {sup_phone: '0559998887'}), anon = client();
  const r = await anon('/join/' + g.code);
  assert.deepEqual(r.j, {code: g.code, region: 'حي العامة', city: 'الدمام', active: true, supervisor: 'مشرف حي العامة'});
  assert.equal((await anon('/join/00000')).s, 404); assert.equal((await anon('/join/123')).s, 404);
  await anon(`/join/${g.code}/scan`, 'POST'); await anon('/join/00000/scan', 'POST');
  assert.equal((await regionRow(g.id)).scans, 1, 'فتح الصفحة يُحسب للمنطقة الصحيحة فقط');
  await adm(`/admin/regions/${g.id}/active`, 'POST', {active: false});
  await anon(`/join/${g.code}/scan`, 'POST');
  assert.equal((await anon('/join/' + g.code)).j.active, false); assert.equal((await regionRow(g.id)).scans, 1);
});

test('تسجيل محل بالرمز: يُحسب للمشرف، ومدينته مدينة المنطقة، والرمز الخاطئ أو المتوقف لا ينشئ حسابًا', async () => {
  const g = await addRegion('حي التسجيل', 'regsup');
  const s = await shop('rs1', g.code, {city: 'الرياض', account_type: 'client'});
  assert.equal(s.res.s, 200, JSON.stringify(s.res.j));
  const me = (await s('/me')).j; assert.equal(me.user.city, 'الدمام'); assert.equal(me.user.account_type, 'helper'); assert.equal(me.supervisor, false);
  await shop('rs2', [...g.code].map(d => String.fromCharCode(0x660 + +d)).join(''));
  let row = await regionRow(g.id); assert.equal(row.total, 2, 'الرمز يُقبل بالأرقام العربية أيضًا'); assert.equal(row.supervisor.shops, 2); assert.equal(row.month_total, 2);
  for (const code of ['00000', '12', 'abcde']) { const x = await shop('bad' + code, code); assert.equal(x.res.s, 400, code); assert.match(x.res.j.error, /رمز المنطقة غير صحيح/); }
  await adm(`/admin/regions/${g.id}/active`, 'POST', {active: false});
  const st = await shop('stopped', g.code); assert.equal(st.res.s, 400); assert.match(st.res.j.error, /متوقف/);
  assert.equal(db(d => d.prepare("SELECT COUNT(*) n FROM users WHERE email LIKE 'bad%' OR email='stopped@t.sa'").get().n), 0, 'لا يبقى حساب من تسجيل مرفوض');
  await adm(`/admin/regions/${g.id}/active`, 'POST', {active: true}); assert.equal((await shop('resumed', g.code)).res.s, 200);
  const plain = await signup('plainshop', {account_type: 'helper', helper_type: 'company', category_ids: [cats[0].id]}); assert.equal(plain.res.s, 200);
  row = await regionRow(g.id); assert.equal(row.total, 3, 'المحل الذي سجّل دون رمز لا يُحسب لأحد');
});

test('حساب عميل يتحول إلى محل بالرمز مرة واحدة، والمحل القائم وحسابات الإدارة والمشرفين لا تُنسب', async () => {
  const g = await addRegion('حي التحويل', 'convsup'), body = {name: 'ورشة التحويل', helper_type: 'establishment', category_ids: [cats[0].id]};
  const c = await signup('conv'); const url = `/join/${g.code}/shop`;
  assert.equal((await client()(url, 'POST', body)).s, 401);
  assert.equal((await c(url, 'POST', {...body, helper_type: 'individual'})).s, 400); assert.equal((await c(url, 'POST', {...body, category_ids: []})).s, 400);
  assert.equal((await c('/me')).j.user.account_type, 'client', 'الطلب المرفوض لا يغيّر الحساب');
  assert.equal((await c(url, 'POST', body)).s, 200); assert.equal((await c('/me')).j.user.account_type, 'helper');
  assert.equal((await c(url, 'POST', body)).s, 409, 'لا يُنسب مرتين');
  const old = await signup('oldshop', {account_type: 'helper', helper_type: 'company', category_ids: [cats[0].id]});
  assert.equal((await old(url, 'POST', body)).s, 409, 'المحل المسجّل من قبل لا يُنسب لمشرف');
  assert.equal((await adm(url, 'POST', body)).s, 403); assert.equal((await (await signup('convsup'))(url, 'POST', body)).s, 403);
  assert.equal((await regionRow(g.id)).total, 1);
});

test('الهدف يُحسب بالمحلات الموثّقة، ويصل المشرف إشعار بالتسجيل والتوثيق', async () => {
  const g = await addRegion('حي الهدف', 'goal'), sup = await signup('goal');
  const a = await shop('g1', g.code, {cr_number: '1010101010'}), b = await shop('g2', g.code);
  let v = (await sup('/supervisor/regions')).j.regions[0];
  assert.deepEqual([v.month_total, v.month_verified, v.target], [2, 0, 5]);
  assert.deepEqual(v.shops.map(s => s.state).sort(), ['missing', 'review']);
  assert.equal((await adm(`/admin/cr/${a.id}/verify`, 'POST', {decision: 'approve'})).s, 200);
  assert.equal((await adm(`/admin/cr/${b.id}/verify`, 'POST', {decision: 'reject'})).s, 200);
  v = (await sup('/supervisor/regions')).j.regions[0];
  assert.deepEqual([v.month_total, v.month_verified, v.verified], [2, 1, 1]);
  assert.deepEqual(v.shops.map(s => s.state).sort(), ['rejected', 'verified']);
  const notes = db(d => d.prepare('SELECT text FROM notifications WHERE user_id=?').all(sup.id)).map(n => n.text).join('\n');
  assert.match(notes, /سجّل محل جديد عن طريقك/); assert.match(notes, /تم توثيق محل/); assert.match(notes, /لم يُقبل السجل التجاري/);
});

test('صفحة المشرف: لا تفتح قبل تفعيل البريد، ولا تعرض إلا منطقته، ولا تكشف معرّفات ولا دخل المحلات', async () => {
  const g1 = await addRegion('حي الأول', 'supa'), g2 = await addRegion('حي الثاني', 'supb');
  await shop('p1', g1.code); await shop('p2', g2.code);
  const a = await signup('supa', {}, false);
  assert.equal((await a('/supervisor/regions')).s, 403, 'من سجّل ببريد المشرف دون تفعيله لا يرى شيئًا'); assert.equal((await a('/me')).j.supervisor, false);
  assert.equal((await regionRow(g1.id)).supervisor.page, 'unverified');
  verify('supa@t.sa'); const b = await signup('supb');
  assert.equal((await a('/me')).j.supervisor, true); assert.equal((await a('/me')).j.user.role, 'user', 'المشرف ليس مديرًا');
  assert.equal((await regionRow(g1.id)).supervisor.page, 'open');
  const ra = await a('/supervisor/regions'), rb = await b('/supervisor/regions');
  assert.deepEqual(ra.j.regions.map(r => r.name), ['حي الأول']); assert.deepEqual(rb.j.regions.map(r => r.name), ['حي الثاني']);
  assert.deepEqual(ra.j.regions[0].shops.map(s => s.name), ['اسم p1']);
  assert.deepEqual(Object.keys(ra.j.regions[0].shops[0]).sort(), ['at', 'by_admin', 'city', 'completed', 'mine', 'name', 'phone', 'sections', 'state']);
  assert.equal((await client()('/supervisor/regions')).s, 401); assert.equal((await (await signup('stranger'))('/supervisor/regions')).s, 403);
});

test('المشرف مرفوض في كل مسارات الإدارة دون استثناء', async () => {
  await addRegion('حي المنع', 'deny'); const sup = await signup('deny'); assert.equal((await sup('/supervisor/regions')).s, 200);
  const main = readFileSync('server.js', 'utf8'), files = ['server.js', ...[...main.matchAll(/import '\.\/(src\/routes\/[\w-]+\.js)'/g)].map(m => m[1])]; // الملفات المفعّلة في الخادم فقط
  const routes = files.flatMap(f => [...readFileSync(f, 'utf8').matchAll(/route\('([A-Z]+)','(\/admin[^']*)'/g)].map(m => [m[1], m[2].replace(/\([^)]*\)/g, '1')]));
  assert.ok(files.length > 10 && routes.length > 90, 'عدد المسارات المقروءة: ' + routes.length);
  const open = [];
  for (const [m, p] of routes) { const r = await sup(p, m, m === 'GET' ? undefined : {}); if (r.s !== 403) open.push(`${m} ${p} → ${r.s}`); }
  assert.deepEqual(open, []);
});

test('نصيب المشرف 2% من شغل اليد: قيد التحصيل، ثم مستحق بعد سداد المحل، ثم يُصرف ويُقيَّد مصروفًا', async () => {
  const g = await addRegion('حي النسبة', 'pay'), sup = await signup('pay'), s = await shop('m1', g.code), cu = await signup('mcu');
  const f0 = (await adm('/admin/finance')).j;
  await job(cu, s, 500);
  assert.deepEqual(await moneyOf(sup), {pending: 10, earned: 0, paid: 0, payable: 0});
  assert.equal((await adm('/admin/finance')).j.income, f0.income, 'لا دخل قبل السداد');
  const aid = (await regionRow(g.id)).supervisor.id, pay = b => adm('/admin/regions/payout/' + aid, 'POST', b);
  assert.equal((await pay({amount: 1})).s, 400, 'لا يُصرف قبل أن يسدد المحل');
  assert.equal((await adm(`/admin/helpers/${s.id}/settle-dues`, 'POST')).s, 200);
  assert.deepEqual(await moneyOf(sup), {pending: 0, earned: 10, paid: 0, payable: 10});
  let f = (await adm('/admin/finance')).j;
  assert.equal(f.income - f0.income, 50, 'العمولة المسددة تدخل في الإيرادات'); assert.equal(f.sup_payable - f0.sup_payable, 10);
  for (const amount of [0, -5, 'abc', 10.01]) assert.equal((await pay({amount})).s, 400, String(amount));
  assert.equal((await pay({amount: '٤', note: 'تحويل بنكي'})).s, 200); assert.equal((await pay({amount: 6})).s, 200); assert.equal((await pay({amount: 1})).s, 400);
  assert.deepEqual(await moneyOf(sup), {pending: 0, earned: 10, paid: 10, payable: 0});
  f = (await adm('/admin/finance')).j; assert.equal(f.profit - f0.profit, 40, 'يبقى للمنصة 8% من شغل اليد'); assert.equal(f.sup_payable, f0.sup_payable);
  const month = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 7), acc = (await adm('/admin/accounting?month=' + month)).j;
  assert.equal(acc.reconciled, true); assert.ok(acc.income >= 50);
  const d = (await adm(`/admin/regions/${g.id}/shops`)).j; assert.equal(d.shops[0].share, 10); assert.deepEqual(d.payouts.map(p => p.amount), [6, 4]);
});

test('تعديل النسبة يخص المهام القادمة، والنسبة صفر لا تنشئ نصيبًا، وحذف الطلب يحذف نصيبه', async () => {
  const g = await addRegion('حي التعديل', 'edit'), sup = await signup('edit'), s = await shop('e1', g.code), cu = await signup('ecu');
  const first = await job(cu, s, 100); assert.equal((await moneyOf(sup)).pending, 2);
  const edit = pct => adm('/admin/regions/' + g.id, 'POST', {name: 'حي التعديل', city: 'الدمام', target: 9, sup_name: 'مشرف', sup_phone: '0551234567', sup_email: 'edit@t.sa', pct});
  assert.equal((await edit('2.5')).s, 200); await job(cu, s, 100); assert.equal((await moneyOf(sup)).pending, 4.5);
  assert.equal((await edit(0)).s, 200); await job(cu, s, 100); assert.equal((await moneyOf(sup)).pending, 4.5);
  assert.equal((await adm('/admin/orders/' + first, 'DELETE')).s, 200); assert.equal((await moneyOf(sup)).pending, 2.5);
  assert.equal((await regionRow(g.id)).target, 9);
});

test('تغيير المشرف: الرمز نفسه يبقى، والتسجيلات الجديدة للبديل، ونسبة السابق تتوقف ويبقى له ما استحقه', async () => {
  const g = await addRegion('حي البديل', 'olds'), old = await signup('olds'), s1 = await shop('c1', g.code), cu = await signup('ccu');
  await job(cu, s1, 100); await adm(`/admin/helpers/${s1.id}/settle-dues`, 'POST');
  assert.equal((await adm(`/admin/regions/${g.id}/supervisor`, 'POST', {sup_name: 'البديل', sup_phone: '0557654321', sup_email: 'news@t.sa', pct: 3})).s, 200);
  assert.equal((await old('/supervisor/regions')).s, 403, 'السابق تُغلق صفحته فورًا'); assert.equal((await old('/me')).j.supervisor, false);
  const nw = await signup('news'), s2 = await shop('c2', g.code);
  await job(cu, s1, 100); await job(cu, s2, 100);
  const v = (await nw('/supervisor/regions')).j.regions[0];
  assert.equal(v.code, g.code); assert.equal(v.total, 2, 'يرى كل محلات المنطقة'); assert.deepEqual(v.shops.map(x => [x.name, x.mine]), [['اسم c2', true], ['اسم c1', false]]);
  assert.equal(v.money.pending, 3, 'نصيبه من المحل الذي سجّل عن طريقه فقط');
  let row = await regionRow(g.id); assert.equal(row.former.length, 1); assert.deepEqual([row.former[0].payable, row.former[0].pending], [2, 0], 'مهمة ما بعد التغيير لا تُحسب للسابق');
  assert.equal((await adm('/admin/regions/payout/' + row.former[0].id, 'POST', {amount: 2})).s, 200); assert.equal((await regionRow(g.id)).former.length, 0);
  assert.equal((await adm(`/admin/regions/${g.id}/supervisor`, 'POST', {end: true})).s, 200); assert.equal((await adm(`/admin/regions/${g.id}/supervisor`, 'POST', {end: true})).s, 400);
  assert.equal((await shop('c3', g.code)).res.s, 200, 'البطاقة المطبوعة تبقى صالحة دون مشرف');
  row = await regionRow(g.id); assert.equal(row.supervisor, null); assert.equal(row.total, 3);
});

test('صاحب المنصة وحده يضيف محلًا إلى حساب مشرف أو يزيله، ولا يضيع ما استحقه المشرف', async () => {
  const g = await addRegion('حي الإضافة', 'addsup'), other = await addRegion('حي آخر', 'othersup'), none = await addRegion('حي بلا مشرف', '');
  assert.equal((await adm(`/admin/regions/${none.id}/supervisor`, 'POST', {end: true})).s, 200);
  const sup = await signup('addsup'), cu = await signup('acu'), kind = {account_type: 'helper', helper_type: 'company', category_ids: [cats[0].id]};
  const a = await signup('free1', kind), b = await signup('free2', kind), url = `/admin/regions/${g.id}/shops`, add = (c, ids, to = url) => c(to, 'POST', {shop_ids: ids}), page = async c => (await c('/supervisor/regions')).j.regions[0];
  // مدير آخر وموظف والمشرف نفسه: لا يضيفون ولا يزيلون ولا يرون قائمة المحلات
  const second = await signup('second'), staff = await signup('stf');
  db(d => { d.prepare("UPDATE users SET role='admin' WHERE id=?").run(second.id); d.prepare("UPDATE users SET role='staff',perms='support,finance' WHERE id=?").run(staff.id); });
  for (const c of [second, staff, sup, a]) { assert.equal((await add(c, [a.id])).s, 403); assert.equal((await c(`/admin/regions/${g.id}/free`)).s, 403); assert.equal((await c(`${url}/${a.id}`, 'DELETE')).s, 403); }
  assert.equal((await second(url)).j.owner, false); assert.equal((await adm(url)).j.owner, true);
  await job(cu, a, 100); assert.equal((await moneyOf(sup)).pending, 0, 'مهمة قبل الإضافة لا تُحسب للمشرف');
  // الرفض لا يترك إضافة ناقصة
  const free = (await adm(`/admin/regions/${g.id}/free`)).j; assert.ok([a.id, b.id].every(id => free.some(x => x.id === id && x.here === 0 && x.phone)));
  assert.equal((await add(adm, [])).s, 400); assert.equal((await add(adm, 'x')).s, 400); assert.equal((await add(adm, [a.id, 999999])).s, 404); assert.equal((await add(adm, [cu.id])).s, 404, 'حساب عميل ليس محلًا');
  assert.equal((await add(adm, [a.id], `/admin/regions/${none.id}/shops`)).s, 400, 'لا يُضاف محل إلى منطقة بلا مشرف');
  assert.equal((await page(sup)).total, 0);
  assert.equal((await add(adm, [a.id, String(b.id)])).s, 200); assert.equal((await add(adm, [a.id])).s, 409); assert.equal((await add(adm, [a.id], `/admin/regions/${other.id}/shops`)).s, 409, 'لا يُنقل من مشرف إلى آخر دون إزالته أولًا');
  let v = await page(sup); const s1 = v.shops.find(x => x.name === 'اسم free1');
  assert.equal(v.total, 2); assert.deepEqual([s1.by_admin, s1.phone, s1.at, s1.state, s1.mine], [1, '', null, 'other', true], 'صاحبه لم يسجّل بالرمز: يظهر منه ما يراه أي زائر فقط');
  assert.equal((await adm(url)).j.shops.find(x => x.id === a.id).phone.length, 10, 'المالك يرى الجوال');
  // النسبة من المهام بعد الإضافة، وتتوقف بعد الإزالة، ويبقى السابق
  await job(cu, a, 500); assert.equal((await moneyOf(sup)).pending, 10);
  assert.equal((await adm(`${url}/${a.id}`, 'DELETE')).s, 200); assert.equal((await adm(`${url}/${a.id}`, 'DELETE')).s, 404);
  await job(cu, a, 300); assert.equal((await moneyOf(sup)).pending, 10); assert.equal((await a('/me')).j.user.account_type, 'helper', 'حساب المحل باقٍ');
  await adm(`/admin/helpers/${a.id}/settle-dues`, 'POST'); assert.equal((await moneyOf(sup)).payable, 10);
  const d = (await adm(url)).j; assert.deepEqual([d.shops.map(x => x.name), d.gone], [['اسم free2'], 10]);
  const notes = db(x => x.prepare('SELECT text FROM notifications WHERE user_id=?').all(sup.id)).map(n => n.text).join('\n');
  assert.match(notes, /أضافت الإدارة إلى حسابك في منطقة حي الإضافة: اسم free1، اسم free2/); assert.match(notes, /أزالت الإدارة من حسابك في منطقة حي الإضافة: اسم free1/);
  // محل سجّل بالرمز قبل المشرف الحالي: يُسلَّم للمشرف الجديد، ويبقى جواله ظاهرًا لأنه سجّل بالرمز
  const c1 = await shop('coded', g.code); assert.equal((await adm(`/admin/regions/${g.id}/supervisor`, 'POST', {sup_name: 'الجديد', sup_phone: '0557654321', sup_email: 'newsup@t.sa'})).s, 200);
  const nw = await signup('newsup'); assert.equal((await adm(`/admin/regions/${g.id}/free`)).j.find(x => x.id === c1.id).here, 1);
  assert.equal((await add(adm, [c1.id])).s, 200); v = await page(nw); const s2 = v.shops.find(x => x.name === 'اسم coded'); assert.deepEqual([s2.mine, s2.by_admin, s2.phone.length], [true, 0, 10]);
  await job(cu, c1, 100); assert.equal((await moneyOf(nw)).pending, 2);
  assert.deepEqual(db(x => x.prepare("SELECT action,COUNT(*) n FROM audit_log WHERE action LIKE 'region_shop_%' GROUP BY action ORDER BY action").all()).map(r => [r.action, r.n]), [['region_shop_add', 2], ['region_shop_remove', 1]]);
});

test('الحذف للمنطقة الخالية فقط، والإيقاف لا يمس المحلات المسجلة', async () => {
  const empty = await addRegion('حي خالٍ', ''), used = await addRegion('حي مستخدم', ''); await shop('d1', used.code);
  await client()(`/join/${empty.code}/scan`, 'POST');
  assert.equal((await adm('/admin/regions/' + empty.id, 'DELETE')).s, 200); assert.equal((await client()('/join/' + empty.code)).s, 404);
  assert.equal((await adm('/admin/regions/' + used.id, 'DELETE')).s, 409); assert.equal((await adm('/admin/regions/999999', 'DELETE')).s, 404);
  await adm(`/admin/regions/${used.id}/active`, 'POST', {active: false}); const row = await regionRow(used.id); assert.equal(row.active, 0); assert.equal(row.total, 1);
});

// يعيد تشغيل الخادم، لذلك يبقى آخر اختبار
test('قاعدة قديمة بلا جداول المناطق: تُضاف دون مساس بالحسابات، ومع إيقاف تفعيل البريد لا تفتح صفحة المشرف لأحد', async () => {
  await stop(srv);
  const cols = ['sup_region_id', 'sup_assignment_id', 'sup_at'], count = () => db(d => ({users: d.prepare('SELECT COUNT(*) n FROM users').get().n, ag: d.prepare('SELECT COUNT(*) n FROM agreements').get().n, cm: d.prepare('SELECT COUNT(*) n, SUM(amount) s FROM agreement_commissions').get()}));
  const was = count();
  db(d => { d.exec('PRAGMA foreign_keys=OFF'); for (const t of ['sup_scans', 'sup_payouts', 'sup_shares', 'sup_assignments', 'sup_regions']) d.exec('DROP TABLE ' + t); d.exec('DROP INDEX IF EXISTS ' + d.prepare("SELECT name FROM sqlite_master WHERE type='index' AND sql LIKE '%users(sup_region_id)%'").get().name); for (const c of cols) d.exec('ALTER TABLE users DROP COLUMN ' + c); });
  srv = await start({EMAIL_VERIFY_REQUIRED: '0'});
  assert.deepEqual(count(), was);
  assert.equal(db(d => d.prepare("SELECT COUNT(*) n FROM pragma_table_info('users') WHERE name IN ('sup_region_id','sup_assignment_id','sup_at')").get().n), 3);
  const g = await addRegion('حي بعد الترقية', 'late'), s = await signup('late');
  assert.equal((await shop('l1', g.code)).res.s, 200); assert.equal((await regionRow(g.id)).total, 1);
  assert.equal((await s('/me')).j.supervisor, false); assert.equal((await s('/supervisor/regions')).s, 403);
});
