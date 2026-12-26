// تنبيه المدير تلقائيًا (إشعار + بريد) إذا ساءت صحة الخادم، بدل مراقبة لوحة «أداء الموقع» يدويًا.
// يفحص كل 5 دقائق، ولا يكرر نفس التنبيه قبل 6 ساعات.
import fs from 'node:fs';
import {all, notify, mailSpare, FILES_DIR} from './core.js';
import {snapshot} from './metrics.js';
const LAST=new Map(),GAP=6*3600e3;
const send=(key,text)=>{const t=Date.now();if(t-(LAST.get(key)||0)<GAP)return;LAST.set(key,t);
  for(const a of all("SELECT id FROM users WHERE role='admin' AND active=1"))try{notify(a.id,'⚠️ تنبيه الموقع: '+text,'#/manage/home')}catch{}};
export const checkHealth=()=>{
  const s=snapshot(),last=s.per_minute.slice(-10),req=last.reduce((a,b)=>a+b.req,0),err=last.reduce((a,b)=>a+b.err,0);
  if(req>=20&&err/req>=0.05)send('errors',`نسبة أخطاء الخادم ${Math.round(err/req*100)}% في آخر 10 دقائق. قد تكون هناك صفحة أو زر معطّل.`);
  if(s.memory.sys_pct>=85)send('memory',`ذاكرة الخادم ممتلئة ${s.memory.sys_pct}%. قد يبطؤ الموقع، وربما يحتاج ترقية الاستضافة.`);
  if(req>=20&&s.p95_ms>=3000)send('slow',`الموقع بطيء: أبطأ 5% من الطلبات تأخذ ${(s.p95_ms/1000).toFixed(1)} ثانية.`);
  if(!mailSpare())send('mail','استُهلك 70% من حصة البريد اليوم، فتوقفت رسائل الإشعارات حتى 3 فجرًا وبقي الباقي لرموز التفعيل. إذا تكرر التنبيه فالباقة المجانية لم تعد تكفي.');
  const disk=fs.statfsSync(FILES_DIR),gb=disk.bavail*disk.bsize/1e9;
  if(gb<3)send('disk',`بقي ${gb.toFixed(1)} جيجابايت فقط في قرص الخادم. إذا امتلأ توقف الموقع عن حفظ الطلبات والرسائل.`);
};
if(!process.env.NO_TIMERS)setInterval(()=>{try{checkHealth()}catch{}},5*60e3).unref();
