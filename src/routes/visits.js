// زيارات الموقع: زائر واحد لكل يوم (بتوقيت السعودية)، مع الدولة والمدينة التقريبية.
// لا يُحفظ عنوان IP: المعرّف بصمة HMAC لا يمكن عكسها، تتغير كل يوم.
import {route, db, get, all, run, hitOr429, macOf} from '../core.js';
import {lookupGeo} from '../geo.js';
import {cityAr} from '../city-ar.js';
db.exec(`CREATE TABLE IF NOT EXISTS site_visits(day TEXT NOT NULL,vid TEXT NOT NULL,country TEXT,country_name TEXT,city TEXT,at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(day,vid));
CREATE INDEX IF NOT EXISTS idx_site_visits_day ON site_visits(day);`);
// مصدر الإعلان (من رابط الحملة) يُحفظ عندنا فقط مع الزيارة والحساب، ولا يُرسل شيء إلى شركات الإعلانات
for(const t of ['site_visits','users'])for(const col of ['ad_source','ad_campaign'])if(!db.prepare('SELECT 1 x FROM pragma_table_info(?) WHERE name=?').get(t,col))db.exec(`ALTER TABLE ${t} ADD COLUMN ${col} TEXT`);
const adOf=b=>{const source=String(b.ad_source||'').toLowerCase();if(!/^[a-z0-9_-]{2,30}$/.test(source))return null;return{source,campaign:String(b.ad_campaign||'').replace(/[^\p{L}\p{N} _.-]/gu,'').trim().slice(0,60)}};
export const saveAdSource=(id,b)=>{const ad=adOf(b);if(ad)run('UPDATE users SET ad_source=?,ad_campaign=? WHERE id=?',ad.source,ad.campaign,id)};
const BOT=/bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|whatsapp|telegram/i;
export const ksaDay=(offsetDays=0)=>new Date(Date.now()+3*3600e3-offsetDays*864e5).toISOString().slice(0,10);
let regionAr;try{regionAr=new Intl.DisplayNames(['ar'],{type:'region'})}catch{}
route('POST','/visit',c=>{
  const ua=String(c.ua||'');if(!ua||BOT.test(ua))return{ok:1};
  hitOr429('visit:'+c.net,60);
  const day=ksaDay(),vid=macOf('visit|'+day+'|'+c.ip+'|'+ua).slice(0,32);
  const ad=adOf(c.b);
  // الزائر المعدود اليوم إذا رجع من إعلان: تُنسب زيارته إلى الإعلان ولا يُعدّ مرتين
  if(get('SELECT 1 x FROM site_visits WHERE day=? AND vid=?',day,vid)){if(ad)run('UPDATE site_visits SET ad_source=?,ad_campaign=? WHERE day=? AND vid=? AND ad_source IS NULL',ad.source,ad.campaign,day,vid);return{ok:1}}
  const geo=lookupGeo(c.ip)||{};
  const cf=String(c.hdr?.['cf-ipcountry']||'').toUpperCase();
  const country=geo.country||(/^[A-Z]{2}$/.test(cf)&&cf!=='XX'&&cf!=='T1'?cf:null);
  let country_name=geo.country_name||null;if(!country_name&&country){try{country_name=regionAr?.of(country)||country}catch{country_name=country}}
  const cityHdr=String(c.hdr?.['cf-ipcity']||'').slice(0,80)||null;
  run('INSERT OR IGNORE INTO site_visits(day,vid,country,country_name,city,ad_source,ad_campaign) VALUES(?,?,?,?,?,?,?)',day,vid,country,country_name,geo.city||cityHdr,ad?.source??null,ad?.campaign??null);
  return{ok:1};
});
// زوار كل يوم من القائمة، ومجموع الفترة السابقة بالطول نفسه (لبطاقة الزوار والرسم في رئيسية الإدارة)
export const visitorsTrend=(dayList,days)=>{
  const m=new Map(all('SELECT day,COUNT(*) n FROM site_visits WHERE day>=? GROUP BY day',dayList[0]).map(r=>[r.day,r.n]));
  return{series:dayList.map(d=>m.get(d)||0),prev:get('SELECT COUNT(*) n FROM site_visits WHERE day>=? AND day<?',ksaDay(days*2-1),ksaDay(days-1)).n};
};
// نتيجة كل حملة: زوارها، ثم من سجّل عميلًا، ثم من راسل محلًا (التسجيل بتوقيت السعودية)
const adsSummary=from=>{
  const m=new Map(),row=r=>{const k=r.source+'|'+r.campaign;if(!m.has(k))m.set(k,{source:r.source,campaign:r.campaign,visits:0,signups:0,contacted:0});return m.get(k)};
  for(const r of all("SELECT ad_source source,COALESCE(ad_campaign,'') campaign,COUNT(*) n FROM site_visits WHERE day>=? AND ad_source IS NOT NULL GROUP BY 1,2",from))row(r).visits=r.n;
  for(const r of all("SELECT ad_source source,COALESCE(ad_campaign,'') campaign,COUNT(*) n,SUM(EXISTS(SELECT 1 FROM direct_messages d WHERE d.from_id=users.id)) c FROM users WHERE ad_source IS NOT NULL AND account_type='client' AND created_at>=datetime(?,'-3 hours') GROUP BY 1,2",from))Object.assign(row(r),{signups:r.n,contacted:r.c});
  return[...m.values()].sort((x,y)=>y.signups-x.signups||y.visits-x.visits).slice(0,30);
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
  return{total,countries,cities,ads:adsSummary(from)};
};
