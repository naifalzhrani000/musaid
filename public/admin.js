async function manage(initial){if(!me.user||!['admin','staff'].includes(me.user.role)){location.hash='#/profile';return}
// اللوحة مفتوحة أصلًا: نبدّل القسم فقط، دون إعادة بناء القائمة والشريط
if(window.__mgGo&&document.querySelector('.mg-shell'))return window.__mgGo(initial);
const isAdmin=me.user.role==='admin',perms=(me.user.perms||'').split(',');const canA=a=>isAdmin||perms.includes(a);
// أيقونات اللوحة: خطوط بسمك واحد داخل مربع 24×24
const ICONS={
dash:'<rect x="3" y="3" width="8" height="10" rx="2"/><rect x="13" y="3" width="8" height="6" rx="2"/><rect x="13" y="11" width="8" height="10" rx="2"/><rect x="3" y="15" width="8" height="6" rx="2"/>',
spark:'<path d="M11 3.5l2 5.5 5.5 2-5.5 2-2 5.5-2-5.5-5.5-2L9 9z"/><path d="M19 15.5v5M16.5 18h5"/>',
orders:'<rect x="5" y="4.5" width="14" height="16.5" rx="2.5"/><path d="M9 6.5v-2A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5v2zM9 11.5h6M9 15.5h4"/>',
scale:'<path d="M12 3.5v17M7.5 20.5h9M5 6.5h14M5 6.5l-2.7 6.5a2.9 2.9 0 0 0 5.4 0zM19 6.5L16.3 13a2.9 2.9 0 0 0 5.4 0z"/>',
flag:'<path d="M5 21V4.5M5 4.5c4.5-2.2 8.5 2.2 14 0V14c-5.5 2.2-9.5-2.2-14 0"/>',
mail:'<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.8 7.2l8.2 6 8.2-6"/>',
chat:'<path d="M20.5 11.5c0 4.1-3.8 7.5-8.5 7.5-1.2 0-2.4-.2-3.4-.6L4 20l1.3-3.7a7 7 0 0 1-1.8-4.8C3.5 7.4 7.3 4 12 4s8.5 3.4 8.5 7.5z"/><path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01"/>',
star:'<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/>',
users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5M16 4.7a3.5 3.5 0 0 1 0 6.6M18 14.7c2 .9 3.2 2.7 3.5 5.3"/>',
store:'<path d="M4.5 11.8V19A1.5 1.5 0 0 0 6 20.5h12a1.5 1.5 0 0 0 1.5-1.5v-7.2"/><path d="M4.7 3.5h14.6L21 9a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM10 20.5V16h4v4.5"/>',
pin:'<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
trend:'<path d="M3 17l6-6 4 4 8-8.5"/><path d="M15.5 6.5H21V12"/>',
shield:'<path d="M12 3l7.5 2.8v5.4c0 4.7-3.1 8-7.5 9.8-4.4-1.8-7.5-5.1-7.5-9.8V5.8z"/><path d="M8.8 12l2.3 2.3 4.2-4.4"/>',
idcard:'<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="8.5" cy="10.5" r="2"/><path d="M5.5 16c.4-1.6 1.5-2.4 3-2.4s2.6.8 3 2.4M14.5 10h4M14.5 14h4"/>',
key:'<circle cx="8" cy="16" r="4.5"/><path d="M11.3 12.7L20.5 3.5M17 7l3 3M14 10l2 2"/>',
wallet:'<path d="M18.5 8V6a2 2 0 0 0-2-2H5.5a2.5 2.5 0 0 0 0 5h13a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13A2.5 2.5 0 0 1 3 17.5v-11"/><path d="M16.5 14.5h.01"/>',
calc:'<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8.5 7.5h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16.5h.01M12 16.5h.01M15.5 16.5h.01"/>',
gift:'<path d="M4.5 11.5V19A1.5 1.5 0 0 0 6 20.5h12a1.5 1.5 0 0 0 1.5-1.5v-7.5M3 7.5h18v4H3zM12 7.5v13M12 7.5C10.7 4 7.5 3 7 5.2c-.3 1.5 1.7 2.3 5 2.3zM12 7.5c1.3-3.5 4.5-4.5 5-2.3.3 1.5-1.7 2.3-5 2.3z"/>',
tag:'<path d="M3.5 12.5V5A1.5 1.5 0 0 1 5 3.5h7.5L21 12l-8.5 8.5z"/><path d="M8 8h.01"/>',
grid:'<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
map:'<path d="M9 4L3.5 6.5v13L9 17l6 3 5.5-2.5v-13L15 7zM9 4v13M15 7v13"/>',
lens:'<circle cx="11" cy="11" r="7.5"/><path d="M20.5 20.5l-4.2-4.2M8 13.5v-2M11 13.5v-5M14 13.5V10"/>',
horn:'<path d="M4 10.5v3A1.5 1.5 0 0 0 5.5 15h2L18 20V4L7.5 9h-2A1.5 1.5 0 0 0 4 10.5zM7.5 15l1.2 5.5h2.6l-1-4.2M20.8 9.5a3.5 3.5 0 0 1 0 5"/>',
note:'<path d="M9 17.5V5.5l10-2v12"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="16.5" cy="15.5" r="2.5"/>',
play:'<rect x="2.5" y="5" width="19" height="14" rx="4"/><path d="M10.2 9.3v5.4l4.6-2.7z"/>',
chart:'<path d="M5 20V11M11 20V4.5M17 20v-6M21 20H2.5"/>',
history:'<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.3M3.5 4v4.3h4.3M12 7.5V12l3 2"/>',
sliders:'<path d="M4 7h9.5M18 7h2M4 12h2.5M11 12h9M4 17h7.5M16 17h4"/><circle cx="15.7" cy="7" r="2.2"/><circle cx="8.7" cy="12" r="2.2"/><circle cx="13.7" cy="17" r="2.2"/>',
eye:'<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
check:'<circle cx="12" cy="12" r="8.5"/><path d="M8.3 12.3l2.5 2.5 5-5.3"/>',
alert:'<path d="M12 3.5l9 16H3z"/><path d="M12 10v4M12 16.8h.01"/>',
info:'<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
pulse:'<path d="M3 12h4l2.5-7 4.5 14 2.5-7H21"/>',
down:'<path d="M6 9.5l6 6 6-6"/>',go:'<path d="M14.5 6l-6 6 6 6"/>',aup:'<path d="M12 19V5M6 11l6-6 6 6"/>',adown:'<path d="M12 5v14M6 13l6 6 6-6"/>',
menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',close:'<path d="M6 6l12 12M18 6L6 18"/>',
sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M2.5 12h2M19.5 12h2M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
moon:'<path d="M20 14.3A8.5 8.5 0 1 1 9.7 4 7 7 0 0 0 20 14.3z"/>',
globe:'<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.4 3.7 5.2 3.7 8.5s-1.2 6.1-3.7 8.5c-2.5-2.4-3.7-5.2-3.7-8.5s1.2-6.1 3.7-8.5z"/>',
ext:'<path d="M10 5H6.5A2.5 2.5 0 0 0 4 7.5v10A2.5 2.5 0 0 0 6.5 20h10a2.5 2.5 0 0 0 2.5-2.5V14M14 4h6v6M20 4l-9 9"/>',
out:'<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 8l-4 4 4 4M6 12h10"/>',
save:'<path d="M12 4v11M7 10.5l5 5 5-5M4.5 20h15"/>'};
function svgI(name,size=20){return `<svg class="mg-i i-${name}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]||''}</svg>`}

// [المفتاح، الاسم، الصلاحية، الأيقونة، سطر الوصف تحت العنوان]
const TABS=[
['home','نظرة عامة','admin','dash','أرقام المنصة وما ينتظر قرارك'],
['ai','الذكاء الاصطناعي','admin','spark','الحالات والاقتراحات التي تنتظر موافقتك'],
['orders','الطلبات','support','orders','متابعة الطلبات والمتعثرة والتذكير'],
['disp','النزاعات','support','scale','النزاعات والاعتراضات ومهلة القرار'],
['rep','الشكاوى','support','flag','البلاغات والمخالفات والرد على أصحابها'],
['contact','رسائل التواصل','support','mail','رسائل الزوار من صفحة «تواصل معنا»'],
['chat','المحادثات','support','chat','المحادثات المبلغ عنها'],
['rate','التقييمات','support','star','تقييمات العملاء وإخفاء المخالف منها'],
['users','المستخدمون','support','users','الحسابات والبحث والتصنيف والملفات'],
['shops','المحلات والإحالات','support','store','المحلات وعملاء كل محل المسجّلون عبر بطاقة QR'],
['regions','مشرفو المناطق','admin','pin','مناطق العمل ومشرفوها وأهدافهم ونسبهم'],
['perf','أداء المساعدين','support','trend','تقييم المساعدين وطلباتهم وبلاغاتهم'],
['verify','التوثيق','admin','shield','توثيق الحسابات والسجلات التجارية'],
['staff','الموظفون','admin','idcard','الموظفون وصلاحياتهم'],
['admins','مدراء المنصة','admin','key','الحسابات التي لها كل صلاحيات الإدارة'],
['fin','المالية','finance','wallet','العمولات المستحقة والاستردادات'],
['acc','المحاسبة','accounting','calc','الإيرادات والمصروفات والفواتير'],
['pts','النقاط','finance','gift','النقاط والمكافآت'],
['discounts','أكواد الخصم','admin','tag','إنشاء الأكواد ومتابعة استخدامها'],
['cats','الأقسام والكلمات','admin','grid','الأقسام والكلمات المفتاحية واختبار المطابقة'],
['coverage','تغطية المدن','admin','map','المدن المفتوحة وما ينقص غيرها'],
['insights','تحليل الطلب','admin','lens','ما يبحث عنه العملاء وأين النقص'],
['ads','الإعلانات','admin','horn','إرسال إعلان للمستخدمين وسجل ما أُرسل'],
['tiktok','تيك توك','admin','note','ربط حساب مُصلح في تيك توك ونشر المقاطع وجدولتها'],
['youtube','يوتيوب','admin','play','ربط قناة مُصلح في يوتيوب ورفع المقاطع القصيرة وجدولتها'],
['rpt','التقارير','admin','chart','أرقام كل يوم في جدول واحد'],
['audit','سجل العمليات','admin','history','كل العمليات الإدارية المسجلة'],
['sys','النظام','admin','sliders','إعدادات المنصة والنسخ الاحتياطي']];
// القائمة في مجموعات واضحة. المجموعة الأولى بلا عنوان، وأي قسم جديد لم يوضع في مجموعة يظهر في آخرها
const NAV=[['main','',['home','ai']],['work','الطلبات والخدمة',['orders','disp','rep','contact','chat','rate']],['people','الناس',['users','shops','regions','perf','verify','staff','admins']],['money','المالية',['fin','acc','pts','discounts']],['market','السوق والمحتوى',['cats','coverage','insights','ads','tiktok','youtube']],['sys','النظام',['rpt','audit','sys']]];
const shown=TABS.filter(t=>canA(t[2]));
let tab='home',curUser=null,curChat=null,homeDays=30;
// يقرأ القسم من الرابط: ‎#/manage/users أو ‎#/manage/user/5 أو ‎#/manage/chat/3
const readPath=p=>{curUser=(/^user\/(\d+)$/.exec(p||'')||[])[1]||null;curChat=(/^chat\/(\d+)$/.exec(p||'')||[])[1]||null;const k=curUser?'users':curChat?'chat':p;tab=shown.some(t=>t[0]===k)?k:(shown[0]||[])[0]};
const store=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch{return null}};
const navItem=([k,l,,ic])=>`<a class=mg-tab href="#/manage/${k}" data-t=${k}>${svgI(ic)}<span>${l}</span><em class=mg-n data-n=${k} hidden></em></a>`;
const navGroup=([id,title,ks])=>{const it=ks.map(k=>shown.find(t=>t[0]===k)).filter(Boolean);if(!it.length)return'';return title?`<div class=mg-g data-g=${id}><button class=mg-gh type=button aria-expanded=true aria-controls=mgG-${id}><span>${title}</span><em class=mg-n hidden></em>${svgI('down',16)}</button><div class=mg-gl id=mgG-${id}>${it.map(navItem).join('')}</div></div>`:`<div class=mg-g>${it.map(navItem).join('')}</div>`};
const rest=shown.filter(t=>!NAV.some(g=>g[2].includes(t[0]))).map(t=>t[0]);if(rest.length)NAV[NAV.length-1][2].push(...rest);
const enOn=()=>document.documentElement.lang==='en';
app.innerHTML=`<div class=mg-shell>
<aside class=mg-side id=mgNav aria-label="القائمة الجانبية"><div class=mg-brand><img decoding=async src="/brand-word.png" alt="مُصلح" class="mg-word mg-lt"><img decoding=async src="/brand-word-white.png" alt="مُصلح" class="mg-word mg-dk"><span>لوحة الإدارة</span><button class=mg-ib id=mgClose type=button aria-label="إغلاق القائمة">${svgI('close',22)}</button></div>
<nav class=mg-nav id=mgList aria-label="أقسام الإدارة">${NAV.map(navGroup).join('')}</nav>
<div class=mg-me><div class=mg-who><i aria-hidden=true data-noen>${esc((me.user.name||'؟').trim().slice(0,1))}</i><div><b data-noen>${esc(me.user.name||'')}</b><small>${isAdmin?'مدير المنصة':'موظف'}</small></div></div><div class=mg-out><a href="#/">${svgI('ext',18)}<span>الموقع</span></a><button type=button data-act=logout>${svgI('out',18)}<span>خروج</span></button></div></div></aside>
<div class=mg-scrim id=mgScrim></div>
<div class=mg-col id=mgCol><header class=mg-top><button class="mg-ib mg-burger" id=mgBurger type=button aria-label="فتح القائمة" aria-expanded=false aria-controls=mgNav>${svgI('menu',22)}<i class=mg-dot hidden></i></button><div class=mg-ttl id=mgHead></div><button class="mg-ib mg-lang" data-act=toggleLang type=button aria-label="${enOn()?'التبديل إلى العربية':'التبديل إلى الإنجليزية'}">${svgI('globe',20)}<span data-noen>${enOn()?'العربية':'English'}</span></button><button class=mg-ib id=mgTheme type=button aria-pressed=false></button></header>
<section class=mg-main aria-label="محتوى القسم"><div id=mgBody></div></section></div></div>`;
const shell=document.querySelector('.mg-shell'),body=()=>$('#mgBody');
if(!shown.length){body().innerHTML='<div class="card empty">لا توجد أقسام متاحة لصلاحياتك.</div>';return}
// القائمة على الجوال: تنزلق فوق الصفحة، ويبقى التركيز داخلها حتى تُغلق
const mgSetMenu=(o,back)=>{shell.classList.toggle('open',o);$('#mgCol').inert=o;$('#mgBurger').setAttribute('aria-expanded',String(o));if(o)(shell.querySelector('.mg-tab.on')||$('#mgClose')).focus({preventScroll:true});else if(back)$('#mgBurger').focus()};
$('#mgBurger').onclick=()=>mgSetMenu(true);$('#mgClose').onclick=()=>mgSetMenu(false,1);$('#mgScrim').onclick=()=>mgSetMenu(false,1);
shell.addEventListener('keydown',e=>{if(e.key==='Escape'&&shell.classList.contains('open'))mgSetMenu(false,1)});
matchMedia('(min-width:1024px)').addEventListener('change',e=>{if(e.matches&&shell.isConnected)mgSetMenu(false)});
// طيّ المجموعات يُحفظ على الجهاز
const shut=new Set((store('mgShut')||'').split(',').filter(Boolean));
const paintGroups=()=>shell.querySelectorAll('.mg-g[data-g]').forEach(g=>{const c=shut.has(g.dataset.g);g.classList.toggle('shut',c);g.querySelector('.mg-gh').setAttribute('aria-expanded',String(!c))});
shell.querySelectorAll('.mg-gh').forEach(b=>b.onclick=()=>{const id=b.parentNode.dataset.g;shut.has(id)?shut.delete(id):shut.add(id);store('mgShut',[...shut].join(','));paintGroups()});paintGroups();
// الضغط على القسم المفتوح يحدّثه، وغيره ينتقل بالرابط نفسه فيعمل زر الرجوع
$('#mgList').addEventListener('click',e=>{const a=e.target.closest('.mg-tab');if(!a||e.ctrlKey||e.metaKey||e.shiftKey)return;mgSetMenu(false);if(a.hash===location.hash){e.preventDefault();window.__mgGo(a.dataset.t)}});
// أعداد ما ينتظر المدير بجانب كل قسم
const COUNTS={orders:a=>a.stuck,disp:a=>a.disputes,rep:a=>a.open_reports,contact:a=>a.contact_new,verify:a=>a.cr_pending+a.type_requests,ai:a=>a.ai_pending};
const paintCounts=a=>{let any=0;const put=(el,n)=>{if(!el)return;el.hidden=!n;el.textContent=n>99?'99+':n||'';};for(const [k,f] of Object.entries(COUNTS)){const n=+f(a)||0;any+=n;put(shell.querySelector(`[data-n=${k}]`),n)}
shell.querySelectorAll('.mg-g[data-g]').forEach(g=>{const n=[...g.querySelectorAll('[data-n]')].reduce((s,x)=>s+(COUNTS[x.dataset.n]?+COUNTS[x.dataset.n](a)||0:0),0);put(g.querySelector('.mg-gh .mg-n'),n)});shell.querySelector('.mg-dot').hidden=!any};
let mon=null,monAt=0;
const loadMon=async()=>{mon=await api('/admin/monitor');monAt=Date.now();paintCounts(mon.alerts);return mon};
$('#mgTheme').onclick=()=>{const d=!shell.classList.contains('mg-dark');store('mgTheme',d?'dark':'light');applyMgTheme(d)};applyMgTheme(store('mgTheme')==='dark');

const drawAcc=async()=>{const mo=window.__accMonth||new Date(Date.now()+3*3600e3).toISOString().slice(0,7);const d=await api('/admin/accounting?month='+mo);const sar=n=>`${nf(n,2)} <small>ريال</small>`,cell=(l,v,s)=>`<div><dt>${l}</dt><dd>${v}</dd>${s?`<small>${s}</small>`:''}</div>`;
body().innerHTML=`<form class=mg-bar id=accF><label class=mg-inl>الشهر<input type=month id=accM value="${mo}" required></label><button class="btn alt sm">عرض</button></form>
<div class=kpis><div class=kpi><small>إيراد العمولات المدفوعة</small><b>${sar(d.income)}</b></div><div class=kpi><small>المصروفات</small><b>${sar(d.expenses)}</b></div><div class="kpi${d.profit<0?' warn':''}"><small>صافي الربح</small><b>${sar(d.profit)}</b></div></div>
<section class=card><dl class=mg-facts>${cell('الفواتير الصادرة',nf(d.invoices),`مجموعها ${nf(d.invoices_total,2)} ريال، دون الملغاة والمستردة`)}${cell('عمولات لم يسددها المساعدون بعد',sar(d.payables))}${d.sup_payable>0?cell('مستحق لمشرفي المناطق',sar(d.sup_payable),'يُخصم من الربح عند تسجيل صرفه'):''}${cell('تطابق القيود',d.reconciled?'<span class=pill>مطابق</span>':'<span class=pill-warn>غير مطابق</span>',d.reconciled?'مجموع القيود يساوي الملخص':'راجع البيانات قبل التدقيق')}</dl></section>
<h3 class=mg-h>ملفات للمراجعة</h3><section class="card mg-acts"><button class="btn alt" type=button data-exp=journal>${svgI('save',18)}قيود اليومية</button><button class="btn alt" type=button data-exp=invoices>${svgI('save',18)}سجل الفواتير</button><button class="btn alt" type=button data-exp=commissions>${svgI('save',18)}سجل العمولات</button><small>ملفات CSV تُفتح في Excel.</small></section>
<h3 class=mg-h>تسجيل مصروف</h3><form id=exf class=form><label>البند<input name=title required minlength=3 maxlength=120></label><label>المبلغ (ريال)<input name=amount type=number min=1 step=0.01 required></label><label>التصنيف<input name=category maxlength=60></label><button class=btn>تسجيل المصروف</button></form>`;
$('#accF').onsubmit=e=>{e.preventDefault();window.__accMonth=$('#accM').value;drawAcc()};
$('#exf').onsubmit=sub(async b=>{await api('/admin/expenses','POST',b);toast('تم تسجيل المصروف');drawAcc()});
body().querySelectorAll('[data-exp]').forEach(b=>b.onclick=async()=>{try{const r=await fetch(`/api/admin/accounting/export?month=${mo}&type=${b.dataset.exp}`,{credentials:'same-origin'});if(!r.ok){const j=await r.json().catch(()=>({}));throw new Error(j.error||'تعذّر التصدير')}const blob=await r.blob();const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`${b.dataset.exp}-${mo}.csv`;a.click()}catch(x){toast(x.message,1)}})};
const drawCoverage=async()=>{const rows=await api('/admin/city-coverage');const box=document.createElement('div');box.innerHTML=`<p class=mg-lead>المدن المفتوحة فقط تُقدَّم فيها الخدمة، ومن يسجّل من مدينة مغلقة تظهر له صفحة «قريبًا». افتح المدينة يدويًا عند جاهزيتك للتوسع، ويصل إشعار لمسجّليها.</p>`+recTable(['المدينة','الحالة','التغطية','الناقص','الإجراء'],rows.map(r=>`<tr><td><b>${esc(r.city)}</b></td><td><span class="${r.open?'pill':'pill-warn'}">${r.open?'مفتوحة':'قيد التجهيز'}</span></td><td><div class=mg-meter><i style="width:${Math.min(100,r.pct)}%"></i></div><small class=mg-nw>${r.pct}% (${r.covered} من ${r.total})</small></td><td><small>${r.missing.length?r.missing.map(x=>esc(x)).join('، '):'مكتملة'}</small></td><td>${r.open?`<button class="btn alt sm" data-close="${esc(r.city)}">إغلاق</button>`:`<button class="btn alt sm" data-open="${esc(r.city)}">فتح يدويًا</button>`}</td></tr>`),'لا توجد مدن بعد.');box.querySelectorAll('[data-close]').forEach(bt=>bt.onclick=async()=>{if(!(await askBox({title:'إغلاق المدينة',text:'إغلاق '+bt.dataset.close+'؟ سيظهر لمسجّليها «قريبًا» ولن يستطيعوا طلب خدمات جديدة.',ok:'إغلاق'})))return;try{await api('/admin/cities/close','POST',{city:bt.dataset.close});toast('تم الإغلاق');body().innerHTML='';await drawCoverage()}catch(x){toast(x.message,1)}});box.querySelectorAll('[data-open]').forEach(bt=>bt.onclick=async()=>{if(!(await askBox({title:'فتح المدينة يدويًا',text:'فتح '+bt.dataset.open+' يدويًا؟',ok:'فتح'})))return;try{await api('/admin/cities/open','POST',{city:bt.dataset.open});toast('تم الفتح');body().innerHTML='';await drawCoverage()}catch(x){toast(x.message,1)}});body().appendChild(box)};

// ===== مركز الذكاء الاصطناعي =====
const AI_SEV={high:['عالية','pill-warn'],medium:['متوسطة','pill-warn'],low:['منخفضة','pill'],info:['معلومة','pill']};
const AI_ST={open:'مفتوحة',pending:'بانتظار قرارك',approved:'اعتُمدت',rejected:'رُفضت',dismissed:'تُجوهلت',resolved:'أُنجزت',undone:'تُراجع عنها'};
const AI_MODES=[['off','معطّل'],['observe','مراقبة فقط'],['approval','بعد الموافقة'],['auto','تنفيذ تلقائي']];
const AI_MODE_AR=Object.fromEntries(AI_MODES),AI_MODE_LOG={'observe-sim':'محاكاة','auto':'تلقائي','human':'بقرار إنسان','system':'النظام','command':'أمر محادثة'};
const AI_MGR={guard:'الرقابة',support:'العملاء والشكاوى',ops:'العمليات',finance:'المالي',growth:'النمو',orchestrator:'المدير العام'};
let aiSub='home';
const aiT=s=>{if(!s)return '—';const d=new Date(/Z|T/.test(s)?s:String(s).replace(' ','T')+'Z');return isNaN(d)?esc(s):d.toLocaleString(document.documentElement.lang==='en'?'en-GB':'ar-SA',{dateStyle:'short',timeStyle:'short'})};
const aiSubj=f=>{const id=f.subject_id;if(id==null)return '';const L={user:`#/manage/user/${id}`,agreement:'#/manage/orders',report:'#/manage/rep',rating:'#/manage/rate'}[f.subject_type];const N={user:'المستخدم',agreement:'الطلب',report:'البلاغ',rating:'التقييم',task:'المهمة',contact:'الرسالة'}[f.subject_type]||'';return L?`<a class=lnk href="${L}">${N} #${id}</a>`:`<small>${N} #${id}</small>`};
const aiEv=ev=>{if(!ev)return '';if(Array.isArray(ev.facts))return '<ul style="margin:6px 0;padding-inline-start:18px">'+ev.facts.map(x=>`<li>${esc(x)}</li>`).join('')+'</ul>';
  return '<small>'+Object.entries(ev).filter(([k,v])=>v!=null&&k!=='suggested_reply').map(([k,v])=>`${esc(k)}: <b dir=auto>${esc(typeof v==='object'?JSON.stringify(v):v)}</b>`).join(' · ')+'</small>'+(ev.suggested_reply?`<div class=mg-quote><small>رد مقترح (لا يُرسل تلقائيًا):</small><div>${esc(ev.suggested_reply)}</div></div>`:'')};
const aiCard=(f,acts)=>{const [sl,sc]=AI_SEV[f.severity]||AI_SEV.low;return `<div class=mg-row style="display:block"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><div><span class="${sc}">${sl}</span> <b>${esc(f.title)}</b></div><small>${esc(f.manager_name)} · ${aiT(f.created_at)} · ${AI_ST[f.status]||f.status}</small></div>
<div style="margin:6px 0">${esc(f.reason)}</div>${aiEv(f.evidence)}${f.proposal?`<div class=mg-quote><b>الإجراء المقترح:</b> ${esc(f.proposal_title||f.proposal.tool)} <small>${esc(f.proposal.args.user_id?'المستخدم #'+f.proposal.args.user_id:f.proposal.args.rating_id?'التقييم #'+f.proposal.args.rating_id:'')}</small></div>`:''}
<div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">${aiSubj(f)}${acts}${f.decision_note?`<small>ملاحظة: ${esc(f.decision_note)}</small>`:''}</div></div>`};
const aiBtns=f=>f.status==='pending'?`<button class=btn data-ap="${f.id}" type=button>اعتماد الإجراء</button><button class="btn alt" data-rj="${f.id}" type=button>رفض</button><button class="btn alt" data-ds="${f.id}" type=button>تجاهل</button>`
  :f.status==='open'?`<button class="btn alt" data-rs="${f.id}" type=button>تمت المعالجة</button><button class="btn alt" data-ds="${f.id}" type=button>تجاهل</button>`
  :f.undoable?`<button class="btn alt" data-un="${f.id}" type=button>تراجع عن الإجراء</button>`:'';
const aiBind=(root,reload)=>{
  const go=async(url,b,msg)=>{try{await api(url,'POST',b);toast(msg);reload()}catch(x){toast(x.message,1)}};
  root.querySelectorAll('[data-ap]').forEach(b=>b.onclick=()=>{if(confirm('تأكيد تنفيذ الإجراء المقترح؟ سيُسجَّل باسمك ويمكنك التراجع عنه لاحقًا.'))go('/admin/ai/findings/'+b.dataset.ap+'/decide',{decision:'approve'},'نُفّذ الإجراء وسُجّل')});
  root.querySelectorAll('[data-rj]').forEach(b=>b.onclick=()=>go('/admin/ai/findings/'+b.dataset.rj+'/decide',{decision:'reject'},'رُفض الاقتراح'));
  root.querySelectorAll('[data-ds]').forEach(b=>b.onclick=()=>go('/admin/ai/findings/'+b.dataset.ds+'/decide',{decision:'dismiss'},'تم التجاهل'));
  root.querySelectorAll('[data-rs]').forEach(b=>b.onclick=()=>go('/admin/ai/findings/'+b.dataset.rs+'/decide',{decision:'resolve'},'سُجّلت المعالجة'));
  root.querySelectorAll('[data-un]').forEach(b=>b.onclick=()=>{if(confirm('التراجع عن الإجراء المعتمد؟'))go('/admin/ai/findings/'+b.dataset.un+'/undo',{},'تم التراجع')});
};
const drawAi=async()=>{
  const ov=await api('/admin/ai/overview');
  const SUBS=[['home','نظرة عامة'],['appr','الموافقات'+(ov.pending_approvals?` (${ov.pending_approvals})`:'')],['find','الحالات'],['mgr','المدراء والإعدادات'],['jobs','المهام'],['rep','التقارير'],['audit','سجل العمليات'],['chat','المحادثة']];
  body().innerHTML=`<div class=mg-bar><p class=mg-lead>قواعد وتحليل داخل خادمك بلا تكلفة خارجية</p>${ov.enabled?'<button class="btn danger" id=aiKill type=button>إيقاف طارئ</button>':'<button class=btn id=aiResume type=button>استئناف التشغيل</button>'}</div>
  ${ov.enabled?'':'<div class=mg-crit><div><b>الذكاء متوقف بالكامل.</b><span>لا يُنفَّذ أي إجراء آلي. وظائف المنصة الأساسية تعمل طبيعيًا.'+(ov.env_disabled?' (الإيقاف مفروض من إعدادات الخادم)':'')+'</span></div></div>'}
  <div class="ord-chips mg-subs">${SUBS.map(([k,l])=>`<button class="chip-btn ${aiSub===k?'on':''}" data-ais="${k}" type=button>${l}</button>`).join('')}</div><div id=aiBody>${skel(4)}</div>`;
  const kill=$('#aiKill'),res=$('#aiResume');
  if(kill)kill.onclick=async()=>{const r=await askBox({title:'إيقاف طارئ للذكاء',text:'يتوقف تنفيذ أي إجراء آلي فورًا. المنصة تعمل كالمعتاد.',field:true,label:'السبب',danger:true,ok:'إيقاف'});if(!r)return;try{await api('/admin/ai/kill','POST',{on:true,reason:r});toast('أُوقف الذكاء');drawAi()}catch(x){toast(x.message,1)}};
  if(res)res.onclick=async()=>{try{await api('/admin/ai/kill','POST',{on:false});toast('استؤنف التشغيل');drawAi()}catch(x){toast(x.message,1)}};
  body().querySelectorAll('[data-ais]').forEach(b=>b.onclick=()=>{aiSub=b.dataset.ais;drawAi()});
  const box=$('#aiBody'),reload=()=>drawAi();
  if(aiSub==='home'){
    box.innerHTML=`<div class=mg-stats><div class=mg-stat><small>بانتظار قرارك</small><b>${ov.pending_approvals}</b></div><div class=mg-stat><small>حالات مفتوحة</small><b>${ov.open_findings}</b></div><div class=mg-stat><small>عالية الخطورة</small><b>${ov.high_open}</b></div><div class=mg-stat><small>تنفيذ تلقائي اليوم</small><b>${ov.auto_today} من ${ov.auto_daily_cap}</b></div><div class=mg-stat><small>تكلفة الذكاء</small><b>0 ر.س</b></div></div>
    <small>الذكاء هنا قواعد وتحليل يعمل داخل خادمك بلا مزود خارجي، فلا رموز ولا اشتراكات. كل المدراء في وضع «مراقبة فقط» افتراضيًا إلى أن ترفع أنت الصلاحية.</small>
    <h3 class=mg-h>المدراء</h3>`+recTable(['المدير','الوضع','آخر تشغيل','الدورات','مفتوحة',''],ov.managers.map(m=>`<tr><td><b>${esc(m.name)}</b><br><small>${esc(m.desc)}</small></td><td><span class="${m.mode==='off'?'pill-warn':'pill'}">${esc(m.mode_ar)}</span>${m.paused_until?'<span class=pill-warn>متوقف مؤقتًا</span>':''}</td><td><small>${aiT(m.last_run)}</small></td><td><small>${m.runs_ok} ناجحة${m.runs_fail?' · '+m.runs_fail+' فاشلة':''}</small></td><td>${m.open}</td><td><button class="btn alt sm" data-run="${m.key}" type=button>تشغيل الآن</button></td></tr>`));
    box.querySelectorAll('[data-run]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{const r=await api('/admin/ai/run','POST',{manager:b.dataset.run});toast('تم: '+r.reduce((s,x)=>s+(x.new_findings||0),0)+' حالة جديدة');drawAi()}catch(x){toast(x.message,1);b.disabled=false}});
  }else if(aiSub==='appr'){
    const l=await api('/admin/ai/findings?status=pending');
    box.innerHTML=l.length?`<small>هذه إجراءات اقترحها الذكاء ولا تُنفَّذ إلا بموافقتك. كل اعتماد يُسجَّل باسمك في سجل العمليات.</small>`+l.map(f=>aiCard(f,aiBtns(f))).join(''):'<div class="card empty">لا توجد قرارات بانتظارك.</div>';aiBind(box,reload);
  }else if(aiSub==='find'){
    const q=window.__aiq||{status:'active',manager:'',severity:''};
    const mk=(k,opts)=>`<select data-q="${k}">${opts.map(([v,l])=>`<option value="${v}"${q[k]===v?' selected':''}>${l}</option>`).join('')}</select>`;
    box.innerHTML=`<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">${mk('status',[['active','المفتوحة'],['pending','بانتظار القرار'],['closed','المغلقة']])}${mk('manager',[['','كل المدراء'],...Object.entries(AI_MGR).filter(([k])=>k!=='orchestrator')])}${mk('severity',[['','كل المستويات'],['high','عالية'],['medium','متوسطة'],['low','منخفضة'],['info','معلومات']])}</div><div id=aiF>${skel(3)}</div>`;
    box.querySelectorAll('[data-q]').forEach(s=>s.onchange=()=>{window.__aiq={...q,[s.dataset.q]:s.value};drawAi()});
    const l=await api(`/admin/ai/findings?status=${q.status}&manager=${q.manager}&severity=${q.severity}`);
    $('#aiF').innerHTML=l.length?l.map(f=>aiCard(f,aiBtns(f))).join(''):'<div class="card empty">لا توجد حالات.</div>';aiBind($('#aiF'),reload);
  }else if(aiSub==='mgr'){
    box.innerHTML=`<small>«مراقبة فقط»: يحلل ويقترح دون تنفيذ. «بعد الموافقة»: ينتظر اعتمادك. «تنفيذ تلقائي»: للإجراءات الروتينية المسموحة فقط (إرسال إشعارات). الإجراءات الحساسة (تقييد حساب، إيقاف، إخفاء تقييم) لا تُنفَّذ إلا بموافقتك مهما كان الوضع. لا يوجد أي إجراء مالي إطلاقًا.</small>`
    +ov.managers.map(m=>`<div class=mg-row style="display:block"><b>${esc(m.name)}</b><br><small>${esc(m.desc)}</small><div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;align-items:center"><select data-m="${m.key}">${AI_MODES.filter(([v])=>m.max_mode==='auto'||['off','observe'].includes(v)).map(([v,l])=>`<option value="${v}"${m.mode===v?' selected':''}>${l}</option>`).join('')}</select><button class="btn sm" data-sm="${m.key}" type=button>حفظ</button><small>دورات ناجحة: ${m.runs_ok}${m.max_mode==='auto'&&m.runs_ok<3?' (يلزم 3 للتنفيذ التلقائي)':''}</small></div></div>`).join('')
    +`<h3 class=mg-h>سقف التنفيذ التلقائي اليومي</h3><div style="display:flex;gap:8px;align-items:center"><input id=aiCap type=number min=0 max=1000 value="${ov.auto_daily_cap}" class=mg-num><button class="btn sm" id=aiCapGo type=button>حفظ</button><small>عند بلوغه يتوقف التنفيذ التلقائي بقية اليوم.</small></div>`;
    box.querySelectorAll('[data-sm]').forEach(b=>b.onclick=async()=>{const mode=box.querySelector(`[data-m="${b.dataset.sm}"]`).value;let confirmed=false;if(mode==='auto'){if(!confirm('تفعيل التنفيذ التلقائي لهذا المدير؟ سيرسل إشعارات للمستخدمين دون موافقة مسبقة ضمن السقف اليومي.'))return;confirmed=true}try{await api('/admin/ai/mode','POST',{manager:b.dataset.sm,mode,confirm:confirmed});toast('حُفظ');drawAi()}catch(x){toast(x.message,1)}});
    $('#aiCapGo').onclick=async()=>{try{await api('/admin/ai/cap','POST',{cap:+$('#aiCap').value});toast('حُفظ');drawAi()}catch(x){toast(x.message,1)}};
  }else if(aiSub==='jobs'){
    const j=await api('/admin/ai/jobs');
    box.innerHTML=`<small>المهام الآلية: فعّل أو عطّل كل مهمة، وغيّر توقيتها وعتباتها. الحدود الدنيا والقصوى مفروضة من الخادم.</small>`+recTable(['المهمة','المدير','كل (دقيقة)','العتبات','مفعّلة','آخر تشغيل',''],j.map(x=>`<tr><td>${esc(x.title)}<br><small dir=ltr>${esc(x.job)}</small></td><td>${esc(AI_MGR[x.manager]||x.manager)}</td><td><input type=number min=5 max=43200 value="${x.interval_min}" data-iv="${esc(x.job)}" style="width:80px"></td><td>${Object.entries(x.params).map(([k,v])=>`<label style="display:block"><small dir=ltr>${esc(k)}</small> <input type=number min=0 value="${v}" data-pk="${esc(x.job)}|${esc(k)}" style="width:64px"></label>`).join('')||'—'}</td><td><input type=checkbox ${x.enabled?'checked':''} data-en="${esc(x.job)}"></td><td><small>${aiT(x.last_run)}</small></td><td><button class="btn sm" data-sj="${esc(x.job)}" type=button>حفظ</button> <button class="btn alt sm" data-rj="${esc(x.job)}" type=button>تشغيل</button></td></tr>`));
    box.querySelectorAll('[data-sj]').forEach(b=>b.onclick=async()=>{const job=b.dataset.sj,params={};box.querySelectorAll(`[data-pk^="${job}|"]`).forEach(i=>params[i.dataset.pk.split('|')[1]]=+i.value);try{await api('/admin/ai/jobs/update','POST',{job,interval_min:+box.querySelector(`[data-iv="${job}"]`).value,enabled:box.querySelector(`[data-en="${job}"]`).checked,params});toast('حُفظ')}catch(x){toast(x.message,1)}});
    box.querySelectorAll('button[data-rj]').forEach(b=>b.onclick=async()=>{try{const r=await api('/admin/ai/run','POST',{job:b.dataset.rj});toast(r[0].error?'فشل: '+r[0].error:r[0].skipped?'تخطّي: '+r[0].skipped:'تم')}catch(x){toast(x.message,1)}});
  }else if(aiSub==='rep'){
    const r=await api('/admin/ai/reports');
    box.innerHTML=`<div style="display:flex;gap:8px;margin-bottom:10px"><button class=btn id=rD type=button>إنشاء تقرير يومي الآن</button><button class="btn alt" id=rW type=button>تقرير أسبوعي</button></div>`+(r.length?r.map(x=>`<div class=mg-row style="display:block"><b>${x.kind==='weekly'?'أسبوعي':'يومي'}</b> <small>${aiT(x.created_at)}</small><pre style="white-space:pre-wrap;font:inherit;margin:6px 0 0">${esc(x.summary)}</pre></div>`).join(''):'<div class="card empty">لا توجد تقارير بعد. تُنشأ تلقائيًا يوميًا وأسبوعيًا.</div>');
    $('#rD').onclick=async()=>{await api('/admin/ai/reports','POST',{kind:'daily'});drawAi()};$('#rW').onclick=async()=>{await api('/admin/ai/reports','POST',{kind:'weekly'});drawAi()};
  }else if(aiSub==='audit'){
    const [l,v]=await Promise.all([api('/admin/ai/audit?limit=100'),api('/admin/ai/audit/verify')]);
    box.innerHTML=`<div class=mg-row><div>سجل لا يقبل التعديل أو الحذف. سلامة السلسلة: <b>${v.ok?'سليمة ('+v.checked+' سجل)':'مكسورة عند السجل #'+v.broken_at}</b></div></div>`+recTable(['الوقت','المدير','الإجراء','الطريقة','الهدف','النتيجة','المعتمد'],l.map(x=>`<tr><td><small>${aiT(x.at)}</small></td><td>${esc(AI_MGR[x.manager]||x.manager)}</td><td><small dir=ltr>${esc(x.action)}</small><br><small>${esc(x.reason||'')}</small></td><td>${esc(AI_MODE_LOG[x.mode]||x.mode)}</td><td><small>${esc(x.target||'')}</small></td><td><small>${esc(x.result||'')}</small></td><td>${x.approved_by?'#'+x.approved_by:'—'}</td></tr>`),'لا توجد سجلات بعد.');
  }else if(aiSub==='chat'){
    box.innerHTML=`<small>اكتب أمرًا بالعربية: «ملخص اليوم»، «الموافقات المعلقة»، «الطلبات المتعثرة»، «النزاعات»، «الحالات العالية الخطورة»، «شغّل مدير الرقابة»، «إيقاف طارئ». لا يغيّر الصلاحيات.</small><div id=aiLog style="min-height:160px;max-height:50vh;overflow:auto;margin:10px 0">${(window.__aiLog||[]).map(m=>`<div class=mg-row style="display:block"><small>${m.me?'أنت':'الذكاء'}</small><div style="white-space:pre-wrap">${esc(m.t)}</div></div>`).join('')}</div><form id=aiForm style="display:flex;gap:8px"><input id=aiIn maxlength=300 required style="flex:1" placeholder="اكتب أمرك هنا" aria-label="الأمر"><button class=btn>إرسال</button></form>`;
    $('#aiForm').onsubmit=async e=>{e.preventDefault();const t=$('#aiIn').value.trim();if(!t)return;window.__aiLog=[...(window.__aiLog||[]),{me:1,t}];try{const r=await api('/admin/ai/chat','POST',{text:t});window.__aiLog.push({t:r.reply})}catch(x){window.__aiLog.push({t:'تعذّر: '+x.message})}drawAi()};
  }
};

const USER_FILTERS=[['all','الكل'],['helpers','المساعدون'],['clients','طالبو المساعدة'],['suspended','الموقوفون'],['flagged','للمراجعة']];
let usrFilter='all';
const changeAccountType=async(u,id)=>{const cats=await api('/admin/categories');const isH=u.account_type==='helper';const o=document.createElement('div');o.className='ov';o.setAttribute('role','dialog');o.setAttribute('aria-modal','true');o.innerHTML=`<div class=mo style="max-width:480px;text-align:start"><h3>تغيير نوع الحساب</h3><label style="display:block;margin:6px 0"><input type=radio name=at value=client ${isH?'':'checked'}> عميل</label><label style="display:block;margin:6px 0"><input type=radio name=at value=helper ${isH?'checked':''}> مقدم خدمة</label><div data-hbox style="margin-top:10px;${isH?'':'display:none'}"><label>نوع المقدم<select name=ht><option value=establishment>مؤسسة</option><option value=company>شركة</option></select></label><p style="margin:10px 0 4px">الأقسام:</p>${cats.map(c=>`<label style="display:block;margin:4px 0"><input type=checkbox name=cat value="${c.id}"> ${esc(c.name)}</label>`).join('')}</div><div style="margin-top:14px;display:flex;gap:8px;justify-content:flex-end"><button class="btn alt" data-cancel type=button>إلغاء</button><button class=btn data-ok type=button>حفظ</button></div></div>`;document.body.appendChild(o);const radios=[...o.querySelectorAll('input[name=at]')];radios.forEach(r=>r.onchange=()=>{o.querySelector('[data-hbox]').style.display=r.checked&&r.value==='helper'?'':'none'});o.querySelector('[data-cancel]').onclick=()=>o.remove();o.querySelector('[data-ok]').onclick=async()=>{const at=radios.find(r=>r.checked).value;const body={account_type:at};if(at==='helper'){body.helper_type=o.querySelector('select[name=ht]').value;body.category_ids=[...o.querySelectorAll('input[name=cat]:checked')].map(x=>+x.value)}try{await api('/admin/users/'+u.id+'/account-type','POST',body);toast('تم تغيير نوع الحساب');o.remove();drawUserProfile(id)}catch(x){toast(x.message,1)}}};
const editSections=async(u,id,cur)=>{const cats=await api('/admin/categories');const o=document.createElement('div');o.className='ov';o.setAttribute('role','dialog');o.setAttribute('aria-modal','true');o.innerHTML=`<div class=mo style="max-width:480px;text-align:start"><h3>تعديل التخصص</h3><small>${esc(u.name)}: اختر قسمًا أو قسمين${u.account_type==='helper'?' (مطلوب قسم واحد على الأقل)':''}</small><div style="margin-top:10px;max-height:50vh;overflow:auto">${cats.map(c=>`<label style="display:block;margin:4px 0"><input type=checkbox name=cat value="${c.id}" ${cur.includes(c.id)?'checked':''}> ${esc(c.name)}</label>`).join('')}</div><div style="margin-top:14px;display:flex;gap:8px;justify-content:flex-end"><button class="btn alt" data-cancel type=button>إلغاء</button><button class=btn data-ok type=button>حفظ</button></div></div>`;document.body.appendChild(o);o.querySelector('[data-cancel]').onclick=()=>o.remove();o.querySelector('[data-ok]').onclick=async()=>{const ids=[...o.querySelectorAll('input[name=cat]:checked')].map(x=>+x.value);try{await api('/admin/users/'+u.id+'/sections','POST',{category_ids:ids});toast('تم تعديل التخصص');o.remove();drawUserProfile(id)}catch(x){toast(x.message,1)}}};
const drawUserProfile=async id=>{
  const d=await api('/admin/users/'+id+'/profile');const u=d.user;const isAdmin=me.user&&me.user.role==='admin';
  const kind=u.role==='admin'?'مدير':u.account_type==='helper'?'مساعد':'عميل';
  body().innerHTML=`<a href="#/manage/users" class="btn alt sm mg-bk">${svgI('go',16)}كل المستخدمين</a>
  <div class="card mg-prof"><i aria-hidden=true data-noen>${esc(String(u.name||"؟").trim().slice(0,1))}</i><div class=grow><h2>${esc(u.name)}</h2><small dir=ltr>${esc(u.email)}</small></div><div class=mg-btns>${isAdmin&&u.account_type==='helper'?'<button class="btn alt" id=pSettle type=button>تسجيل سداد العمولات</button> ':''}${isAdmin&&u.id!==me.user.id?`<button class="btn alt" id=pType type=button>تغيير نوع الحساب</button> `:''}${isAdmin&&u.id!==me.user.id?`<button class="btn ${u.active?'alt':''}" id=pAct type=button>${u.active?'إيقاف الحساب':'تفعيل الحساب'}</button>`:''}</div></div>
  <div class=kpis><div class=kpi><small>النوع</small><b>${kind}</b></div><div class=kpi><small>الحالة</small><b>${u.active?'مفعل':'موقوف'}</b>${u.flagged?'<span>للمراجعة</span>':''}</div><div class=kpi><small>التقييم</small><b>${d.rating.count?d.rating.avg+' ★':'—'}</b><span>${d.rating.count} تقييم</span></div><div class=kpi><small>الطلبات</small><b>${d.stats.orders}</b><span>مكتملة ${d.stats.completed} · ملغاة ${d.stats.cancelled}</span></div></div>
  <h3 class=mg-h>البيانات</h3>
  <section class=card><dl class=mg-facts><div><dt>المدينة</dt><dd>${esc(u.city||'—')}</dd></div><div><dt>الجوال</dt><dd dir=ltr>${esc(u.phone||'—')}</dd></div><div><dt>تاريخ التسجيل</dt><dd dir=ltr>${ksaTxt(u.created_at).slice(0,10)}</dd></div></dl></section>
  <h3 class=mg-h>الأقسام ${isAdmin&&u.role==='user'?'<button class="btn alt sm" id=pSec type=button>تعديل التخصص</button>':''}</h3><section class=card>${d.sections.map(s=>`<span class=mg-chip>${esc(s)}</span>`).join('')||'<small>لا توجد أقسام.</small>'}</section>
  <h3 class=mg-h>الطلبات</h3>${d.orders.length?`<div class=tbl-wrap><table class=tbl><thead><tr><th>#</th><th>الوصف</th><th>الطرفان</th><th>المبلغ</th><th>الحالة</th></tr></thead><tbody>${d.orders.map(o=>`<tr><td>${o.id}</td><td>${esc(o.description)}</td><td><small>${esc(o.a_name)} ← ${esc(o.b_name)}</small></td><td><span class=mg-nw>${nf(o.amount,2)} ر.س</span></td><td>${ordPill(o.status)}</td></tr>`).join('')}</tbody></table></div>`:'<div class="card empty">لا توجد طلبات.</div>'}
  <h3 class=mg-h>التقييمات المستلمة</h3>${d.reviews.length?d.reviews.map(r=>`<div class=mg-row style="display:block"><b>${'★'.repeat(r.stars)}${'☆'.repeat(5-r.stars)}</b> · <small>${esc(r.rater)}</small>${r.hidden?' <span class=pill-warn>مخفي</span>':''}<div>${esc(r.comment||'')}</div></div>`).join(''):'<div class="card empty">لا توجد تقييمات.</div>'}`;
  const ps=$('#pSettle');if(ps)ps.onclick=async()=>{if(!confirm('تأكيد أنك استلمت تحويل المساعد للعمولات المستحقة؟ ستُصفَّر مستحقاته.'))return;try{const r=await api('/admin/helpers/'+u.id+'/settle-dues','POST');toast('تم تسجيل سداد '+r.settled+' عمولة');drawUserProfile(id)}catch(x){toast(x.message,1)}};const pt=$('#pType');if(pt)pt.onclick=()=>changeAccountType(u,id);const pSc=$('#pSec');if(pSc)pSc.onclick=()=>editSections(u,id,d.section_ids||[]);const pa=$('#pAct');if(pa)pa.onclick=async()=>{const act=u.active?0:1;let reason='إعادة التفعيل';if(!act){reason=await askBox({title:'إيقاف الحساب',text:'سيتوقف الحساب عن العمل حتى يُعاد تفعيله.',field:true,label:'سبب الإيقاف (يُسجَّل)',danger:true,ok:'إيقاف الحساب'});if(!reason)return}try{await api('/admin/users/'+u.id+'/active','POST',{active:act,reason});toast('تم');drawUserProfile(id)}catch(x){toast(x.message,1)}};
};
const drawUsersPage=async()=>{
  body().innerHTML=`<div class=ord-bar><div class=ord-chips>${USER_FILTERS.map(([k,l])=>`<button class="chip-btn ${usrFilter===k?'on':''}" data-uf="${k}" type=button aria-pressed=${usrFilter===k}>${l}</button>`).join('')}</div><div class=ord-tools><input id=mgq type=search placeholder="ابحث بالاسم أو البريد" aria-label="بحث المستخدمين">${isAdmin?'<button class="btn alt sm" id=usrExp type=button>تصدير CSV</button>':''}</div></div><div id=mgl></div>`;
  const load=async()=>{const q=$('#mgq').value.trim();if(!isAdmin&&q.length<3){$('#mgl').innerHTML='<div class="card empty">اكتب ثلاثة أحرف على الأقل من الاسم أو البريد للبحث.</div>';return}$('#mgl').innerHTML=skel(5);let l=await api('/admin/users?q='+encodeURIComponent(q));
    if(usrFilter==='helpers')l=l.filter(u=>u.account_type==='helper');else if(usrFilter==='clients')l=l.filter(u=>u.account_type!=='helper'&&u.role!=='admin');else if(usrFilter==='suspended')l=l.filter(u=>!u.active);else if(usrFilter==='flagged')l=l.filter(u=>u.flagged);
    $('#mgl').innerHTML=(l.length?`<p class=mg-count>العدد: ${nf(l.length)}</p>`:'')+recTable(['الاسم','البريد','النوع','الحالة',''],l.map(u=>`<tr><td><a class=mg-name href="#/manage/user/${u.id}"><b>${esc(u.name)}</b></a>${u.flagged?' <span class=pill-warn>للمراجعة</span>':''}</td><td><small dir=ltr>${esc(u.email)}</small></td><td>${u.role==='admin'?'مدير':u.account_type==='helper'?'مساعد':'عميل'}</td><td>${u.active?'<span class=pill>مفعل</span>':'<span class=pill-warn>موقوف</span>'}</td><td>${isAdmin&&u.id!==me.user.id?`<button class="btn ${u.active?'alt':''} sm" data-id="${u.id}" data-act="${u.active?0:1}" type=button>${u.active?'إيقاف':'تفعيل'}</button>`:''}</td></tr>`),'لا توجد نتائج تطابق هذا التصنيف.');
    $('#mgl').querySelectorAll('[data-id]').forEach(bt=>bt.onclick=async()=>{const act=+bt.dataset.act;let reason='إعادة التفعيل';if(!act){reason=await askBox({title:'إيقاف الحساب',text:'سيتوقف الحساب عن العمل حتى يُعاد تفعيله.',field:true,label:'سبب الإيقاف (يُسجَّل)',danger:true,ok:'إيقاف الحساب'});if(!reason)return}try{await api('/admin/users/'+bt.dataset.id+'/active','POST',{active:act,reason});toast('تم');load()}catch(x){toast(x.message,1)}})};
  body().querySelectorAll('[data-uf]').forEach(b=>b.onclick=()=>{usrFilter=b.dataset.uf;drawUsersPage()});
  const ex=$('#usrExp');if(ex)ex.onclick=()=>window.open('/api/admin/export?type=users','_blank');
  let tm;$('#mgq').oninput=()=>{clearTimeout(tm);tm=setTimeout(load,300)};await load();
};
const drawCats=async()=>{const l=await api('/admin/categories');body().innerHTML=l.map(c=>`<div class="mg-row mg-cat"><h3>${esc(c.name)}</h3><div class=mg-words>${c.words.map(w=>`<span class=mg-chip>${esc(w)}<button data-cat="${c.id}" data-w="${esc(w)}" aria-label="حذف">×</button></span>`).join('')}</div><form data-add="${c.id}" class=mg-line><input name=word placeholder="كلمة جديدة" aria-label="كلمة جديدة" maxlength=60><button class="btn alt sm">إضافة</button></form></div>`).join('');
body().querySelectorAll('[data-cat]').forEach(bt=>bt.onclick=async()=>{try{await api('/admin/sections/'+bt.dataset.cat+'/keywords/remove','POST',{word:bt.dataset.w});toast('تم الحذف');drawCats()}catch(x){toast(x.message,1)}});
body().querySelectorAll('[data-add]').forEach(f=>f.onsubmit=async e=>{e.preventDefault();const w=f.elements.word.value.trim();if(!w)return;try{await api('/admin/sections/'+f.dataset.add+'/keywords','POST',{keywords:w});toast('تمت الإضافة');drawCats()}catch(x){toast(x.message,1)}})};
const drawFinance=async()=>{const ac=await api('/admin/agreement-commissions');
const sec=(t,html)=>`<h3 class=mg-h>${t}</h3>${html||'<small>لا يوجد.</small>'}`;
body().innerHTML=''
+sec('عمولات الاتفاقات المستحقة',recTable(['المبلغ','المساعد','الوصف'],ac.filter(x=>x.status==='due').map(x=>`<tr><td><b>${x.amount} ريال</b></td><td>${esc(x.helper)}</td><td><small>${esc(x.description)}</small></td></tr>`),'لا توجد عمولات مستحقة.'))
body().insertAdjacentHTML('beforeend',sec('عمولات تحتاج استردادًا يدويًا',recTable(['المبلغ','المساعد','الوصف','الإجراء'],ac.filter(x=>x.status==='refund_due').map(x=>`<tr><td><b>${x.amount} ريال</b></td><td>${esc(x.helper)}</td><td><small>${esc(x.description)}</small></td><td><button class="btn sm" data-rf="${x.id}">تم الاسترداد</button></td></tr>`),'لا توجد عمليات استرداد معلّقة.')));
body().querySelectorAll('[data-rf]').forEach(bt=>bt.onclick=async()=>{try{await api('/admin/agreement-commissions/'+bt.dataset.rf+'/refunded','POST');toast('تم تسجيل الاسترداد');drawFinance()}catch(x){toast(x.message,1)}});
};
const drawContact=async()=>{const l=await api('/admin/contact-messages');body().innerHTML=recTable(['المرسل','الرسالة','الحالة','الإجراء'],l.map(m=>`<tr><td><b>${esc(m.name)}</b><br><small>${esc(m.email)}</small><br><small>${esc(String(m.created_at).slice(0,16).replace('T',' '))}</small></td><td><small style="white-space:pre-wrap">${esc(m.body)}</small>${m.reply?`<div class=mg-quote><small><b>ردّك:</b> ${esc(m.reply)}</small></div>`:''}</td><td>${m.status==='replied'?'<span class=pill>تم الرد</span>':'<span class=pill-warn>جديدة</span>'}</td><td><button class="btn sm" data-cr="${m.id}">${m.status==='replied'?'ردّ مرة أخرى':'ردّ'}</button></td></tr>`),'لا توجد رسائل تواصل.');
body().querySelectorAll('[data-cr]').forEach(bt=>bt.onclick=async()=>{const text=await askBox({title:'الرد على الرسالة',text:'يُرسل الرد بالبريد إلى صاحب الرسالة ويُسجَّل في النظام.',field:true,label:'نص الرد',min:2,ok:'إرسال الرد'});if(!text)return;try{await api('/admin/contact-messages/'+bt.dataset.cr+'/reply','POST',{body:text});toast('تم إرسال الرد');drawContact()}catch(x){toast(x.message,1)}})};
const REP_TYPE={user:'حساب',rating:'تقييم',message:'محادثة',request:'طلب'},REP_ST={open:'مفتوح',resolved:'مغلق'};
const repPill=s=>s==='open'?'<span class=pill-warn>مفتوح</span>':`<span class=pill>${REP_ST[s]||esc(s)}</span>`;
const drawReports=async()=>{const l=await api('/admin/reports');body().innerHTML=recTable(['النوع','المبلِّغ','التفاصيل','الحالة','الإجراء'],l.map(r=>`<tr><td><b>${REP_TYPE[r.type]||esc(r.type)}</b></td><td>${esc(r.reporter)}</td><td><small>${esc(r.info||'')}</small>${r.reason?`<br><small>${esc(r.reason)}</small>`:''}</td><td>${repPill(r.status)}</td><td>${r.status==='open'?`<div class=row style="gap:6px;flex-wrap:wrap"><button class="btn sm" data-rs="${r.id}" data-h="0">حل البلاغ</button>${(r.type==='request'||r.type==='rating')?`<button class="btn alt sm" data-rs="${r.id}" data-h="1">حل وإخفاء المحتوى</button>`:''}</div>`:''}</td></tr>`),'لا توجد بلاغات.');
body().querySelectorAll('[data-rs]').forEach(bt=>bt.onclick=async()=>{const note=await askBox({title:'قرار الإدارة',text:'تُسجَّل الملاحظة مع القرار.',field:true,label:'ملاحظة القرار',ok:'تسجيل القرار'});if(!note)return;const reply=await askBox({title:'ردّ للمُبلِّغ',text:'يصل هذا النص إلى المُبلِّغ إشعارًا داخل المنصة. لا تكتب فيه تفاصيل داخلية.',field:true,label:'نص الرد',ok:'إرسال الرد'});if(!reply)return;try{await api('/admin/reports/'+bt.dataset.rs+'/resolve','POST',{note,reply,hide:bt.dataset.h==='1'});toast('تم');drawReports()}catch(x){toast(x.message,1)}})};

const drawChatPage=async id=>{
  const [r,d]=await Promise.all([api('/admin/reports/'+id),api('/admin/reports/'+id+'/conversation')]);
  const p=r.parties;const open=r.status==='open';
  body().innerHTML=`<a href="#/manage/chat" class="btn alt sm mg-bk">${svgI('go',16)}كل المحادثات المبلغ عنها</a>
  <div class=kpis><div class=kpi><small>المبلِّغ</small><b>${esc(r.reporter)}</b></div><div class=kpi><small>الطرفان</small><b>${p?esc(p.from_name)+' ↔ '+esc(p.to_name):'—'}</b></div><div class=kpi><small>السبب</small><b>${esc(r.reason||'—')}</b></div><div class=kpi><small>الحالة</small><b>${repPill(r.status)}</b></div></div>
  ${r.note?`<div class=mg-row style="display:block"><small>قرار سابق</small><div>${esc(r.note)}</div></div>`:''}
  <h3 class=mg-h>نص المحادثة (${d.messages.length} رسالة)</h3>
  <div class=chat-thread>${d.messages.map(m=>`<div class=\"bubble ${p&&m.from_id===p.from_id?'a':'b'}\"><small><b>${esc(m.sender)}</b> · ${esc(String(m.created_at).slice(0,16).replace('T',' '))}</small><div style=\"white-space:pre-wrap\">${esc(m.body)}</div></div>`).join('')||'<div class="card empty">لا توجد رسائل.</div>'}</div>
  ${open?`<div class=row style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class=btn id=chR type=button>تسجيل القرار وإغلاق البلاغ</button></div>`:''}`;
  const b=$('#chR');if(b)b.onclick=async()=>{const note=await askBox({title:'قرار البلاغ',text:'يُسجَّل القرار ويُغلق البلاغ.',field:true,label:'ملاحظة القرار',ok:'تسجيل القرار'});if(!note)return;const reply=await askBox({title:'ردّ للمُبلِّغ',text:'يصل هذا النص إلى المُبلِّغ إشعارًا داخل المنصة. لا تكتب فيه تفاصيل داخلية.',field:true,label:'نص الرد',ok:'إرسال الرد'});if(!reply)return;try{await api('/admin/reports/'+id+'/resolve','POST',{note,reply,hide:false});toast('تم تسجيل القرار');drawChatPage(id)}catch(x){toast(x.message,1)}};
};
const drawChats=async()=>{const l=(await api('/admin/reports')).filter(r=>r.type==='message');
  const rows=l.map(r=>`<tr><td><b>${esc(r.reporter)}</b></td><td><small>${esc(r.info||'')}</small></td><td><small>${esc(r.reason||'')}</small></td><td>${repPill(r.status)}</td><td><a class="btn alt sm" href="#/manage/chat/${r.id}">فتح البلاغ</a></td></tr>`);
  body().innerHTML=`<p class=mg-lead>تعرض المحادثات المبلَّغ عنها فقط. كل فتح للمحادثة يُسجَّل في سجل العمليات.</p>`+recTable(['المبلِّغ','التفاصيل','السبب','الحالة','الإجراء'],rows,'لا توجد بلاغات عن محادثات.');
  
};

const drawRatings=async()=>{const l=await api('/admin/ratings');body().innerHTML=recTable(['التقييم','من','إلى','التعليق','الحالة',''],l.map(r=>`<tr><td><b>${'★'.repeat(r.stars)}${'☆'.repeat(5-r.stars)}</b></td><td>${esc(r.rater)}</td><td>${esc(r.rated||'—')}</td><td><small>${esc(r.comment||'بدون تعليق')}</small></td><td>${r.hidden?'<span class=pill-warn>مخفي</span>':'<span class=pill>ظاهر</span>'}</td><td><button class="btn ${r.hidden?'':'alt'} sm" data-rh="${r.id}" data-v="${r.hidden?0:1}">${r.hidden?'إظهار':'إخفاء'}</button></td></tr>`),'لا توجد تقييمات.');
body().querySelectorAll('[data-rh]').forEach(bt=>bt.onclick=async()=>{try{await api('/admin/ratings/'+bt.dataset.rh+'/hidden','POST',{hidden:bt.dataset.v==='1'});toast('تم');drawRatings()}catch(x){toast(x.message,1)}})};
const RULE_AR={complete_requester:'مكافأة العميل عند إتمام الطلب',complete_helper:'مكافأة المساعد عند إتمام الطلب'};
const drawPoints=async()=>{const rules=isAdmin?(await api('/admin/stats')).rules:[];const users=await api('/admin/points');
body().innerHTML=(rules.length?`<h3 class=mg-h>قيم المكافآت</h3>`:'')+rules.map(r=>`<div class=mg-row><div><b>${RULE_AR[r.key]||esc(r.key)}</b></div><div class=mg-btns><input type=number min=0 value="${r.points}" data-rule="${esc(r.key)}" class=mg-num aria-label="عدد النقاط"><button class="btn alt sm" data-save="${esc(r.key)}">حفظ</button></div></div>`).join('')+`<h3 class=mg-h>أرصدة المستخدمين</h3><div class=ord-tools><input id=ptq type=search placeholder="ابحث بالاسم أو البريد" aria-label="بحث المستخدمين"></div><div id=ptl></div>`;
const listUsers=l=>{$('#ptl').innerHTML=recTable(['المستخدم','الرصيد','الإجراء'],l.map(u=>`<tr><td><b>${esc(u.name)}</b><br><small dir=ltr>${esc(u.email)}</small></td><td><b>${u.balance} نقطة</b></td><td><button class="btn alt sm" data-adj="${u.id}">تعديل</button></td></tr>`),'لا توجد نتائج.');
$('#ptl').querySelectorAll('[data-adj]').forEach(bt=>bt.onclick=async()=>{const raw=await askBox({title:'تعديل النقاط',text:'اكتب عددًا موجبًا للإضافة أو سالبًا للخصم.',field:true,label:'عدد النقاط',min:1,ok:'متابعة'});if(raw===null)return;const d=Number(raw);if(!Number.isInteger(d)||d===0){toast('أدخل عددًا صحيحًا غير صفري',1);return}const reason=await askBox({title:'سبب التعديل',text:'يُسجَّل السبب مع العملية.',field:true,label:'السبب',ok:'تعديل النقاط'});if(!reason)return;try{await api('/admin/users/'+bt.dataset.adj+'/points','POST',{delta:d,reason});toast('تم');drawPoints()}catch(x){toast(x.message,1)}})};
body().querySelectorAll('[data-save]').forEach(bt=>bt.onclick=async()=>{const v=body().querySelector('[data-rule="'+bt.dataset.save+'"]').value;try{await api('/admin/rules','POST',{key:bt.dataset.save,points:Number(v)});toast('تم الحفظ')}catch(x){toast(x.message,1)}});
let tm;$('#ptq').oninput=()=>{clearTimeout(tm);tm=setTimeout(async()=>listUsers(await api('/admin/points?q='+encodeURIComponent($('#ptq').value.trim()))),300)};listUsers(users)};
// التقارير: كل يوم في صف، وفوقها مجموع الفترة
let repDays=30;
const drawDaily=async()=>{const d=await api('/admin/dashboard?days='+repDays),t=d.totals,sum={requests:t.new_requests_period,profit:t.commissions_period,users:t.new_users_period,visitors:d.visitors.total};
body().innerHTML=`<div class=mg-bar>${seg(PERIODS.slice(1),repDays,'rd','الفترة الزمنية')}</div><div class=kpis>${METRICS.filter(m=>m[0]in sum).map(m=>`<div class=kpi><small>${m[1]}</small><b>${nf(sum[m[0]],2)}${m[4]?` <small>${m[4]}</small>`:''}</b></div>`).join('')}</div>${dayTable(d)}`;
body().querySelectorAll('[data-rd]').forEach(b=>b.onclick=()=>{repDays=+b.dataset.rd;drawDaily()})};
const drawStaff=async()=>{const l=await api('/admin/staff');const P={finance:'المالية',support:'الدعم',accounting:'المحاسبة'};
body().innerHTML=recTable(['الاسم','البريد','الصلاحيات',''],l.map(s=>`<tr><td><b>${esc(s.name)}</b></td><td><small dir=ltr>${esc(s.email)}</small></td><td>${(s.perms||'').split(',').filter(Boolean).map(p=>`<span class=mg-chip>${P[p]||p}</span>`).join('')}</td><td><button class="btn alt sm" data-rm="${esc(s.email)}">إزالة</button></td></tr>`),'لا يوجد موظفون.')+`<h3 class=mg-h>إضافة أو تعديل صلاحيات</h3><form id=stf class="form one"><label>بريد الحساب المسجَّل<input name=email type=email dir=ltr required placeholder="name@example.com"></label><label class=mg-ck><input type=checkbox name=p value=finance> المالية (العمولات والمدفوعات والنقاط)</label><label class=mg-ck><input type=checkbox name=p value=support> الدعم (الشكاوى والمحادثات والتقييمات والرسائل)</label><label class=mg-ck><input type=checkbox name=p value=accounting> المحاسبة (القيود والفواتير والتصدير للمراجعة)</label><button class=btn>حفظ الصلاحيات</button><small>الأقسام والإحصاءات والإعدادات للمدير وحده.</small></form>`;
const save=async(email,perms)=>{try{await api('/admin/staff','POST',{email,perms});toast('تم الحفظ');drawStaff()}catch(x){toast(x.message,1)}};
$('#stf').onsubmit=async e=>{e.preventDefault();const f=e.target;await save(f.email.value.trim(),[...f.querySelectorAll('input[name=p]:checked')].map(x=>x.value))};
body().querySelectorAll('[data-rm]').forEach(bt=>bt.onclick=async()=>{if(await askBox({title:'إزالة الصلاحيات',text:'سيفقد هذا الموظف كل صلاحياته.',danger:true,ok:'إزالة'}))save(bt.dataset.rm,[])})};
const drawSystem=async()=>{const v=await api('/admin/settings');const f=(n,l,type='text',extra='')=>`<label>${l}<input name=${n} type=${type} value="${esc(v[n]??'')}" ${extra}></label>`;
  body().innerHTML=`<section class="card mg-back"><i>${svgI('save',22)}</i><div><h3>النسخ الاحتياطي</h3><p>تنزّل نسخة كاملة من بيانات المنصة على جهازك. احفظها في مكان آمن لأن فيها بيانات العملاء.</p></div><button class=btn id=sysBk type=button>تنزيل نسخة احتياطية</button></section>
  <form id=setF class=form><h3 class=mg-h>حساب المنصة والعمولة</h3>${f('bank_name','اسم البنك')}${f('account_name','اسم الحساب')}${f('iban','الآيبان (SA متبوعة بـ 22 رقمًا)','text','dir=ltr')}${f('commission_grace_days','أيام السماح للعمولة','number','min=0')}
  <h3 class=mg-h>بيانات المؤسسة والدعم</h3>${f('org_name','اسم المؤسسة')}${f('org_cr','رقم السجل التجاري')}${f('support_email','بريد الدعم','email','dir=ltr')}${f('support_phone','جوال الدعم','text','dir=ltr')}${f('support_address','عنوان الدعم')}
  <label class=wide>شرط التحكيم<textarea name=dispute_clause rows=2>${esc(v.dispute_clause||'')}</textarea></label><label class=wide>قواعد الإلغاء والمخالفات<textarea name=penalty_rules rows=3>${esc(v.penalty_rules||'')}</textarea></label>
  <button class=btn>حفظ الإعدادات</button></form>`;
  $('#sysBk').onclick=e=>downloadBackup(e.currentTarget);
  $('#setF').onsubmit=sub(async b=>{await api('/admin/settings','POST',b);toast('تم حفظ الإعدادات')});
};

const drawDisputes=async()=>{const l=await api('/admin/disputes');
const st=x=>(x.dispute_final?'مغلق':x.dispute_decision?'بانتظار المراجعة الثانية':'بانتظار القرار الأولي')+' · '+x.wd_elapsed+' من '+x.deadline_working_days+' يوم عمل'+(x.overdue?' · متأخر':'');
const late=l.filter(x=>x.overdue).length;
body().innerHTML=(late?`<div class=mg-crit role=alert>${svgI('alert',20)}<div><b>${late} نزاع تجاوز المهلة المقترحة</b></div></div>`:'')+`<p class=mg-lead>لا يفصل أحد طرفي الاتفاق. القرار إداري داخل المنصة، ولا يحسم الحقوق المالية بين الطرفين. يُراجَع القرار من مسؤول آخر.</p>`+recTable(['المبلغ','الاتفاق','المرحلة','التعليل الأولي','الإجراء'],l.map(x=>`<tr><td><b>${x.amount} ريال</b></td><td><small>${esc(x.description||'')}</small></td><td><small>${st(x)}</small></td><td><small>${x.dispute_note?esc(x.dispute_note):'—'}</small></td><td><div class=row style="gap:6px;flex-wrap:wrap">${!x.dispute_decision?`<button class="btn sm" data-dd="${x.id}" data-v="completed">ثبت الإنجاز</button><button class="btn alt sm" data-dd="${x.id}" data-v="not_proven">لم يثبت</button>`:(!x.dispute_final?`<button class="btn sm" data-dr="${x.id}" data-v="completed">مراجعة: ثبت الإنجاز</button><button class="btn alt sm" data-dr="${x.id}" data-v="not_proven">مراجعة: لم يثبت</button>`:'')}</div></td></tr>`),'لا توجد نزاعات مفتوحة.');
const note=()=>askBox({title:'تعليل القرار',text:'يُسجَّل التعليل مع قرار النزاع.',field:true,label:'التعليل',ok:'تسجيل'});
body().querySelectorAll('[data-dd]').forEach(bt=>bt.onclick=async()=>{const n=await note();if(!n)return;try{await api('/admin/disputes/'+bt.dataset.dd+'/decide','POST',{decision:bt.dataset.v,note:n});toast('تم');drawDisputes()}catch(x){toast(x.message,1)}});
body().querySelectorAll('[data-dr]').forEach(bt=>bt.onclick=async()=>{try{await api('/admin/disputes/'+bt.dataset.dr+'/review','POST',{decision:bt.dataset.v});toast('تمت المراجعة');drawDisputes()}catch(x){toast(x.message,1)}})};
const drawVerify=async()=>{const v=await api('/admin/verifications');const HT={individual:'فرد',establishment:'مؤسسة',company:'شركة'};
body().innerHTML=`<h3 class=mg-h>طلبات تغيير النوع</h3>`+recTable(['المساعد','من','إلى','الإجراء'],v.type_requests.map(x=>`<tr><td><b>${esc(x.name)}</b></td><td>${HT[x.helper_type]||'—'}</td><td>${HT[x.helper_type_request]||'—'}</td><td><div class=row style="gap:6px"><button class="btn sm" data-ht="${x.id}" data-v="approve">موافقة</button><button class="btn alt sm" data-ht="${x.id}" data-v="reject">رفض</button></div></td></tr>`),'لا توجد طلبات.');
body().insertAdjacentHTML('beforeend',`<h3 class=mg-h>سجلات تجارية بانتظار التحقق</h3>`+recTable(['المساعد','النوع','البريد','السجل التجاري','الإجراء'],v.cr.map(x=>`<tr><td><b>${esc(x.name)}</b></td><td>${HT[x.helper_type]||'—'}</td><td><small dir=ltr>${esc(x.email)}</small></td><td><small dir=ltr>${esc(x.cr_number||'')}</small></td><td><div class=row style="gap:6px"><button class="btn sm" data-cf="${x.id}" data-v="approve">تم التحقق</button><button class="btn alt sm" data-cf="${x.id}" data-v="reject">رفض</button></div></td></tr>`),'لا توجد سجلات بانتظار التحقق.'));
body().querySelectorAll('[data-cf]').forEach(bt=>bt.onclick=async()=>{try{await api('/admin/cr/'+bt.dataset.cf+'/verify','POST',{decision:bt.dataset.v});toast('تم');drawVerify()}catch(x){toast(x.message,1)}});
body().querySelectorAll('[data-ht]').forEach(bt=>bt.onclick=async()=>{try{await api('/admin/helper-type/'+bt.dataset.ht+'/decide','POST',{decision:bt.dataset.v});toast('تم');drawVerify()}catch(x){toast(x.message,1)}})};
function relTime(iso){const s=String(iso||''),t=Date.parse(s.replace(' ','T')+(s.includes('Z')?'':'Z'));if(!t)return'';const m=Math.round((t-Date.now())/60000),f=new Intl.RelativeTimeFormat(enOn()?'en':'ar-u-nu-latn',{numeric:'auto'});if(m>-1)return enOn()?'now':'الآن';if(m>-60)return f.format(m,'minute');if(m>-1440)return f.format(Math.round(m/60),'hour');return f.format(Math.round(m/1440),'day')}

// ===== الرسوم والأرقام =====
const nf=(n,d=0)=>Number(n||0).toLocaleString('en-GB',{maximumFractionDigits:d});
const dayTxt=(iso,long)=>new Date(iso+'T00:00:00Z').toLocaleDateString(enOn()?'en-GB':'ar-SA-u-ca-gregory-nu-latn',{timeZone:'UTC',day:'numeric',month:long?'long':'short',...(long?{weekday:'long'}:{})});
// خط صغير داخل البطاقة: شكل الحركة فقط، والأرقام في الرسم الكبير
const spark=vals=>{const k=Math.ceil(vals.length/15),v=[];for(let i=vals.length;i>0;i-=k)v.unshift(vals.slice(Math.max(0,i-k),i).reduce((a,b)=>a+b,0));if(v.length<2||!v.some(Boolean))return'';const mx=Math.max(...v),p=v.map((x,i)=>[(i*100/(v.length-1)).toFixed(1),(30-x/mx*26).toFixed(1)]),line='M'+p.map(a=>a.join(' ')).join('L');return `<svg class=mg-spark viewBox="0 0 100 32" preserveAspectRatio=none aria-hidden=true><path class=a d="${line}L100 32L0 32Z"/><path class=l d="${line}"/></svg>`};
// أشرطة أفقية: اسم ثم شريط ثم رقم. الصف رابط إذا كان له مكان يفتحه
const bars=(rows,label)=>{const mx=Math.max(1,...rows.map(r=>r.n));return `<ul class=mg-bars aria-label="${label}">${rows.map(r=>{const x=`<span class=n${r.raw?' data-noen':''}>${esc(r.name)}${r.sub?` <small>${esc(r.sub)}</small>`:''}</span><span class=t><i style="width:${r.n?Math.max(1.5,r.n*100/mx).toFixed(1):0}%"></i></span><b>${nf(r.n)}</b>`;return `<li>${r.go?`<a href="${r.go[0]}"${r.go[1]?` data-og="${r.go[1]}"`:''}>${x}</a>`:`<div>${x}</div>`}</li>`}).join('')}</ul>`};
// رسم خطي لمقياس واحد: شبكة خفيفة بأرقام مستديرة، وقراءة أي يوم بالفأرة أو الإصبع أو أسهم لوحة المفاتيح
const lineChart=(box,{labels,vals,name,hint,unit=''})=>{
  const n=vals.length;let cur=-1,G;
  box.innerHTML=`<div class=mg-plot tabindex=0 role=group aria-label="${name}، ${hint}"><svg aria-hidden=true></svg><div class=mg-tip hidden><small></small><b></b><small>${name}</small></div><span class=mg-sr aria-live=polite></span>${vals.some(Boolean)?'':'<span class=mg-zero>لا توجد حركة في هذه الفترة.</span>'}</div>`;
  const plot=box.firstChild,svg=plot.querySelector('svg'),tip=plot.querySelector('.mg-tip'),say=plot.querySelector('.mg-sr');
  const val=v=>nf(v,2)+(unit?' '+unit:'');
  const paint=()=>{const W=plot.clientWidth,H=plot.clientHeight;if(!W||!H)return;
    const top=Math.max(...vals),raw=Math.max(1,top/4),p=10**Math.floor(Math.log10(raw)),step=[1,2,2.5,5,10].map(m=>m*p).find(s=>s>=raw&&(s>=1&&Number.isInteger(s)))||Math.ceil(raw),max=Math.max(step*2,Math.ceil(top/step)*step);
    const L=14,R=22+String(nf(max)).length*7.5,T=12,B=30,x=i=>L+(n>1?i*(W-L-R)/(n-1):(W-L-R)/2),y=v=>T+(H-T-B)*(1-v/max);G={W,x,y,L,R,T,B,H};
    let g='';for(let t=0;t<=max;t+=step)g+=`<line class=${t?'g':'g0'} x1="${L}" x2="${W-R+8}" y1="${Math.round(y(t))+.5}" y2="${Math.round(y(t))+.5}"/><text x="${W-R+16}" y="${y(t)+4}" direction=ltr text-anchor=start>${nf(t)}</text>`;
    const every=Math.max(1,Math.ceil(n/Math.max(2,Math.floor((W-L-R)/84))));for(let i=n-1;i>=0;i-=every){const cx=Math.min(Math.max(x(i),30),W-R-4);if(i!==n-1&&x(i)<18&&n>8)continue;g+=`<text x="${cx}" y="${H-8}" text-anchor=middle>${dayTxt(labels[i])}</text>`}
    const line='M'+vals.map((v,i)=>x(i).toFixed(1)+' '+y(v).toFixed(1)).join('L');
    svg.setAttribute('viewBox',`0 0 ${W} ${H}`);svg.innerHTML=`${g}<path class=a d="${line}L${x(n-1)} ${y(0)}L${x(0)} ${y(0)}Z"/><path class=l d="${line}"/><circle class=e cx="${x(n-1)}" cy="${y(vals[n-1])}" r=4 /><g class=c hidden><line y1="${T}" y2="${H-B}"/><circle r=5 /></g>`;
    if(cur>=0)show(cur)};
  const show=i=>{cur=Math.min(n-1,Math.max(0,i));const c=svg.querySelector('.c'),cx=G.x(cur),cy=G.y(vals[cur]);c.removeAttribute('hidden');c.firstChild.setAttribute('x1',cx);c.firstChild.setAttribute('x2',cx);c.lastChild.setAttribute('cx',cx);c.lastChild.setAttribute('cy',cy);tip.hidden=false;tip.querySelector('small').textContent=dayTxt(labels[cur],1);tip.querySelector('b').textContent=val(vals[cur]);const w=tip.offsetWidth,h=tip.offsetHeight;tip.style.left=Math.min(Math.max(4,cx-w/2),G.W-w-4)+'px';tip.style.top=(cy-h-14<0?cy+16:cy-h-14)+'px'};
  const hide=()=>{cur=-1;tip.hidden=true;svg.querySelector('.c')?.setAttribute('hidden','')};
  const at=e=>{const r=plot.getBoundingClientRect();show(Math.round((e.clientX-r.left-G.L)/((G.W-G.L-G.R)/Math.max(1,n-1))))};
  plot.onpointermove=plot.onpointerdown=at;plot.onpointerleave=e=>{if(e.pointerType==='mouse')hide()};plot.onblur=hide;
  plot.onkeydown=e=>{const to={ArrowLeft:cur-1,ArrowRight:cur+1,Home:0,End:n-1}[e.key];if(to===undefined)return;e.preventDefault();show(cur<0?n-1:to);say.textContent=dayTxt(labels[cur],1)+': '+val(vals[cur])};
  new ResizeObserver(()=>plot.isConnected&&paint()).observe(plot);paint()};
const PERIODS=[[1,'اليوم'],[7,'7 أيام'],[30,'30 يومًا'],[90,'90 يومًا']];
const seg=(items,on,attr,label)=>`<div class=mg-seg role=group aria-label="${label}">${items.map(([k,l])=>`<button type=button data-${attr}="${k}" aria-pressed=${k===on}>${l}</button>`).join('')}</div>`;
// المقاييس اليومية: [المفتاح، الاسم، الأيقونة، القسم الذي تفتحه البطاقة، الوحدة، الاسم المختصر لأزرار الرسم]
const METRICS=[['requests','الطلبات الجديدة','orders','orders','','الطلبات'],['profit','العمولات المحصّلة','wallet','fin','ر.س','العمولات'],['users','المستخدمون الجدد','users','users','','المستخدمون'],['visitors','زوار الموقع','eye','','','الزوار'],['helpers','مساعدون لديهم طلبات','store','','','المساعدون']];
const dayTable=d=>recTable(['اليوم',...METRICS.map(m=>m[1])],d.labels.map((l,i)=>`<tr><td><b>${dayTxt(l,1)}</b></td>${METRICS.map(m=>`<td>${nf(d.series[m[0]][i],2)}${m[4]?' '+m[4]:''}</td>`).join('')}</tr>`).reverse(),'لا توجد بيانات في هذه الفترة.');
// ما ينتظر المدير: [العدد، النص، الأيقونة، القسم، اللون]
const NEED=[['disputes','نزاعات تنتظر قرارك','scale','disp','crit'],['open_reports','شكاوى مفتوحة','flag','rep','warn'],['stuck','طلبات متعثرة','clock','orders','warn'],['cr_pending','سجلات تجارية تنتظر التحقق','shield','verify',''],['type_requests','طلبات تغيير نوع الحساب','idcard','verify',''],['contact_new','رسائل تواصل جديدة','mail','contact',''],['ai_pending','اقتراحات تنتظر موافقتك','spark','ai','']];
const needHtml=m=>{if(!m)return'<div class=mg-none>تعذّر تحميل قائمة الانتظار. حدّث الصفحة.</div>';const l=NEED.filter(x=>m.alerts[x[0]]);return l.length?`<ul class=mg-need>${l.map(([k,t,ic,to,c])=>`<li><a href="#/manage/${to}"${k==='stuck'?' data-og=stuck':''}><i class="${c}">${svgI(ic,18)}</i><span>${t}</span><b>${nf(m.alerts[k])}</b>${svgI('go',16)}</a></li>`).join('')}</ul>`:`<div class=mg-none>${svgI('check',28)}<b>لا شيء ينتظرك الآن</b><span>يظهر هنا أي نزاع أو شكوى أو طلب متعثر فور وصوله.</span></div>`};
const EV={user:'users',report:'flag',dispute:'scale',order:'orders',broadcast:'horn'};
const eventsHtml=m=>(m?.events||[]).length?`<ul class=mg-ev>${m.events.slice(0,7).map(e=>`<li><a href="#/manage/${e.link}"><i>${svgI(EV[e.kind]||'info',16)}</i><span>${esc(e.text)}</span><small>${relTime(e.at)}</small></a></li>`).join('')}</ul>`:'<div class=mg-none>لا توجد أحداث بعد.</div>';
// صحة الموقع: جملة واحدة وأربعة أرقام، والتفاصيل التقنية مطوية لمن يحتاجها
const LV={critical:['crit','alert'],warn:['warn','alert'],info:['','info']};
const upTxt=s=>s>=172800?`${Math.floor(s/86400)} يوم`:s>=3600?`${Math.floor(s/3600)} ساعة`:`${Math.max(1,Math.floor(s/60))} دقيقة`;
const healthHtml=m=>{if(!m)return'<div class=mg-none>تعذّر تحميل حالة الموقع. حدّث الصفحة.</div>';
  const S=m.system,F=m.performance||{},tech=(m.alerts_list||[]).filter(x=>x.tech),lv=tech.some(x=>x.level==='critical')?'critical':tech.some(x=>x.level==='warn')?'warn':'ok';
  const head={ok:['ok','check','الموقع يعمل بشكل طبيعي'],warn:['warn','alert','الموقع يعمل، وفيه ملاحظات تقنية'],critical:['crit','alert','يوجد خلل يحتاج تدخلًا عاجلًا']}[lv];
  const cell=(l,v)=>`<div><dt>${l}</dt><dd>${v}</dd></div>`;
  return `<div class="mg-health ${head[0]}"><i>${svgI(head[1],20)}</i><b>${head[2]}</b></div>
  <dl class=mg-facts>${cell('آخر نسخة احتياطية',S.last_backup?relTime(S.last_backup.at):'لا توجد بعد')}${cell('متوسط سرعة الرد',nf(F.avg_ms,1)+' م.ث')}${cell('أخطاء الخادم',nf(F.errors_5xx))}${cell('يعمل منذ',upTxt(S.uptime_seconds))}</dl>
  ${tech.length?`<ul class=mg-notes>${tech.map(x=>`<li class="${LV[x.level][0]}">${svgI(LV[x.level][1],16)}<span>${esc(x.text)}</span></li>`).join('')}</ul>`:''}`};
const techHtml=m=>{if(!m)return'';const F=m.performance||{},AC=m.activity||{},N=m.notifications||{},P=m.platform,S=m.system,M=F.memory||{};
  const cell=(l,v,s,c)=>`<div class="${c||''}"><dt>${l}</dt><dd>${v}</dd>${s?`<small>${s}</small>`:''}</div>`,ms=v=>nf(v,1)+' م.ث',box=(t,h)=>`<section><h4>${t}</h4>${h}</section>`;
  const pm=F.per_minute||[],mx=Math.max(1,...pm.map(x=>x.req));
  const rt=(rows,err)=>rows&&rows.length?`<ul class=mg-routes>${rows.map(r=>`<li><code dir=ltr>${esc(r.route)}</code><b>${err?nf(r.errors)+' خطأ':ms(r.avg_ms)}</b></li>`).join('')}</ul>`:'<small>لا بيانات كافية بعد.</small>';
  return box('أداء الموقع منذ آخر تشغيل',`<dl class=mg-facts>${cell('طلبات الخادم',nf(F.requests),'أخطاء من المتصفح: '+nf(F.errors_4xx))}${cell('أبطأ 5% من الردود',ms(F.p95_ms),'',F.p95_ms>1500?'warn':'')}${cell('نسبة أخطاء الخادم',nf(F.error_rate,1)+'%','',F.error_rate>=5?'crit':F.error_rate>0?'warn':'')}${cell('ذاكرة الخادم',nf(M.sys_pct)+'%',`الموقع ${nf((M.rss||0)/1048576)} م.ب من ${nf((M.sys_total||0)/1073741824,1)} ق.ب`,M.sys_pct>=90?'warn':'')}${cell('تأخر المعالجة',ms(F.loop_lag_p99_ms),'',F.loop_lag_p99_ms>200?'warn':'')}${cell('حجم قاعدة البيانات',nf(S.db_size_bytes/1048576,1)+' م.ب')}</dl>`)
  +box('طلبات الخادم في آخر 30 دقيقة',`<div class=mg-min role=img aria-label="طلبات الخادم في آخر 30 دقيقة">${pm.map(x=>`<i style="height:${Math.round(x.req/mx*100)}%" title="${nf(x.req)}"${x.err?' class=x':''}></i>`).join('')}</div><small>كل عمود دقيقة، والعمود الأحمر دقيقة فيها خطأ.</small>`)
  +box('النشاط خلال 24 ساعة',`<dl class=mg-facts>${cell('جلسات نشطة الآن',nf(AC.sessions_now))}${cell('مستخدمون جدد',nf(AC.new_users_24h))}${cell('طلبات جديدة',nf(AC.agreements_24h))}${cell('رسائل',nf(AC.messages_24h))}${cell('زيارات المتاجر',nf(AC.store_visits_24h),`${nf(AC.store_visitors_24h)} زائر · ${nf(AC.store_visits_week)} هذا الأسبوع`)}${cell('دخول محظور مؤقتًا',nf(AC.login_blocked),'',AC.login_blocked?'warn':'')}</dl>`)
  +box('الإشعارات',`<dl class=mg-facts>${cell('أُرسلت خلال 24 ساعة',nf(N.sent_24h))}${cell('غير مقروءة',nf(N.unread_total))}${cell('إعلانات عامة خلال 7 أيام',nf(N.broadcasts_week))}</dl>`)
  +box('الخدمات',`<dl class=mg-facts>${cell('قاعدة البيانات',S.database==='ok'?'تعمل':'خطأ','',S.database==='ok'?'':'crit')}${cell('البريد الإلكتروني',S.mail?'مفعّل':'غير مفعّل')}${cell('إشعارات الجوال',S.push?'مفعّلة':'غير مفعّلة')}${cell('المستخدمون النشطون',nf(P.active_users))}${cell('المساعدون النشطون',nf(P.active_helpers))}</dl>`)
  +box('أبطأ المسارات',rt(F.slow_routes))+box('مسارات فيها أخطاء',rt(F.error_routes,1))};
// تنزيل النسخة الاحتياطية: من قسم «النظام»
const downloadBackup=async b=>{b.disabled=true;try{const r=await fetch('/api/admin/backup',{credentials:'same-origin'});if(!r.ok)throw new Error('تعذّر التنزيل');const u=URL.createObjectURL(await r.blob()),a=document.createElement('a');a.href=u;a.download='almusaed-backup.db';a.click();setTimeout(()=>URL.revokeObjectURL(u),4000)}catch(x){toast(x.message,1)}finally{b.disabled=false}};
let homeMetric='requests',homeGeo='cities',homeTable=false;
const stamp=()=>{const el=$('#hAt');if(el)el.innerHTML=`آخر تحديث <span dir=ltr>${new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})}</span>`};
// يحدّث ما يتغير كل 30 ثانية دون أن يقطع من يقرأ أو يتنقل داخله
const paintLive=()=>{for(const [id,f] of [['#hNeed',needHtml],['#hEv',eventsHtml],['#hOk',healthHtml],['#hTech .mg-tech',techHtml]]){const el=$(id);if(el&&!el.contains(document.activeElement))el.innerHTML=f(mon)}stamp()};
const drawHome=async()=>{
  const [d,m,o]=await Promise.all([api('/admin/dashboard?days='+homeDays),loadMon().catch(()=>null),api('/admin/orders/summary')]);
  const t=d.totals,now={requests:t.new_requests_period,profit:t.commissions_period,users:t.new_users_period,visitors:d.visitors.total},per=PERIODS.find(p=>p[0]===homeDays)[1],cap=homeDays===1?per:'آخر '+per;
  const change=k=>{const p=d.prev[k],x=Math.round((now[k]-p)*100)/100;if(homeDays===1)return `<small>أمس <b>${nf(p,2)}</b></small>`;return x?`<small class="${x>0?'up':'dn'}">${svgI(x>0?'aup':'adown',14)}<b dir=ltr>${x>0?'+':'−'}${nf(Math.abs(x),2)}</b> <span>عن الفترة السابقة</span></small>`:'<small>مثل الفترة السابقة</small>'};
  const tile=([k,l,ic,to,u])=>{const x=`<span class=h><i>${svgI(ic,18)}</i>${l}</span><strong>${nf(now[k],2)}${u?` <small>${u}</small>`:''}</strong>${change(k)}${spark(d.series[k])}`;return to?`<a class=mg-kpi href="#/manage/${to}">${x}</a>`:`<div class=mg-kpi>${x}</div>`};
  const st=[['open','بانتظار القبول'],['active','جارية'],['completed','مكتملة'],['cancelled','ملغاة'],['disputed','نزاعات']].map(([k,name])=>({name,n:o[k],go:['#/manage/orders',k]}));
  const crit=(m?.alerts_list||[]).filter(x=>x.tech&&x.level==='critical');
  body().innerHTML=`<div class=mg-home>
  ${crit.length?`<div class=mg-crit role=alert>${svgI('alert',20)}<div><b>يوجد خلل في الموقع يحتاج تدخلًا عاجلًا</b><span>${crit.map(x=>esc(x.text)).join('، ')}</span></div></div>`:''}
  <div class=mg-bar>${seg(PERIODS,homeDays,'hd','الفترة الزمنية')}<small id=hAt></small></div>
  <div class=mg-kpis>${METRICS.filter(x=>x[0]in now).map(tile).join('')}</div>
  <section class="card mg-a-need"><header><h3>يحتاج انتباهك</h3></header><div id=hNeed>${needHtml(m)}</div></section>
  <section class="card mg-a-chart"><header><h3>الحركة اليومية <small>${homeDays===1?'آخر 7 أيام':cap}</small></h3><button class="btn alt sm" type=button id=hTbl aria-pressed=${homeTable}>${homeTable?'عرض كرسم':'عرض كجدول'}</button></header><div class=mg-pick>${METRICS.map(x=>`<button type=button data-hm="${x[0]}" aria-pressed=${x[0]===homeMetric}>${x[5]}</button>`).join('')}</div><div id=hPlot></div></section>
  <section class="card mg-a-st"><header><h3>الطلبات حسب الحالة <small>كل الطلبات حتى الآن</small></h3></header>${o.all?bars(st,'الطلبات حسب الحالة'):'<div class=mg-none>لا توجد طلبات بعد.</div>'}</section>
  <section class="card mg-a-geo"><header><h3>الزوار <small>${cap}</small></h3>${seg([['cities','المدن'],['countries','الدول']],homeGeo,'geo','عرض الزوار حسب')}</header><div id=hGeo></div></section>
  <section class="card mg-a-ev"><header><h3>آخر الأحداث</h3><a class=lnk href="#/manage/audit">سجل العمليات</a></header><div id=hEv>${eventsHtml(m)}</div></section>
  <section class="card mg-a-sum"><header><h3>إجمالي المنصة <small>حتى الآن</small></h3></header><dl class=mg-facts><div><dt>المستخدمون</dt><dd>${nf(t.users)}</dd></div><div><dt>المساعدون</dt><dd>${nf(t.helpers)}</dd></div><div><dt>كل الطلبات</dt><dd>${nf(t.requests)}</dd></div><div><dt>طلبات مكتملة</dt><dd>${nf(t.completed_requests)}</dd></div><div><dt>عمولات محصّلة</dt><dd>${nf(t.commissions_total,2)} ر.س</dd></div><div><dt>عمولات لم تُسدد</dt><dd>${nf(t.commissions_due,2)} ر.س</dd><small>عددها ${nf(t.commissions_due_count)}</small></div></dl></section>
  <section class="card mg-a-ok"><header><h3>صحة الموقع</h3></header><div id=hOk>${healthHtml(m)}</div><details class=mg-more id=hTech><summary>التفاصيل التقنية${svgI('down',16)}</summary><div class=mg-tech>${techHtml(m)}</div></details></section></div>`;
  const plot=()=>{const x=METRICS.find(a=>a[0]===homeMetric);if(homeTable){$('#hPlot').innerHTML=dayTable(d);return}lineChart($('#hPlot'),{labels:d.labels,vals:d.series[homeMetric],name:x[1],hint:(homeDays===1?'آخر 7 أيام':cap)+'. استخدم السهمين لقراءة كل يوم',unit:x[4]})};plot();
  const geo=()=>{const l=(d.visitors[homeGeo]||[]).slice(0,7).map(r=>({name:r.name,n:r.n}));$('#hGeo').innerHTML=l.length?bars(l,homeGeo==='cities'?'الزوار حسب المدينة':'الزوار حسب الدولة')+(homeGeo==='cities'?'<small class=mg-foot>المدينة تقريبية حسب شبكة الزائر.</small>':''):'<div class=mg-none>لا توجد زيارات مسجّلة في هذه الفترة.</div>'};geo();
  stamp();
  const press=(sel,k,v)=>body().querySelectorAll(sel).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset[k]===String(v))));
  body().querySelectorAll('[data-hm]').forEach(b=>b.onclick=()=>{homeMetric=b.dataset.hm;press('[data-hm]','hm',homeMetric);plot()});
  body().querySelectorAll('[data-geo]').forEach(b=>b.onclick=()=>{homeGeo=b.dataset.geo;press('[data-geo]','geo',homeGeo);geo()});
  $('#hTbl').onclick=e=>{homeTable=!homeTable;e.currentTarget.setAttribute('aria-pressed',String(homeTable));e.currentTarget.textContent=homeTable?'عرض كرسم':'عرض كجدول';plot()};
  // تغيير الفترة: تبقى الصفحة مكانها باهتة لحظة التحميل بدل أن تختفي
  body().querySelectorAll('[data-hd]').forEach(b=>b.onclick=async()=>{const v=+b.dataset.hd;if(v===homeDays)return;homeDays=v;press('[data-hd]','hd',v);const h=body().firstChild;h.setAttribute('aria-busy','true');try{await drawHome();body().querySelector(`[data-hd="${v}"]`)?.focus({preventScroll:true})}catch(x){h.removeAttribute('aria-busy');toast(x.message,1)}});
};
const ORD_ST={pending:'بانتظار القبول',agreed:'جارٍ التنفيذ',completion_requested:'بانتظار تأكيد الإنجاز',completed:'مكتمل',cancelled:'ملغي',disputed:'متنازع عليه',closed_disputed:'مغلق بعد المراجعة'};
const ORD_GROUPS=[['all','الكل'],['open','مفتوحة'],['active','نشطة'],['stuck','متعثرة'],['completed','مكتملة'],['cancelled','ملغاة'],['disputed','نزاعات']];
let ordGroup='all',ordQ='',ordPage=0;
// لون الحالة يصاحب اسمها دائمًا
const ORD_TONE={pending:'pill-info',agreed:'pill',completion_requested:'pill-info',completed:'pill',cancelled:'pill-mute',disputed:'pill-crit',closed_disputed:'pill-mute'};
const ordPill=s=>`<span class=${ORD_TONE[s]||'pill'}>${ORD_ST[s]||esc(s)}</span>`;
const drawOrders=async()=>{
  const [sm,rows]=await Promise.all([api('/admin/orders/summary'),api(`/admin/orders?group=${ordGroup}&q=${encodeURIComponent(ordQ)}&page=${ordPage}`)]);
  body().innerHTML=`<div class=ord-bar><div class=ord-chips>${ORD_GROUPS.map(([k,l])=>`<button class="chip-btn ${ordGroup===k?'on':''}${k==='stuck'&&sm.stuck?' hot':''}" data-og="${k}" type=button aria-pressed=${ordGroup===k}>${l} <b>${nf(sm[k])}</b></button>`).join('')}</div>
  <div class=ord-tools><input id=ordQ type=search placeholder="ابحث برقم الطلب أو الاسم أو الوصف" value="${esc(ordQ)}" aria-label="بحث الطلبات">${isAdmin?'<button class="btn alt sm" id=ordExp type=button>تصدير CSV</button>':''}</div></div>
  ${recTable(['الطلب','طالب المساعدة','المساعد','المبلغ','العمولة','الحالة','آخر تحديث',''],rows.map(r=>`<tr class="${r.stuck?'stuck':''}"><td><b dir=ltr>#${r.id}</b> <span class=mg-desc>${esc(r.description)}</span></td><td>${esc(r.a_name)}</td><td>${esc(r.b_name)}</td><td><span class=mg-nw>${nf(r.amount,2)} ر.س</span></td><td><span class=mg-nw>${r.commission==null?'—':nf(r.commission,2)+' ر.س'}</span></td><td>${ordPill(r.status)}${r.stuck?` <span class=pill-warn>متعثر · ${r.days_idle} يومًا</span>`:''}</td><td><small dir=ltr class=mg-nw>${ksaTxt(r.updated_at)}</small></td><td>${r.stuck||isAdmin?`<div class=mg-btns>${r.stuck?`<button class="btn alt sm" data-nudge="${r.id}" type=button>تذكير الطرفين</button>`:''}${isAdmin?`<button class="btn alt sm del" data-odel="${r.id}" type=button>حذف</button>`:''}</div>`:''}</td></tr>`),'لا توجد طلبات تطابق هذا التصنيف.')}
  ${ordPage||rows.length===50?`<div class=pager><button class="btn alt sm" data-op="-1" ${ordPage?'':'disabled'} type=button>السابق</button><small>الصفحة ${ordPage+1}</small><button class="btn alt sm" data-op="1" ${rows.length===50?'':'disabled'} type=button>التالي</button></div>`:''}`;
  body().querySelectorAll('button[data-og]').forEach(b=>b.onclick=()=>{ordGroup=b.dataset.og;ordPage=0;drawOrders()});
  $('#ordQ').onchange=e=>{ordQ=e.target.value.trim();ordPage=0;drawOrders()};
  const ex=$('#ordExp');if(ex)ex.onclick=()=>window.open('/api/admin/export?type=orders','_blank');
  body().querySelectorAll('[data-op]').forEach(b=>b.onclick=()=>{ordPage=Math.max(0,ordPage+Number(b.dataset.op));drawOrders()});
  body().querySelectorAll('[data-nudge]').forEach(b=>b.onclick=async()=>{const why=await askBox({title:'تذكير الطرفين',text:'يصل التذكير لطالب المساعدة والمساعد، دون تغيير الطلب أو المال.',field:true,label:'نص التذكير',ok:'إرسال التذكير'});if(!why)return;try{await api(`/admin/orders/${b.dataset.nudge}/nudge`,'POST',{reason:why});toast('أُرسل التذكير للطرفين')}catch(x){toast(x.message,1)}});
  body().querySelectorAll('[data-odel]').forEach(b=>b.onclick=async()=>{const n=b.dataset.odel;if(!await askBox({title:'حذف الطلب رقم '+n,text:'سيُحذف الطلب نهائيًا من حسابات الطرفين مع تقييماته وملاحظاته وعمولته (وتُزال عمولته من فاتورة المنصة إن وُجدت)، ولا يمكن التراجع.',danger:true,ok:'حذف نهائي'}))return;try{await api('/admin/orders/'+n,'DELETE');toast('حُذف الطلب');drawOrders()}catch(x){toast(x.message,1)}});
};
const drawAds=async()=>{
  const list=await api('/admin/broadcasts');const AUD={all:'الجميع',helpers:'المساعدون فقط',clients:'طالبو المساعدة فقط'};
  body().innerHTML=`<form id=bc class="form one"><label>الجمهور<select name=audience><option value=all>جميع المستخدمين النشطين</option><option value=helpers>المساعدون فقط</option><option value=clients>طالبو المساعدة فقط</option></select></label><label>نص الإعلان<textarea name=text rows=3 required minlength=5 maxlength=500></textarea></label><label>رابط التوجيه (اختياري)<input name=link value="#/" dir=ltr></label><button class=btn>إرسال الإعلان</button></form>
  <h3 class=mg-h>سجل الإعلانات السابقة</h3>${list.length?list.map(x=>`<div class=mg-row style="display:block"><div class=row style="justify-content:space-between"><b>${AUD[x.audience]||esc(x.audience)}</b><small>${x.sent} مستلم · ${esc(String(x.at||'').slice(0,16).replace('T',' '))}</small></div><div>${esc(x.text)}</div><small>بواسطة ${esc(x.admin||'النظام')}</small></div>`).join(''):'<div class="card empty">لم تُرسل إعلانات بعد.</div>'}`;
  $('#bc').onsubmit=sub(async b=>{if(!(await askBox({title:'إرسال الإعلان',text:'سيصل هذا الإعلان للجمهور المختار. متابعة؟',ok:'إرسال'})))return;const r=await api('/admin/broadcast','POST',b);toast(`أُرسل الإعلان إلى ${r.sent} مستخدم`);drawAds()});
};
const drawDiscounts=async()=>{const list=await api('/admin/discounts');body().innerHTML=`<form id=dcF class=form><label>الكود (إنجليزي وأرقام، 4 إلى 20 حرفًا)<input name=code required maxlength=20 dir=ltr></label><label>نسبة الخصم %<input name=percent type=number min=1 max=100 step=1 required></label><label>عدد مرات الاستخدام<input name=max_uses type=number min=1 max=100000 step=1 required></label><button class=btn>إنشاء الكود</button></form>${list.length?`<h3 class=mg-h>الأكواد الحالية</h3><div class=tbl-wrap><table class=tbl><thead><tr><th>الكود</th><th>الخصم</th><th>مستخدم</th><th>الحد</th><th>الحالة</th><th></th></tr></thead><tbody>${list.map(x=>`<tr><td><b dir=ltr>${esc(x.code)}</b></td><td>${x.percent}%</td><td>${x.used}</td><td>${x.max_uses}</td><td>${x.active?'<span class=pill>فعّال</span>':'<span class=pill-warn>موقوف</span>'}</td><td><button class="btn alt sm" type=button data-tg="${x.id}">${x.active?'إيقاف':'تفعيل'}</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="card empty">لا توجد أكواد بعد</div>'}`;$('#dcF').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);try{await api('/admin/discounts','POST',{code:f.get('code'),percent:Number(f.get('percent')),max_uses:Number(f.get('max_uses'))});toast('تم إنشاء الكود');await drawDiscounts()}catch(x){toast(x.message,1)}};body().querySelectorAll('[data-tg]').forEach(b=>b.onclick=async()=>{try{await api('/admin/discounts/'+b.dataset.tg+'/toggle','POST');await drawDiscounts()}catch(x){toast(x.message,1)}})};
// أسماء العمليات والرموز المحفوظة في السجل كما يقرؤها المدير
const AUDIT_LABEL={settings:'تحديث إعدادات المنصة',expense:'تسجيل مصروف',lift:'رفع القيود عن مستخدم',post_hide:'إخفاء منشور',comment_delete:'حذف تعليق',order_nudge:'تذكير طرفي طلب',order_delete:'حذف طلب',broadcast:'إرسال إعلان',region_add:'إضافة منطقة ومشرفها',region_edit:'تعديل منطقة',region_supervisor:'تغيير مشرف منطقة',region_active:'تفعيل منطقة أو إيقافها',region_payout:'صرف نسبة مشرف',region_delete:'حذف منطقة',
settle_dues:'تسجيل سداد عمولات',agreement_commission_refunded:'تسجيل استرداد عمولة',discount_create:'إنشاء كود خصم',discount_toggle:'تفعيل كود خصم أو إيقافه',points_adjust:'تعديل نقاط مستخدم',rule:'تغيير قيمة مكافأة',shop_target:'تحديد هدف محل',user_active:'تفعيل حساب أو إيقافه',user_sections:'تعديل تخصص مستخدم',account_type:'تغيير نوع حساب',account_delete:'حذف حساب',helper_type_decide:'قرار تغيير نوع الحساب',cr_verify:'قرار سجل تجاري',role:'تغيير صلاحية حساب',staff_perms:'تعديل صلاحيات موظف',owner_admin:'تفعيل حساب المالك مديرًا',password_reset:'إعادة تعيين كلمة مرور',password_reset_self:'المستخدم أعاد تعيين كلمة مروره',
report:'قرار في شكوى',chat_view:'فتح محادثة مبلغ عنها',dispute_decide:'قرار أولي في نزاع',dispute_final:'قرار نهائي في نزاع',rating_hidden:'إخفاء تقييم',rating_shown:'إظهار تقييم',contact_reply:'الرد على رسالة تواصل',contact_message_deleted:'حذف رسالة تواصل',section_keywords:'إضافة كلمات لقسم',keyword_removed:'حذف كلمة من قسم',skill_keywords:'كلمات تخصص',skill_approve:'قبول تخصص مقترح',skill_reject:'رفض تخصص مقترح',city_open:'فتح مدينة',city_close:'إغلاق مدينة',
backup:'تنزيل نسخة احتياطية',restore_preview:'فحص نسخة احتياطية',restore_apply:'استعادة نسخة احتياطية',ai_stop:'إيقاف الذكاء الاصطناعي',ai_resume:'استئناف الذكاء الاصطناعي',ai_approve:'اعتماد اقتراح للذكاء',ai_undo:'التراجع عن اقتراح للذكاء',ai_mode:'تغيير وضع الذكاء',ai_job:'تعديل مهمة آلية',ctrl_goal:'أهداف المتابعة',ctrl_issue:'مشكلات المتابعة',ctrl_registry:'سجلات المتابعة',ctrl_thresholds:'حدود المتابعة',
tiktok_connect:'ربط تيك توك',tiktok_disconnect:'فصل تيك توك',tiktok_post:'نشر مقطع في تيك توك',tiktok_draft:'إرسال مقطع إلى مسودات تيك توك',tiktok_queue_add:'جدولة مقطع تيك توك',tiktok_queue_edit:'تعديل مقطع تيك توك مجدول',tiktok_queue_cancel:'إلغاء مقطع تيك توك مجدول',tiktok_queue_post:'نشر مقطع تيك توك مجدول',tiktok_queue_respread:'إعادة توزيع مواعيد تيك توك',tiktok_queue_settings:'إعدادات جدولة تيك توك',
youtube_connect:'ربط يوتيوب',youtube_disconnect:'فصل يوتيوب',youtube_queue_add:'جدولة مقطع يوتيوب',youtube_queue_edit:'تعديل مقطع يوتيوب مجدول',youtube_queue_cancel:'إلغاء مقطع يوتيوب مجدول',youtube_queue_post:'نشر مقطع يوتيوب مجدول',youtube_queue_respread:'إعادة توزيع مواعيد يوتيوب',youtube_queue_settings:'إعدادات جدولة يوتيوب'};
const ksaTxt=at=>{const t=Date.parse(String(at||'').replace(' ','T')+(String(at||'').includes('Z')?'':'Z'));return t?new Date(t+3*3600e3).toISOString().slice(0,16).replace('T',' '):'—'};
const drawAudit=async()=>{const list=await api('/admin/audit');body().innerHTML=recTable(['العملية','التفاصيل','المدير','الوقت'],list.map(a=>`<tr><td><b>${esc(AUDIT_LABEL[a.action]||a.action)}</b></td><td><small dir=auto data-noen>${esc(a.detail||'')}</small></td><td>${esc(a.admin||'النظام')}</td><td><small dir=ltr>${ksaTxt(a.at)}</small></td></tr>`),'لا توجد عمليات مسجلة.')};

const drawAdmins=async()=>{
  const l=await api('/admin/admins');
  body().innerHTML=`<p class=mg-lead>المدير له كل الصلاحيات. لتعديل صلاحيات الموظفين استخدم قسم الموظفين، ومشرفو المناطق لهم قسم مستقل ولا يدخلون لوحة الإدارة.</p>
  <div class=tbl-wrap><table class=tbl><thead><tr><th>الاسم</th><th>البريد</th><th>الحالة</th><th>منذ</th></tr></thead><tbody>${l.map(a=>`<tr><td><a href="#/manage/user/${a.id}"><b>${esc(a.name)}</b></a></td><td><small dir=ltr>${esc(a.email)}</small></td><td>${a.active?'<span class=pill>مفعل</span>':'<span class=pill-warn>موقوف</span>'}</td><td><small>${esc(String(a.created_at||'').slice(0,10))}</small></td></tr>`).join('')}</tbody></table></div>`;
};

// نافذة منبثقة مخصصة بدل prompt/confirm: ترجع القيمة أو null عند الإلغاء
const askBox=({title,text='',field=false,label='السبب',min=3,danger=false,ok='تأكيد'})=>new Promise(res=>{
  const o=document.createElement('div');o.className='ov';o.setAttribute('role','dialog');o.setAttribute('aria-modal','true');
  o.innerHTML=`<div class=mo style="max-width:440px;text-align:start"><h3>${esc(title)}</h3>${text?`<p>${esc(text)}</p>`:''}${field?`<label style="display:block">${esc(label)}<textarea id=abx rows=3 style="width:100%;margin-top:6px" maxlength=300></textarea></label><small id=abe class=mg-err role=alert></small>`:''}<div class=row style="justify-content:flex-end;gap:8px;margin-top:14px"><button class="btn alt" id=abc type=button>إلغاء</button><button class="btn${danger?' danger':''}" id=aba type=button>${esc(ok)}</button></div></div>`;
  document.body.appendChild(o);const close=v=>{o.remove();res(v)};
  o.querySelector('#abc').onclick=()=>close(null);
  o.querySelector('#aba').onclick=()=>{if(field){const v=o.querySelector('#abx').value.trim();if(v.length<min){o.querySelector('#abe').textContent=`الحد الأدنى ${min} أحرف`;return}close(v)}else close(true)};
  o.onkeydown=e=>{if(e.key==='Escape')close(null)};
  (field?o.querySelector('#abx'):o.querySelector('#aba')).focus();
});
const skel=(rows=4)=>`<div class=skel-wrap aria-busy=true aria-label="جاري التحميل">${Array.from({length:rows}).map(()=>'<div class=skel></div>').join('')}</div>`;
const drawCatsWithTest=async()=>{await drawCats();body().insertAdjacentHTML('afterbegin',await drawMatchTest());const f=$('#mtF');f.onsubmit=async e=>{e.preventDefault();const text=f.elements.text.value.trim();const out=$('#mtR');out.innerHTML=skel(1);try{const r=await api('/admin/match-test','POST',{text});out.innerHTML=r.matched?`<div class=mg-row style="display:block"><small>الأقسام المطابقة (الأعلى أولًا):</small><div style="margin-top:6px">${r.hits.map(h=>`<span class=mg-chip>${esc(h.name)} · ${h.score}</span>`).join('')}</div></div>`:`<div class="card empty">لا يطابق هذه العبارة أي قسم، وستُسجَّل كبحث لم يجد قسمًا.</div>`}catch(x){out.innerHTML=`<small>${esc(x.message)}</small>`}}};
const drawMatchTest=async()=>{
  const box=`<section class=card><h3>اختبار محرك المطابقة</h3><small>اكتب عبارة كما يكتبها طالب المساعدة، لترى الأقسام التي تطابقها. لا يُحفظ شيء.</small><form id=mtF class=mg-line><input name=text required minlength=2 maxlength=200 placeholder="مثال: تسريب مياه في الحمام" aria-label="عبارة البحث"><button class=btn>اختبار</button></form><div id=mtR></div></section>`;
  return box;
};

// المحلات والإحالات: قائمة المحلات، ثم عملاء محل واحد عند الضغط على «العملاء»
let curShop=null;
const drawShops=async()=>{
  const rows=await api('/admin/shops');
  const shopsWithClients=rows.filter(r=>r.clients>0).length;
  body().innerHTML=`<p class=mg-lead>كل عميل يسجّل عبر بطاقة QR محل يُنسب إلى ذلك المحل. المحلات التي أحالت عملاء: ${shopsWithClients} من ${rows.length}.</p>
  ${recTable(['المحل','المدينة','المسوحات','العملاء المحالون','نسبة التسجيل','لديهم طلبات','طلبات المحل','المنجزة','الملغاة','إحالات مكتملة','آخر تسجيل','الحالة','الهدف السنوي',''],rows.map(r=>`<tr><td><a href="#/manage/user/${r.id}"><b>${esc(r.name)}</b></a></td><td>${esc(r.city||'—')}</td><td>${r.scans}</td><td><b>${r.clients}</b></td><td>${r.scans?Math.round(r.clients*100/r.scans)+'%':'—'}</td><td>${r.active_clients}</td><td>${r.shop_total}</td><td>${r.shop_completed}</td><td>${r.shop_cancelled}</td><td>${r.completed}</td><td>${r.last_at?esc(String(r.last_at).slice(0,10)):'—'}</td><td>${r.active?'<span class=pill>مفعل</span>':'<span class=pill-warn>موقوف</span>'}</td><td>${r.target_yearly?Number(r.target_yearly).toLocaleString('en-GB')+' ر.س':'<small>غير محدد</small>'} <button class="btn alt sm" type=button data-target="${Number(r.id)}" data-cur="${Number(r.target_yearly||0)}">تحديد</button></td><td><button class="btn alt sm" type=button data-shop="${Number(r.id)}" ${r.clients?'':'disabled'}>العملاء</button></td></tr>`),'لا توجد محلات بعد.')}`;
  body().querySelectorAll('[data-shop]').forEach(b=>b.onclick=()=>{curShop=Number(b.dataset.shop);drawShopClients(curShop)});
  body().querySelectorAll('[data-target]').forEach(b=>b.onclick=async()=>{const v=prompt('الهدف السنوي لهذا المتجر بالريال (يُشتق منه الشهري واليومي). اكتب 0 لإلغاء الهدف:',b.dataset.cur||'');if(v===null)return;const y=Number(String(v).replace(/[,\s]/g,''));if(!Number.isFinite(y)||y<0){alert('أدخل رقمًا صحيحًا');return}try{await api('/admin/shops/'+Number(b.dataset.target)+'/target','POST',{yearly:y});drawShops()}catch(x){alert(x.message)}});
};
const drawShopClients=async id=>{
  const d=await api('/admin/shops/'+Number(id)+'/clients');
  body().innerHTML=`<button class="btn alt sm mg-bk" type=button id=shBack>${svgI('go',16)}كل المحلات</button><h3 class=mg-h>عملاء ${esc(d.shop.name)}</h3><small>${d.clients.length} عميل سجّل عبر بطاقة هذا المحل</small>
  ${recTable(['العميل','المدينة','نوع الحساب','تاريخ التسجيل عبر المحل','الطلبات'],d.clients.map(c=>`<tr><td><a href="#/manage/user/${Number(c.id)}"><b>${esc(c.name)}</b></a></td><td>${esc(c.city||'—')}</td><td>${c.account_type==='helper'?'مساعد':'عميل'}</td><td>${c.referred_at?esc(String(c.referred_at).slice(0,10)):'—'}</td><td>${c.orders}</td></tr>`),'لم يسجّل أي عميل عبر هذا المحل بعد.')}`;
  $('#shBack').onclick=()=>{curShop=null;drawShops()};
};
// ===== مشرفو المناطق (للمدير فقط). المشرف نفسه لا يدخل لوحة الإدارة، وصفحته الخاصة هي #/supervisor =====
let curRegion=null;
const SUP_PAGE={open:['صفحته مفتوحة','ok'],waiting:['لم يسجّل في الموقع بعد','wait'],unverified:['لم يفعّل بريده بعد','wait'],none:['أضف بريده لتفتح صفحته','todo']};
const drawRegions=async()=>{
  await loadRegions();const R=Regions,m=R.money,d=await api('/admin/regions'),t=d.totals;
  const cardData=r=>({base:d.base,code:r.code,region:r.name,city:r.city,supervisor:r.supervisor?.name||'',phone:r.supervisor?.phone||''});
  // رسالة واتساب جاهزة يرسلها المالك بنفسه. بلا بريد المشرف حتى لا يظهر في الرابط
  const invite=r=>{const s=r.supervisor;if(!s)return '';const l=['السلام عليكم',`أنت مشرف منطقة ${r.name} (${r.city}) في مُصلح.`,`رابط تسجيل المحلات: ${R.linkOf(cardData(r))}`,`رمز المنطقة: ${r.code}`];if(s.email)l.push('',`صفحتك لمتابعة منطقتك: ${d.base||location.origin}/#/supervisor`,'ادخل بالبريد الذي سجّلته الإدارة لك. إذا لم يكن لديك حساب فأنشئ حسابًا بنفس البريد ثم فعّله.');return `https://wa.me/${R.waPhone(s.phone)}?text=${encodeURIComponent(l.join('\n'))}`};
  const regionCard=r=>{const s=r.supervisor,pg=s&&SUP_PAGE[s.page];return `<article class=rg-card><div class=rg-hh><div><h3 data-noen>${esc(r.name)}</h3><span>${esc(r.city)} · الرمز <b dir=ltr>${esc(r.code)}</b></span></div>${R.activeTag(r.active)}</div>
  <div class=rg-goal><div><span>محلات موثّقة هذا الشهر</span><b>${r.month_verified}${r.target?` <i data-en="of ${r.target}">من ${r.target}</i>`:''}</b></div>${r.target?R.bar(r.month_verified,r.target,'هدف هذا الشهر'):''}<small data-en="Registered this month: ${r.month_total}${r.target?'':'. No monthly target'}">سجّل هذا الشهر ${r.month_total}${r.target?'':'. لا يوجد هدف شهري'}</small></div>
  <dl class=rg-nums><div><dt>مسحوا البطاقة</dt><dd>${r.scans}</dd></div><div><dt>سجّلوا</dt><dd>${r.total}</dd></div><div><dt>موثّقة</dt><dd>${r.verified}</dd></div></dl>
  <div class=rg-sup>${s?`<div><span>المشرف: <b data-noen>${esc(s.name)}</b></span><span class="rg-tag ${pg[1]}">${pg[0]}</span></div><div><a class=lnk href="tel:${esc(s.phone)}" dir=ltr>${esc(s.phone)}</a><small data-en="Share ${m(s.pct)}% · since ${R.day(s.since)} · shops: ${s.shops}">نسبته ${m(s.pct)}% · منذ ${R.day(s.since)} · محلاته: ${s.shops}</small></div><dl class=rg-nums><div class=hot><dt>مستحق له</dt><dd>${m(s.payable)} <i>ريال</i></dd></div><div><dt>قيد التحصيل</dt><dd>${m(s.pending)} <i>ريال</i></dd></div><div><dt>استلم</dt><dd>${m(s.paid)} <i>ريال</i></dd></div></dl>`:`<div><span>لا يوجد مشرف حاليًا</span><button class="btn sm" type=button data-sup="${r.id}">تعيين مشرف</button></div>`}</div>
  ${r.former.map(f=>`<div class=rg-old><span>المشرف السابق <b data-noen>${esc(f.name)}</b>: مستحق له ${m(f.payable)} ريال${f.pending?`، وقيد التحصيل ${m(f.pending)}`:''}</span>${f.payable?`<button class="btn alt sm" type=button data-pay="${f.id}">تسجيل صرف</button>`:''}</div>`).join('')}
  <div class=rg-acts><button class=btn type=button data-card="${r.id}">البطاقة</button><button class="btn alt" type=button data-list="${r.id}">المحلات</button>${s&&s.payable?`<button class="btn alt" type=button data-pay="${s.id}">تسجيل صرف</button>`:''}<button class="btn alt" type=button data-edit="${r.id}">تعديل</button></div></article>`};
  body().innerHTML=`<div class=rg-top><p>لكل منطقة مشرف ورمز خاص. المحل الذي يسجّل بالرمز يُحسب للمنطقة ومشرفها، والمشرف يتابع منطقته من صفحته الخاصة ولا يدخل لوحة الإدارة.</p><button class="btn rg-add" type=button id=rgNew><span aria-hidden=true>+</span> إضافة منطقة ومشرف</button></div>
  ${d.regions.length?`<div class=kpis><div class=kpi><span>المناطق النشطة</span><b class=big>${t.active}</b></div><div class=kpi><span>محلات سجّلت بالرمز</span><b class=big>${t.shops}</b><small data-en="${t.verified} of them verified">منها ${t.verified} موثّقة</small></div><div class=kpi><span>مستحق للمشرفين</span><b class=big>${m(t.payable)}</b><small>ريال، سدّدت محلاتهم عمولته</small></div><div class=kpi><span>قيد التحصيل للمشرفين</span><b class=big>${m(t.pending)}</b><small>ريال، يُستحق بعد سداد المحلات</small></div></div><div class=rg-grid>${d.regions.map(regionCard).join('')}</div>`:'<div class="card empty">لا توجد مناطق بعد. أضف أول منطقة ومشرفها، ويجهّز لك النظام الرمز وبطاقة العمل.</div>'}`;
  const byId=id=>d.regions.find(r=>r.id===Number(id));
  // خانات المشرف: تُستخدم عند الإضافة والتعديل وتغيير المشرف
  const supFields=(s={})=>`<div class=rg-2><label>اسم المشرف<input name=sup_name required minlength=2 maxlength=60 autocomplete=off value="${esc(s.name||'')}"></label><label>جوال المشرف<input name=sup_phone type=tel inputmode=numeric required maxlength=10 pattern="05[0-9]{8}" title="10 أرقام تبدأ بـ 05" dir=ltr placeholder="05XXXXXXXX" autocomplete=off value="${esc(s.phone||'')}"></label></div>
  <label>بريد المشرف<input name=sup_email type=email maxlength=120 dir=ltr placeholder="name@example.com" autocomplete=off value="${esc(s.email||'')}"><small>يدخل به صفحته الخاصة بمنطقته فقط. تستطيع إضافته لاحقًا.</small></label>
  <label>نسبة المشرف من شغل اليد (%)<input name=pct inputmode=decimal maxlength=5 dir=ltr value="${s.pct??2}"><small data-ex></small></label>`;
  const regionFields=(r={})=>`<div class=rg-2><label>اسم المنطقة<input name=name required minlength=2 maxlength=60 autocomplete=off placeholder="مثال: حي الشاطئ" value="${esc(r.name||'')}"></label><label><span data-en=City>المدينة</span><select name=city required>${(me.cities?.all||[]).map(c=>`<option${c===(r.city||me.cities.open?.[0])?' selected':''}>${esc(c)}</option>`).join('')}</select></label></div>
  <label>الهدف الشهري (عدد المحلات الموثّقة)<input name=target inputmode=numeric maxlength=5 dir=ltr placeholder="مثال: 20" value="${r.target||''}"><small>اتركه فارغًا إذا لم تحدد هدفًا.</small></label>`;
  const wire=f=>{const p=f.sup_phone;if(p)p.oninput=()=>{p.value=R.digits(p.value,10)};if(f.target)f.target.oninput=()=>{f.target.value=R.digits(f.target.value,5)};const x=f.querySelector('[data-ex]');if(x){const show=()=>{const n=Number(R.latin(f.pct.value).replace('٫','.')||2);x.textContent=n>=0&&n<=10?R.en()?`Example: labour of 500 SAR, platform commission 50 SAR: ${m(5*n)} for the supervisor and ${m(50-5*n)} for you.`:`مثال: شغل يد بـ 500 ريال، عمولة المنصة 50 ريالًا: ${m(5*n)} للمشرف و${m(50-5*n)} لك.`:'النسبة من 0 إلى 10، وتُخصم من عمولة المنصة.'};f.pct.addEventListener('input',show);show()}};
  const formBox=(title,fields,ok,save,extra='')=>{const b=R.modal(title,`<form class=rg-form>${fields}${R.err}<div class=rg-acts><button class=btn type=submit>${ok}</button><button class="btn alt" type=button data-x>إلغاء</button></div></form>${extra}`,{form:true}),f=b.q('form');wire(f);R.send(f,async v=>{const r=await save(v);b.close();return r});return b};
  const done=async msg=>{toast(msg);await drawRegions()};
  const showCard=r=>R.card(cardData(r),invite(r));
  $('#rgNew').onclick=()=>formBox('إضافة منطقة ومشرف',`<h4 data-en=Region>المنطقة</h4>${regionFields()}<h4 data-en=Supervisor>المشرف</h4>${supFields()}`,'حفظ وتجهيز البطاقة',async v=>{const r=await api('/admin/regions','POST',v);await done('تمت إضافة المنطقة');body().querySelector(`[data-card="${r.id}"]`)?.click()});
  const changeSup=r=>{const s=r.supervisor,b=formBox(s?'تغيير المشرف':'تعيين مشرف',`<p class=rg-ex>${s?`تتوقف نسبة <b data-noen>${esc(s.name)}</b> من لحظة الحفظ، ويبقى له ما استحقه من قبل. الرمز نفسه يبقى صالحًا، لكن اسم المشرف وجواله مطبوعان على البطاقة، فاطبع بطاقة جديدة.`:'التسجيلات الجديدة بالرمز تُحسب للمشرف الجديد من لحظة الحفظ.'}</p>${supFields()}`,s?'تغيير المشرف':'تعيين المشرف',async v=>{await api(`/admin/regions/${r.id}/supervisor`,'POST',v);await done(s?'تم تغيير المشرف':'تم تعيين المشرف');body().querySelector(`[data-card="${r.id}"]`)?.click()},s?'<button class=rg-del type=button data-end>إنهاء عمله دون بديل</button>':'');
    const e=b.q('[data-end]');if(e)e.onclick=async()=>{if(!await askBox({title:'إنهاء عمل المشرف',text:`تتوقف نسبة ${s.name} من الآن ولا تُفتح له صفحة المنطقة، ويبقى له ما استحقه من قبل. المحلات التي تسجّل بالرمز تُحسب للمنطقة دون مشرف حتى تعيّن بديلًا.`,danger:true,ok:'إنهاء عمله'}))return;try{await api(`/admin/regions/${r.id}/supervisor`,'POST',{end:true});b.close();await done('انتهى عمل المشرف')}catch(x){toast(x.message,1)}}};
  const editRegion=r=>{const s=r.supervisor,b=formBox('تعديل المنطقة',`<h4 data-en=Region>المنطقة</h4>${regionFields(r)}${s?`<h4>المشرف الحالي</h4>${supFields(s)}<p class=rg-ex>النسبة الجديدة تُحسب على المهام القادمة فقط. إذا تغيّر الشخص نفسه فاستخدم «تغيير المشرف» حتى لا يختلط حسابهما.</p>`:''}`,'حفظ التعديل',async v=>{await api('/admin/regions/'+r.id,'POST',v);await done('تم حفظ التعديل')},
    `<div class=rg-acts><button class="btn alt" type=button data-chg>${s?'تغيير المشرف':'تعيين مشرف'}</button><button class="btn alt" type=button data-act2>${r.active?'إيقاف التسجيل بالرمز':'تفعيل التسجيل بالرمز'}</button></div>${r.total?'':'<button class=rg-del type=button data-del>حذف المنطقة</button>'}`);
    b.q('[data-chg]').onclick=()=>{b.close();changeSup(r)};
    b.q('[data-act2]').onclick=async()=>{if(r.active&&!await askBox({title:'إيقاف التسجيل بالرمز',text:'لن يستطيع أي محل جديد التسجيل بهذا الرمز حتى تفعّله من جديد. محلات المنطقة ونسبة المشرف منها لا تتأثر.',danger:true,ok:'إيقاف التسجيل'}))return;try{await api(`/admin/regions/${r.id}/active`,'POST',{active:!r.active});b.close();await done(r.active?'توقف التسجيل بالرمز':'تم تفعيل التسجيل بالرمز')}catch(x){toast(x.message,1)}};
    const x=b.q('[data-del]');if(x)x.onclick=async()=>{if(!await askBox({title:'حذف المنطقة',text:`حذف منطقة ${r.name} ومشرفها نهائيًا؟ لن يعمل الرمز ${r.code} ولا أي بطاقة مطبوعة به.`,danger:true,ok:'حذف المنطقة'}))return;try{await api('/admin/regions/'+r.id,'DELETE');b.close();await done('تم حذف المنطقة')}catch(e){toast(e.message,1)}}};
  // الصرف سجل فقط: المالك يحوّل المبلغ بنفسه ثم يسجّله هنا
  const paySup=id=>{const s=d.regions.flatMap(r=>[...(r.supervisor?[r.supervisor]:[]),...r.former]).find(x=>x.id===Number(id));formBox('تسجيل صرف',`<p class=rg-ex>المستحق للمشرف <b data-noen>${esc(s.name)}</b> الآن: <b>${m(s.payable)} ريال</b>. حوّل المبلغ بنفسك أولًا ثم سجّله هنا، فيُخصم من المستحق ويُضاف إلى المصروفات.</p><label>المبلغ (ريال)<input name=amount inputmode=decimal required maxlength=10 dir=ltr value="${s.payable}"></label><label>ملاحظة (اختياري)<input name=note maxlength=200 autocomplete=off placeholder="مثال: تحويل بنكي"></label>`,'تسجيل الصرف',async v=>{await api('/admin/regions/payout/'+s.id,'POST',v);await done('تم تسجيل الصرف')})};
  const on=(a,f)=>body().querySelectorAll(`[data-${a}]`).forEach(b=>b.onclick=()=>f(b.dataset[a]));
  on('card',id=>showCard(byId(id)));on('edit',id=>editRegion(byId(id)));on('sup',id=>changeSup(byId(id)));on('pay',paySup);on('list',id=>{curRegion=Number(id);drawRegionShops(curRegion)});
};
const drawRegionShops=async id=>{
  await loadRegions();const R=Regions,d=await api(`/admin/regions/${Number(id)}/shops`),r=d.region;
  body().innerHTML=`<button class="btn alt sm mg-bk" type=button id=rgBack>${svgI('go',16)}كل المناطق</button><h3 class=mg-h>محلات منطقة <span data-noen>${esc(r.name)}</span></h3>
  ${recTable(['المحل','الحالة','الجوال','<span data-en=Registered>التسجيل</span>','المهام المكتملة','نصيب المشرف'],d.shops.map(s=>`<tr><td class=rg-name><a href="#/manage/user/${Number(s.id)}" data-noen><b>${esc(s.name)}</b></a><br><small>${esc(s.sections||'—')}</small></td><td>${R.stateTag(s.state)}</td><td><a class=lnk href="tel:${esc(s.phone||'')}" dir=ltr>${esc(s.phone||'—')}</a></td><td><span class=rg-nw>${R.day(s.at)}</span><br><small>${s.supervisor?`عن طريق <span data-noen>${esc(s.supervisor)}</span>`:'دون مشرف'}</small></td><td>${s.completed}</td><td><span class=rg-nw>${R.money(s.share)} ريال</span></td></tr>`),'لم يسجّل أي محل بهذا الرمز بعد.')}
  <h3 class=mg-h>المبالغ المصروفة للمشرفين</h3>${recTable(['التاريخ','<span data-en=Supervisor>المشرف</span>','المبلغ','الملاحظة'],d.payouts.map(p=>`<tr><td><small>${R.day(p.at)}</small></td><td data-noen>${esc(p.supervisor)}</td><td><b>${R.money(p.amount)} ريال</b></td><td><small data-noen>${esc(p.note||'—')}</small></td></tr>`),'لم يُسجَّل أي صرف بعد.')}`;
  $('#rgBack').onclick=()=>{curRegion=null;drawRegions()};
};
// تحليل الطلب: الأكثر طلبًا، والنقص بين الطلب والمساعدين، وما بُحث عنه بلا نتيجة
let insDays=30,insTab='demand';
const drawInsights=async()=>{
  const r=await api('/admin/insights?days='+insDays),m=r.metrics||{},v=(x,u)=>x==null?'—':`${nf(x,1)}${u}`,k=(l,x)=>`<div class=kpi><small>${l}</small><b>${x}</b></div>`;
  const none='لا توجد بيانات في هذه الفترة.';
  const view={demand:()=>r.demand.length?`<section class=card>${bars(r.demand.map(x=>({name:x.name,sub:x.cat,n:x.n})),'الأكثر طلبًا')}</section>`:`<div class="card empty">${none}</div>`,
    gap:()=>recTable(['التخصص','القسم','الطلبات','المساعدون المسجلون','ملاحظة'],r.gap.map(x=>`<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.cat)}</td><td>${nf(x.n)}</td><td>${nf(x.helpers)}</td><td>${x.n>=3&&x.helpers<=1?'<span class=pill-warn>طلب كثير ومساعدون قليلون</span>':''}</td></tr>`),none),
    failed:()=>recTable(['العبارة','التكرار','آخر مرة'],r.failed.map(x=>`<tr><td><b>${esc(x.text)}</b></td><td>${nf(x.n)}</td><td><small dir=ltr>${ksaTxt(x.last).slice(0,10)}</small></td></tr>`),none)};
  body().innerHTML=`<div class=mg-bar>${seg([[7,'7 أيام'],[30,'30 يومًا'],[0,'الكل']],insDays,'ind','الفترة الزمنية')}</div>${r.total<10?`<p class=mg-lead>عدد الطلبات في هذه الفترة ${nf(r.total)} فقط، والأرقام لا تكفي لاستنتاج واضح.</p>`:''}
  <div class=kpis>${k('نسبة الإنجاز',v(m.completion_rate,'%'))}${k('متوسط قيمة الطلب',v(m.avg_order_value,' <small>ريال</small>'))}${k('نسبة العملاء الذين أعادوا الطلب',v(m.repeat_rate,'%'))}${k('متوسط وقت القبول',v(m.avg_accept_hours,' <small>ساعة</small>'))}</div>
  <div class="ord-chips mg-subs">${[['demand','الأكثر طلبًا'],['gap','النقص في المساعدين'],['failed','بحث بلا نتيجة']].map(([a,l])=>`<button class="chip-btn ${insTab===a?'on':''}" type=button data-int=${a} aria-pressed=${insTab===a}>${l}</button>`).join('')}</div>${view[insTab]()}`;
  body().querySelectorAll('[data-ind]').forEach(b=>b.onclick=()=>{insDays=+b.dataset.ind;drawInsights()});
  body().querySelectorAll('[data-int]').forEach(b=>b.onclick=()=>{insTab=b.dataset.int;drawInsights()})};
let perfDays=90;
const drawPerf=async()=>{
  const rows=await api('/admin/helper-performance?days='+perfDays);
  const f=n=>Number(n||0).toLocaleString('en-GB',{maximumFractionDigits:2});
  body().innerHTML=`<div class=ord-bar><div class=ord-chips>${[30,90,365].map(d=>`<button class="chip-btn ${perfDays===d?'on':''}" data-pd="${d}" type=button>${d===365?'سنة':'آخر '+d+' يومًا'}</button>`).join('')}</div><small>مرتّب حسب الطلبات المكتملة.</small></div>
  ${rows.length?`<div class=tbl-wrap><table class=tbl><thead><tr><th>المساعد</th><th>المدينة</th><th>التقييم</th><th>الطلبات</th><th>المكتملة</th><th>الملغاة</th><th>بلاغات</th><th>عمولات مدفوعة</th><th>الحالة</th></tr></thead><tbody>${rows.map(r=>`<tr class="${r.reports>0||r.cancelled>r.completed&&r.cancelled>2?'stuck':''}"><td><a href="#/manage/user/${r.id}"><b>${esc(r.name)}</b></a></td><td>${esc(r.city||'—')}</td><td>${r.rating_count?f(r.rating)+' ★ <small>('+r.rating_count+')</small>':'—'}</td><td>${r.orders}</td><td>${r.completed}</td><td>${r.cancelled}</td><td>${r.reports?`<span class=pill-warn>${r.reports}</span>`:'0'}</td><td>${f(r.commissions_paid)} ر.س</td><td>${r.active?'<span class=pill>مفعل</span>':'<span class=pill-warn>موقوف</span>'}</td></tr>`).join('')}</tbody></table></div>`:'<div class="card empty">لا يوجد مساعدون بعد.</div>'}`;
  body().querySelectorAll('[data-pd]').forEach(b=>b.onclick=()=>{perfDays=+b.dataset.pd;drawPerf()});
};
// تيك توك: ربط حساب مُصلح الرسمي ونشر المقاطع. الخادم يتحقق أن المستخدم مشرف، ولا يصل أي رمز إلى المتصفح
const drawTiktok=async()=>{try{await drawTiktokMain()}catch(x){body().innerHTML=`<div class="card empty">${esc(x.message)}</div>`}await drawTtQueue()};
const drawTiktokMain=async()=>{const st=await api('/admin/tiktok/status');if(st.error)toast(st.error,1);
const cbUrl=esc(st.redirect_uri||location.origin+'/api/tiktok/callback');
if(!st.configured){body().innerHTML=`<h3 class=mg-h>ربط تيك توك غير مفعّل</h3><p>أضف في إعدادات الاستضافة المتغيرات <b>TIKTOK_CLIENT_KEY</b> و<b>TIKTOK_CLIENT_SECRET</b> و<b>APP_URL</b>، ثم أعد التشغيل.</p><small>رابط الرجوع الذي يُسجَّل في تيك توك: <code dir=ltr>${cbUrl}</code></small>`;return}
if(!st.connected){body().innerHTML=`<h3 class=mg-h>ربط حساب تيك توك</h3><p>سجّل الدخول بحساب مُصلح الرسمي في تيك توك لتنشر المقاطع من هنا.</p><button class=btn id=ttConnect type=button>تسجيل الدخول بتيك توك</button>`;$('#ttConnect').onclick=async()=>{try{const r=await api('/admin/tiktok/connect','POST');location.href=r.url}catch(x){toast(x.message,1)}};return}
const cr=await api('/admin/tiktok/creator');const PL={PUBLIC_TO_EVERYONE:'الجميع',MUTUAL_FOLLOW_FRIENDS:'الأصدقاء',FOLLOWER_OF_CREATOR:'المتابعون',SELF_ONLY:'أنا فقط'};
const av=(src,alt)=>src?`<img src="${esc(src)}" alt="${esc(alt)}" width=48 height=48 style="border-radius:50%;object-fit:cover">`:'';
const chk=(id,label,off)=>`<label class=mg-row style="justify-content:flex-start;gap:10px${off?';opacity:.55':''}"><input type=checkbox id=${id}${off?' disabled':''}> ${label}${off?' <small>(مقفل في إعدادات حسابك على تيك توك)</small>':''}</label>`;
body().innerHTML=`<h3 class=mg-h>الحساب المتصل</h3><div class=mg-row><div style="display:flex;align-items:center;gap:12px">${av(st.user.avatar,st.user.display_name)}<b>${esc(st.user.display_name)}</b></div><button class="btn alt" id=ttOff type=button>قطع الاتصال</button></div>
<h3 class=mg-h>نشر مقطع</h3><div class=mg-row style="justify-content:flex-start;gap:10px">${av(cr.avatar,cr.nickname)}<span>سيُنشر على حساب: <b>${esc(cr.nickname||st.user.display_name)}</b>${cr.username?` <small dir=ltr>@${esc(cr.username)}</small>`:''}</span></div>
<label class="mg-row col">ملف المقطع (MP4، حتى 60MB${cr.max_video_post_duration_sec?`، وأقصى مدة ${cr.max_video_post_duration_sec} ثانية`:''})<input type=file id=ttFile accept="video/mp4"></label>
<label class="mg-row col">الوصف والهاشتاقات<textarea id=ttTitle maxlength=2200 rows=3></textarea></label>
<label class="mg-row col">من يمكنه مشاهدة المقطع؟<select id=ttPriv><option value="" selected disabled>اختر</option>${(cr.privacy_level_options||[]).map(o=>`<option value="${esc(o)}">${esc(PL[o]||o)}</option>`).join('')}</select></label>
<div class=mg-h style="font-size:14px">السماح للمشاهدين بـ</div>${chk('ttCom','التعليق',cr.comment_disabled)}${chk('ttDuet','الدويت (Duet)',cr.duet_disabled)}${chk('ttStitch','الستيتش (Stitch)',cr.stitch_disabled)}
<div class=mg-h style="font-size:14px">الإفصاح عن المحتوى التجاري</div>${chk('ttComm','هذا المقطع يروّج لعلامة تجارية أو منتج أو خدمة')}<div id=ttCommBox hidden style="padding-inline-start:24px">${chk('ttOwn','علامتك التجارية (يظهر للمشاهدين «محتوى ترويجي»)')}${chk('ttBrand','محتوى مدعوم لطرف آخر (يظهر للمشاهدين «شراكة مدفوعة»)')}<small id=ttCommNote></small></div>
<p id=ttConsent style="font-size:13px;color:#625a76"></p>
<div class=mg-row style="justify-content:flex-start;gap:10px;flex-wrap:wrap"><button class=btn id=ttDirect data-tt type=button>نشر مباشر</button><button class="btn alt" id=ttDraft data-tt type=button>إرسال إلى مسودات تيك توك</button></div><p id=ttMsg role=status aria-live=polite style="font-weight:600"></p>`;
const MUC='<a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target=_blank rel=noopener>تأكيد استخدام الموسيقى</a>',BCP='<a href="https://www.tiktok.com/legal/page/global/bc-policy/en" target=_blank rel=noopener>سياسة المحتوى المدعوم</a>';
const sync=()=>{const on=$('#ttComm').checked,brand=on&&$('#ttBrand').checked,own=on&&$('#ttOwn').checked;$('#ttCommBox').hidden=!on;const self=$('#ttPriv').querySelector('option[value="SELF_ONLY"]');if(self){self.disabled=brand;if(brand&&$('#ttPriv').value==='SELF_ONLY')$('#ttPriv').value=''}
$('#ttCommNote').textContent=on&&!brand&&!own?'اختر نوع المحتوى التجاري، أو ألغِ الإفصاح':brand?'المحتوى المدعوم لا يمكن أن يكون خاصًا (أنا فقط)':'';
$('#ttConsent').innerHTML='بالنشر، أنت توافق على '+(brand?BCP+' و':'')+MUC+' في تيك توك.';$('#ttDirect').disabled=!$('#ttPriv').value||(on&&!brand&&!own)};
['ttComm','ttOwn','ttBrand','ttPriv'].forEach(i=>$('#'+i).onchange=sync);sync();
$('#ttOff').onclick=async()=>{if(!confirm('قطع اتصال حساب تيك توك؟'))return;try{await api('/admin/tiktok/disconnect','POST');drawTiktok()}catch(x){toast(x.message,1)}};
const b64=blob=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]||'');r.onerror=()=>no(new Error('تعذّرت قراءة الملف'));r.readAsDataURL(blob)});
const send=async mode=>{const f=$('#ttFile').files[0],msg=$('#ttMsg');if(!f)return toast('اختر ملف المقطع',1);if(f.size>60*1048576)return toast('المقطع أكبر من 60MB',1);if(mode==='direct'&&!$('#ttPriv').value)return toast('اختر من يمكنه مشاهدة المقطع',1);
const btns=body().querySelectorAll('[data-tt]');btns.forEach(b=>b.disabled=true);
try{const C=3*1048576;let id='';for(let i=0,seq=0;i<f.size;i+=C,seq++){msg.textContent=`جاري رفع المقطع… ${Math.round(i/f.size*100)}%`;const r=await api('/admin/tiktok/chunk','POST',{id,seq,data:await b64(f.slice(i,i+C))});id=r.id}
msg.textContent='جاري الإرسال إلى تيك توك…';const comm=$('#ttComm').checked;
const {publish_id}=await api('/admin/tiktok/post','POST',{id,mode,title:$('#ttTitle').value,privacy_level:$('#ttPriv').value,disable_comment:!$('#ttCom').checked,disable_duet:!$('#ttDuet').checked,disable_stitch:!$('#ttStitch').checked,brand_organic_toggle:comm&&$('#ttOwn').checked,brand_content_toggle:comm&&$('#ttBrand').checked});
for(let k=0;k<40;k++){await new Promise(r=>setTimeout(r,3000));const s=await api('/admin/tiktok/progress','POST',{publish_id});
if(s.status==='PUBLISH_COMPLETE'){msg.textContent='✅ تم النشر على تيك توك. قد يحتاج المقطع دقائق ليظهر في الحساب';return}
if(s.status==='SEND_TO_USER_INBOX'){msg.textContent='✅ وصل المقطع إلى تيك توك. افتح إشعارات تطبيق تيك توك لتعديله ونشره';return}
if(s.status==='FAILED'){msg.textContent='❌ لم يكتمل النشر: '+(s.fail_reason||'سبب غير معروف');return}
msg.textContent='تيك توك يعالج المقطع…'}msg.textContent='ما زال تيك توك يعالج المقطع. راجع الحساب بعد قليل'}
catch(x){msg.textContent='';toast(x.message,1)}finally{btns.forEach(b=>b.disabled=false);sync()}};
$('#ttDirect').onclick=()=>send('direct');$('#ttDraft').onclick=()=>send('draft')};
// جدول المقاطع: ثلاثة مواعيد يوميًا بتوقيت السعودية، والخادم ينشر وحده بعد تفعيل النشر التلقائي
const drawTtQueue=async()=>{const q=await api('/admin/tiktok/queue');const box=document.createElement('section');box.id='ttQ';box.style.marginTop='28px';
const PL={PUBLIC_TO_EVERYONE:'الجميع',MUTUAL_FOLLOW_FRIENDS:'الأصدقاء',FOLLOWER_OF_CREATOR:'المتابعون',SELF_ONLY:'أنا فقط'};const S=q.settings,L=q.status_labels||{};
const ksa=ms=>new Date(ms).toLocaleString('ar-SA-u-ca-gregory-nu-latn',{timeZone:'Asia/Riyadh',weekday:'long',day:'numeric',month:'long',hour:'numeric',minute:'2-digit'});
const toLocal=ms=>new Date(ms+3*3600e3).toISOString().slice(0,16);
const pill=r=>{const late=r.status==='scheduled'&&r.post_at<q.now;const ok=r.status==='posted'&&r.tt_status!=='FAILED';const lab=late&&!S.enabled?'بانتظار التفعيل':r.status==='posted'&&r.tt_status==='PUBLISH_COMPLETE'?'نُشر ✅':(L[r.status]||r.status);return `<span class="${ok||r.status==='scheduled'?'pill':'pill-warn'}">${esc(lab)}</span>${r.error?`<br><small>${esc(r.error)}</small>`:''}`};
const chk=(id,label,on)=>`<label class=mg-row style="justify-content:flex-start;gap:10px"><input type=checkbox id=${id}${on?' checked':''}> ${label}</label>`;
const active=q.items.filter(r=>r.status!=='cancelled'),stuck=active.filter(r=>['missed','failed'].includes(r.status)||(r.status==='scheduled'&&r.post_at<q.now)).length,waiting=active.filter(r=>r.status==='scheduled').length;
box.innerHTML=`<h3 class=mg-h>جدول المقاطع</h3>
<div class=mg-row><div><b>النشر التلقائي: ${S.enabled?'<span class=pill>مفعّل</span>':'<span class=pill-warn>متوقف</span>'}</b><br><small>${S.enabled?'ينشر الخادم كل مقطع في موعده تلقائيًا.':q.connected?'المقاطع محفوظة وتنتظر التفعيل.':'اربط حساب تيك توك أولًا (بعد موافقة تيك توك)، ثم فعّل النشر التلقائي.'} المواعيد: 9 صباحًا و1 ظهرًا و8 مساءً بتوقيت السعودية. في الجدول ${waiting} مقطع.</small></div><button class="btn ${S.enabled?'alt':''}" id=ttqToggle type=button${!S.enabled&&!q.connected?' disabled':''}>${S.enabled?'إيقاف':'تفعيل'}</button></div>
<details style="margin:8px 0"><summary style="cursor:pointer;font-weight:600">إعدادات النشر المجدول</summary>
<label class="mg-row col">من يمكنه مشاهدة المقاطع؟<select id=ttqPriv>${Object.keys(PL).map(k=>`<option value="${k}"${S.privacy_level===k?' selected':''}>${PL[k]}</option>`).join('')}</select></label>
<div class=mg-h style="font-size:14px">السماح للمشاهدين بـ</div>${chk('ttqCom','التعليق',S.allow_comment)}${chk('ttqDuet','الدويت (Duet)',S.allow_duet)}${chk('ttqStitch','الستيتش (Stitch)',S.allow_stitch)}
<div class=mg-h style="font-size:14px">الإفصاح عن المحتوى التجاري</div>${chk('ttqBrand','المقاطع تروّج لعلامتك التجارية مُصلح (يظهر للمشاهدين «محتوى ترويجي»)',S.brand_organic)}
<p style="font-size:13px;color:#625a76">بتفعيل النشر التلقائي، أنت توافق على <a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target=_blank rel=noopener>تأكيد استخدام الموسيقى</a> في تيك توك لكل مقطع مجدول.</p>
<button class="btn alt" id=ttqSave type=button>حفظ الإعدادات</button></details>
<h3 class=mg-h style="font-size:16px">إضافة مقطع إلى الجدول</h3>
<label class="mg-row col">ملف المقطع (MP4، حتى 60MB)<input type=file id=ttqFile accept="video/mp4"></label>
<label class="mg-row col">الوصف والهاشتاقات<textarea id=ttqTitle maxlength=2200 rows=3></textarea></label>
<label class="mg-row col">موعد النشر<select id=ttqWhen>${q.slots.map((s,i)=>`<option value="${toLocal(s)}">${i?'':'أقرب موعد: '}${esc(ksa(s))}</option>`).join('')}<option value=custom>موعد آخر…</option></select></label>
<input type=datetime-local id=ttqAt hidden>
<label class=mg-row style="justify-content:flex-start;gap:10px"><input type=checkbox id=ttqYt> أضفه أيضًا إلى جدول يوتيوب في نفس الموعد</label>
<div class=mg-row style="justify-content:flex-start;gap:10px"><button class=btn id=ttqAdd type=button>إضافة إلى الجدول</button><span id=ttqMsg role=status aria-live=polite></span></div>
<div class=mg-row style="margin-top:18px"><h3 class=mg-h style="font-size:16px;margin:0">المقاطع المجدولة</h3>${stuck?`<button class="btn alt sm" id=ttqSpread type=button>توزيع المتأخرة (${stuck}) على المواعيد القادمة</button>`:''}</div>
${recTable(['الموعد (توقيت السعودية)','الوصف','الحالة',''],active.map(r=>`<tr><td>${esc(ksa(r.post_at))}</td><td style="max-width:320px"><small>${esc((r.title||'—').slice(0,140))}</small></td><td>${pill(r)}</td><td>${['scheduled','failed','missed'].includes(r.status)?`<button class="btn alt sm" data-qe="${r.id}" type=button>تعديل</button> <button class="btn alt sm" data-qc="${r.id}" type=button>إلغاء</button>`:''}</td></tr>`),'لا توجد مقاطع في الجدول بعد.')}`;
body().appendChild(box);
$('#ttqWhen').onchange=()=>{const c=$('#ttqWhen').value==='custom';$('#ttqAt').hidden=!c;if(c&&!$('#ttqAt').value)$('#ttqAt').value=toLocal(q.slots[0]||Date.now()+864e5)};
const redraw=async()=>{box.remove();await drawTtQueue()};
$('#ttqToggle').onclick=async()=>{const on=!S.enabled;if(on&&!(await askBox({title:'تفعيل النشر التلقائي',text:'سيبدأ الخادم بنشر المقاطع المجدولة على حساب تيك توك في مواعيدها، بخيار المشاهدة: '+PL[S.privacy_level]+'. متابعة؟',ok:'تفعيل'})))return;try{await api('/admin/tiktok/queue-settings','POST',{enabled:on});toast(on?'تم تفعيل النشر التلقائي':'تم إيقاف النشر التلقائي');await redraw()}catch(x){toast(x.message,1)}};
$('#ttqSave').onclick=async()=>{try{await api('/admin/tiktok/queue-settings','POST',{privacy_level:$('#ttqPriv').value,allow_comment:$('#ttqCom').checked,allow_duet:$('#ttqDuet').checked,allow_stitch:$('#ttqStitch').checked,brand_organic:$('#ttqBrand').checked});toast('تم حفظ الإعدادات');await redraw()}catch(x){toast(x.message,1)}};
const b64=blob=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]||'');r.onerror=()=>no(new Error('تعذّرت قراءة الملف'));r.readAsDataURL(blob)});
$('#ttqAdd').onclick=async()=>{const f=$('#ttqFile').files[0],msg=$('#ttqMsg');if(!f)return toast('اختر ملف المقطع',1);if(f.size>60*1048576)return toast('المقطع أكبر من 60MB',1);const when=$('#ttqWhen').value==='custom'?$('#ttqAt').value:$('#ttqWhen').value;if(!when)return toast('اختر موعد النشر',1);
const bt=$('#ttqAdd');bt.disabled=true;try{const C=3*1048576;let id='';for(let i=0,seq=0;i<f.size;i+=C,seq++){msg.textContent=`جاري رفع المقطع… ${Math.round(i/f.size*100)}%`;const r=await api('/admin/tiktok/chunk','POST',{id,seq,data:await b64(f.slice(i,i+C))});id=r.id}
if($('#ttqYt').checked){msg.textContent='جاري الإضافة إلى جدول يوتيوب…';await api('/admin/youtube/queue','POST',{id,keep:true,description:$('#ttqTitle').value,post_at:when})}
const r=await api('/admin/tiktok/queue','POST',{id,title:$('#ttqTitle').value,post_at:when});toast('أُضيف المقطع: '+ksa(r.post_at)+($('#ttqYt').checked?' (تيك توك ويوتيوب)':''));await redraw()}catch(x){msg.textContent='';toast(x.message,1)}finally{bt.disabled=false}};
const sp=$('#ttqSpread');if(sp)sp.onclick=async()=>{try{const r=await api('/admin/tiktok/queue/respread','POST');toast('نُقل '+r.moved+' مقطع إلى المواعيد القادمة');await redraw()}catch(x){toast(x.message,1)}};
box.querySelectorAll('[data-qc]').forEach(b=>b.onclick=async()=>{if(!(await askBox({title:'إلغاء المقطع',text:'إلغاء هذا المقطع من الجدول وحذف ملفه من الخادم؟',ok:'إلغاء المقطع'})))return;try{await api('/admin/tiktok/queue/'+b.dataset.qc+'/cancel','POST');toast('تم الإلغاء');await redraw()}catch(x){toast(x.message,1)}});
box.querySelectorAll('[data-qe]').forEach(b=>b.onclick=()=>{const r=q.items.find(x=>x.id===+b.dataset.qe);const o=document.createElement('div');o.className='ov';o.innerHTML=`<div class=mo><h3 style="margin:0">تعديل المقطع</h3><label class="mg-row col">موعد النشر (توقيت السعودية)<input type=datetime-local id=qeAt value="${toLocal(r.post_at<q.now?(q.slots[0]||Date.now()+864e5):r.post_at)}"></label><label class="mg-row col">الوصف والهاشتاقات<textarea id=qeTitle rows=4 maxlength=2200>${esc(r.title||'')}</textarea></label><div class=mg-row style="justify-content:flex-start;gap:10px"><button class=btn id=qeSave type=button>حفظ</button><button class="btn alt" id=qeX type=button>رجوع</button></div></div>`;document.body.append(o);o.querySelector('#qeX').onclick=()=>o.remove();o.querySelector('#qeSave').onclick=async()=>{try{await api('/admin/tiktok/queue/'+r.id,'POST',{post_at:o.querySelector('#qeAt').value,title:o.querySelector('#qeTitle').value});o.remove();toast('تم الحفظ');await redraw()}catch(x){toast(x.message,1)}}});
};
// يوتيوب: ربط قناة مُصلح ورفع المقاطع القصيرة وجدولتها. الخادم يتحقق أن المستخدم مشرف، ولا يصل أي رمز إلى المتصفح
const drawYoutube=async()=>{try{await drawYtMain()}catch(x){body().innerHTML=`<div class="card empty">${esc(x.message)}</div>`}await drawYtQueue()};
const drawYtMain=async()=>{const st=await api('/admin/youtube/status');if(st.error)toast(st.error,1);
const cbUrl=esc(st.redirect_uri||location.origin+'/api/youtube/callback');
if(!st.configured){body().innerHTML=`<h3 class=mg-h>ربط يوتيوب غير مفعّل بعد</h3><p>أنشئ مفاتيح OAuth في Google Cloud (مع تفعيل YouTube Data API v3)، ثم أضف في إعدادات الاستضافة <b>YOUTUBE_CLIENT_ID</b> و<b>YOUTUBE_CLIENT_SECRET</b> وأعد التشغيل.</p><small>رابط الرجوع الذي يُسجَّل في Google Cloud: <code dir=ltr>${cbUrl}</code></small>`;return}
if(!st.connected){body().innerHTML=`<h3 class=mg-h>ربط قناة يوتيوب</h3><p>سجّل الدخول بحساب قوقل المالك لقناة مُصلح لترفع المقاطع القصيرة من هنا.</p><button class=btn id=ytConnect type=button>تسجيل الدخول بقوقل</button>`;$('#ytConnect').onclick=async()=>{try{const r=await api('/admin/youtube/connect','POST');location.href=r.url}catch(x){toast(x.message,1)}};return}
const ch=st.channel||{};const av=ch.avatar?`<img src="${esc(ch.avatar)}" alt="${esc(ch.title||'')}" width=48 height=48 style="border-radius:50%;object-fit:cover">`:'';
body().innerHTML=`<h3 class=mg-h>قناة يوتيوب</h3><div class=mg-row style="justify-content:flex-start;gap:12px">${av}<div><b>${esc(ch.title||'قناة غير معروفة')}</b>${ch.handle?` <small dir=ltr>${esc(ch.handle)}</small>`:''}<br><small>${ch.subscribers!=null&&ch.title?ch.subscribers+' مشترك':''}</small></div><button class="btn alt sm" id=ytOff type=button style="margin-inline-start:auto">قطع الاتصال</button></div>`;
$('#ytOff').onclick=async()=>{if(!(await askBox({title:'قطع اتصال يوتيوب',text:'سيتوقف رفع المقاطع المجدولة حتى تربط القناة من جديد. متابعة؟',ok:'قطع الاتصال'})))return;try{await api('/admin/youtube/disconnect','POST');body().innerHTML='';await drawYoutube()}catch(x){toast(x.message,1)}}};
const drawYtQueue=async()=>{const q=await api('/admin/youtube/queue');const box=document.createElement('section');box.id='ytQ';box.style.marginTop='28px';
const PV={public:'عام (الجميع)',unlisted:'غير مدرج (بالرابط فقط)',private:'خاص (أنا فقط)'};const S=q.settings,L=q.status_labels||{};
const ksa=ms=>new Date(ms).toLocaleString('ar-SA-u-ca-gregory-nu-latn',{timeZone:'Asia/Riyadh',weekday:'long',day:'numeric',month:'long',hour:'numeric',minute:'2-digit'});
const toLocal=ms=>new Date(ms+3*3600e3).toISOString().slice(0,16);
const fld='padding:8px;border:1px solid #d9d5e8;border-radius:8px';
const pill=r=>{const late=r.status==='scheduled'&&r.post_at<q.now;const bad=['failed','rejected'].includes(r.yt_status);const ok=r.status==='posted'&&!bad;const lab=late&&!S.enabled?'بانتظار التفعيل':ok?'نُشر ✅'+(r.privacy&&r.privacy!=='public'?' ('+(PV[r.privacy]||r.privacy).split(' ')[0]+')':''):(L[r.status]||r.status);const link=r.video_id?`<br><a href="https://youtube.com/shorts/${encodeURIComponent(r.video_id)}" target=_blank rel=noopener>فتح في يوتيوب</a>`:'';return `<span class="${ok||r.status==='scheduled'?'pill':'pill-warn'}">${esc(lab)}</span>${link}${r.error?`<br><small>${esc(r.error)}</small>`:''}`};
const chk=(id,label,on)=>`<label class=mg-row style="justify-content:flex-start;gap:10px"><input type=checkbox id=${id}${on?' checked':''}> ${label}</label>`;
const active=q.items.filter(r=>r.status!=='cancelled'),stuck=active.filter(r=>['missed','failed'].includes(r.status)||(r.status==='scheduled'&&r.post_at<q.now)).length,waiting=active.filter(r=>r.status==='scheduled').length;
box.innerHTML=`<h3 class=mg-h>جدول مقاطع يوتيوب</h3>
<div class=mg-row><div><b>الرفع التلقائي: ${S.enabled?'<span class=pill>مفعّل</span>':'<span class=pill-warn>متوقف</span>'}</b><br><small>${S.enabled?'يرفع الخادم كل مقطع إلى القناة في موعده تلقائيًا.':q.connected?'المقاطع محفوظة وتنتظر التفعيل.':'اربط قناة يوتيوب أولًا، ثم فعّل الرفع التلقائي.'} المواعيد: 9 صباحًا و1 ظهرًا و8 مساءً بتوقيت السعودية. في الجدول ${waiting} مقطع.</small></div><button class="btn ${S.enabled?'alt':''}" id=ytqToggle type=button${!S.enabled&&!q.connected?' disabled':''}>${S.enabled?'إيقاف':'تفعيل'}</button></div>
<p style="font-size:13px;color:#625a76">قبل أن تعتمد قوقل تطبيق الربط، يجعل يوتيوب المقاطع المرفوعة «خاصة» تلقائيًا. بعد الاعتماد تُنشر بخيار المشاهدة الذي تختاره هنا.</p>
<details style="margin:8px 0"><summary style="cursor:pointer;font-weight:600">إعدادات الرفع المجدول</summary>
<label class="mg-row col">من يمكنه مشاهدة المقاطع؟<select id=ytqPriv style="${fld}">${Object.keys(PV).map(k=>`<option value="${k}"${S.privacy===k?' selected':''}>${PV[k]}</option>`).join('')}</select></label>
${chk('ytqNotify','إشعار المشتركين عند نشر كل مقطع',S.notify)}${chk('ytqKids','المقاطع مصممة للأطفال',S.made_for_kids)}
<button class="btn alt" id=ytqSave type=button>حفظ الإعدادات</button></details>
<h3 class=mg-h style="font-size:16px">إضافة مقطع إلى الجدول</h3>
<label class="mg-row col">ملف المقطع (MP4 عمودي، حتى 60MB)<input type=file id=ytqFile accept="video/mp4"></label>
<label class="mg-row col">العنوان (حتى 100 حرف، اتركه فارغًا ليؤخذ من أول سطر في الوصف)<input id=ytqTitle maxlength=100 style="${fld}"></label>
<label class="mg-row col">الوصف والهاشتاقات (يُضاف #Shorts تلقائيًا)<textarea id=ytqDesc maxlength=4800 rows=3 style="${fld}"></textarea></label>
<label class="mg-row col">موعد النشر<select id=ytqWhen style="${fld}">${q.slots.map((s,i)=>`<option value="${toLocal(s)}">${i?'':'أقرب موعد: '}${esc(ksa(s))}</option>`).join('')}<option value=custom>موعد آخر…</option></select></label>
<input type=datetime-local id=ytqAt hidden style="${fld}">
<div class=mg-row style="justify-content:flex-start;gap:10px"><button class=btn id=ytqAdd type=button>إضافة إلى الجدول</button><span id=ytqMsg role=status aria-live=polite></span></div>
<div class=mg-row style="margin-top:18px"><h3 class=mg-h style="font-size:16px;margin:0">المقاطع المجدولة</h3>${stuck?`<button class="btn alt sm" id=ytqSpread type=button>توزيع المتأخرة (${stuck}) على المواعيد القادمة</button>`:''}</div>
${recTable(['الموعد (توقيت السعودية)','العنوان','الحالة',''],active.map(r=>`<tr><td>${esc(ksa(r.post_at))}</td><td style="max-width:320px"><small>${esc((r.title||'—').slice(0,100))}</small></td><td>${pill(r)}</td><td>${['scheduled','failed','missed'].includes(r.status)?`<button class="btn alt sm" data-ye="${r.id}" type=button>تعديل</button> <button class="btn alt sm" data-yc="${r.id}" type=button>إلغاء</button>`:''}</td></tr>`),'لا توجد مقاطع في جدول يوتيوب بعد.')}`;
body().appendChild(box);
$('#ytqWhen').onchange=()=>{const c=$('#ytqWhen').value==='custom';$('#ytqAt').hidden=!c;if(c&&!$('#ytqAt').value)$('#ytqAt').value=toLocal(q.slots[0]||Date.now()+864e5)};
const redraw=async()=>{box.remove();await drawYtQueue()};
$('#ytqToggle').onclick=async()=>{const on=!S.enabled;if(on&&!(await askBox({title:'تفعيل الرفع التلقائي',text:'سيبدأ الخادم برفع المقاطع المجدولة إلى قناة يوتيوب في مواعيدها، بخيار المشاهدة: '+PV[S.privacy]+'. متابعة؟',ok:'تفعيل'})))return;try{await api('/admin/youtube/queue-settings','POST',{enabled:on});toast(on?'تم تفعيل الرفع التلقائي':'تم إيقاف الرفع التلقائي');await redraw()}catch(x){toast(x.message,1)}};
$('#ytqSave').onclick=async()=>{try{await api('/admin/youtube/queue-settings','POST',{privacy:$('#ytqPriv').value,notify:$('#ytqNotify').checked,made_for_kids:$('#ytqKids').checked});toast('تم حفظ الإعدادات');await redraw()}catch(x){toast(x.message,1)}};
const b64=blob=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]||'');r.onerror=()=>no(new Error('تعذّرت قراءة الملف'));r.readAsDataURL(blob)});
$('#ytqAdd').onclick=async()=>{const f=$('#ytqFile').files[0],msg=$('#ytqMsg');if(!f)return toast('اختر ملف المقطع',1);if(f.size>60*1048576)return toast('المقطع أكبر من 60MB',1);const when=$('#ytqWhen').value==='custom'?$('#ytqAt').value:$('#ytqWhen').value;if(!when)return toast('اختر موعد النشر',1);if(!$('#ytqTitle').value.trim()&&!$('#ytqDesc').value.trim())return toast('اكتب العنوان أو الوصف',1);
const bt=$('#ytqAdd');bt.disabled=true;try{const C=3*1048576;let id='';for(let i=0,seq=0;i<f.size;i+=C,seq++){msg.textContent=`جاري رفع المقطع… ${Math.round(i/f.size*100)}%`;const r=await api('/admin/tiktok/chunk','POST',{id,seq,data:await b64(f.slice(i,i+C))});id=r.id}
const r=await api('/admin/youtube/queue','POST',{id,title:$('#ytqTitle').value,description:$('#ytqDesc').value,post_at:when});toast('أُضيف المقطع: '+ksa(r.post_at));await redraw()}catch(x){msg.textContent='';toast(x.message,1)}finally{bt.disabled=false}};
const sp=$('#ytqSpread');if(sp)sp.onclick=async()=>{try{const r=await api('/admin/youtube/queue/respread','POST');toast('نُقل '+r.moved+' مقطع إلى المواعيد القادمة');await redraw()}catch(x){toast(x.message,1)}};
box.querySelectorAll('[data-yc]').forEach(b=>b.onclick=async()=>{if(!(await askBox({title:'إلغاء المقطع',text:'إلغاء هذا المقطع من جدول يوتيوب وحذف ملفه من الخادم؟',ok:'إلغاء المقطع'})))return;try{await api('/admin/youtube/queue/'+b.dataset.yc+'/cancel','POST');toast('تم الإلغاء');await redraw()}catch(x){toast(x.message,1)}});
box.querySelectorAll('[data-ye]').forEach(b=>b.onclick=()=>{const r=q.items.find(x=>x.id===+b.dataset.ye);const o=document.createElement('div');o.className='ov';o.innerHTML=`<div class=mo><h3 style="margin:0">تعديل المقطع</h3><label class="mg-row col">موعد النشر (توقيت السعودية)<input type=datetime-local id=yeAt value="${toLocal(r.post_at<q.now?(q.slots[0]||Date.now()+864e5):r.post_at)}"></label><label class="mg-row col">العنوان<input id=yeTitle maxlength=100 value="${esc(r.title||'')}"></label><label class="mg-row col">الوصف<textarea id=yeDesc rows=4 maxlength=4800>${esc(r.description||'')}</textarea></label><div class=mg-row style="justify-content:flex-start;gap:10px"><button class=btn id=yeSave type=button>حفظ</button><button class="btn alt" id=yeX type=button>رجوع</button></div></div>`;document.body.append(o);o.querySelector('#yeX').onclick=()=>o.remove();o.querySelector('#yeSave').onclick=async()=>{try{await api('/admin/youtube/queue/'+r.id,'POST',{post_at:o.querySelector('#yeAt').value,title:o.querySelector('#yeTitle').value,description:o.querySelector('#yeDesc').value});o.remove();toast('تم الحفظ');await redraw()}catch(x){toast(x.message,1)}}});
};

function applyMgTheme(dark){shell.classList.toggle('mg-dark',dark);const b=$('#mgTheme');b.innerHTML=svgI(dark?'sun':'moon',20);b.setAttribute('aria-pressed',String(dark));b.setAttribute('aria-label',dark?'الوضع الفاتح':'الوضع الداكن');b.title=dark?'الوضع الفاتح':'الوضع الداكن'}

const recTable=(heads,rowsHtml,empty)=>rowsHtml.length?`<div class=tbl-wrap><table class=tbl><thead><tr>${heads.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rowsHtml.join('')}</tbody></table></div>`:`<div class="card empty">${empty}</div>`;
// الجداول على الجوال: كل صف بطاقة، واسم العمود فوق قيمته. الأسماء عناصر حقيقية حتى تُترجم
const dress=()=>body()?.querySelectorAll('table.tbl:not([data-d])').forEach(t=>{t.dataset.d=1;const hs=[...t.querySelectorAll('th')].map(h=>h.innerHTML.trim());if(!hs.length)return;t.classList.add('cards');t.querySelectorAll('tr').forEach(r=>[...r.children].forEach((c,i)=>{if(c.tagName!=='TD'||c.colSpan>1)return;const n=c.textContent.trim().length,ctl=c.querySelector('button,input,select,.btn');if(ctl||n>26||!i)c.classList.add('w');if(!n&&!ctl)c.classList.add('nil');if(hs[i])c.insertAdjacentHTML('afterbegin',`<span class=td-l>${hs[i]}</span>`)}))});
new MutationObserver(dress).observe(body(),{childList:true,subtree:true});
const setPageHead=()=>{const t=TABS.find(x=>x[0]===tab);$('#mgHead').innerHTML=`<h1>${t[1]}</h1><small>${t[4]}</small>`};
const PAGES={home:drawHome,ai:drawAi,orders:drawOrders,disp:drawDisputes,rep:drawReports,contact:drawContact,chat:()=>curChat?drawChatPage(curChat):drawChats(),rate:drawRatings,
users:()=>curUser?drawUserProfile(curUser):drawUsersPage(),shops:()=>curShop?drawShopClients(curShop):drawShops(),regions:()=>curRegion?drawRegionShops(curRegion):drawRegions(),perf:drawPerf,verify:drawVerify,staff:drawStaff,admins:drawAdmins,
fin:drawFinance,acc:drawAcc,pts:drawPoints,discounts:drawDiscounts,cats:drawCatsWithTest,coverage:drawCoverage,insights:drawInsights,ads:drawAds,tiktok:drawTiktok,youtube:drawYoutube,rpt:drawDaily,audit:drawAudit,sys:drawSystem};
let turn=0,active=0;
const draw=async()=>{const mine=++turn;active++;
  shell.querySelectorAll('.mg-tab').forEach(x=>{const on=x.dataset.t===tab;x.classList.toggle('on',on);if(on)x.setAttribute('aria-current','page');else x.removeAttribute('aria-current')});
  {const l=$('#mgList'),a=l.querySelector('.on');if(a){const g=a.closest('.mg-g');if(g.classList.contains('shut')){shut.delete(g.dataset.g);paintGroups()}const y=a.getBoundingClientRect().top-l.getBoundingClientRect().top;if(y<0||y>l.clientHeight-48)l.scrollTop+=y-l.clientHeight/3}}
  setPageHead();body().innerHTML=skel(4);
  if(isAdmin&&tab!=='home'&&Date.now()-monAt>3000)loadMon().catch(()=>{});
  try{await PAGES[tab]()}catch(x){if(shell.isConnected)body().innerHTML=`<div class="card empty">${esc(x.message)}</div>`}finally{active--}
  // وصل رد قسم قديم بعد أن انتقل المدير إلى غيره: نعيد رسم القسم المفتوح
  if(mine!==turn&&!active&&shell.isConnected)return draw()};
// من الرئيسية إلى الطلبات بتصنيف محدد
body().addEventListener('click',e=>{const a=e.target.closest('a[data-og]');if(a){ordGroup=a.dataset.og;ordQ='';ordPage=0}});
window.__mgGo=p=>{readPath(p);curShop=null;curRegion=null;if(shell.classList.contains('open'))mgSetMenu(false);scrollTo(0,0);return draw()};
// تحديث هادئ كل 30 ثانية لأعداد القائمة ولما ينتظر المدير
clearInterval(window.__monT);if(isAdmin)window.__monT=setInterval(async()=>{if(!shell.isConnected)return clearInterval(window.__monT);if(document.hidden)return;try{await loadMon();if(tab==='home')paintLive()}catch{}},30000);
readPath(initial);await draw()}
