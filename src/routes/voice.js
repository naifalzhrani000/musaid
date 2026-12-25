// الرسالة الصوتية تُحوَّل إلى نص داخل الخادم قبل أن تصل للطرف الآخر. إذا قيل فيها رقم تواصل لا تصل، وتُنبَّه الإدارة
// الحال في settings بلا جدول جديد: voice:<رقم المرفق> = <رقم المستلم>|<الحال>، والمرسل هو صاحب المرفق. الحال: wait ينتظر، held فيه رقم، long طويل، bad لا يُقرأ
import {execFile} from 'node:child_process';
import {all, get, run, err, tx, fileAt, normAr, notify, ssePush, reach} from '../core.js';
import {heardNumber} from '../ai/text.js';
import {raise} from '../ai/kernel.js';

// برنامج يستقبل مسار الملف ونوعه ويطبع النص (src/voice-text.sh). من دونه تصل الرسائل الصوتية كما كانت، بلا نص
const CMD=(process.env.VOICE_TEXT_CMD||'').split(' ').filter(Boolean),STAY={4:'long',5:'bad'},WHY={held:'فيه رقم تواصل',long:'مدته طويلة',bad:'تعذّرت قراءته'};
export const voiceOn=CMD.length>0;
// لا تُمرَّر مفاتيح الخادم إلى البرنامج
const ENV={PATH:process.env.PATH,LANG:'C.UTF-8',SystemRoot:process.env.SystemRoot,TEMP:process.env.TEMP};
// عبارات يكتبها النموذج من نفسه عندما لا يكون في المقطع كلام
const SILENCE=/^(?:ترجمه )?(?:نانسي قنقر|اشتركوا في القناه|شكرا (?:للمشاهده|علي المشاهده)|موسيقي)$/;
const hear=a=>new Promise(ok=>execFile(CMD[0],[...CMD.slice(1),fileAt(a.id),a.mime],{timeout:+process.env.VOICE_TEXT_MS||360000,killSignal:'SIGKILL',maxBuffer:1e6,windowsHide:true,env:ENV},(e,out)=>{
  const text=String(out||'').replace(/\s+/g,' ').trim();ok(e?{stay:STAY[e.code],fail:e}:{text:SILENCE.test(normAr(text).replace(/[^\p{L} ]/gu,'').trim())?'':text})}));

const row=key=>get('SELECT value FROM settings WHERE key=?',key)?.value||'';
const drop=key=>{run('DELETE FROM settings WHERE key=?',key);run('DELETE FROM attachments WHERE id=? AND id NOT IN (SELECT attachment_id FROM direct_messages WHERE attachment_id IS NOT NULL)',+key.slice(6))};
let deliver;const queue=[];let now='';
const one=async key=>{
  const v=row(key),to=+v.split('|')[0],att=()=>get('SELECT id,user_id,mime FROM attachments WHERE id=?',+key.slice(6));
  if(!v.endsWith('|wait'))return;let a=att();if(!a)return drop(key);
  const r=voiceOn?await hear(a):{text:''};
  a=att();if(!a||row(key)!==v)return; // حذفها صاحبها أثناء الانتظار
  const from=get('SELECT id,name,role,account_type FROM users WHERE id=?',a.user_id);
  const stay=s=>{run('UPDATE settings SET value=? WHERE key=?',to+'|'+s,key);notify(from.id,'لم يصل مقطعك الصوتي: '+WHY[s],'#/direct/'+to,{mail:false});ssePush(from.id,'chat',to)};
  if(r.fail&&r.stay!=='long'){console.error('voice:',String(r.fail.message).slice(0,300));const bad=!!r.stay;raise('guard',{kind:'voice_text_down',severity:bad?'medium':'high',subject_type:'user',subject_id:from.id,title:bad?'مقطع صوتي لم يُقرأ':'تحويل الصوت إلى نص لا يعمل',reason:bad?'لم يصل المقطع إلى الطرف الآخر لأن البرنامج لم يقرأه. إذا تكرر فراجع برنامج التحويل على الخادم.':'وصل مقطع صوتي إلى الطرف الآخر دون نص ودون فحص الأرقام. راجع برنامج التحويل على الخادم.',evidence:{attachment_id:a.id},dedupe:'voicedown:'+(bad?'bad:':'')+new Date().toISOString().slice(0,10)})}
  if(r.stay)return stay(r.stay);
  if(!r.fail&&heardNumber(r.text)>=0){stay('held');const at=Math.max(0,heardNumber(r.text)-150),name=get('SELECT name FROM users WHERE id=?',to)?.name||'';
    raise('guard',{kind:'voice_number',severity:'high',subject_type:'user',subject_id:from.id,title:`رقم تواصل في رسالة صوتية من ${from.name}`,reason:`لم يصل المقطع إلى ${name}. النص كما سمعه البرنامج: «${r.text.slice(at,at+400)}»`,evidence:{users:[from.id,to],attachment_id:a.id},dedupe:'voice:'+a.id});return}
  try{reach(from,to)}catch{return drop(key)} // حُظر أو أُغلق الحساب أثناء الانتظار
  tx(()=>{run('DELETE FROM settings WHERE key=?',key);deliver(from,to,(r.text||'').slice(0,3000)||'مرفق',a.id)});ssePush(from.id,'chat',to);ssePush(to,'chat',from.id);
};
const work=async()=>{if(now)return;while((now=queue.shift()||'')){try{await one(now)}catch(e){console.error('voice:',e.message)}}};
const add=key=>{if(key!==now&&!queue.includes(key))queue.push(key);work()};
// ما بقي ينتظر بعد إعادة تشغيل يُكمَل، وما لم يُرسل يُحذف مع ملفه بعد 30 يومًا
const tidy=()=>{try{for(const r of all("SELECT s.key,s.value,a.id,a.created_at<datetime('now','-30 days') old FROM settings s LEFT JOIN attachments a ON a.id=CAST(substr(s.key,7) AS INT) WHERE s.key>='voice:' AND s.key<'voice;'"))if(!r.id||r.old)drop(r.key);else if(r.value.endsWith('|wait'))add(r.key)}catch(e){console.error('voice:',e.message)}};
export const startVoice=f=>{deliver=f;setImmediate(tidy);setInterval(tidy,600e3).unref()};
// المقاطع تُفحص واحدًا بعد الآخر، فلا يملأ مرسل واحد الطابور على غيره
export const sendVoice=(uid,to,id)=>{if(get("SELECT COUNT(*) n FROM settings s JOIN attachments a ON a.id=CAST(substr(s.key,7) AS INT) WHERE s.key>='voice:' AND s.key<'voice;' AND a.user_id=? AND s.value LIKE '%|wait'",uid).n>=5)throw err(429,'انتظر حتى تصل مقاطعك السابقة');
if(!run('INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)','voice:'+id,to+'|wait').changes)throw err(409,'هذا المقطع أُرسل من قبل');add('voice:'+id)};
// مقاطع المرسل التي لم تصل بعد: تظهر له وحده في محادثته، برقم سالب لأنها ليست رسائل
export const myVoice=(uid,peer)=>all("SELECT -a.id id,a.user_id from_id,'' body,a.id attachment_id,a.created_at,a.mime,substr(s.value,instr(s.value,'|')+1) voice FROM settings s JOIN attachments a ON a.id=CAST(substr(s.key,7) AS INT) WHERE s.key>='voice:' AND s.key<'voice;' AND a.user_id=? AND s.value LIKE ?||'|%' ORDER BY a.id",uid,String(peer));
export const dropVoice=(uid,id)=>{const key='voice:'+id;if(!row(key)||get('SELECT user_id u FROM attachments WHERE id=?',id)?.u!==uid)throw err(404,'الرسالة غير موجودة');drop(key)};
