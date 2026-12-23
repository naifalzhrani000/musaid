// حجز موعد مع مقدم خدمة مشغول: مقدم الخدمة يحدد أوقاته المتاحة، والعميل الجديد يرى أنه في مهمة ويختار موعدًا بعد انتهائها.
// مقدم الخدمة يوافق أو يرفض أو يقترح وقتًا آخر، وإن تأخر في الرد تذكّره المنصة على الجوال كل دقيقتين (10 مرات ثم يُبلَّغ العميل).
import {route, get, all, run, err, need, verified, blocked, restricted, restrictedWhy, hitOr429, notify, pushTo, ssePush} from '../core.js';

const KSA=3*3600e3,DAY=86400e3,REMIND_MS=Math.max(200,+process.env.BOOKING_REMIND_MS||120e3),REMIND_MAX=10,WEEK_DAYS=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
const hm=s=>{const m=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(s||''));return m?(+m[1])*60+(+m[2]):null};
const pad=n=>String(n).padStart(2,'0');
// النص المخزَّن للموعد بتوقيت السعودية: YYYY-MM-DD HH:MM
const slotOf=ms=>{const d=new Date(ms+KSA);return `${d.getUTCFullYear()}-${pad(d.getUTCMonth()+1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`};
const msOf=s=>{const m=/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(String(s||''));return m?Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5])-KSA:NaN};
export const slotLabel=s=>{const ms=msOf(s);if(!Number.isFinite(ms))return s;const d=new Date(ms+KSA),h=d.getUTCHours(),h12=h%12||12;return `${WEEK_DAYS[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth()+1} الساعة ${h12}:${pad(d.getUTCMinutes())} ${h<12?'صباحًا':'مساءً'}`};

const hoursOf=uid=>{try{const h=JSON.parse((get('SELECT value FROM settings WHERE key=?','hours:'+uid)||{}).value||'null');return h&&Array.isArray(h.days)&&h.days.length?h:null}catch{return null}};
const isHelper=id=>!!get("SELECT 1 x FROM users WHERE id=? AND account_type='helper' AND active=1",id);
// مشغول: عنده طلب مقبول لم ينتهِ مع عميل آخر (من لحظة قبول الطلب حتى إنهائه)
export const busyWith=(helper,viewer)=>!!get("SELECT 1 x FROM agreements WHERE (a_id=? OR b_id=?) AND a_id<>? AND b_id<>? AND status IN ('agreed','completion_requested') AND COALESCE(task_state,'')<>'done' LIMIT 1",helper,helper,viewer,viewer);
const ACTIVE="('pending','proposed','accepted')";
const taken=helper=>new Set(all(`SELECT slot,proposed_slot FROM bookings WHERE helper_id=? AND status IN ${ACTIVE}`,helper).flatMap(r=>[r.slot,r.proposed_slot]).filter(Boolean));
// المواعيد المتاحة خلال 7 أيام: كل ساعة ضمن أوقات مقدم الخدمة، بعد ساعة على الأقل من الآن، وغير محجوزة
export const slotsFor=(helper,now=Date.now())=>{const h=hoursOf(helper);if(!h)return[];const f=hm(h.from),t=hm(h.to),tk=taken(helper),out=[];if(f==null||t==null||t<=f)return out;
  const d0=new Date(now+KSA);const base=Date.UTC(d0.getUTCFullYear(),d0.getUTCMonth(),d0.getUTCDate())-KSA;
  for(let d=0;d<7;d++){const day=base+d*DAY,wd=new Date(day+KSA).getUTCDay();if(!h.days.includes(wd))continue;
    for(let m=f;m+60<=t;m+=60){const ms=day+m*60e3;if(ms<now+3600e3)continue;const s=slotOf(ms);if(!tk.has(s))out.push(s)}}
  return out};
const view=b=>b&&{id:b.id,client_id:b.client_id,helper_id:b.helper_id,status:b.status,slot:b.slot,slot_label:slotLabel(b.slot),proposed_slot:b.proposed_slot||null,proposed_label:b.proposed_slot?slotLabel(b.proposed_slot):null,reminders:b.reminders,created_at:b.created_at};
const ping=(a,b)=>{try{ssePush(a,'chat',b);ssePush(b,'chat',a)}catch{}};
const tell=(uid,text,peer)=>{try{notify(uid,text,'#/direct/'+peer,{mail:false})}catch{}};

// أوقات مقدم الخدمة
route('GET','/me/hours',c=>{const u=need(c);return hoursOf(u.id)||{days:[],from:'16:00',to:'22:00'}});
route('POST','/me/hours',c=>{const u=need(c);if(u.account_type!=='helper')throw err(403,'تحديد الأوقات لمقدم الخدمة فقط');
  const days=[...new Set((Array.isArray(c.b.days)?c.b.days:[]).map(Number).filter(n=>Number.isInteger(n)&&n>=0&&n<=6))].sort();
  const from=String(c.b.from||''),to=String(c.b.to||'');if(days.length&&(hm(from)==null||hm(to)==null))throw err(400,'اكتب الوقت بصيغة صحيحة');
  if(days.length&&hm(to)-hm(from)<60)throw err(400,'يجب أن تكون نهاية الوقت بعد بدايته بساعة على الأقل');
  run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",'hours:'+u.id,JSON.stringify({days,from,to}));return{ok:1}});

// حالة الحجز في المحادثة: هل الطرف الآخر مشغول؟ وما مواعيده؟ وما آخر حجز بينهما؟
route('GET','/direct/(\\d+)/booking',c=>{const u=need(c),peer=+c.p[0];if(peer===u.id)throw err(400,'غير صالح');
  const b=get(`SELECT * FROM bookings WHERE ((client_id=? AND helper_id=?) OR (client_id=? AND helper_id=?)) ORDER BY id DESC LIMIT 1`,u.id,peer,peer,u.id);
  const peerHelper=isHelper(peer),busy=peerHelper&&busyWith(peer,u.id);
  return{busy,has_hours:peerHelper?!!hoursOf(peer):false,slots:busy?slotsFor(peer).map(s=>({slot:s,label:slotLabel(s)})):[],booking:view(b),i_am_helper:!!b&&b.helper_id===u.id}});

// العميل يطلب موعدًا
route('POST','/direct/(\\d+)/booking',c=>{const u=verified(c),helper=+c.p[0];if(helper===u.id)throw err(400,'غير صالح');if(!isHelper(helper))throw err(400,'الحجز مع مقدم خدمة فقط');if(blocked(u.id,helper))throw err(403,'لا يمكن التواصل مع هذا المستخدم');restricted(u.id);if(restrictedWhy(helper))throw err(400,'مقدم الخدمة غير متاح للمواعيد حاليًا');hitOr429('book|'+u.id,10);
  if(get(`SELECT 1 x FROM bookings WHERE client_id=? AND helper_id=? AND status IN ${ACTIVE}`,u.id,helper))throw err(409,'لديك طلب موعد قائم مع مقدم الخدمة');
  const slot=String(c.b.slot||'').trim(),ms=msOf(slot);if(!Number.isFinite(ms)||ms<Date.now()+30*60e3||ms>Date.now()+14*DAY)throw err(400,'اختر موعدًا صحيحًا خلال الأسبوعين القادمين');
  if(hoursOf(helper)&&!slotsFor(helper).includes(slot))throw err(400,'هذا الموعد لم يعد متاحًا، اختر موعدًا آخر');
  const id=Number(run("INSERT INTO bookings(client_id,helper_id,slot,status,last_reminder_at) VALUES(?,?,?,'pending',?)",u.id,helper,slot,Date.now()).lastInsertRowid);
  tell(helper,`📅 طلب موعد جديد من ${u.name}: ${slotLabel(slot)} (بعد انتهاء مهمتك الحالية). وافق أو ارفض أو اقترح وقتًا آخر.`,u.id);
  return{ok:1,booking:view(get('SELECT * FROM bookings WHERE id=?',id))}});

// مقدم الخدمة يرد: موافقة أو رفض أو اقتراح وقت آخر
route('POST','/bookings/(\\d+)/respond',c=>{const u=need(c),b=get('SELECT * FROM bookings WHERE id=?',+c.p[0]);if(!b)throw err(404,'الحجز غير موجود');if(b.helper_id!==u.id)throw err(403,'الرد لمقدم الخدمة فقط');if(b.status!=='pending')throw err(400,'تم الرد على هذا الطلب');
  const act=c.b.action;if(act!=='reject')restricted(u.id);
  if(act==='accept'){run("UPDATE bookings SET status='accepted',updated_at=datetime('now') WHERE id=?",b.id);tell(b.client_id,`✅ وافق ${u.name} على موعدك: ${slotLabel(b.slot)}`,u.id)}
  else if(act==='reject'){run("UPDATE bookings SET status='rejected',updated_at=datetime('now') WHERE id=?",b.id);tell(b.client_id,`اعتذر ${u.name} عن موعد ${slotLabel(b.slot)}. تستطيع اختيار موعد آخر أو مقدم خدمة آخر.`,u.id)}
  else if(act==='propose'){const s=String(c.b.slot||'').trim(),ms=msOf(s);if(!Number.isFinite(ms)||ms<Date.now()+30*60e3||ms>Date.now()+14*DAY)throw err(400,'اختر وقتًا صحيحًا خلال الأسبوعين القادمين');if(s===b.slot)throw err(400,'اختر وقتًا مختلفًا');
    run("UPDATE bookings SET status='proposed',proposed_slot=?,updated_at=datetime('now') WHERE id=?",s,b.id);tell(b.client_id,`🕒 اقترح ${u.name} موعدًا آخر: ${slotLabel(s)}. وافق عليه أو ارفضه من المحادثة.`,u.id)}
  else throw err(400,'إجراء غير صالح');
  ping(b.client_id,b.helper_id);return{ok:1,booking:view(get('SELECT * FROM bookings WHERE id=?',b.id))}});

// العميل يرد على الوقت المقترح، أو يلغي طلبه
route('POST','/bookings/(\\d+)/client',c=>{const u=need(c),b=get('SELECT * FROM bookings WHERE id=?',+c.p[0]);if(!b)throw err(404,'الحجز غير موجود');if(b.client_id!==u.id)throw err(403,'غير مسموح');
  const act=c.b.action;
  if(act==='cancel'){if(!['pending','proposed','accepted'].includes(b.status))throw err(400,'لا يمكن إلغاء هذا الحجز');run("UPDATE bookings SET status='cancelled',updated_at=datetime('now') WHERE id=?",b.id);tell(b.helper_id,`ألغى ${u.name} موعد ${slotLabel(b.proposed_slot||b.slot)}`,u.id)}
  else{if(b.status!=='proposed')throw err(400,'لا يوجد وقت مقترح');
    if(act==='accept'){run("UPDATE bookings SET status='accepted',slot=proposed_slot,updated_at=datetime('now') WHERE id=?",b.id);tell(b.helper_id,`✅ وافق ${u.name} على الموعد المقترح: ${slotLabel(b.proposed_slot)}`,u.id)}
    else if(act==='reject'){run("UPDATE bookings SET status='rejected',updated_at=datetime('now') WHERE id=?",b.id);tell(b.helper_id,`رفض ${u.name} الموعد المقترح`,u.id)}
    else throw err(400,'إجراء غير صالح')}
  ping(b.client_id,b.helper_id);return{ok:1,booking:view(get('SELECT * FROM bookings WHERE id=?',b.id))}});

// التذكير: كل دقيقتين على الجوال فقط ما دام الطلب بلا رد، وبعد 10 تذكيرات يُبلَّغ العميل
export const remindTick=(now=Date.now())=>{let n=0;for(const b of all("SELECT b.*,u.name cname FROM bookings b JOIN users u ON u.id=b.client_id WHERE b.status='pending' AND COALESCE(b.last_reminder_at,0)<=?",now-REMIND_MS)){
  if(b.reminders>=REMIND_MAX){run("UPDATE bookings SET status='expired',updated_at=datetime('now') WHERE id=?",b.id);tell(b.client_id,'لم يرد مقدم الخدمة على طلب الموعد. تستطيع اختيار موعد آخر أو مقدم خدمة آخر.',b.helper_id);ping(b.client_id,b.helper_id);continue}
  run('UPDATE bookings SET reminders=reminders+1,last_reminder_at=? WHERE id=?',now,b.id);try{pushTo(b.helper_id,`⏰ تذكير: ${b.cname} ينتظر ردك على موعد ${slotLabel(b.slot)}`,'#/direct/'+b.client_id)}catch{}n++}
  return n};
if(!process.env.NO_TIMERS)setInterval(()=>{try{remindTick()}catch(e){console.error('booking remind',e.message)}},Math.min(30e3,REMIND_MS/2)).unref?.();
