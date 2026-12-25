import {test,describe,before,after} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {mk} from './harness.mjs';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const codeOf=m=>/letter-spacing:6px">(\d+)</.exec(m.html||'')?.[1];

// ───────────── A) رحلة العميل الكاملة + التكرار + الصلاحيات (نظام الدفع النقدي) ─────────────
describe('A: رحلة العميل والدفع النقدي',()=>{
  const S=mk(3801);let o,h,aid;
  before(()=>S.start());after(()=>S.stop());

  test('A1 الرحلة كاملة: اتفاق ← إنجاز ← اختيار كاش ← استلام ← عمولة وفاتورة',async()=>{
    o=await S.client('ja1');h=await S.helper('jh1');aid=await S.deal(o,h);
    assert.equal((await o.c(`/agreements/${aid}/choose-cash`,'POST')).s,200);
    const r=await h.c(`/agreements/${aid}/cash-received`,'POST');assert.equal(r.s,200);
    const a=S.q('SELECT status,paid_at,paid_via FROM agreements WHERE id=?',aid)[0];
    assert.ok(a.paid_at,'paid_at');assert.equal(a.paid_via,'cash');
    assert.equal(S.q('SELECT COUNT(*) n FROM agreement_commissions WHERE agreement_id=?',aid)[0].n,1,'عمولة واحدة');
  });

  test('A2 تكرار cash-received (تسلسلي): لا عمولة ثانية',async()=>{
    const r=await h.c(`/agreements/${aid}/cash-received`,'POST');
    assert.equal(r.s,200);assert.equal(r.j.already,true);
    assert.equal(S.q('SELECT COUNT(*) n FROM agreement_commissions WHERE agreement_id=?',aid)[0].n,1);
  });

  test('A3 تكرار متوازي ×10 على اتفاق جديد: عمولة وفاتورة واحدة فقط',async()=>{
    const id=await S.deal(o,h);
    const rs=await Promise.all(Array.from({length:10},()=>h.c(`/agreements/${id}/cash-received`,'POST')));
    assert.ok(rs.every(r=>r.s===200),'statuses '+rs.map(r=>r.s));
    assert.equal(S.q('SELECT COUNT(*) n FROM agreement_commissions WHERE agreement_id=?',id)[0].n,1);
    const msgs=S.q("SELECT COUNT(*) n FROM direct_messages WHERE body LIKE ?",`%تأكيد استلام المبلغ كاش لاتفاق رقم ${id}%`)[0].n;
    assert.equal(msgs,1,'رسالة تأكيد واحدة، الفعلي: '+msgs);
  });

  test('A4 تكرار choose-cash ×3: رسالة واحدة للمساعد (idempotent)',async()=>{
    const id=await S.deal(o,h);
    for(let i=0;i<3;i++)await o.c(`/agreements/${id}/choose-cash`,'POST');
    const n=S.q("SELECT COUNT(*) n FROM direct_messages WHERE body LIKE ?",`%الدفع كاش لاتفاق رقم ${id}.%`)[0].n;
    assert.equal(n,1,'رسائل مكررة للمساعد: '+n);
  });

  test('A5 الصلاحيات: كل طرف يسوي دوره فقط',async()=>{
    const id=await S.deal(o,h);const x=await S.client('jx1');
    assert.equal((await h.c(`/agreements/${id}/choose-cash`,'POST')).s,403);
    assert.equal((await o.c(`/agreements/${id}/cash-received`,'POST')).s,403,'العميل لا يؤكد الاستلام');
    assert.equal((await x.c(`/agreements/${id}/cash-received`,'POST')).s,403,'غريب');
    assert.equal((await S.cl()(`/agreements/${id}/cash-received`,'POST')).s,401,'بلا جلسة');
    assert.equal((await o.c(`/agreements/${id}/record-payment`,'POST',{amount:200})).s,404,'مسار السداد اليدوي محذوف');
  });

  test('A6 حالات غير سليمة: قبل الاعتماد، وعلى ملغى، ومعرّف غير موجود',async()=>{
    const a=await o.c(`/direct/${h.id}/agreements`,'POST',{amount:50,description:'لم يعتمد'});
    assert.equal((await h.c(`/agreements/${a.j.id}/cash-received`,'POST')).s,400,'قبل الاعتماد');
    assert.equal((await h.c(`/agreements/999999/cash-received`,'POST')).s,404);
    assert.equal((await o.c(`/agreements/abc/choose-cash`,'POST')).s,404);
  });

  test('A7 مسارات الدفع الإلكتروني القديمة محذوفة (404): لا سطح هجوم متبقٍ',async()=>{
    const r=await fetch(S.B+'/api/payments/hala/webhook',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
    assert.equal(r.status,404);
    for(const [m,pth] of [['POST','/api/helper/hala'],['GET','/api/me/payment-config'],['GET','/api/admin/supply-report'],['POST','/api/admin/invoicing']])assert.equal((await fetch(S.B+pth,{method:m,headers:{'content-type':'application/json'},body:m==='POST'?'{}':undefined})).status,404,pth);
  });

  test('A8 استقلال الأنظمة: البريد معطّل/معلّق ولا يتأثر الدفع',async()=>{
    for(const m of ['500','neterr','hang']){
      S.mode('ok');const h=await S.helper('ja8'+m); // محل جديد: من عليه 3 عمولات لا يبدأ اتفاقًا جديدًا
      S.mode(m);const id=await S.deal(o,h);const t0=Date.now();
      const r=await h.c(`/agreements/${id}/cash-received`,'POST',null,{timeout:5000});
      assert.equal(r.s,200,'mode='+m);assert.ok(Date.now()-t0<2000,`بطيء مع ${m}: ${Date.now()-t0}ms`);
      assert.ok(S.q('SELECT paid_at FROM agreements WHERE id=?',id)[0].paid_at);
    }
    S.mode('ok');
  });
});

// ───────────── B) تكامل البريد: فشل، تايم أوت، تكرار، رد ضائع ─────────────
describe('B: تكامل البريد (Resend)',()=>{
  const S=mk(3802);before(()=>S.start());after(()=>S.stop());

  test('B1 التسجيل يكتمل مع 500 / خطأ شبكة / تعليق، بدون انتظار البريد',async()=>{
    let i=0;for(const m of ['500','neterr','hang','429']){
      S.mode(m);const c=S.cl();const t0=Date.now();
      const r=await c('/register','POST',{name:'ب'+m,email:`b1${++i}@t.sa`,password:'12345678',terms:1,age:1,phone:S.q('SELECT 1 x')&&'05'+(60000000+i),city:'جدة'},{timeout:5000});
      assert.equal(r.s,200,m);assert.ok(Date.now()-t0<1500,`التسجيل انتظر البريد (${m}) ${Date.now()-t0}ms`);
    }
    S.mode('ok');
  });

  test('B2 resend-verification مع 500: رد 503 واضح وليس 500',async()=>{
    const u=await S.client('b2');S.x('UPDATE users SET email_verified=0 WHERE id=?',u.id);S.mode('500');
    const r=await u.c('/me/resend-verification','POST');assert.equal(r.s,503);S.mode('ok');
  });

  test('B3 resend-verification مع تعليق الطرف الثاني: يرد خلال 10 ثوانٍ (يحتاج timeout)',async()=>{
    const u=await S.client('b3');S.x('UPDATE users SET email_verified=0 WHERE id=?',u.id);S.mode('hang');
    const t0=Date.now();let r,aborted=false;
    try{r=await u.c('/me/resend-verification','POST',null,{timeout:10000})}catch{aborted=true}
    S.mode('ok');
    assert.ok(!aborted,`الطلب علّق >10ث: لا يوجد timeout على fetch لـ Resend`);
  });

  test('B4 التعليق لا يجمّد الخادم: باقي الطلبات تشتغل أثناءه',async()=>{
    const u=await S.client('b4');S.x('UPDATE users SET email_verified=0 WHERE id=?',u.id);S.mode('hang');
    const pend=u.c('/me/resend-verification','POST',null,{timeout:3000}).catch(()=>{});
    const t0=Date.now();const h=await fetch(S.B+'/healthz');assert.ok(h.ok&&Date.now()-t0<500);
    await pend;S.mode('ok');
  });

  test('B5 رد ضائع (الطرف الثاني أرسل): إعادة الطلب تُبطل الرمز الأول',async()=>{
    const u=await S.client('b5');S.x('UPDATE users SET email_verified=0 WHERE id=?',u.id);
    const before=S.log().length;S.mode('lost');
    const r1=await u.c('/me/resend-verification','POST');S.mode('ok');
    const r2=await u.c('/me/resend-verification','POST');
    const sent=S.log().slice(before).filter(m=>m.to==='b5@t.sa');
    const first=codeOf(sent[0]),second=codeOf(sent[1]);
    assert.equal(r1.s,503);assert.equal(r2.s,200);
    const v=await u.c('/verify-code','POST',{code:first});
    assert.equal(v.s,200,`الرمز الأول (${first}) المرسل فعلاً للمستخدم صار باطلاً بعد إعادة المحاولة`);
  });

  test('B6 حد التكرار: الطلب الرابع خلال الساعة يُرفض 429',async()=>{
    const u=await S.client('b6');S.x('UPDATE users SET email_verified=0 WHERE id=?',u.id);
    const rs=[];for(let i=0;i<4;i++)rs.push((await u.c('/me/resend-verification','POST')).s);
    assert.deepEqual(rs,[200,200,200,429]);
  });

  test('B7 قفل الرمز بعد 5 محاولات خاطئة',async()=>{
    const u=await S.client('b7');S.x('UPDATE users SET email_verified=0 WHERE id=?',u.id);await u.c('/me/resend-verification','POST');
    const code=codeOf(S.log().filter(m=>m.to==='b7@t.sa').pop());
    for(let i=0;i<5;i++)await u.c('/verify-code','POST',{code:code==='0000'?'1111':'0000'});
    assert.notEqual((await u.c('/verify-code','POST',{code})).s,200,'الرمز الصحيح مقفول بعد 5 خاطئة');
  });

  test('B8 طول الرمز 6 أرقام',async()=>{
    const u=await S.client('b8');S.x('UPDATE users SET email_verified=0 WHERE id=?',u.id);await u.c('/me/resend-verification','POST');
    const c=codeOf(S.log().filter(m=>m.to==='b8@t.sa').pop());assert.equal(c.length,6,`طول الرمز الفعلي ${c.length}`);
  });
});

// ───────────── C) Web Push: انتهاء الاشتراك، تعليق، فشل ─────────────
describe('C: تكامل الإشعارات (Web Push)',()=>{
  const S=mk(3803);
  const ecdh=crypto.createECDH('prime256v1');ecdh.generateKeys();
  const kp=crypto.generateKeyPairSync('ec',{namedCurve:'P-256'});const j=kp.publicKey.export({format:'jwk'});
  const VP=Buffer.concat([Buffer.from([4]),Buffer.from(j.x,'base64url'),Buffer.from(j.y,'base64url')]).toString('base64url');
  const VK=kp.privateKey.export({format:'jwk'}).d;
  before(()=>S.start({VAPID_PUBLIC_KEY:VP,VAPID_PRIVATE_KEY:VK,VAPID_SUBJECT:'mailto:ops@real-domain.sa',TURN_URLS:'stun:turn.test:3478',CALL_RING_MS:'1800'}));after(()=>S.stop());
  const sub=async(u,n)=>u.c('/push/subscribe','POST',{endpoint:'https://push.test/'+n,keys:{p256dh:ecdh.getPublicKey().toString('base64url'),auth:crypto.randomBytes(16).toString('base64url')}});
  const trigger=async(o,h)=>{await o.c(`/direct/${h.id}/agreements`,'POST',{amount:77,description:'محفز'})};

  test('C1 اشتراك منتهي (410) يُحذف تلقائيًا',async()=>{
    const o=await S.client('pc1'),h=await S.helper('ph1');assert.equal((await sub(h,'dead1')).s,200);
    S.mode('410');await trigger(o,h);await sleep(800);S.mode('ok');
    assert.equal(S.q("SELECT COUNT(*) n FROM push_subscriptions WHERE endpoint='https://push.test/dead1'")[0].n,0);
  });
  test('C2 اشتراك سليم يستلم الإشعار (200) ويبقى',async()=>{
    const o=await S.client('pc2'),h=await S.helper('ph2');await sub(h,'ok1');const b=S.log().filter(m=>m.url.includes('push.test/ok1')).length;
    await trigger(o,h);await sleep(800);
    assert.ok(S.log().filter(m=>m.url.includes('push.test/ok1')).length>b,'لم يصل طلب Push');
    assert.equal(S.q("SELECT COUNT(*) n FROM push_subscriptions WHERE endpoint='https://push.test/ok1'")[0].n,1);
  });
  test('C3 خدمة الدفع معلّقة: العملية الرئيسية (إنشاء الاتفاق) لا تتأخر',async()=>{
    const o=await S.client('pc3'),h=await S.helper('ph3');await sub(h,'hang1');S.mode('hang');
    const t0=Date.now();const r=await o.c(`/direct/${h.id}/agreements`,'POST',{amount:90,description:'وصف كافي'},{timeout:5000});S.mode('ok');
    assert.equal(r.s,200);assert.ok(Date.now()-t0<1500,`${Date.now()-t0}ms`);
  });
  test('C5 الجوال المقفل يرن حتى الرد: الإشعار يتكرر ولا يمنعه حد الإشعارات، ويقف بعد الرد ولمن يسمع الرنة في التطبيق',async()=>{
    const o=await S.client('pc5'),h=await S.helper('ph5');await sub(h,'ring1');const sent=()=>S.log().filter(m=>m.url.endsWith('/ring1')).length,ring=async()=>{const r=await o.c(`/direct/${h.id}/call`,'POST',{offer:SDP});assert.equal(r.s,200);assert.ok(r.j.id);return r.j.id},SDP='v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n';
    for(let i=0;i<12;i++)await o.c('/direct/'+h.id,'POST',{body:'رسالة '+i});
    const t=(await h.c(`/direct/${o.id}/start-task`,'POST')).j.id;assert.equal((await h.c(`/agreements/${t}/arrived`,'POST')).s,200);
    await sleep(300);const full=sent();assert.equal(full,10,'استُهلك حد الإشعارات قبل المكالمة');
    await ring();await sleep(2300);assert.equal(sent()-full,9,'تسع رنات ثم انتهت المدة');
    await ring();await h.c('/call?loud=1');await sleep(2300);assert.equal(sent()-full,10,'الرنة مسموعة في التطبيق فلا يتكرر الإشعار');
    const id=await ring();assert.equal((await h.c(`/call/${id}/answer`,'POST',{answer:SDP})).s,200);await sleep(700);assert.equal(sent()-full,11,'بعد الرد لا رنين');await o.c(`/call/${id}/end`,'POST');
  });
  test('C4 انقطاع شبكة مع Push: لا انهيار للخادم',async()=>{
    const o=await S.client('pc4'),h=await S.helper('ph4');await sub(h,'net1');S.mode('neterr');
    const r=await o.c(`/direct/${h.id}/agreements`,'POST',{amount:91,description:'وصف كافي'});await sleep(500);S.mode('ok');
    assert.equal(r.s,200);assert.ok((await fetch(S.B+'/healthz')).ok);
  });
});

// ───────────── D) الانهيار والاسترجاع وسلامة البيانات ─────────────
describe('D: انقطاع العملية وسلامة البيانات',()=>{
  const S=mk(3804);before(()=>S.start());after(()=>S.stop());

  test('D1 قتل الخادم (SIGKILL) أثناء كتابات متوازية ثم إعادة التشغيل: القاعدة سليمة والحالة متسقة',async()=>{
    const o=await S.client('d1'),h=await S.helper('dh1');const ids=[];
    for(let i=0;i<12;i++)ids.push(await S.deal(o,h,100+i));
    const inflight=ids.map(id=>h.c(`/agreements/${id}/cash-received`,'POST',null,{timeout:4000}).catch(()=>({s:0})));
    await sleep(15);await S.stop('SIGKILL');await Promise.allSettled(inflight);
    await S.start();
    assert.equal(S.q('PRAGMA integrity_check')[0].integrity_check,'ok');
    const bad=S.q("SELECT a.id,a.paid_via,(SELECT COUNT(*) FROM agreement_commissions c WHERE c.agreement_id=a.id) n FROM agreements a WHERE a.id IN ("+ids.join(',')+")").filter(r=>(r.paid_via==='cash')!==(r.n===1));
    assert.deepEqual(bad,[],'اتفاق مدفوع بلا عمولة أو العكس (حالة جزئية)');
    // يمكن إكمال ما انقطع بإعادة الطلب
    for(const id of ids)assert.equal((await h.c(`/agreements/${id}/cash-received`,'POST')).s,200);
    assert.equal(S.q('SELECT COUNT(*) n FROM agreement_commissions WHERE agreement_id IN ('+ids.join(',')+')')[0].n,12);
  });

  test('D2 الجلسة تبقى بعد إعادة التشغيل',async()=>{
    const o=await S.client('d2');await S.stop();await S.start();
    assert.equal((await o.c('/me')).s,200);
  });

  test('D3 ضغط كتابة متوازي (60 اتفاق): بلا 5xx / database is locked',async()=>{
    const o=await S.client('d3'),h=await S.helper('dh3');
    const rs=await Promise.all(Array.from({length:60},(_,i)=>o.c(`/direct/${h.id}/agreements`,'POST',{amount:10+i,description:'ضغط '+i})));
    const codes={};rs.forEach(r=>codes[r.s]=(codes[r.s]||0)+1);
    assert.ok(!rs.some(r=>r.s>=500),'أكواد: '+JSON.stringify(codes));
  });

  test('D4 مدخلات تالفة: JSON خاطئ / جسم ضخم / نوع خاطئ لا تعطي 500',async()=>{
    const o=await S.client('d4');
    const bad=await fetch(S.B+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:'{bad json'});assert.ok(bad.status<500,'JSON خاطئ '+bad.status);
    const big=await fetch(S.B+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'x'.repeat(2e5)})});assert.equal(big.status,413);
    const t=await o.c('/direct/abc/agreements','POST',{amount:'NaN'});assert.ok(t.s<500,'معرّف خاطئ '+t.s);
  });
});

// ───────────── E) المراقبة واللوج ─────────────
describe('E: المراقبة واللوج',()=>{
  const S=mk(3805);before(()=>S.start());after(()=>S.stop());

  test('E1 /healthz يعمل ويفحص القاعدة',async()=>{const r=await fetch(S.B+'/healthz');assert.equal(r.status,200)});

  test('E2 معرّف طلب (correlation ID) يرجع في الترويسة ويُمرَّر للّوج',async()=>{
    const r=await fetch(S.B+'/api/skills',{headers:{'x-request-id':'abc-123'}});
    const id=r.headers.get('x-request-id');assert.ok(id,'لا يوجد x-request-id في الرد');
  });

  test('E3 لوج للطلبات الواردة (حالة وزمن)',async()=>{
    await fetch(S.B+'/api/skills');await sleep(200);
    assert.match(S.out(),/GET.*\/api\/skills|\/api\/skills/,'لا يوجد سطر لوج للطلب');
  });

  test('E4 لوحة المراقبة للإدارة فقط',async()=>{
    const u=await S.client('e4');assert.equal((await u.c('/admin/monitor')).s,403);
    assert.equal((await S.cl()('/admin/monitor')).s,401);
  });

  test('E5 فشل البريد يظهر في اللوج بسبب واضح',async()=>{
    S.mode('500');const u=await S.client('e5');S.x('UPDATE users SET email_verified=0 WHERE id=?',u.id);await u.c('/me/resend-verification','POST');S.mode('ok');await sleep(200);
    assert.match(S.out(),/Resend رفض الطلب، الحالة 500/);
  });
});

// ───────────── F) إعادة محاولة البريد ─────────────
describe('F: إعادة محاولة البريد',()=>{
  const S=mk(3806);before(()=>S.start({MAIL_RETRY_MS:'300,600'}));after(()=>S.stop());
  const n=(to)=>S.log().filter(m=>m.to===to).length;

  test('F1 عطل مؤقت (500) ثم تعافي: الرسالة تصل تلقائيًا بعد إعادة المحاولة',async()=>{
    const u=await S.client('f1');S.x('UPDATE users SET email_verified=0 WHERE id=?',u.id);const b=n('f1@t.sa');
    S.mode('500');const r=await u.c('/me/resend-verification','POST');assert.equal(r.s,503,'الطلب الأصلي يرجع فورًا بخطأ واضح');
    S.mode('ok');await sleep(900);
    const ok=S.log().filter(m=>m.to==='f1@t.sa'&&m.mode==='ok').length;assert.ok(ok>=1,'لم تصل بعد التعافي');
  });
  test('F2 عطل دائم: تتوقف بعد المحاولات المحددة (محاولة أولى + 2) ولا تستمر للأبد',async()=>{
    const u=await S.client('f2');S.x('UPDATE users SET email_verified=0 WHERE id=?',u.id);const b=n('f2@t.sa');
    S.mode('500');await u.c('/me/resend-verification','POST');await sleep(2000);const after1=n('f2@t.sa')-b;await sleep(1200);const after2=n('f2@t.sa')-b;S.mode('ok');
    assert.equal(after1,3,'محاولات: '+after1);assert.equal(after2,3,'استمرت المحاولات');
  });
  test('F3 خطأ دائم من الطرف الثاني (4xx) لا يُعاد',async()=>{
    // لا وضع 4xx في المحاكي سوى 410؛ نستعمله كخطأ عميل
    const u=await S.client('f3');S.x('UPDATE users SET email_verified=0 WHERE id=?',u.id);const b=n('f3@t.sa');
    S.mode('410');await u.c('/me/resend-verification','POST');await sleep(1500);S.mode('ok');
    assert.equal(n('f3@t.sa')-b,1,'أُعيدت رسالة مرفوضة نهائيًا');
  });
  test('F4 الإعادة لا تعطّل الخادم ولا الطلبات الأخرى',async()=>{
    const u=await S.client('f4');S.x('UPDATE users SET email_verified=0 WHERE id=?',u.id);S.mode('hang');
    await u.c('/me/resend-verification','POST',null,{timeout:12000}).catch(()=>{});
    const t0=Date.now();assert.ok((await fetch(S.B+'/healthz')).ok&&Date.now()-t0<500);S.mode('ok');
  });
});
