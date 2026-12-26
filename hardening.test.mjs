// إصلاحات فحص الأمان: كل اختبار يعيد محاولة ثغرة أُغلقت، ويتأكد أن الاستخدام العادي ما زال يعمل
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash, createHmac, randomBytes, scryptSync} from 'node:crypto';
import {existsSync, readFileSync} from 'node:fs';
import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {waitForHealth} from './itest/wait-ready.mjs';

const PORT = 3984, B = `http://localhost:${PORT}`, SECRET = 'hardening-secret', PASS = 'Sahih-Pass-1';
const DBF = join(tmpdir(), 'hard' + Date.now() + '.db'), MAILS = DBF + '.mails';
// البريد الخارج يُكتب في ملف بدل الإرسال، فنعدّ الرسائل دون اتصال بالإنترنت
const hook = 'data:text/javascript,' + encodeURIComponent(`import{appendFileSync}from'node:fs';globalThis.fetch=async(u,o)=>{appendFileSync(${JSON.stringify(MAILS)},JSON.stringify(JSON.parse(o.body).to)+'\\n');return new Response('{}',{status:200})}`);
let srv, db, cat;
const sha = s => createHash('sha256').update(s).digest('hex'), mac = s => createHmac('sha256', SECRET).update(s).digest('hex');
const passHash = (s => s + ':' + scryptSync(PASS, s, 64).toString('hex'))(randomBytes(16).toString('hex'));
const one = (q, ...a) => db.prepare(q).get(...a), run = (q, ...a) => db.prepare(q).run(...a);
const mails = to => existsSync(MAILS) ? readFileSync(MAILS, 'utf8').split('\n').filter(l => l.includes(`"${to}"`)).length : 0;
const wait = ms => new Promise(r => setTimeout(r, ms));
let seq = 0;
// مستخدم جاهز بجلسة مفتوحة
const mk = (o = {}) => {
  const n = ++seq, email = o.email || `u${n}@h.sa`, id = Number(run('INSERT INTO users(name,email,pass,city,role,account_type,email_verified,phone,helper_type) VALUES(?,?,?,?,?,?,?,?,?)',
    o.name || 'مستخدم ' + n, email, passHash, o.city ?? 'الدمام', o.role || 'user', o.type || 'client', o.verified ?? 1, '05' + (60000000 + n), o.type === 'helper' ? 'establishment' : '').lastInsertRowid);
  const sid = randomBytes(32).toString('hex'); run('INSERT INTO sessions VALUES(?,?,?)', sha(sid), id, Date.now() + 36e5);
  if (o.type === 'helper') run('INSERT INTO user_sections(user_id,category_id) VALUES(?,?)', id, cat);
  return {id, email, cookie: 'sid=' + sid};
};
const shop = o => mk({...o, type: 'helper'});
const call = async (who, path, method = 'GET', body, headers = {}) => {
  const r = await fetch(B + '/api' + path, {method, headers: {'content-type': 'application/json', ...(who?.cookie ? {cookie: who.cookie} : {}), ...headers}, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)});
  const buf = Buffer.from(await r.arrayBuffer()); let j = {}; try { j = JSON.parse(buf) } catch {}
  return {s: r.status, j, text: buf.toString(), h: r.headers};
};
const say = (from, to, body = 'مرحبا') => call(from, '/direct/' + to.id, 'POST', {body});
const deal = (helper, client, status = 'agreed') => Number(run("INSERT INTO agreements(a_id,b_id,amount,description,status) VALUES(?,?,100,'عمل',?)", helper.id, client.id, status).lastInsertRowid);
const slotIn = h => { const d = new Date(Date.now() + 3 * 36e5 + h * 36e5); return d.toISOString().slice(0, 10) + ' 10:00' };

before(async () => {
  srv = spawn(process.execPath, ['--import', hook, 'server.js'], {env: {...process.env, APP_SECRET: SECRET, RESEND_API_KEY: 're_test', MAIL_FROM: 'a@b.sa', PORT: String(PORT), DB_FILE: DBF, BACKUP_DIR: DBF + '.bk', ADMIN_EMAIL: 'owner@h.sa', EMAIL_VERIFY_REQUIRED: '1', LAUNCH_CITIES: 'الدمام', TRUST_PROXY: '1', LOGIN_ACCOUNT_MAX: '8', AI_SCHEDULER: '0'}, stdio: 'ignore'});
  await waitForHealth(PORT, srv); db = new DatabaseSync(DBF); db.exec('PRAGMA busy_timeout=8000'); cat = one("SELECT id FROM skill_categories WHERE name='سباكة'").id;
});
after(() => { db.close(); srv.kill() });

test('حد المحاولات يعدّ شبكة IPv6 المنزلية زائرًا واحدًا مهما غيّرت عنوانها', async () => {
  const send = ip => call(null, '/contact', 'POST', {name: 'زائر', email: 'v@h.sa', body: 'رسالة تجربة طويلة'}, {'x-forwarded-for': ip}).then(r => r.s);
  for (let i = 1; i <= 5; i++) assert.equal(await send('2001:db8:1:2::' + i), 200);
  assert.equal(await send('2001:db8:1:2:ffff::9'), 429, 'عنوان سادس من الشبكة نفسها');
  assert.equal(await send('2001:db8:1:3::1'), 200, 'شبكة أخرى لا تتأثر');
  for (let i = 1; i <= 5; i++) assert.equal(await send('203.0.113.5'), 200);
  assert.equal(await send('::ffff:203.0.113.5'), 429, 'عنوان IPv4 بصيغتين عدّاد واحد'); assert.equal(await send('::ffff:cb00:7105'), 429);
});

test('الدخول: حد للحساب من كل الشبكات، ولا يُقفل صاحبه على جهازه المعروف', async () => {
  const u = mk(), login = (password, ip, cookie) => call(cookie ? {cookie} : null, '/login', 'POST', {email: u.email, password}, {'x-forwarded-for': ip});
  const first = await login(PASS, '198.51.100.1'); assert.equal(first.s, 200);
  const kd = /kd=([^;,\s]+)/.exec(first.h.get('set-cookie'))[1]; assert.match(first.h.get('set-cookie'), /^sid=\w+;.*HttpOnly/);
  for (let i = 0; i < 8; i++) assert.equal((await login('خطأ' + i, '198.51.101.' + i)).s, 401, 'كل محاولة من شبكة مختلفة');
  assert.equal((await login(PASS, '198.51.102.1')).s, 429, 'غريب من شبكة جديدة لا يكمل التجربة');
  assert.equal((await login(PASS, '198.51.102.2', 'kd=' + kd.replace(/.$/, c => c === '0' ? '1' : '0'))).s, 429, 'علامة جهاز مزوّرة لا تنفع');
  assert.equal((await login(PASS, '198.51.102.3', 'kd=' + kd)).s, 200, 'صاحب الحساب يدخل من جهازه');
  // بريد غير مسجّل يُعامل بالطريقة نفسها
  const ghost = i => call(null, '/login', 'POST', {email: 'nobody@h.sa', password: 'x'}, {'x-forwarded-for': '198.51.103.' + i}).then(r => r.s);
  for (let i = 0; i < 8; i++) assert.equal(await ghost(i), 401); assert.equal(await ghost(9), 429);
});

test('كلمة المرور في تغيير البريد والحذف والتغيير: 10 محاولات للثلاثة معًا', async () => {
  const u = mk(); for (let i = 0; i < 5; i++) { assert.equal((await call(u, '/me/email', 'POST', {email: 'n@h.sa', password: 'x' + i})).s, 401); assert.equal((await call(u, '/me/delete', 'POST', {confirm: 'حذف', password: 'x' + i})).s, 403) }
  assert.equal((await call(u, '/me/password', 'POST', {current: PASS, password: 'New-Pass-12'})).s, 429); assert.equal(one('SELECT active FROM users WHERE id=?', u.id).active, 1);
});

test('رمز الاستعادة المطلوب من جهاز معروف لا يبطله غريب ولا يقفله', async () => {
  const u = mk(), own = {cookie: `kd=${u.id}.${mac('dev:' + u.id).slice(0, 32)}`}, ip = n => ({'x-forwarded-for': '192.0.2.' + n});
  assert.equal((await call(own, '/forgot', 'POST', {email: u.email}, ip(1))).s, 200);
  assert.match(one('SELECT code_hash h FROM reset_codes WHERE user_id=?', u.id).h, /^d:/); run("UPDATE reset_codes SET code_hash='d:'||? WHERE user_id=?", mac('111111:' + u.id), u.id);
  assert.equal((await call(null, '/forgot', 'POST', {email: u.email}, ip(2))).s, 200, 'الرد نفسه للغريب');
  assert.equal(one('SELECT code_hash h FROM reset_codes WHERE user_id=?', u.id).h, 'd:' + mac('111111:' + u.id), 'رمز صاحب الحساب بقي كما هو');
  assert.equal((await call(null, '/reset-code', 'POST', {email: u.email, code: '111111'}, ip(2))).s, 400, 'الرمز لا يعمل من جهاز غريب');
  let last; for (let i = 0; i < 10; i++) last = await call(null, '/reset-code', 'POST', {email: u.email, code: '000000'}, ip(3)); assert.equal(last.s, 429);
  const ok = await call(own, '/reset-code', 'POST', {email: u.email, code: '111111'}, ip(1)); assert.equal(ok.s, 200, 'صاحب الحساب يكمل الاستعادة');
  const done = await call(null, '/reset', 'POST', {token: ok.j.token, password: 'Brand-New-1'}, ip(1)); assert.equal(done.s, 200); assert.match(done.h.get('set-cookie'), /^kd=/);
  assert.equal((await call(null, '/reset', 'POST', {token: ok.j.token, password: 'Brand-New-2'})).s, 400, 'الرابط لمرة واحدة');
  assert.equal((await call(null, '/login', 'POST', {email: u.email, password: 'Brand-New-1'}, ip(1))).s, 200);
});

test('بيانات العميل لا تظهر لزائر ولا لمن لا يعرفه، وصفحة المتجر تبقى عامة', async () => {
  const c = mk({name: 'سارة محمد العتيبي'}), h = shop({name: 'محل النور'}), x = mk(), admin = mk({role: 'admin'});
  run("UPDATE users SET short_address='ABCD1234',map_url='https://maps.app.goo.gl/x',lat=26.4,lng=50.1,cr_number='1010101010' WHERE id IN (?,?)", c.id, h.id);
  for (const w of [null, x, h]) { assert.equal((await call(w, '/providers/' + c.id)).s, 404); if (w) { assert.equal((await call(w, '/users/' + c.id)).s, 404); assert.equal((await say(w, c)).s, 404, 'لا يبدأ غريب محادثة مع عميل'); assert.equal((await call(w, '/direct/' + c.id)).s, 404); assert.equal((await call(w, '/block', 'POST', {user_id: c.id, blocked: true})).s, 404) } }
  const pub = (await call(null, '/providers/' + h.id)).j; assert.equal(pub.name, 'محل النور'); assert.equal(pub.short_address, ''); assert.equal(pub.map_url, ''); assert.deepEqual(pub.legal, {type: 'establishment', cr: '1010101010', verified: false});
  const mine = (await call(c, '/providers/' + c.id)).j; assert.equal(mine.short_address, 'ABCD1234', 'صاحب الحساب يرى بياناته');
  assert.equal((await say(c, h)).s, 200); const seen = await call(h, '/providers/' + c.id); assert.equal(seen.s, 200, 'بعد أن راسله العميل يراه المحل'); assert.equal(seen.j.short_address, ''); assert.equal(seen.j.km, null); assert.equal((await call(h, '/users/' + c.id)).s, 200); assert.equal((await say(h, c)).s, 200);
  assert.equal((await call(admin, '/providers/' + c.id)).s, 200); assert.equal((await say(admin, x)).s, 200, 'الإدارة تراسل أي عميل');
});

test('صورة العميل خاصة وصورة المتجر عامة، والملف الخاص يُسأل عنه الخادم كل مرة', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', c = mk(), h = shop(), x = mk();
  const put = async u => { const id = (await call(u, '/upload', 'POST', {data: png})).j.id; assert.equal((await call(u, '/me/avatar', 'POST', {attachment_id: id})).s, 200); return id }, ca = await put(c), ha = await put(h);
  assert.equal((await call(null, '/files/' + ca)).s, 403); assert.equal((await call(x, '/files/' + ca)).s, 403); assert.equal((await call(null, '/files/' + ha)).s, 200); assert.match((await call(null, '/files/' + ha)).h.get('cache-control'), /max-age/);
  const r = await call(c, '/files/' + ca); assert.equal(r.s, 200); assert.equal(r.h.get('cache-control'), 'private, no-cache'); assert.equal((await call(c, '/files/' + ca, 'GET', undefined, {'if-none-match': r.h.get('etag')})).s, 304); assert.equal((await call(x, '/files/' + ca, 'GET', undefined, {'if-none-match': r.h.get('etag')})).s, 403, 'الفحص قبل الرد المختصر');
  await say(c, h); assert.equal((await call(h, '/files/' + ca)).s, 200, 'المحل الذي راسله العميل يرى صورته');
});

test('الموقوف لا يبدأ تعاملًا جديدًا، ويكمل مهامه المفتوحة، ولا يظهر في البحث', async () => {
  for (const [sql, word] of [["cash_hold=1", /عمولات/], ["suspended_until=datetime('now','+7 days')", /موقوف مؤقتًا حتى \d{4}/], ['flagged=1', /مراجعة/]]) {
    const h = shop(), c = mk(), old = mk(); await say(c, h); await say(old, h); deal(h, old); run(`UPDATE users SET ${sql} WHERE id=?`, h.id);
    const m = await say(h, c); assert.equal(m.s, 403, sql); assert.match(m.j.error, word);
    for (const [p, b] of [['start-task', {}], ['payment-link', {amount: 50}], ['agreements', {amount: 50, description: 'عمل جديد'}]]) assert.equal((await call(h, `/direct/${c.id}/${p}`, 'POST', b)).s, 403, sql + ' ' + p);
    const offer = (await call(c, `/direct/${h.id}/agreements`, 'POST', {amount: 50, description: 'عرض العميل'})).j.id; assert.ok(offer); assert.equal((await call(h, `/agreements/${offer}/approve`, 'POST', {})).s, 403, 'لا يعتمد اتفاقًا جديدًا');
    assert.equal((await call(c, `/direct/${h.id}/booking`, 'POST', {slot: slotIn(30)})).s, 400, 'لا يُحجز معه موعد'); assert.equal((await say(h, old)).s, 200, 'يراسل في مهمته المفتوحة');
    assert.ok(!(await call(c, '/assistant', 'POST', {message: 'أحتاج سباك في الدمام'})).j.providers.some(p => p.id === h.id));
  }
});

test('تغيير نوع الحساب وسط اتفاق مرفوض، ومقدم الخدمة في الاتفاق ثابت', async () => {
  const h = shop(), c = mk(); await say(c, h); const id = (await call(h, `/direct/${c.id}/agreements`, 'POST', {amount: 500, description: 'تمديد'})).j.id; assert.equal((await call(c, `/agreements/${id}/approve`, 'POST', {})).s, 200);
  assert.equal((await call(h, '/me/account-type', 'POST', {type: 'client'})).s, 409);
  run("INSERT INTO agreement_commissions(agreement_id,helper_id,amount,status) VALUES(?,?,50,'due')", id, h.id); run("UPDATE users SET account_type='client' WHERE id=?", h.id);
  assert.equal((await call(c, '/agreements/' + id)).j.helper.id, h.id, 'لا تنقلب العمولة على العميل');
});

test('المدينة لا يفتحها حساب لم يؤكد بريده، ويُبشَّر سكانها مرة واحدة', async () => {
  const r = mk({city: 'جدة'}), h = shop({city: 'جدة', verified: 0}), open = async () => (await call(null, '/me')).j.cities.open.includes('جدة'), told = () => one("SELECT COUNT(*) n FROM notifications WHERE user_id=? AND text LIKE '%وصلت إلى جدة%'", r.id).n;
  assert.equal((await call(h, '/me/account-type', 'POST', {type: 'helper', helper_type: 'establishment', category_ids: [cat]})).s, 200); assert.equal(await open(), false);
  run("INSERT OR REPLACE INTO verify_codes(user_id,code_hash,expires_at,attempts) VALUES(?,?,datetime('now','+10 minutes'),0)", h.id, mac('123456:' + h.id)); assert.equal((await call(h, '/verify-code', 'POST', {code: '123456'})).s, 200);
  assert.equal(await open(), true, 'تأكيد البريد يفتح المدينة'); assert.equal(told(), 1);
  for (let i = 0; i < 3; i++) { assert.equal((await call(h, '/me/account-type', 'POST', {type: 'client'})).s, 200); assert.equal(await open(), false); assert.equal((await call(h, '/me/account-type', 'POST', {type: 'helper', helper_type: 'establishment', category_ids: [cat]})).s, 200); assert.equal(await open(), true) }
  await wait(200); assert.equal(told(), 1); assert.equal(mails(r.email), 1, 'بريد واحد لكل ساكن');
});

test('الرسائل والاقتراحات المتتالية تصل ببريد واحد، وغير المؤكد يراسل 3 محلات فقط', async () => {
  const c = mk(), h = shop(), n = mk({verified: 0}); for (let i = 0; i < 6; i++) assert.equal((await say(c, h, 'رسالة ' + i)).s, 200); for (let i = 0; i < 4; i++) assert.equal((await call(c, `/direct/${h.id}/agreements`, 'POST', {amount: 10 + i, description: 'اقتراح'})).s, 200);
  await wait(200); assert.equal(mails(h.email), 2, 'واحد للمحادثة وواحد للاقتراح'); const four = [h, shop(), shop(), shop()]; for (const [i, x] of four.entries()) assert.equal((await say(n, x)).s, i < 3 ? 200 : 403); for (let i = 0; i < 6; i++) await say(n, four[1]); await wait(200); assert.equal(mails(four[1].email), 1, 'غير المؤكد لا يُغرق المحل بالبريد'); assert.equal(mails(four[3].email), 0);
  // حذف الرسائل لا يفتح محلات جديدة
  for (const m of db.prepare('SELECT id FROM direct_messages WHERE from_id=?').all(n.id)) assert.equal((await call(n, '/direct/message/' + m.id, 'DELETE')).s, 200); assert.equal((await say(n, shop())).s, 403);
  assert.equal((await say(mk({verified: 0, type: 'helper'}), n)).s, 403, 'المحل يراسل بعد تأكيد بريده'); assert.equal((await call(n, '/report', 'POST', {type: 'user', id: h.id, reason: 'إزعاج'})).s, 403);
  let last; for (let i = 0; i < 25; i++) last = await call(c, `/direct/${h.id}/agreements`, 'POST', {amount: 10, description: 'اقتراح'}); assert.equal(last.s, 429);
});

test('المواعيد: المحظور وغير المؤكد لا يحجزان، والحظر يلغي الطلب المعلق', async () => {
  const h = shop(), c = mk(), bad = mk(), n = mk({verified: 0}); await call(h, '/block', 'POST', {user_id: bad.id, blocked: true}); run('INSERT OR IGNORE INTO blocks VALUES(?,?)', h.id, bad.id);
  assert.equal((await call(bad, `/direct/${h.id}/booking`, 'POST', {slot: slotIn(30)})).s, 403); assert.equal((await call(n, `/direct/${h.id}/booking`, 'POST', {slot: slotIn(30)})).s, 403);
  run("INSERT INTO bookings(client_id,helper_id,slot) VALUES(?,?,?)", c.id, h.id, slotIn(30)); assert.equal((await call(h, '/block', 'POST', {user_id: c.id, blocked: true})).s, 200); assert.equal(one('SELECT status FROM bookings WHERE client_id=?', c.id).status, 'cancelled');
});

test('الأرقام المخفية تبقى مخفية في رسالة الموقع وفي ملف البيانات', async () => {
  const c = mk(), h = shop(), loc = '📍 موقع العميل\nhttps://www.google.com/maps?q=26.420700,50.088800'; await say(c, h, 'جوالي 0557654321'); await say(c, h, '📍 موقع العميل 0557654321'); await say(c, h, loc);
  const chat = await call(h, '/direct/' + c.id), file = await call(h, '/me/export'), own = await call(c, '/me/export'); assert.ok(!chat.text.includes('0557654321')); assert.ok(!file.text.includes('0557654321')); assert.ok(own.text.includes('0557654321'), 'ما كتبه صاحبه يُصدَّر كما هو');
  assert.ok(chat.j.messages.some(m => m.body === loc && !m.phone_hidden), 'رابط الموقع الحقيقي يصل كاملًا');
});

test('حذف الحساب يمسح بيانات المتجر والأجهزة والربط، ويُبقي السجل المالي', async () => {
  const h = shop(), c = mk(), id = h.id, png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', at = (await call(h, '/upload', 'POST', {data: png})).j.id;
  run("UPDATE users SET lat=26,lng=50,cr_number='1010101010',cr_verified=1 WHERE id=?", id); run("INSERT INTO helper_extra(user_id,kind,number,attachment_id) VALUES(?,'logo','',?)", id, at); run('INSERT INTO shop_products(helper_id,title,price,image_id) VALUES(?,?,?,?)', id, 'منتج', 5, at);
  run("INSERT INTO push_subscriptions(user_id,endpoint,p256dh,auth) VALUES(?,'https://push/x','a','b')", id); run("INSERT INTO bookings(client_id,helper_id,slot) VALUES(?,?,?)", c.id, id, slotIn(30)); run('INSERT INTO blocks VALUES(?,?)', id, c.id); const done = deal(h, c, 'completed');
  for (const [k, v] of [['hours:' + id, '{}'], ['showcase:' + id, '[]'], ['oauth:google:77', String(id)], [`chatread:${id}:${c.id}`, '1'], [`chatread:${c.id}:${id}`, '1'], [`chatread:${id}9:${c.id}`, 'keep']]) run('INSERT INTO settings(key,value) VALUES(?,?)', k, v);
  assert.equal((await call(h, '/me/delete', 'POST', {confirm: 'حذف', password: PASS})).s, 200);
  const u = one('SELECT * FROM users WHERE id=?', id); assert.deepEqual([u.lat, u.lng, u.cr_number, u.cr_verified, u.phone, u.active, u.pass], [null, null, null, 0, null, 0, '!']);
  for (const [t, k] of [['helper_extra', 'user_id'], ['shop_products', 'helper_id'], ['push_subscriptions', 'user_id'], ['blocks', 'blocker_id'], ['attachments', 'user_id'], ['sessions', 'user_id']]) assert.equal(one(`SELECT COUNT(*) n FROM ${t} WHERE ${k}=?`, id).n, 0, t);
  assert.equal(one('SELECT status FROM bookings WHERE helper_id=?', id).status, 'cancelled'); assert.equal(one("SELECT COUNT(*) n FROM settings WHERE value=? OR key IN (?,?,?,?)", String(id), 'hours:' + id, 'showcase:' + id, `chatread:${id}:${c.id}`, `chatread:${c.id}:${id}`).n, 0);
  assert.equal(one('SELECT value FROM settings WHERE key=?', `chatread:${id}9:${c.id}`).value, 'keep', 'حساب آخر يبدأ رقمه بالأرقام نفسها لا يتأثر'); assert.ok(one('SELECT 1 x FROM agreements WHERE id=?', done));
});

test('شارة التوثيق تعود للمراجعة عند تغيير الاسم أو النوع فقط', async () => {
  const admin = mk({role: 'admin'}), h = shop({name: 'محل موثّق'}), v = () => one('SELECT cr_verified v FROM users WHERE id=?', h.id).v, set = () => run("UPDATE users SET cr_number='1010101010',cr_verified=1 WHERE id=?", h.id); set();
  assert.equal((await call(h, '/profile', 'POST', {name: 'محل موثّق'})).j.review, 0); assert.equal(v(), 1, 'الحفظ دون تغيير الاسم لا يلغي التوثيق');
  assert.equal((await call(h, '/profile', 'POST', {name: 'شركة أخرى'})).j.review, 1); assert.equal(v(), 0); assert.ok(one("SELECT 1 x FROM notifications WHERE user_id=? AND link='#/manage/verify'", admin.id));
  set(); await call(h, '/me/account-type', 'POST', {type: 'helper', helper_type: 'company', category_ids: [cat]}); assert.equal(v(), 0);
});

test('جوال حساب آخر: رد لا يؤكد وجوده، وأكواد الخصم لا تُخمَّن، والطلب الفارغ خطأ لا عطل', async () => {
  const a = mk(), b = mk(), h = shop(), phone = one('SELECT phone FROM users WHERE id=?', b.id).phone, r = await call(a, '/profile', 'POST', {name: 'اسم', phone}); assert.equal(r.s, 409); assert.doesNotMatch(r.j.error, /مسجّل|حساب آخر/);
  await say(a, h); run("INSERT INTO discount_codes(code,percent,max_uses) VALUES('REAL10',10,5)"); const id = (await call(h, `/direct/${a.id}/payment-link`, 'POST', {amount: 100})).j.id; assert.ok(id);
  for (let i = 0; i < 10; i++) assert.equal((await call(a, `/agreements/${id}/discount`, 'POST', {discount_code: 'BAD' + i})).s, 400); assert.equal((await call(a, `/agreements/${id}/discount`, 'POST', {discount_code: 'REAL10'})).s, 429);
  for (const p of ['/login', '/register', '/contact']) for (const body of ['null', '[]', '5']) assert.equal((await call(null, p, 'POST', body, {'x-forwarded-for': '192.0.2.77'})).s, 400, p + ' ' + body);
});

test('المكالمات مغلقة ما لم يُضبط خادمها، والرسالة الصوتية تصل حينها فورًا بلا نص', async () => {
  const s = shop(), c = mk(); run("UPDATE agreements SET task_state='arrived' WHERE id=?", deal(s, c));
  assert.equal((await call(c, '/me')).j.calls, false); assert.equal((await call(c, `/direct/${s.id}/call`, 'POST', {offer: 'v=0'})).s, 404);
  const up = await call(c, '/upload-audio', 'POST', {data: 'data:audio/ogg;base64,' + Buffer.from('OggS' + '.'.repeat(400)).toString('base64')});
  assert.equal((await call(c, '/direct/' + s.id, 'POST', {attachment_id: up.j.id})).s, 200);
  assert.deepEqual((await call(s, '/direct/' + c.id)).j.messages.map(m => [m.body, m.mime]), [['مرفق', 'audio/ogg']]);
});

test('رموز البريد: 20 في الساعة للشبكة الواحدة مهما كثرت حساباتها، والشبكة الأخرى لا تتأثر', async () => {
  const ask = ip => call(mk({verified: 0}), '/me/resend-verification', 'POST', {}, {'x-forwarded-for': ip}).then(r => r.s), got = [];
  for (let i = 0; i < 21; i++) got.push(await ask('198.51.100.9')); assert.deepEqual([got.filter(s => s === 200).length, got[20]], [20, 429]); assert.equal(await ask('198.51.100.77'), 200);
});

test('الرفع: من لم يؤكد بريده 10 ميجا في اليوم، والمؤكد حده الأعلى', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  for (const [verified, s] of [[0, 429], [1, 200]]) { const u = mk({verified}); assert.equal((await call(u, '/upload', 'POST', {data: png})).s, 200); run("INSERT INTO attachments(user_id,mime,data,size) VALUES(?,'image/png','',?)", u.id, 10 * 1048576); assert.equal((await call(u, '/upload', 'POST', {data: png})).s, s) }
});

test('السجل التجاري لا يقبل رقم جوال، فهو يظهر للناس', async () => {
  const h = shop(), set = cr_number => call(h, '/me/cr', 'POST', {cr_number}).then(r => r.s); assert.deepEqual([await set('0557654321'), await set(''), await set('٢٠٥٠١٢٣٤٥٦')], [400, 400, 200]);
  assert.equal(one('SELECT cr_number c FROM users WHERE id=?', h.id).c, '2050123456');
});

test('رفع ملف بلا دخول يُرفض قبل استقبال محتواه', async () => {
  const status = await new Promise((ok, no) => { const q = http.request({port: PORT, path: '/api/upload', method: 'POST', headers: {'content-type': 'application/json', 'content-length': 6e6}}, r => { ok(r.statusCode); q.destroy() }); q.on('error', no); q.setTimeout(4000, () => no(new Error('الخادم ينتظر المحتوى'))); q.write('{"data":"') });
  assert.equal(status, 401);
});
