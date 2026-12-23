// زيارات الموقع: زائر واحد لكل يوم (بتوقيت السعودية)، مع الدولة والمدينة التقريبية.
// لا يُحفظ عنوان IP: المعرّف بصمة HMAC لا يمكن عكسها، تتغير كل يوم.
import {route, db, get, all, run, hitOr429, macOf} from '../core.js';
import {lookupGeo} from '../geo.js';
import {cityAr} from '../city-ar.js';
db.exec(`CREATE TABLE IF NOT EXISTS site_visits(day TEXT NOT NULL,vid TEXT NOT NULL,country TEXT,country_name TEXT,city TEXT,at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(day,vid));
CREATE INDEX IF NOT EXISTS idx_site_visits_day ON site_visits(day);`);
const BOT=/bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|whatsapp|telegram/i;
export const ksaDay=(offsetDays=0)=>new Date(Date.now()+3*3600e3-offsetDays*864e5).toISOString().slice(0,10);
let regionAr;try{regionAr=new Intl.DisplayNames(['ar'],{type:'region'})}catch{}
route('POST','/visit',c=>{
  const ua=String(c.ua||'');if(!ua||BOT.test(ua))return{ok:1};
  hitOr429('visit:'+c.net,60);
  const day=ksaDay(),vid=macOf('visit|'+day+'|'+c.ip+'|'+ua).slice(0,32);
  if(get('SELECT 1 x FROM site_visits WHERE day=? AND vid=?',day,vid))return{ok:1};
  const geo=lookupGeo(c.ip)||{};
  const cf=String(c.hdr?.['cf-ipcountry']||'').toUpperCase();
  const country=geo.country||(/^[A-Z]{2}$/.test(cf)&&cf!=='XX'&&cf!=='T1'?cf:null);
  let country_name=geo.country_name||null;if(!country_name&&country){try{country_name=regionAr?.of(country)||country}catch{country_name=country}}
  const cityHdr=String(c.hdr?.['cf-ipcity']||'').slice(0,80)||null;
  run('INSERT OR IGNORE INTO site_visits(day,vid,country,country_name,city) VALUES(?,?,?,?,?)',day,vid,country,country_name,geo.city||cityHdr);
  return{ok:1};
});
// زوار كل يوم من القائمة، ومجموع الفترة السابقة بالطول نفسه (لبطاقة الزوار والرسم في رئيسية الإدارة)
export const visitorsTrend=(dayList,days)=>{
  const m=new Map(all('SELECT day,COUNT(*) n FROM site_visits WHERE day>=? GROUP BY day',dayList[0]).map(r=>[r.day,r.n]));
  return{series:dayList.map(d=>m.get(d)||0),prev:get('SELECT COUNT(*) n FROM site_visits WHERE day>=? AND day<?',ksaDay(days*2-1),ksaDay(days-1)).n};
};
// ملخص الزوار لفترة: days=1 يعني اليوم فقط (منذ منتصف الليل بتوقيت السعودية)
export const visitorsSummary=days=>{
  const from=ksaDay(days-1);
  const total=get('SELECT COUNT(*) n FROM site_visits WHERE day>=?',from).n;
  const countries=all(`SELECT COALESCE(country_name,'غير معروف') name,COUNT(*) n FROM site_visits WHERE day>=? GROUP BY name ORDER BY n DESC LIMIT 15`,from);
  let cities=all(`SELECT COALESCE(city,'غير معروفة') name,COALESCE(country_name,'') country,COUNT(*) n FROM site_visits WHERE day>=? GROUP BY name,country ORDER BY n DESC LIMIT 60`,from);
  // يترجم الأسماء القديمة المحفوظة بالإنجليزي ويدمج المكرر بعد الترجمة
  const merged=new Map();for(const r of cities){const name=cityAr(r.name)||r.name,key=name+'|'+r.country,p=merged.get(key);if(p)p.n+=r.n;else merged.set(key,{...r,name})}
  cities=[...merged.values()].sort((x,y)=>y.n-x.n).slice(0,20);
  return{total,countries,cities};
};
