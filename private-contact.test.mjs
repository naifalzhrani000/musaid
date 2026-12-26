// التواصل داخل المنصة فقط: الأرقام لا تصل للطرف الآخر وتراها الإدارة، والمكالمة من المحادثة، والمقطع الصوتي يُفحص قبل أن يصل
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash, createHmac, randomBytes} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {waitForHealth} from './itest/wait-ready.mjs';

const PORT = 3981, B = `http://localhost:${PORT}`, DBF = join(tmpdir(), 'priv' + Date.now() + '.db'), HEAR = DBF + '.hear.mjs', TURN = 'turn-test-secret';
process.env.DB_FILE = DBF + '.lib';
let srv, db, cat, findNumbers, maskText, heardNumber;
const sha = s => createHash('sha256').update(s).digest('hex');
const one = (q, ...a) => db.prepare(q).get(...a), rows = (q, ...a) => db.prepare(q).all(...a), run = (q, ...a) => db.prepare(q).run(...a);
const until = async (f, ms = 6000) => { for (const end = Date.now() + ms; ;) { const v = await f(); if (v) return v; assert.ok(Date.now() < end, 'انتهى الانتظار: ' + f); await new Promise(r => setTimeout(r, 60)) } };
let seq = 0;
const mk = (o = {}) => {
  const n = ++seq, id = Number(run('INSERT INTO users(name,email,pass,city,role,account_type,email_verified,phone,helper_type) VALUES(?,?,?,?,?,?,1,?,?)',
    o.name || 'مستخدم ' + n, `u${n}@p.sa`, 'x', 'الدمام', o.role || 'user', o.type || 'client', '05' + (60000000 + n), o.type === 'helper' ? 'establishment' : '').lastInsertRowid);
  const sid = randomBytes(32).toString('hex'); run('INSERT INTO sessions VALUES(?,?,?)', sha(sid), id, Date.now() + 36e5);
  if (o.type === 'helper') run('INSERT INTO user_sections(user_id,category_id) VALUES(?,?)', id, cat);
  return {id, cookie: 'sid=' + sid};
};
const shop = o => mk({...o, type: 'helper'});
const task = (helper, client, state = 'arrived') => Number(run("INSERT INTO agreements(a_id,b_id,amount,description,status,source,task_state) VALUES(?,?,0,'مهمة','agreed','task',?)", helper.id, client.id, state).lastInsertRowid);
const call = async (who, path, method = 'GET', body) => { const r = await fetch(B + '/api' + path, {method, headers: {'content-type': 'application/json', cookie: who.cookie}, body: body && JSON.stringify(body)}); return {s: r.status, j: await r.json().catch(() => ({}))} };
// صفحة مفتوحة عند المستخدم: القناة الحية التي يصل منها الرنين
const online = async who => { const ac = new AbortController(), r = await fetch(B + '/api/stream', {headers: {cookie: who.cookie}, signal: ac.signal}), got = []; (async () => { try { for await (const c of r.body) got.push(Buffer.from(c).toString()) } catch {} })(); return {got, off: () => ac.abort()} };
const thread = async (who, peer) => (await call(who, '/direct/' + peer.id)).j.messages ?? [];
const SDP = 'v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\ns=-\r\nt=0 0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=rtpmap:111 opus/48000/2\r\n';

before(async () => {
  // بدل برنامج التحويل: يطبع ما كُتب داخل المقطع نفسه، ويفشل أو يطيل عند الطلب
  writeFileSync(HEAR, `import{readFileSync}from'node:fs';const t=readFileSync(process.argv[2]).subarray(4).toString().split('|')[0];if(t==='طويل')process.exit(4);if(t==='تالف')process.exit(5);if(t==='عطل')process.exit(1);setTimeout(()=>console.log(t+(process.env.TURN_SECRET||'')),t.startsWith('بطيء')?700:0)`);
  srv = spawn(process.execPath, ['server.js'], {env: {...process.env, APP_SECRET: 's', PORT: String(PORT), DB_FILE: DBF, BACKUP_DIR: DBF + '.bk', ADMIN_EMAIL: 'owner@p.sa', AI_SCHEDULER: '0', TURN_URLS: 'stun:turn.test:3478 turn:turn.test:3478?transport=udp', TURN_SECRET: TURN, CALL_RING_MS: '900', VOICE_TEXT_CMD: 'node ' + HEAR}, stdio: 'ignore'});
  await waitForHealth(PORT, srv); db = new DatabaseSync(DBF); db.exec('PRAGMA busy_timeout=8000'); cat = one("SELECT id FROM skill_categories WHERE name='سباكة'").id;
  ({findNumbers, maskText, heardNumber} = await import('./src/ai/text.js'));
});
after(() => { db.close(); srv.kill() });

test('كشف الأرقام: مكتوبة أو منطوقة، ولا يخفي الأسعار والمقاسات والمواعيد', () => {
  for (const x of ['تواصل على 0557654321 الآن', '٠٥٥٧٦٥٤٣٢١', '055-765-4321', '05 57 65 43 21', '+966 55 765 4321', '00966557654321', '055، 765، 4321', 'صفر خمسة خمسة سبعة ستة خمسة أربعة ثلاثة اثنين واحد', 'صفر خمسة خمسة، ثلاثمية وعشرين، خمسة وأربعين، سبعة وستين', 'هاتف المحل 0138123456'])
    assert.ok(findNumbers(x).length && maskText(x).includes('••••••'), 'لم يُكشف: ' + x);
  for (const x of ['السعر 150، 200، 350', 'المقاس 120-240-35', '2026-12-25 14:30', '1,500,000 ريال', 'الساعة 10:30 إلى 12:45', 'سعر التركيب مية وخمسين ريال والموعد الساعة خمسة', 'https://www.google.com/maps?q=26.420700,50.088800'])
    assert.equal(maskText(x), x, 'أُخفي خطأً: ' + x);
  // أرقام بخطوط أخرى: عريضة، وعرض كامل، وهندية، وبنغالية، ومرتفعة، وداخل دوائر
  for (const x of ['𝟎𝟓𝟓𝟕𝟔𝟓𝟒𝟑𝟐𝟏', '０５５７６５４３２１', '०५५७६५४३२१', '০৫৫৭৬৫৪৩২১', '⁰⁵⁵⁷⁶⁵⁴³²¹', '⓪⑤⑤⑦⑥⑤④③②①'])
    assert.equal(maskText(`رقمي ${x} كلمني`), 'رقمي •••••• كلمني', 'لم يُكشف: ' + x);
  for (const x of ['https://www.google.com/maps?q=0557.654321', 'https://www.google.com/maps?q=0557,654321']) assert.equal(maskText(x), '••••••');
  for (const x of ['https://www.google.com/maps?q=26.4055012345678,50.0555123456789', 'الغرفة 20 م² والسطح 120 م²', 'ماسورة ½ بوصة', 'الدور ① ثم ②']) assert.equal(maskText(x), x, 'أُخفي خطأً: ' + x);
  // نص البرنامج فيه أخطاء سمع. الأول كما خرج فعلًا من تجربة whisper
  for (const x of ['كلمني على رقمي صفر 5.5 هو 1.2.3.4.5.6.7', 'رقمي 055 طيب 123 يعني 45 67', 'صفر خمسة خمسة آه ثلاثمية وعشرين خمسة وأربعين سبعة وستين', 'كلمني على 0551234567'])
    assert.ok(heardNumber(x) >= 0, 'لم يُسمع: ' + x);
  for (const x of ['العنوان شارع 23 عمارة 4501 شقة 12 الدور 3', 'أبغى 3 أفياش و2 لمبات و4 مفاتيح و1 قاطع و2 سخان و3 خلاط و5 محابس', 'من مية وخمسة وعشرين إلى ميتين وخمسة وسبعين ريال', 'السعر 150 أو 200 أو 350', 'واحد اثنين ثلاثة تجربة الصوت'])
    assert.equal(heardNumber(x), -1, 'سُمع خطأً: ' + x);
});

test('الأرقام: لا تصل للطرف الآخر، وتظهر للإدارة في المستخدمين، ولا اسم فيه رقم', async () => {
  const a = mk(), s = shop(), boss = mk({role: 'admin'}), phone = one('SELECT phone FROM users WHERE id=?', a.id).phone;
  assert.equal((await call(a, '/direct/' + s.id, 'POST', {body: 'جوالي 0557654321'})).s, 200);
  const m = (await thread(s, a))[0]; assert.match(m.body, /^جوالي •+$/); assert.equal(m.phone_hidden, true);
  assert.equal(one('SELECT body FROM direct_messages WHERE from_id=?', a.id).body, 'جوالي 0557654321', 'تبقى محفوظة للإدارة كما كُتبت');
  assert.equal((await call(boss, '/admin/users')).j.find(x => x.id === a.id).phone, phone);
  assert.equal((await call(a, '/admin/users')).s, 403);
  assert.equal((await call(s, '/profile', 'POST', {name: 'سباك 0557654321'})).s, 400);
});

test('المكالمة: رنين ثم رد ثم إنهاء، ولا يدخلها غير طرفيها', async () => {
  const a = mk({name: 'سارة'}), s = shop({name: 'مؤسسة النور'}), x = mk(), ring = who => call(who, `/direct/${s.id}/call`, 'POST', {offer: SDP}).then(r => r.s);
  assert.equal((await call(a, '/me')).j.calls, true);
  const relay = async who => (await call(who, '/call?ice=1')).j.ice.length;
  assert.equal(await ring(a), 403, 'لا مهمة بينهما'); const t = task(s, a, 'started'); assert.equal(await ring(a), 403, 'في الطريق ولم يصل'); assert.equal(await relay(a), 0, 'لا بيانات خادم الصوت قبل «وصلت»'); assert.equal((await call(s, `/direct/${a.id}/call`, 'POST', {offer: SDP})).s, 403, 'ولا المحل قبل «وصلت»');
  assert.equal((await call(s, `/agreements/${t}/arrived`, 'POST')).s, 200); assert.deepEqual([await relay(a), await relay(s), await relay(x)], [2, 2, 0]); task(s, x);
  const page = await online(s), {j: {id}} = await call(a, `/direct/${s.id}/call`, 'POST', {offer: SDP});
  assert.ok(id); await until(() => page.got.join('').includes('event: call')); assert.equal((await call(s, '/me')).j.ringing, true);
  const inc = (await call(s, '/call')).j; assert.equal(inc.call.peer.name, 'سارة'); assert.equal(inc.call.sdp, SDP); assert.ok(!JSON.stringify(inc).includes('0560'), 'لا رقم في بيانات المكالمة');
  const mp3 = await fetch(B + '/api/call/ring.mp3', {headers: {range: 'bytes=0-1'}}); assert.deepEqual([mp3.status, mp3.headers.get('content-type'), (await mp3.arrayBuffer()).byteLength], [206, 'audio/mpeg', 2], 'الآيفون لا يشغّل الرنة من دون Range'); assert.equal((await fetch(B + '/api/call/back.mp3')).status, 200);
  const turn = inc.ice.find(i => i.credential); assert.equal(turn.credential, createHmac('sha1', TURN).update(turn.username).digest('base64')); assert.ok(!JSON.stringify(inc).includes(TURN));
  assert.equal((await call(x, '/call')).j.call, null); assert.equal((await call(x, `/call/${id}/answer`, 'POST', {answer: SDP})).s, 404);
  assert.equal((await call(a, `/call/${id}/answer`, 'POST', {answer: SDP})).s, 403, 'المتصل لا يرد على نفسه');
  assert.equal((await call(x, `/direct/${s.id}/call`, 'POST', {offer: SDP})).s, 409, 'الطرف مشغول');
  assert.equal((await call(s, `/call/${id}/answer`, 'POST', {answer: SDP + 'm=video 9 UDP/TLS/RTP/SAVPF 96\r\n'})).s, 400, 'صوت فقط');
  assert.equal((await call(s, `/call/${id}/answer`, 'POST', {answer: SDP})).s, 200); assert.equal((await call(s, `/call/${id}/answer`, 'POST', {answer: SDP})).s, 409, 'جهاز ثانٍ');
  assert.equal((await call(a, `/call?on=${id}&up=1`)).j.call.on, true);
  await call(x, `/call/${id}/end`, 'POST'); assert.ok((await call(a, '/call')).j.call, 'غريب لا ينهيها');
  await call(s, `/call/${id}/end`, 'POST'); assert.equal((await call(a, '/call')).j.call, null);
  assert.match((await thread(a, s)).at(-1).body, /^\[مكالمة\]\nمكالمة صوتية، المدة 0:0\d$/); page.off();
  run("UPDATE agreements SET task_state='done',status='completed' WHERE id=?", t); assert.equal(await ring(a), 403, 'يُغلق بانتهاء المهمة');
});

test('المكالمة: لا رد وغير متصل ومحظور، ولا يكتب المستخدم سطر مكالمة بنفسه', async () => {
  const a = mk(), s = shop(), page = await online(s); task(s, a); const missed = () => one("SELECT COUNT(*) n FROM notifications WHERE user_id=? AND text LIKE 'مكالمة لم ترد عليها%'", s.id).n;
  assert.ok((await call(a, `/direct/${s.id}/call`, 'POST', {offer: SDP})).j.id);
  await until(async () => !(await call(a, '/call')).j.call); assert.equal(missed(), 1, 'انتهت مدة الرنين');
  const second = (await call(a, `/direct/${s.id}/call`, 'POST', {offer: SDP})).j.id; await call(s, `/call/${second}/end`, 'POST'); assert.equal(missed(), 1, 'من رفض لا يصله تنبيه بمكالمة فائتة');
  page.off(); await until(async () => (await call(a, `/direct/${s.id}/call`, 'POST', {offer: SDP})).j.offline); assert.ok(missed() >= 2);
  assert.equal((await call(a, '/direct/' + s.id, 'POST', {body: '[مكالمة]\nمكالمة صوتية، المدة 9:99'})).s, 400);
  run('INSERT INTO blocks(blocker_id,blocked_id) VALUES(?,?)', s.id, a.id); assert.equal((await call(a, `/direct/${s.id}/call`, 'POST', {offer: SDP})).s, 403);
});

const OGG = 'OggS', voice = async (who, peer, text) => { const data = 'data:audio/ogg;base64,' + Buffer.from(OGG + text + '|' + '.'.repeat(400)).toString('base64'), {j} = await call(who, '/upload-audio', 'POST', {data}); assert.ok(j.id); assert.equal((await call(who, '/direct/' + peer.id, 'POST', {body: 'نص يكتبه المرسل بدل الصوت', attachment_id: j.id})).s, 200); return j.id };

test('المقطع الصوتي: يصل والنص تحته، ولا يصل قبل فحصه', async () => {
  const a = mk(), s = shop(), id = await voice(a, s, 'بطيء عندي تسريب ماء في المطبخ');
  const mine = (await thread(a, s))[0]; assert.equal(mine.voice, 'wait'); assert.equal(mine.id, -id);
  assert.deepEqual(await thread(s, a), []); assert.equal((await call(s, '/files/' + id)).s, 403);
  const m = await until(async () => (await thread(s, a))[0]);
  assert.equal(m.body, 'بطيء عندي تسريب ماء في المطبخ', 'النص من الصوت لا مما كتبه المرسل، وبلا أسرار الخادم'); assert.equal(m.attachment_id, id);
  const list = await thread(a, s); assert.equal(list.length, 1); assert.equal(list[0].voice, undefined);
  assert.equal(one("SELECT COUNT(*) n FROM notifications WHERE user_id=? AND link=?", s.id, '#/direct/' + a.id).n, 1);
  await voice(a, s, 'اشتركوا في القناة'); await until(async () => (await thread(s, a)).length === 2); assert.equal((await thread(s, a)).at(-1).body, 'مرفق', 'عبارة يخترعها البرنامج عند السكوت');
});

test('المقطع الصوتي: إذا قيل فيه رقم لا يصل، ويصل التنبيه للإدارة بالنص والمقطع', async () => {
  const a = mk({name: 'خالد'}), s = shop({name: 'محل الاختبار'}), boss = mk({role: 'admin'}), text = 'كلمني على صفر خمسة خمسة سبعة ستة خمسة أربعة ثلاثة اثنين واحد', id = await voice(a, s, text);
  await until(async () => (await thread(a, s))[0]?.voice === 'held');
  assert.deepEqual(await thread(s, a), []); assert.equal((await call(s, '/files/' + id)).s, 403); assert.ok(!JSON.stringify((await call(s, '/chats')).j).includes('خالد'));
  const f = (await call(boss, '/admin/ai/findings')).j.find(x => x.kind === 'voice_number' && x.evidence.attachment_id === id);
  assert.equal(f.severity, 'high'); assert.ok(f.reason.includes(text) && f.reason.includes('محل الاختبار') && f.title.includes('خالد')); assert.equal((await fetch(`${B}/api/files/${id}`, {headers: {cookie: boss.cookie}})).status, 200);
  assert.ok(one("SELECT 1 x FROM notifications WHERE user_id=? AND text LIKE '%رقم تواصل%'", boss.id)); assert.ok(one("SELECT 1 x FROM notifications WHERE user_id=? AND text LIKE 'لم يصل مقطعك%'", a.id));
  assert.equal((await call(a, '/direct/' + s.id, 'POST', {attachment_id: id})).s, 409, 'لا يُعاد إرساله');
  assert.equal((await call(s, '/direct/message/-' + id, 'DELETE')).s, 404); assert.equal((await call(a, '/direct/message/-' + id, 'DELETE')).s, 200);
  assert.deepEqual(await thread(a, s), []); assert.equal(one('SELECT 1 x FROM attachments WHERE id=?', id), undefined);
});

test('المقطع الصوتي: الطويل والتالف لا يصلان، وعطل البرنامج لا يوقف المقاطع ويُنبَّه عليه مرة في اليوم', async () => {
  const a = mk(), s = shop(); await voice(a, s, 'طويل'); await until(async () => (await thread(a, s))[0]?.voice === 'long');
  await voice(a, s, 'تالف'); await until(async () => (await thread(a, s))[1]?.voice === 'bad'); assert.deepEqual(await thread(s, a), []);
  await voice(a, s, 'عطل'); await voice(a, s, 'عطل'); await until(async () => (await thread(s, a)).length === 2);
  assert.deepEqual(rows("SELECT severity FROM ai_findings WHERE kind='voice_text_down' ORDER BY id").map(x => x.severity), ['medium', 'high']); assert.equal((await thread(a, s)).length, 4);
});
