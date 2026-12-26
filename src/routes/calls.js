// المكالمة الصوتية داخل المحادثة. الصوت يمر بين الجهازين، أو عبر خادم coturn إذا تعذّر المباشر. هنا الإشارة فقط: لا يُسجَّل صوت ولا يُحفظ إلا سطر في المحادثة بالمدة
// shortcut: الحالة في ذاكرة الخادم فتنتهي المكالمات الجارية بإعادة التشغيل، تُنقل إلى القاعدة إذا صار الخادم أكثر من عملية واحدة
import crypto from 'node:crypto';
import {route, need, err, get, run, notify, notifyMessageMail, pushTo, ssePush, hitOr429, reach} from '../core.js';
import {CALL_TAG} from './messages.js';

const URLS=(process.env.TURN_URLS||'').split(/[\s,]+/).filter(u=>/^(stun|turn)s?:/.test(u));
const RING_MS=+process.env.CALL_RING_MS||45000,GONE_MS=40000;
export const callsOn=URLS.length>0; // من دون TURN_URLS لا زر ولا مكالمات
const calls=new Map(); // رقم المستخدم ← مكالمته الحالية، والطرفان يشيران إلى الكائن نفسه
export const inCall=uid=>calls.has(uid);

// بيانات دخول مؤقتة لخادم coturn (use-auth-secret): صالحة 6 ساعات، ولا يخرج السر نفسه إلى المتصفح
const ice=uid=>{const pick=k=>URLS.filter(u=>u.startsWith(k)),stun=pick('stun'),turn=pick('turn'),username=Math.floor(Date.now()/1000)+21600+':'+uid;
  return[...(stun.length?[{urls:stun}]:[]),...(turn.length&&process.env.TURN_SECRET?[{urls:turn,username,credential:crypto.createHmac('sha1',process.env.TURN_SECRET).update(username).digest('base64')}]:[])]};
// وصف الصوت كما كتبه متصفح الطرف الآخر: قناة صوت واحدة، بلا صورة ولا ملفات
const sdp=v=>{v=String(v||'');if(v.length>20000||!/^v=0\r?\n/.test(v)||!/^m=audio /m.test(v)||v.match(/^m=/gm).length>1)throw err(400,'بيانات غير صالحة');return v};

const close=(k,declined)=>{if(k.done)return;k.done=true;clearTimeout(k.timer);for(const x of[k.a,k.b])if(calls.get(x)===k)calls.delete(x);
  const s=k.up?Math.round((Date.now()-k.up)/1000):0;
  run('INSERT INTO direct_messages(from_id,to_id,body) VALUES(?,?,?)',k.a,k.b,CALL_TAG+(k.up?`مكالمة صوتية، المدة ${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`:k.answer?'مكالمة لم تكتمل':'مكالمة لم يُرد عليها'));
  if(!k.answer&&!declined){notify(k.b,`مكالمة لم ترد عليها من ${k.name}`,'#/direct/'+k.a,{mail:false,tag:'call'});notifyMessageMail(k.b,{id:k.a,name:k.name,account_type:k.type})}
  for(const[x,y]of[[k.a,k.b],[k.b,k.a]]){ssePush(x,'call',k.id);ssePush(x,'chat',y)}};
const later=(k,ms,due)=>{clearTimeout(k.timer);k.timer=setInterval(()=>{try{if(due())close(k)}catch(e){console.error('call:',e.message)}},ms);k.timer.unref()};

// قرار المالك: الاتصال يفتح بعد أن يضغط مقدم الخدمة «وصلت»، ويبقى حتى تنتهي المهمة
const OPEN="status='agreed' AND task_state IN ('arrived','finish_requested') LIMIT 1";
const arrived=(a,b)=>!!get(`SELECT 1 x FROM agreements WHERE ((a_id=? AND b_id=?) OR (a_id=? AND b_id=?)) AND ${OPEN}`,a,b,b,a);
const mayCall=id=>!!get(`SELECT 1 x FROM agreements WHERE (a_id=? OR b_id=?) AND ${OPEN}`,id,id);
route('POST','/direct/(\\d+)/call',c=>{if(!callsOn)throw err(404,'المكالمات غير مفعّلة');
  const u=need(c),peer=+c.p[0];reach(u,peer);if(!arrived(u.id,peer))throw err(403,'الاتصال يفتح بعد أن يضغط مقدم الخدمة «وصلت»');
  const offer=sdp(c.b.offer);
  if(calls.has(u.id))throw err(409,'أنت في مكالمة الآن');if(calls.has(peer))throw err(409,'الطرف الآخر في مكالمة أخرى، حاول بعد قليل');
  hitOr429('call|'+u.id,20);
  const k={id:crypto.randomInt(1,2**47),a:u.id,b:peer,name:u.name,type:u.account_type,offer,seen:Date.now()};
  const push=ttl=>pushTo(peer,`مكالمة واردة من ${u.name}`,'#/direct/'+u.id,{ttl,tag:'call'});
  // لا صفحة مفتوحة عنده ولا إشعارات جوال: لا يُترك المتصل ينتظر رنينًا لا يسمعه أحد
  if(!(ssePush(peer,'call',k.id)+push(Math.ceil(RING_MS/1000)))){close(k);return{offline:1}}
  // الجوال المقفل يصدر للإشعار صوتًا واحدًا قصيرًا، فيُعاد كل 5 ثوانٍ حتى الرد. ومن يسمع الرنة في التطبيق المفتوح (loud) لا يُعاد له
  let n=1;calls.set(u.id,k);calls.set(peer,k);later(k,RING_MS/9,()=>n++>=9||(Date.now()-k.loud<4000||push(5),false));return{id:k.id}});
// ring يسمعها المطلوب، وback يسمعها المتصل. من هنا لا من الملفات الثابتة لأن الآيفون يطلب الصوت أجزاءً (Range)
route('GET','/call/(ring|back)\\.mp3',c=>({file:new URL(`../../public/${c.p[0]}.mp3`,import.meta.url),mime:'audio/mpeg',cache:'public, max-age=86400'}));
// on: الجهاز الذي عليه المكالمة يثبت أنه موجود. up: وصل الصوت، ومنها تُحسب المدة. loud: الرنة مسموعة الآن في صفحة أمام المطلوب
route('GET','/call',c=>{const u=need(c),k=calls.get(u.id);if(!k)return{ice:callsOn&&c.q.ice&&mayCall(u.id)?ice(u.id):[],call:null};
  if(+c.q.on===k.id){k.seen=Date.now();if(c.q.up&&k.answer)k.up??=Date.now()}else if(c.q.loud&&k.b===u.id)k.loud=Date.now();
  const out=k.a===u.id,p=get("SELECT id,name,(SELECT value FROM settings WHERE key='avatar:'||users.id) avatar FROM users WHERE id=?",out?k.b:k.a);
  return{ice:k.up?[]:ice(u.id),call:{id:k.id,out,on:!!k.answer,peer:p,sdp:k.up?null:(out?k.answer:k.offer)||null}}});
route('POST','/call/(\\d+)/answer',c=>{const k=calls.get(need(c).id);if(!k||k.id!==+c.p[0])throw err(404,'انتهت المكالمة');if(k.b!==c.u.id)throw err(403,'غير مسموح');if(k.answer)throw err(409,'رددت على المكالمة من جهاز آخر');
  k.answer=sdp(c.b.answer);k.seen=Date.now();later(k,10000,()=>Date.now()-k.seen>GONE_MS);for(const x of[k.a,k.b])ssePush(x,'call',k.id);return{ok:1}});
route('POST','/call/(\\d+)/end',c=>{const u=need(c),k=calls.get(u.id);if(k&&k.id===+c.p[0])close(k,u.id===k.b);return{ok:1}});
