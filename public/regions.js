// مشرفو المناطق في الواجهة: صفحة تسجيل المحل برمز المنطقة، وصفحة المشرف، وبطاقة العمل (تستخدمها لوحة الإدارة أيضًا).
// يُحمَّل عند الحاجة فقط من loadRegions() في app.js
window.Regions=(()=>{
const latin=v=>String(v??'').replace(/[٠-٩]/g,d=>d.charCodeAt(0)-0x660).replace(/[۰-۹]/g,d=>d.charCodeAt(0)-0x6f0);
const digits=(v,n)=>latin(v).replace(/\D/g,'').slice(0,n);
const linkOf=d=>(d.base||location.origin)+'/j/'+d.code;
const bare=u=>u.replace(/^https?:\/\//,'');
const waPhone=p=>'966'+String(p||'').replace(/^0/,'');
const money=n=>Number(n||0).toLocaleString('en-GB',{maximumFractionDigits:2});
const en=()=>sessionStorage.getItem('lang')==='en';
const day=s=>s?new Date(String(s).replace(' ','T')+'Z').toLocaleDateString(en()?'en-GB':'ar-SA-u-ca-gregory-nu-latn',{timeZone:'Asia/Riyadh',day:'numeric',month:'long',year:'numeric'}):'';
// حالة توثيق المحل كما تظهر للمشرف وللإدارة: [النص، اللون، يحتاج متابعة]
const STATE={verified:['موثّق','ok',0],review:['بانتظار مراجعة الإدارة','wait',0],missing:['لم يضف السجل التجاري','todo',1],email:['لم يفعّل بريده','todo',1],rejected:['السجل التجاري مرفوض','todo',1],other:['غير موثّق','wait',0]};
const stateTag=s=>{const x=STATE[s]||STATE.review;return `<span class="rg-tag ${x[1]}">${x[0]}</span>`};
const activeTag=on=>on?'<span class="rg-tag ok" data-en=Active>نشطة</span>':'<span class="rg-tag todo" data-en=Paused>متوقفة</span>';
const bar=(n,target,label)=>`<div class=rg-bar role=progressbar aria-valuemin=0 aria-valuemax=${target||0} aria-valuenow=${Math.min(n,target||0)} aria-label="${label}"><i style="width:${target?Math.min(100,Math.round(n/target*100)):0}%"></i></div>`;
const IC={pin:'<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx=12 cy=10 r=2.5 />',call:'<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2z"/>',wa:'<path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z"/><path d="M9 9.5c.3 2.5 3 5 5.5 5.3"/>',qr:'<rect x=4 y=4 width=6 height=6 rx=1 /><rect x=14 y=4 width=6 height=6 rx=1 /><rect x=4 y=14 width=6 height=6 rx=1 /><path d="M14 14h2v2h-2zM18 14h2M14 18v2M18 18h2v2"/>',link:'<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'};
const icon=k=>`<svg viewBox="0 0 24 24" width=20 height=20 fill=none stroke=currentColor stroke-width=1.8 stroke-linecap=round stroke-linejoin=round aria-hidden=true>${IC[k]}</svg>`;

// إرسال مرة واحدة: الزر يتوقف حتى يصل الرد، والخطأ يظهر داخل النموذج نفسه ويبقى حتى يُصحَّح
const send=(form,f)=>{const box=form.querySelector('.rg-err');form.addEventListener('input',()=>{if(box)box.hidden=true});form.onsubmit=async e=>{e.preventDefault();const b=form.querySelector('button[type=submit]');if(b.disabled)return;const t=b.textContent;b.disabled=true;b.textContent='جارٍ الإرسال…';if(box)box.hidden=true;
try{await f(Object.fromEntries(new FormData(form)),form)}catch(x){if(box){box.textContent=x.message;box.hidden=false;box.scrollIntoView({block:'center'})}else toast(x.message,1)}finally{if(b.isConnected){b.disabled=false;b.textContent=t}}}};
const err='<p class=rg-err role=alert hidden></p>';

// نافذة منبثقة: ✕ أو Escape يغلقها ويعود التركيز إلى الزر الذي فتحها. الضغط خارجها يغلقها إلا في النماذج حتى لا يضيع ما كُتب
const modal=(title,html,{cls='',form=false,onclose}={})=>{const opener=document.activeElement,o=document.createElement('div');o.className='ov rg-ov';
  o.innerHTML=`<div class="mo ${cls}" role=dialog aria-modal=true aria-labelledby=rgCt tabindex=-1><div class=rg-mh><h3 id=rgCt>${title}</h3><button type=button class=rg-x data-x aria-label="إغلاق">✕</button></div>${html}</div>`;
  const close=()=>{document.removeEventListener('keydown',key);removeEventListener('hashchange',close);o.remove();onclose?.();if(opener?.isConnected)opener.focus()};
  const key=e=>{if(document.body.lastElementChild?.classList.contains('ov')&&document.body.lastElementChild!==o)return;if(e.key==='Escape')return close();if(e.key!=='Tab')return;const f=[...o.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select,textarea')].filter(x=>x.offsetParent);if(!f.length)return;const a=f[0],z=f[f.length-1];if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus()}else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus()}};
  document.addEventListener('keydown',key);addEventListener('hashchange',close);o.onclick=e=>{if(e.target.closest('[data-x]')||(!form&&e.target===o))close()};
  document.body.append(o);(form?o.querySelector('form input,form select'):o.firstElementChild).focus();return{o,close,q:s=>o.querySelector(s)}};

// ---------- تسجيل المحل برمز المنطقة ----------
const head=(h,p)=>`<div class=auth-head><img class=auth-logo src=/brand-full.png alt="مُصلح"><h1>${h}</h1><p>${p}</p></div>`;
const notice=(h,p,acts)=>{app.innerHTML=`<section class="auth rg-join">${head(h,p)}<div class=auth-form>${acts}</div></section>`};

function askCode(msg){
  app.innerHTML=`<section class="auth rg-join">${head('التسجيل برمز المنطقة','اكتب الأرقام الخمسة الموجودة على بطاقة مشرف المنطقة.')}
  <form id=rgc class=auth-form><label>رمز المنطقة<input name=code class=rg-code inputmode=numeric autocomplete=off maxlength=5 required dir=ltr aria-describedby=rgcE></label><p class=rg-err role=alert id=rgcE${msg?'':' hidden'}>${esc(msg||'')}</p><button class=btn type=submit data-en=Continue>متابعة</button></form>
  <p class=auth-alt>ليس لديك رمز؟ <a href="#/register">أنشئ حسابًا</a></p></section>`;
  const f=$('#rgc'),i=f.code,e=$('#rgcE');i.oninput=()=>{i.value=digits(i.value,5);e.hidden=true};
  f.onsubmit=ev=>{ev.preventDefault();if(i.value.length!==5){e.textContent='الرمز 5 أرقام';e.hidden=false;return}const h='#/join/'+i.value;if(location.hash===h)join(i.value);else location.hash=h};
}

const typeField=`<fieldset class="acct rg-type"><legend>نوع النشاط</legend><label class=check><input type=radio name=helper_type value=company checked> متجر</label><label class=check><input type=radio name=helper_type value=establishment> تخصص فني</label></fieldset>`;
const secField=cats=>`<fieldset class="acct rg-secs"><legend>القسم (واحد أو اثنان)</legend><div class=secs>${specBoxes(cats)}</div></fieldset>`;
const crField='<label>السجل التجاري، 10 أرقام (اختياري الآن)<input name=cr_number inputmode=numeric maxlength=10 dir=ltr autocomplete=off><small>يمكنك إضافته لاحقًا من حسابك. يصبح محلك موثّقًا بعد مراجعة الإدارة.</small></label>';
const phoneField=v=>`<label>رقم الجوال<input name=phone type=tel inputmode=numeric maxlength=10 pattern="05[0-9]{8}" title="10 أرقام تبدأ بـ 05" dir=ltr required placeholder="05XXXXXXXX" value="${esc(v||'')}"></label>`;
const seenNote='<p class=rg-note>مشرف المنطقة يتابع تسجيل محلك، ويظهر له: اسم المحل وجواله وقسمه وحالة توثيقه وعدد مهامه المكتملة. ولا يرى محادثاتك ولا عملاءك ولا مبالغ مهامك.</p>';

async function join(code){
  // إذا انتقل المستخدم لصفحة أخرى أثناء التحميل فلا نكتب فوقها
  const here=location.hash,left=()=>location.hash!==here;code=digits(code,5);if(code.length!==5)return askCode();
  let d;try{d=await api('/join/'+code)}catch(x){return left()?undefined:askCode(x.message)}
  if(left())return;
  const u=me.user;
  if(!d.active)return notice('هذا الرمز متوقف حاليًا',u?'يمكنك تسجيل محلك من ملفك الشخصي، أو كتابة رمز آخر.':'يمكنك إنشاء حسابك من صفحة التسجيل العادية، ثم تسجيل محلك من ملفك الشخصي.',`${u?'<a class=btn href="#/profile">ملفي الشخصي</a>':'<a class=btn href="#/register">إنشاء حساب</a>'}<a class="btn alt" href="#/join">كتابة رمز آخر</a>`);
  const H='سجّل محلك في مُصلح',P='استقبل طلبات السباكة والكهرباء من العملاء القريبين منك.';
  if(u&&(u.account_type==='helper'||u.helper_type))return notice('محلك مسجّل من قبل','رمز المنطقة للمحلات الجديدة فقط، ولا تحتاج إلى التسجيل مرة ثانية.','<a class=btn href="#/">الصفحة الرئيسية</a>');
  const {categories}=await api('/skills'),view=u&&(u.role!=='user'||me.supervisor);if(left())return;
  const from=`<div class=rg-from>${icon('pin')}<div><small>${d.supervisor?'التسجيل عن طريق مشرف المنطقة':'التسجيل عن طريق مُصلح'}</small><b data-noen>${esc(d.supervisor||d.region)}</b><span>${d.supervisor?`<span data-noen>${esc(d.region)}</span>، `:''}${esc(d.city)}</span></div></div>`;
  const newUser=!u||view;
  app.innerHTML=`<section class="auth rg-join">${head(H,P)}${from}
  <form id=rgj class=auth-form>${view?'<p class=rg-note role=status><b>معاينة فقط.</b> هكذا تظهر الصفحة لأصحاب المحلات. لا يمكن التسجيل من حساب الإدارة أو المشرف.</p>':u?`<p class=rg-note>سيتحوّل حسابك <b dir=ltr data-noen>${esc(u.email)}</b> إلى حساب محل في مدينة <b>${esc(d.city)}</b>.</p>`:''}
  <label>اسم المحل<input name=name required minlength=2 maxlength=60 autocomplete=organization value="${newUser?'':esc(u.name||'')}"></label>${phoneField(newUser?'':u.phone)}
  ${newUser?`<label>البريد الإلكتروني<input name=email type=email required autocomplete=email dir=ltr placeholder="name@example.com"></label><label>كلمة المرور (8 أحرف على الأقل)<span class=pw-wrap><input name=password type=password minlength=8 required autocomplete=new-password dir=ltr><button type=button class=pw-eye id=rgEye aria-label="إظهار كلمة المرور">عرض</button></span></label>`:''}
  ${typeField}${secField(categories)}${crField}
  ${newUser?`<label class=check><input type=checkbox name=age required><span>عمري 18 سنة فأكثر</span></label><label class="check multi"><input type=checkbox name=terms required><span data-en="I agree to <a href=&quot;#/terms&quot;>Terms</a> and <a href=&quot;#/privacy&quot;>Privacy policy</a>, and acknowledge that the platform is only a technical intermediary and bears no responsibility for agreements between parties.">أوافق على <a href="#/terms">الشروط</a> و<a href="#/privacy">سياسة الخصوصية</a>، وأقر بأن المنصة وسيط تقني فقط ولا تتحمل مسؤولية الاتفاقات بين الأطراف</span></label><label class="check rg-mk"><input type=checkbox name=marketing><span data-en="I agree to receive offers and marketing updates by email (you can unsubscribe anytime)">أوافق على استقبال العروض والتحديثات التسويقية على بريدي الإلكتروني (يمكنني إلغاء الاشتراك في أي وقت)</span></label>`:''}
  ${seenNote}${err}<button class=btn type=submit${view?' disabled':''}>تسجيل المحل</button></form>
  ${u?'':'<p class=auth-alt>لديك حساب؟ <a href="#/login" id=rgLogin>سجّل دخولك</a></p>'}</section>`;
  const f=$('#rgj');f.querySelector('.secs').onchange=specLimit;f.phone.oninput=()=>{f.phone.value=digits(f.phone.value,10)};f.cr_number.oninput=()=>{f.cr_number.value=digits(f.cr_number.value,10)};
  const eye=$('#rgEye');if(eye)eye.onclick=()=>{const p=f.password,on=p.type==='password';p.type=on?'text':'password';eye.textContent=on?'إخفاء':'عرض'};
  const li=$('#rgLogin');if(li)li.onclick=()=>{window.__postLogin='#/join/'+code};
  if(view){f.onsubmit=e=>e.preventDefault();return}
  send(f,async b=>{
    const cats=[...f.querySelectorAll('input[name=cat]:checked')].map(x=>+x.value);if(!cats.length)throw new Error('اختر قسمًا واحدًا على الأقل');
    if(b.cr_number&&b.cr_number.length!==10)throw new Error('السجل التجاري يتكون من 10 أرقام');
    const body={name:b.name,phone:b.phone,helper_type:b.helper_type,category_ids:cats,cr_number:b.cr_number||''};
    if(u)await api('/join/'+code+'/shop','POST',body);
    else await api('/register','POST',{...body,region:code,email:b.email,password:b.password,age:f.age.checked,terms:f.terms.checked,marketing:f.marketing.checked});
    // نغيّر العنوان قبل boot حتى تُرسم الصفحة التالية مرة واحدة، ولا تظهر صفحة التسجيل من جديد
    clearRegionCode();history.replaceState(null,'',u?'#/':'#/verify-email');await boot();toast('تم تسجيل محلك');
  });
}

// ---------- صفحة المشرف: منطقته فقط ----------
let data=null,at=0,only='all';
async function supervisor(){
  if(!me.user){window.__postLogin='#/supervisor';location.hash='#/login';return}
  if(!me.supervisor){
    const off=me.user.email_verified!==1;
    return notice('صفحة مشرف المنطقة',`هذه الصفحة لمشرفي المناطق فقط. إذا كنت مشرفًا فادخل بالبريد الذي سجّلته الإدارة لك. بريدك الحالي: <b dir=ltr data-noen>${esc(me.user.email)}</b>`,off?'<a class=btn href="#/verify-email">تفعيل البريد أولًا</a><a class="btn alt" href="#/">الصفحة الرئيسية</a>':'<a class=btn href="#/">الصفحة الرئيسية</a>');
  }
  app.innerHTML='<section class=rg-page><div class="panel rg-skel" aria-busy=true>جارٍ التحميل…</div></section>';
  const r=await api('/supervisor/regions');if(location.hash!=='#/supervisor')return;data=r;if(at>=data.regions.length)at=0;only='all';paint();
}
function paint(){
  const r=data.regions[at],m=r.money,todo=r.shops.filter(s=>STATE[s.state]?.[2]).length,done=r.shops.filter(s=>s.state==='verified').length;
  const list=r.shops.filter(s=>only==='all'||(only==='todo'?STATE[s.state]?.[2]:s.state==='verified'));
  const tab=(k,l,n)=>`<button type=button class="rg-chip${only===k?' on':''}" data-only=${k} aria-pressed=${only===k}>${l} <b>${n}</b></button>`;
  app.innerHTML=`<section class=rg-page>
  ${data.regions.length>1?`<div class=rg-chips role=group aria-label="مناطقك">${data.regions.map((x,i)=>`<button type=button class="rg-chip${i===at?' on':''}" data-at=${i} aria-pressed=${i===at} data-noen>${esc(x.name)}</button>`).join('')}</div>`:''}
  <div class="panel rg-hero"><div class=rg-hh><div><small>منطقتك</small><h2 data-noen>${esc(r.name)}</h2><span>${esc(r.city)}</span></div>${activeTag(r.active)}</div>
  ${r.target?`<div class=rg-goal><div><span>محلات موثّقة هذا الشهر</span><b>${r.month_verified} <i data-en="of ${r.target}">من ${r.target}</i></b></div>${bar(r.month_verified,r.target,'هدف هذا الشهر')}<small data-en="${r.month_verified>=r.target?'This month’s target is reached.':`${r.target-r.month_verified} more to reach the target.`} Registered this month: ${r.month_total}.">${r.month_verified>=r.target?'وصلت لهدف هذا الشهر.':`باقي ${r.target-r.month_verified} للوصول إلى الهدف.`} سجّل هذا الشهر ${r.month_total}.</small></div>`:`<div class=rg-goal><div><span>محلات موثّقة هذا الشهر</span><b>${r.month_verified}</b></div><small data-en="Registered this month: ${r.month_total}. The admin has not set a monthly target yet.">سجّل هذا الشهر ${r.month_total}. لم تحدد الإدارة هدفًا شهريًا بعد.</small></div>`}
  <div class=rg-acts><button class=btn type=button id=rgCard>${icon('qr')}<span>بطاقتي</span></button><button class="btn alt" type=button id=rgCopy>${icon('link')}<span>نسخ رابط التسجيل</span></button></div></div>
  <dl class=rg-nums><div><dt>مسحوا البطاقة</dt><dd>${r.scans}</dd></div><div><dt data-en=Shops>المحلات</dt><dd>${r.total}</dd></div><div><dt>موثّقة</dt><dd>${r.verified}</dd></div></dl>
  <div class="panel rg-pay"><h3>نسبتك</h3><dl class=rg-nums><div class=hot><dt>مستحق لك</dt><dd>${money(m.payable)} <i>ريال</i></dd></div><div><dt>قيد التحصيل</dt><dd>${money(m.pending)} <i>ريال</i></dd></div><div><dt>استلمته</dt><dd>${money(m.paid)} <i>ريال</i></dd></div></dl><small data-en="Your share is ${money(r.pct)}% of labour for every task finished by a shop that registered through you or was added to your account by the admin. “Pending” becomes owed to you after the shop pays the platform commission.">نسبتك ${money(r.pct)}% من شغل اليد لكل مهمة ينجزها محل سجّل عن طريقك أو أضافته الإدارة إلى حسابك. «قيد التحصيل» يصبح مستحقًا لك بعد أن يسدد المحل عمولة المنصة.</small></div>
  <div class="panel rg-shops"><h3>محلات منطقتك</h3>${r.shops.length?`<div class=rg-chips role=group aria-label="تصفية المحلات">${tab('all','الكل',r.shops.length)}${tab('todo','تحتاج متابعة',todo)}${tab('ok','موثّقة',done)}</div>`:''}
  ${list.length?`<ul class=rg-list>${list.map(s=>`<li><div class=rg-sh><b data-noen>${esc(s.name)}</b>${stateTag(s.state)}</div><small>${s.sections?`<span>${esc(s.sections)}</span> · `:''}<span data-en="Completed tasks: ${s.completed} · ${s.by_admin?'added by the admin':'registered '+day(s.at)}${s.mine?'':' · before you took over the region'}">المهام المكتملة: ${s.completed} · ${s.by_admin?'أضافته الإدارة':'سجّل '+day(s.at)}${s.mine?'':' · قبل استلامك المنطقة'}</span></small>${s.phone?`<div class=rg-call><a href="tel:${esc(s.phone)}">${icon('call')}<span dir=ltr>${esc(s.phone)}</span></a><a href="https://wa.me/${waPhone(s.phone)}" target=_blank rel=noopener>${icon('wa')}<span>واتساب</span></a></div>`:''}</li>`).join('')}</ul>`:`<div class=empty>${r.shops.length?'لا توجد محلات في هذا التصنيف.':'لم يسجّل أي محل بعد. أعطِ أصحاب المحلات بطاقتك، ومن يسجّل عن طريقها يظهر هنا.'}</div>`}</div></section>`;
  document.querySelectorAll('[data-at]').forEach(b=>b.onclick=()=>{at=+b.dataset.at;only='all';paint()});
  document.querySelectorAll('[data-only]').forEach(b=>b.onclick=()=>{only=b.dataset.only;const y=scrollY;paint();scrollTo(0,y);document.querySelector(`[data-only=${only}]`)?.focus({preventScroll:true})});
  $('#rgCard').onclick=()=>card({base:data.base,code:r.code,region:r.name,city:r.city,supervisor:r.supervisor,phone:r.phone});
  $('#rgCopy').onclick=async()=>{const ok=await copyText(linkOf({base:data.base,code:r.code}));toast(ok?'تم نسخ الرابط':'تعذّر النسخ',!ok)};
}

// ---------- بطاقة العمل 85×55 مم ----------
const loadImg=src=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>no(new Error('تعذّر تحميل الشعار'));i.src=src});
// ترسم على canvas بدقة 600 نقطة في البوصة. كل العناصر داخل هامش أمان 4 مم، فلا يقصّها المقص عند الطباعة
async function drawCard(d){
  const W=2008,H=1299,k=W/85,c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d'),mm=n=>n*k;
  const F="'IBM Plex Sans Arabic',Tahoma,sans-serif",P='#5331b6',INK='#1d1147';
  await Promise.all([400,600,700].map(w=>document.fonts.load(`${w} 60px 'IBM Plex Sans Arabic'`,'مُصلح 05').catch(()=>{})));
  const logo=await loadImg('/brand-word.png');
  const box=(X,Y,w,h,r)=>{x.beginPath();if(x.roundRect)x.roundRect(mm(X),mm(Y),mm(w),mm(h),mm(r));else x.rect(mm(X),mm(Y),mm(w),mm(h))};
  // نص بسطر واحد: يصغر إذا كان طويلًا، ثم يُختصر بنقاط حتى لا يخرج عن مكانه
  const fits=(s,z,w,max)=>{x.font=`${w} ${mm(z)}px ${F}`;return x.measureText(s).width<=mm(max)};
  const text=(s,X,Y,size,w,color,max,o={})=>{x.direction=o.ltr?'ltr':'rtl';x.textAlign=o.align||'right';x.textBaseline='alphabetic';x.fillStyle=color;let z=size;while(!fits(s,z,w,max)&&z>2)z-=.1;while(!fits(s,z,w,max)&&s.length>4)s=s.slice(0,-2).trimEnd()+'…';x.fillText(s,mm(X),mm(Y))};
  x.fillStyle='#fff';x.fillRect(0,0,W,H);
  const g=x.createLinearGradient(mm(4),mm(4),mm(39),mm(51));g.addColorStop(0,'#6442cf');g.addColorStop(1,'#43259c');x.fillStyle=g;box(4,4,35,47,3.2);x.fill();
  x.fillStyle='#fff';box(6,6,31,31,2);x.fill();
  // الرمز مربعات كاملة بلا شعار في الوسط: أوضح للكاميرا عند الطباعة الصغيرة. العرض 25 مم وحوله هامش أبيض 3 مم
  const M=QR.matrix(linkOf(d)),n=M.length,u=mm(25)/n,ox=mm(9),oy=mm(9);x.fillStyle='#1b0f45';
  for(let r=0;r<n;r++)for(let q=0;q<n;q++)if(M[r][q]){const X=Math.round(ox+q*u),Y=Math.round(oy+r*u);x.fillRect(X,Y,Math.round(ox+(q+1)*u)-X,Math.round(oy+(r+1)*u)-Y)}
  text(d.code,21.5,43.4,5.6,700,'#fff',30,{align:'center',ltr:1});
  text('أو اكتب الرمز في',21.5,47,2.1,400,'#e4dcff',31,{align:'center'});
  text(bare(linkOf(d)).replace(/\/\d+$/,''),21.5,49.7,2.4,600,'#fff',31,{align:'center',ltr:1});
  const lh=9,lw=lh*logo.width/logo.height;x.drawImage(logo,mm(81-lw),mm(4),mm(lw),mm(lh));
  text('سجّل محلك في مُصلح',81,20,4.5,700,P,38);
  text('استقبل طلبات السباكة والكهرباء',81,24.8,2.65,400,INK,38);
  text('من العملاء القريبين منك',81,28.4,2.65,400,INK,38);
  x.fillStyle='#d9d0f7';x.fillRect(mm(43),mm(31.6),mm(38),mm(.3));
  text(d.supervisor||'منصة مُصلح',81,37.6,3.9,700,INK,38);
  const role=(d.supervisor?'مشرف منطقة ':'منطقة ')+d.region,one=fits(role+' - '+d.city,2.3,400,38);
  if(one)text(role+' - '+d.city,81,42,2.6,400,INK,38);else{text(role,81,41.6,2.6,400,INK,38);text(d.city,81,44.9,2.6,400,INK,38)}
  if(d.phone)text(d.phone,81,one?48:49.8,3.7,600,P,38,{ltr:1});
  return c;
}
const toPng=c=>new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(new Error('تعذّر تجهيز الصورة')),'image/png'));
const save=(blob,name)=>{const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000)};
// ورقة A4 فيها 10 بطاقات بالمقاس الحقيقي، تُطبع ثم تُقص. لا تظهر على الشاشة، وتُحذف عند إغلاق النافذة لا عند afterprint، لأن بعض الجوالات ترسله قبل أن تكتمل المعاينة
const clearSheet=()=>{const s=document.getElementById('rgSheet');document.body.classList.remove('rg-print');if(s){URL.revokeObjectURL(s.querySelector('img').src);s.remove()}};
async function printSheet(blob){
  clearSheet();const url=URL.createObjectURL(blob),s=document.createElement('div');s.id='rgSheet';s.setAttribute('aria-hidden','true');
  s.innerHTML='<style>@page{size:A4 portrait;margin:10mm}</style>'+`<img src="${url}" alt="">`.repeat(10);document.body.append(s);
  await Promise.all([...s.querySelectorAll('img')].map(i=>i.decode().catch(()=>{})));
  document.body.classList.add('rg-print');window.print();
}
// نافذة البطاقة. invite (للإدارة فقط): رابط واتساب جاهز يرسله المالك للمشرف بنفسه
async function card(d,invite){
  const {o}=modal('بطاقة المنطقة',`<div class=rg-prev aria-live=polite>جارٍ تجهيز البطاقة…</div><button type=button class=rg-link data-copy aria-label="نسخ رابط التسجيل"><span dir=ltr data-noen>${esc(bare(linkOf(d)))}</span><b data-en=Copy>نسخ</b></button>
  <div class=rg-acts><button type=button class=btn data-share disabled>مشاركة</button><button type=button class="btn alt" data-save disabled>تنزيل الصورة</button><button type=button class="btn alt" data-print disabled>طباعة ورقة (10 بطاقات)</button></div>${invite?`<a class="btn rg-wa" href="${esc(invite)}" target=_blank rel=noopener>${icon('wa')}<span>إرسال الدعوة للمشرف بالواتساب</span></a>`:''}<small>المقاس 85×55 مم، جاهز لأي مطبعة. امسح الرمز بجوالك وتأكد أنه يفتح صفحة التسجيل قبل أن تطبع كمية كبيرة.</small>`,{cls:'rg-cardbox',onclose:clearSheet});
  o.querySelector('[data-copy]').onclick=async()=>{const ok=await copyText(linkOf(d));toast(ok?'تم نسخ الرابط':'تعذّر النسخ',!ok)};
  try{
    const c=await drawCard(d),blob=await toPng(c),name=`muslh-${d.code}.png`,file=new File([blob],name,{type:'image/png'});
    c.setAttribute('role','img');c.setAttribute('aria-label',en()?`Card for region ${d.region}, code ${d.code}`:`بطاقة منطقة ${d.region}، الرمز ${d.code}`);o.querySelector('.rg-prev').replaceChildren(c);
    o.querySelectorAll('[disabled]').forEach(b=>b.disabled=false);
    o.querySelector('[data-save]').onclick=()=>{save(blob,name);toast('تم تنزيل الصورة')};
    o.querySelector('[data-print]').onclick=()=>printSheet(blob).catch(()=>toast('تعذّرت الطباعة، نزّل الصورة واطبعها',1));
    o.querySelector('[data-share]').onclick=async()=>{const text=`سجّل محلك في مُصلح: ${linkOf(d)}`;try{if(navigator.canShare&&navigator.canShare({files:[file]}))await navigator.share({files:[file],text});else if(navigator.share)await navigator.share({title:'مُصلح',text});else{save(blob,name);toast('نزلت صورة البطاقة، أرسلها من جهازك')}}catch(x){if(x?.name!=='AbortError')toast('تعذّرت المشاركة، نزّل الصورة وأرسلها',1)}};
  }catch(x){o.querySelector('.rg-prev').textContent=x.message}
}

return{join,supervisor,card,drawCard,modal,send,err,linkOf,waPhone,money,day,en,stateTag,activeTag,bar,latin,digits};
})();
