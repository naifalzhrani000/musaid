// المكالمة الصوتية داخل المحادثة (WebRTC). يُحمَّل بعد فتح الموقع بثلاث ثوانٍ لتجهز الرنة قبل أول مكالمة: loadCalls في app.js
// shortcut: بلا إعادة تفاوض، فالانتقال من واي فاي إلى بيانات الجوال قد يقطع المكالمة. تُضاف iceRestart إذا كثر الانقطاع
window.Calls=(()=>{
const MIC='<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',OFF=MIC+'<path d="M4 4l16 16"/>';
const RETRY='جرّب مرة أخرى أو أرسل رسالة صوتية';
let cur=null,beatT=0,now='',buzz=0; // cur: المكالمة على هذا الجهاز. pc موجود = هذا الجهاز هو الذي يتكلم

// النغمتان ملفان من صنعنا. الآيفون يمنع الصوت قبل أول ضغطة في الصفحة، فيُهيَّأ مشغّل واحد عندها ويبقى صالحًا بعدها
const au=new Audio();au.loop=true;const src=k=>{au.src='/api/call/'+k+'.mp3'},play=()=>au.play().catch(()=>{});
addEventListener('click',()=>{if(now)play();else{src('ring');au.load()}},{once:true,capture:true});
const tone=(kind='')=>{now=kind;clearInterval(buzz);au.pause();const ring=kind==='ring';
  // ambient: تسكت الرنة إذا كان الآيفون على الصامت. وتعود auto قبل فتح الميكروفون
  try{navigator.audioSession.type=ring?'ambient':'auto'}catch{}
  const shake=p=>{try{navigator.vibrate?.(p)}catch{}};if(!kind)return shake(0);
  src(kind);play();if(ring){const b=()=>shake([1000,400,1000]);b();buzz=setInterval(b,3600)}};

const clock=()=>{const s=Math.floor((Date.now()-cur.at)/1000);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
const show=txt=>{const c=cur;if(!c)return;let d=$('#callC');if(!d){d=document.createElement('section');d.id='callC';d.className='call';d.setAttribute('aria-label','مكالمة صوتية');document.body.append(d);
    d.onclick=e=>{const b=e.target.closest('[data-c]');if(!b)return;if(b.dataset.c==='ok')answer();else if(b.dataset.c==='mute'){const t=cur?.mic?.getAudioTracks()[0];if(t){t.enabled=!t.enabled;show()}}else stop()}}
  const muted=c.mic&&!c.mic.getAudioTracks()[0].enabled,wait=!c.out&&!c.pc&&!c.busy;if(txt)c.txt=txt;else if(c.at)c.txt='';
  d.innerHTML=`<i class=pcard-av aria-hidden=true>${avHtml(c.avatar,c.name)}</i><a class=grow href="#/direct/${+c.peer}"><b data-noen>${esc(c.name)}</b><small ${c.txt?'role=status':'id=callT'}>${esc(c.txt||clock())}</small></a>${wait?'<button type=button class="btn sm" data-c=ok data-en=Answer>رد</button>':c.mic?`<button type=button class=call-b data-c=mute aria-pressed=${!!muted} aria-label="كتم الميكروفون">${SV(muted?OFF:MIC)}</button>`:''}<button type=button class="btn sm call-no" data-c=no data-en=${wait?'Decline':'End'}>${wait?'رفض':'إنهاء'}</button>`};

// tell=false: انتهت أصلًا، أو مستمرة على جهاز آخر لصاحب الحساب، فلا يُطلب إنهاؤها ولا تُعرض خطأً
const stop=(msg,tell=true)=>{const c=cur;if(!c)return;cur=null;tone();clearTimeout(beatT);clearTimeout(c.dead);clearTimeout(c.lost);clearInterval(c.tick);c.mic?.getTracks().forEach(t=>t.stop());c.pc?.close();c.wake?.release().catch(()=>{});$('#callC')?.remove();
  navigator.serviceWorker?.getRegistration().then(r=>r?.getNotifications({tag:'call'})).then(l=>l?.forEach(n=>/مكالمة واردة/.test(n.body)&&n.close())).catch(()=>{});
  if(c.id&&tell)api('/call/'+c.id+'/end','POST').catch(()=>{});if(msg)toast(msg,tell)};

const openMic=async c=>{if(!window.RTCPeerConnection||!navigator.mediaDevices?.getUserMedia)throw new Error('المتصفح لا يدعم المكالمات. افتح الموقع من سفاري أو كروم');
  let m;try{m=await navigator.mediaDevices.getUserMedia({audio:true})}catch(x){throw new Error(micErr(x))}if(c!==cur){m.getTracks().forEach(t=>t.stop());return}c.mic=m};
// العناوين تُرسل في طلب واحد: كلها، أو بعد نصف ثانية من عنوان خادمنا (relay) لأنه يكفي وحده، أو ما جُمع في 2.5 ثانية
const gather=pc=>new Promise(ok=>{setTimeout(ok,2500);pc.addEventListener('icecandidate',e=>{if(!e.candidate)ok();else if(/ typ relay/.test(e.candidate.candidate))setTimeout(ok,500)})});
// يُنشأ أثناء انتظار إذن الميكروفون: أول إنشاء يأخذ ثواني على الأجهزة الضعيفة
const link=(c,iceServers)=>{const pc=c.pc=new RTCPeerConnection({iceServers});
  c.au=new Audio();c.au.autoplay=true;pc.ontrack=e=>{c.au.srcObject=e.streams[0]||new MediaStream([e.track]);c.au.play().catch(()=>{})};
  pc.onconnectionstatechange=()=>{if(c!==cur)return;const s=pc.connectionState;clearTimeout(c.lost);
    if(s==='connected'){clearTimeout(c.dead);if(!c.at){c.at=Date.now();c.tick=setInterval(()=>{const t=$('#callT');if(t)t.textContent=clock()},1000);navigator.wakeLock?.request('screen').then(w=>c===cur?c.wake=w:w.release()).catch(()=>{})}show();beat(0)}
    else if(s==='failed')stop(c.at?'انقطعت المكالمة. '+RETRY:'تعذّر توصيل المكالمة. '+RETRY);
    else if(s==='disconnected'){show('الاتصال ضعيف…');c.lost=setTimeout(()=>c===cur&&stop('انقطعت المكالمة. '+RETRY),12000)}};return pc};
const ready=async(c,ice)=>{await Promise.all([openMic(c),ice.then(l=>c===cur&&link(c,l))]);if(c!==cur)return null;c.mic.getTracks().forEach(t=>c.pc.addTrack(t,c.mic));return c.pc};
const describe=async(pc,d)=>{const g=gather(pc);await pc.setLocalDescription(d);await g;return pc.localDescription.sdp};
const waitLink=c=>{c.dead=setTimeout(()=>c===cur&&stop('تعذّر توصيل المكالمة. '+RETRY),20000)};

const start=async(peer,name,avatar)=>{if(cur)return;const c=cur={peer,name,avatar,out:true};show('جارٍ الاتصال…');
  try{const pc=await ready(c,api('/call?ice=1').then(r=>{if(r.call)throw new Error('أنت في مكالمة الآن');return r.ice}));if(!pc)return;show();
    const offer=await describe(pc,await pc.createOffer());if(c!==cur)return;
    const s=await api('/direct/'+peer+'/call','POST',{offer});
    if(c!==cur){if(s.id)api('/call/'+s.id+'/end','POST').catch(()=>{});return} // أنهاها قبل أن يصل الرد
    if(s.offline)return stop('غير متصل الآن. سجّلنا له مكالمة فائتة، ويمكنك إرسال رسالة صوتية',false);
    c.id=s.id;show('يرنّ…');tone('back');beat()
  }catch(x){if(c===cur){stop(x.message);sync()}}};
const answer=async()=>{const c=cur;if(!c||c.busy||c.pc)return;c.busy=1;tone();show('جارٍ التوصيل…');
  try{const pc=await ready(c,Promise.resolve(c.ice));if(!pc)return;await pc.setRemoteDescription({type:'offer',sdp:c.offer});const answer=await describe(pc,await pc.createAnswer());if(c!==cur)return;
    waitLink(c);c.sent=1;await api('/call/'+c.id+'/answer','POST',{answer}).catch(x=>c===cur&&stop(x.message,false));if(c===cur){show();beat()}
  }catch(x){if(c===cur)stop(x.message)}};

// حال المكالمة من الخادم: عند كل تنبيه من القناة الحية، وكل بضع ثوانٍ ما دامت البطاقة ظاهرة
const beat=(ms=cur?.at?10000:2500)=>{clearTimeout(beatT);if(cur)beatT=setTimeout(()=>sync().finally(()=>beat()),ms)};
const sync=async()=>{if(now&&au.paused)play(); // قفل الشاشة أو مكالمة عادية يوقف الرنة، فتعود
  const c=cur,r=await api('/call'+(c?.pc&&c.id?`?on=${c.id}${c.at?'&up=1':''}`:now==='ring'&&!au.paused&&!document.hidden?'?loud=1':'')).catch(()=>null);if(!r||c!==cur)return;const k=r.call;
  if(!c){if(k&&!k.out&&!k.on){cur={id:k.id,peer:k.peer.id,name:k.peer.name,avatar:k.peer.avatar,offer:k.sdp,ice:r.ice};show('مكالمة واردة');tone('ring');beat()}return}
  if(!c.id)return;
  if(!k||k.id!==c.id)return stop(c.out&&!c.set?'لم يُرد على المكالمة':c.at?'انتهت المكالمة':'',false);
  if(!c.out&&k.on&&!c.sent)return stop('',false); // رد عليها من جهاز آخر
  if(c.out&&k.sdp&&!c.set){c.set=1;tone();show('جارٍ التوصيل…');waitLink(c);await c.pc.setRemoteDescription({type:'answer',sdp:k.sdp}).catch(()=>c===cur&&stop('تعذّر توصيل المكالمة. '+RETRY))}};
addEventListener('pagehide',()=>{if(cur?.id&&cur.pc)navigator.sendBeacon('/api/call/'+cur.id+'/end')});
return{start,sync,stop}})();
