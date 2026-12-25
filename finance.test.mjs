// أرقام المالية والمحاسبة: تسجيل السداد، والاسترداد بعد الشكوى، والفواتير، ونصيب المشرف، والشهر بتوقيت السعودية
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes, createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {waitForHealth} from './itest/wait-ready.mjs';

const PORT = 3987, DBF = join(tmpdir(), `finance-${Date.now()}.db`);
const env = {...process.env, RESEND_API_KEY: '', PORT, DB_FILE: DBF, BACKUP_DIR: join(tmpdir(), 'finance-b'), ADMIN_EMAIL: 'owner@t.sa', EMAIL_VERIFY_REQUIRED: '1', APP_SECRET: 'finance-test'};
const start = () => spawn('node', ['server.js'], {env, stdio: 'ignore'});
const stop = s => new Promise(r => { s.once('exit', r); s.kill(); });
const db = f => { const d = new DatabaseSync(DBF); d.exec('PRAGMA busy_timeout=5000'); try { return f(d); } finally { d.close(); } };
const one = (sql, ...a) => db(d => ({...d.prepare(sql).get(...a)}));
const ids = {}, tok = {};
let srv;

const raw = (who, path, method = 'GET', body) => fetch(`http://localhost:${PORT}/api${path}`, {method, headers: {'content-type': 'application/json', cookie: 'sid=' + tok[who]}, body: body ? JSON.stringify(body) : undefined});
const call = async (...a) => { const r = await raw(...a); return {s: r.status, j: await r.json().catch(() => ({}))}; };
const ok = async (...a) => { const r = await call(...a); assert.equal(r.s, 200, a.slice(0, 3).join(' ') + ' ' + JSON.stringify(r.j)); return r.j; };
// اتفاق مقبول ثم «تم استلام المبلغ كاش»: عمولة 10%
const cash = async amount => {
  const id = Number(db(d => d.prepare("INSERT INTO agreements(a_id,b_id,amount,description,status) VALUES(?,?,?,'صيانة','agreed')").run(ids.cust, ids.shop, amount).lastInsertRowid));
  await ok('shop', `/agreements/${id}/cash-received`, 'POST'); return id;
};
// ومعها فاتورة قديمة: المنصة لم تعد تصدر فواتير للعمولة، وما صدر قبل ذلك يبقى يتبع حالة عمولته
const job = async amount => {
  const id = await cash(amount), c = commission(id);
  db(d => d.prepare('INSERT INTO platform_invoices(number,helper_id,amount,commission_ids) VALUES(?,?,?,?)').run('PI-2025-' + id, ids.shop, c.amount, JSON.stringify([c.id]))); return id;
};
const commission = id => one('SELECT * FROM agreement_commissions WHERE agreement_id=?', id);
const settle = () => ok('owner', `/admin/helpers/${ids.shop}/settle-dues`, 'POST');
// شكوى العميل ثم قراران من مديرين مختلفين
const lose = async (id, decision = 'not_proven') => {
  await ok('cust', `/agreements/${id}/complaint`, 'POST', {reason: 'لم تكتمل'});
  await ok('owner', `/admin/disputes/${id}/decide`, 'POST', {decision, note: 'لم يثبت الإنجاز'});
  await ok('manager', `/admin/disputes/${id}/review`, 'POST', {decision});
};
const month = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 7);
const acc = (m = month()) => ok('owner', '/admin/accounting?month=' + m);
const csv = async (type, m = month()) => { const r = await raw('owner', `/admin/accounting/export?month=${m}&type=${type}`); assert.equal(r.status, 200, type); return (await r.text()).replace(/^\ufeff/, '').split('\r\n'); };
const invoiceOf = async id => { const c = commission(id).id; const n = db(d => d.prepare('SELECT id,commission_ids FROM platform_invoices').all()).find(x => JSON.parse(x.commission_ids).includes(c)).id; return (await ok('shop', '/helper/platform-invoices')).find(x => x.id === n); };
const money = async () => { const s = (await ok('owner', '/admin/regions')).regions[0].supervisor; return [s.earned, s.paid, s.payable]; };

before(async () => {
  const s = start(); await waitForHealth(PORT, s); await stop(s);
  db(d => {
    const add = d.prepare("INSERT INTO users(name,email,pass,city,role,account_type,helper_type,cr_verified,email_verified,age_ok) VALUES(?,?,'x:y','الدمام',?,?,?,1,1,1)");
    for (const [k, name, role, type] of [['owner', 'صاحب المنصة', 'admin', 'client'], ['manager', 'مدير', 'admin', 'client'], ['cust', 'عميل', 'user', 'client'], ['shop', 'محل النور', 'user', 'helper']]) {
      ids[k] = Number(add.run(name, k + '@t.sa', role, type, type === 'helper' ? 'establishment' : '').lastInsertRowid);
      tok[k] = randomBytes(32).toString('hex');
      d.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(tok[k]).digest('hex'), ids[k], Date.now() + 3600e3);
    }
  });
  srv = start(); await waitForHealth(PORT, srv);
  // المحل مسجّل عن طريق مشرف منطقة نسبته 2%
  await ok('owner', '/admin/regions', 'POST', {name: 'الشاطئ', city: 'الدمام', target: 5, sup_name: 'سالم', sup_phone: '0551234567', sup_email: '', pct: 2});
  db(d => { const a = d.prepare('SELECT id,region_id FROM sup_assignments').get(); d.prepare("UPDATE users SET sup_region_id=?,sup_assignment_id=?,sup_at=datetime('now') WHERE id=?").run(a.region_id, a.id, ids.shop); });
});
after(async () => { if (srv) await stop(srv); });

const J = {};
test('تسجيل سداد المحل: تُسدَّد العمولات والفواتير ويُرفع الإيقاف', async () => {
  J.a = await job(500); J.b = await job(300); J.c = await job(200);
  assert.equal(one('SELECT cash_hold h FROM users WHERE id=?', ids.shop).h, 1, 'ثلاث عمولات غير مسددة توقف المحل');
  assert.deepEqual([(await invoiceOf(J.a)).status, (await acc()).payables], ['unpaid', 100]);
  assert.equal((await settle()).settled, 3);
  assert.equal(one('SELECT cash_hold h FROM users WHERE id=?', ids.shop).h, 0, 'يعود المحل للعمل بعد السداد');
  const inv = await ok('shop', '/helper/platform-invoices');
  assert.deepEqual(inv.map(x => x.status), ['paid', 'paid', 'paid'], 'الفاتورة لا تبقى «غير مسددة»');
  assert.ok(inv.every(x => x.paid_at)); assert.deepEqual(Object.keys(inv[0]).sort(), ['amount', 'id', 'issued_at', 'number', 'paid_at', 'status']);
  assert.equal(one("SELECT admin_id a FROM audit_log WHERE action='settle_dues' ORDER BY id DESC").a, ids.owner, 'السجل يذكر من سجّل السداد');
  assert.deepEqual([(await acc()).income, (await acc()).payables], [100, 0]);
});

test('شكوى يخسرها المحل بعد السداد: تظهر العمولة للاسترداد ثم تُغلق', async () => {
  assert.deepEqual(await money(), [20, 0, 20], 'نصيب المشرف 2% من شغل اليد');
  const sup = (await ok('owner', '/admin/regions')).regions[0].supervisor.id;
  await ok('owner', `/admin/regions/payout/${sup}`, 'POST', {amount: 20});
  await lose(J.a);
  assert.equal(commission(J.a).status, 'refund_due');
  const row = (await ok('owner', '/admin/agreement-commissions')).find(x => x.status === 'refund_due');
  assert.deepEqual([row?.id, row?.amount, row?.helper], [commission(J.a).id, 50, 'محل النور'], 'قائمة الاسترداد ليست فارغة');
  assert.equal((await acc()).income, 50, 'العمولة المستردة ليست إيرادًا');
  assert.deepEqual(await money(), [10, 20, 0], 'ينخفض نصيب المشرف ولا يصير سالبًا');
  await ok('owner', `/admin/agreement-commissions/${row.id}/refunded`, 'POST');
  assert.ok(!(await ok('owner', '/admin/agreement-commissions')).some(x => x.status === 'refund_due'));
  assert.equal((await invoiceOf(J.a)).status, 'refunded');
  assert.equal((await call('owner', `/admin/agreement-commissions/${row.id}/refunded`, 'POST')).s, 400, 'لا تُسترد مرتين');
});

test('ما صُرف للمشرف زيادة يُخصم من نصيبه التالي', async () => {
  J.d = await job(1000); await settle();
  assert.deepEqual(await money(), [30, 20, 10], '20 جديدة ناقص 10 صُرفت عن عمولة استُردت');
});

test('شكوى يخسرها المحل قبل السداد: تُلغى العمولة وفاتورتها', async () => {
  J.e = await job(400); await lose(J.e, 'partial');
  assert.equal(commission(J.e).status, 'void');
  assert.equal((await invoiceOf(J.e)).status, 'void');
  assert.deepEqual([(await acc()).payables, (await ok('owner', '/admin/platform-invoices')).find(x => x.amount === 40).status], [0, 'void']);
});

test('المحاسبة: عدد الفواتير ومجموعها وملفها', async () => {
  const a = await acc();
  assert.deepEqual([a.invoices, a.invoices_total], [3, 150], 'ثلاث سارية، دون الملغاة والمستردة');
  assert.equal(a.reconciled, true);
  const l = await csv('invoices');
  assert.equal(l.length, 6, 'العناوين وخمس فواتير'); assert.match(l[0], /رقم الفاتورة.*المساعد.*المبلغ.*الحالة/);
  for (const [w, n] of [['مسددة', 3], ['ملغاة', 1], ['مستردة', 1]]) assert.equal(l.filter(x => x.split(',').includes(w)).length, n, w);
  assert.equal((await call('owner', `/admin/accounting/export?month=${month()}&type=other`)).s, 400);
  assert.equal((await call('shop', `/admin/accounting/export?month=${month()}&type=invoices`)).s, 403);
});

test('قرار الشكوى يرفع إيقاف المحل إن زال سببه، ولا يوقف محلًا لم يكن موقوفًا', async () => {
  const hold = () => one('SELECT cash_hold h FROM users WHERE id=?', ids.shop).h, set = v => db(d => d.prepare('UPDATE users SET cash_hold=? WHERE id=?').run(v, ids.shop));
  const l = []; for (const n of [100, 110, 120, 130]) l.push(await job(n));
  assert.equal(hold(), 1); set(0);
  await lose(l[0]); assert.equal(hold(), 0, 'بقيت ثلاث عمولات غير مسددة ولم يكن موقوفًا');
  set(1); await lose(l[1]); assert.equal(hold(), 0, 'بقيت عمولتان فيعود للعمل');
});

test('عمولة المنصة: بالسالب في المحفظة حتى السداد، بلا فاتورة ولا إيقاف', async () => {
  const due = async who => { const w = await ok(who, '/wallet'); return [w.agr_due, w.agr_items.map(x => [x.amount, x.labor_amount])]; };
  const invoices = () => one('SELECT COUNT(*) n FROM platform_invoices').n, notes = async () => (await ok('shop', '/notifications')).map(x => x.text + ' ' + x.link);
  await settle(); const old = invoices();
  assert.deepEqual(await due('shop'), [0, []]);
  await cash(100);
  await ok('cust', `/direct/${ids.shop}`, 'POST', {body: 'السلام عليكم'});
  for (const labor of [200, 150, 90]) {
    const {id} = await ok('shop', `/direct/${ids.cust}/start-task`, 'POST');
    await ok('shop', `/agreements/${id}/arrived`, 'POST'); await ok('cust', `/agreements/${id}/finish-task`, 'POST'); await ok('shop', `/agreements/${id}/labor`, 'POST', {labor});
  }
  assert.deepEqual(await due('shop'), [54, [[9, 90], [15, 150], [20, 200], [10, null]]]);
  assert.deepEqual(await due('cust'), [0, []], 'العمولة على المحل وحده');
  assert.equal(invoices(), old, 'لا فاتورة، لا عند شغل اليد ولا عند استلام الكاش');
  assert.equal(one('SELECT cash_hold h FROM users WHERE id=?', ids.shop).h, 0, 'تذكير فقط');
  const n = await notes(); assert.equal(n.filter(x => x.includes('وتبقى بالسالب في محفظتك حتى السداد')).length, 3); assert.ok(!n.some(x => x.includes('فاتورة')));
  const admin = async () => (await ok('owner', `/admin/users/${ids.shop}/profile`)).due, type = b => ok('owner', `/admin/users/${ids.shop}/account-type`, 'POST', b);
  await type({account_type: 'client'});
  assert.deepEqual([(await due('shop'))[0], await admin()], [54, true], 'لو صار الحساب عميلًا يبقى السالب، ويبقى زر تسجيل السداد في الإدارة');
  await settle(); assert.equal(await admin(), false);
  await type({account_type: 'helper', helper_type: 'establishment', category_ids: [one('SELECT id FROM skill_categories LIMIT 1').id]});
  assert.deepEqual(await due('shop'), [0, []], 'يعود الرصيد إلى الصفر');
  assert.equal((await notes())[0], 'تم تسجيل سداد عمولاتك المستحقة لدى المنصة #/wallet');
});

test('الشهر بتوقيت السعودية لا بتوقيت غرينتش', async () => {
  db(d => { d.prepare("INSERT INTO expenses(title,amount,category,by_id,created_at) VALUES('إيجار أبريل',70,'إيجار',?,'2026-03-31 22:30:00')").run(ids.owner);
    d.prepare("INSERT INTO agreement_commissions(agreement_id,helper_id,amount,status,created_at,paid_at) SELECT id,?,15,'settled','2026-03-20 10:00:00','2026-03-31 21:30:00' FROM (SELECT ? id)").run(ids.shop, Number(d.prepare("INSERT INTO agreements(a_id,b_id,amount,description,status) VALUES(?,?,150,'صيانة','completed')").run(ids.cust, ids.shop).lastInsertRowid)); });
  assert.deepEqual([(await acc('2026-03')).expenses, (await acc('2026-03')).income], [0, 0]);
  assert.deepEqual([(await acc('2026-04')).expenses, (await acc('2026-04')).income, (await acc('2026-04')).reconciled], [70, 15, true]);
  assert.ok((await csv('journal', '2026-04')).some(x => x.startsWith('2026-04-01 01:30:00,')), 'التاريخ في الملف بتوقيت السعودية');
});

test('المصروف يُحسب في يوم دفعه لا يوم تسجيله', async () => {
  const day = n => new Date(Date.now() + 3 * 3600e3 + n * 864e5).toISOString().slice(0, 10), was = (await acc()).expenses;
  const add = (amount, date) => call('owner', '/admin/expenses', 'POST', {title: 'استضافة', amount, category: 'تقنية', date});
  for (const [amount, date] of [[40, '2025-10-31'], [7, day(0)], [3]]) assert.equal((await add(amount, date)).s, 200, date);
  assert.deepEqual([(await acc('2025-10')).expenses, (await acc()).expenses - was], [40, 10], 'بلا تاريخ يُحسب اليوم');
  assert.ok((await csv('journal', '2025-10')).some(x => x.startsWith('2025-10-31 ')));
  for (const bad of ['2026-02-31', '31/10/2025', '2019-12-31', '0202-10-31', day(1)]) assert.equal((await add(5, bad)).s, 400, bad);
});

test('الأرقام شهرًا بشهر: قيمة الأعمال والرصيد غير المسدد، بلا أسماء', async () => {
  db(d => {
    const g = d.prepare("INSERT INTO agreements(a_id,b_id,amount,total_amount,description,status,created_at,updated_at,completed_at) VALUES(?,?,?,?,'صيانة',?,?,?,?)");
    const c = d.prepare('INSERT INTO agreement_commissions(agreement_id,helper_id,amount,status,created_at,paid_at) VALUES(?,?,?,?,?,?)');
    const put = (amount, total, status, made, done, com) => { const id = Number(g.run(ids.cust, ids.shop, amount, total, status, made, done || made, done).lastInsertRowid); c.run(id, ids.shop, amount / 10, com, done || made, com === 'settled' ? '2026-01-05 10:00:00' : null); };
    put(200, 260, 'completed', '2025-11-20 10:00:00', '2025-11-30 22:30:00', 'settled'); // أول ديسمبر بتوقيت السعودية، ومعه قطع بـ60
    put(100, null, 'completed', '2025-11-09 10:00:00', '2025-11-10 10:00:00', 'due');
    put(900, null, 'cancelled', '2025-11-15 10:00:00', null, 'void');
  });
  const l = await csv('monthly'), row = m => l.find(x => x.startsWith(m + ',')), a = await acc(), all = row('المجموع').split(',').map(Number);
  assert.equal(l[0].split(',').length, 11); assert.ok(l[1].startsWith('2025-10,'), 'يبدأ من أول حركة');
  assert.deepEqual(['2025-10', '2025-11', '2025-12', '2026-01', '2026-02'].map(row), [
    '2025-10,0,0,0,0,0,0,0,0,40,-40', '2025-11,0,0,3,1,100,10,0,10,0,0', '2025-12,0,0,0,1,260,20,0,30,0,0', '2026-01,0,0,0,0,0,0,20,10,0,20', '2026-02,0,0,0,0,0,0,0,10,0,0'], 'والسالب رقم لا نص');
  assert.deepEqual(row(month()).split(',').slice(4).map(Number).filter((_, i) => i !== 2), [a.works.n, a.works.value, a.income, a.payables, a.expenses, a.profit], 'مثل صفحة المحاسبة');
  const sum = one("SELECT COUNT(*) n,SUM(COALESCE(total_amount,amount)) v FROM agreements WHERE status='completed'"), due = one("SELECT SUM(amount) v FROM agreement_commissions WHERE status='due'").v;
  assert.deepEqual([all[1], all[2], all[4], all[5], all[8]], [1, 1, sum.n, sum.v, due]); assert.deepEqual(a.works_all, {n: sum.n, value: sum.v});
  assert.ok(!/محل النور|عميل(?!ا)|صاحب المنصة|سالم|@/.test(l.join('\n')), 'لا اسم ولا بريد');
  assert.deepEqual((await csv('monthly', '2025-11')).slice(1, 4).map(x => x.split(',')[0]), ['2025-10', '2025-11', 'المجموع'], 'حتى الشهر المختار');
});
