// تحديد الدولة والمدينة التقريبية لعنوان IP من قاعدة MaxMind DB محلية (مثل DB-IP City Lite).
// القاعدة لا تُرفع مع الكود؛ مكانها GEO_DB أو /var/data/musleh/geo/city.mmdb. إن لم توجد يرجع null بهدوء.
// يقرأ الملف بالأجزاء (صفحات 4KB مخزّنة مؤقتًا) بدل تحميله كاملًا في الذاكرة.
import fs from 'node:fs';
import net from 'node:net';

const PAGE=4096,MAX_PAGES=3000;
let DB;// undefined: لم نحاول بعد، null: غير متوفرة
const open=()=>{
  if(DB!==undefined)return DB;
  DB=null;
  const file=process.env.GEO_DB||'/var/data/musleh/geo/city.mmdb';
  try{
    const fd=fs.openSync(file,'r'),size=fs.fstatSync(fd).size,pages=new Map();
    const page=n=>{let p=pages.get(n);if(p)return p;if(pages.size>MAX_PAGES)pages.clear();p=Buffer.alloc(PAGE);fs.readSync(fd,p,0,PAGE,n*PAGE);pages.set(n,p);return p};
    const byte=o=>page(Math.floor(o/PAGE))[o%PAGE];
    const bytes=(o,len)=>{const b=Buffer.alloc(len);for(let i=0;i<len;i++)b[i]=byte(o+i);return b};
    // البحث عن علامة البيانات الوصفية في آخر 128KB
    const tailLen=Math.min(size,131072),tail=Buffer.alloc(tailLen);fs.readSync(fd,tail,0,tailLen,size-tailLen);
    const mark=Buffer.from([0xAB,0xCD,0xEF,...Buffer.from('MaxMind.com')]);const mi=tail.lastIndexOf(mark);if(mi<0)throw new Error('bad mmdb');
    const db={byte,bytes,size};
    const metaStart=size-tailLen+mi+mark.length;
    const meta=decode(db,metaStart,metaStart)[0];
    const recBits=meta.record_size,nodes=meta.node_count,ipv=meta.ip_version;
    const nodeBytes=recBits*2/8,searchSize=nodes*nodeBytes,dataStart=searchSize+16;
    const rec=(node,bit)=>{const o=node*nodeBytes;
      if(recBits===24){const b=o+bit*3;return (byte(b)<<16)|(byte(b+1)<<8)|byte(b+2)}
      if(recBits===28){if(bit===0)return ((byte(o+3)&0xF0)<<20)|(byte(o)<<16)|(byte(o+1)<<8)|byte(o+2);return ((byte(o+3)&0x0F)<<24)|(byte(o+4)<<16)|(byte(o+5)<<8)|byte(o+6)}
      const b=o+bit*4;return ((byte(b)<<24)>>>0)+(byte(b+1)<<16)+(byte(b+2)<<8)+byte(b+3)};
    let v4start=0;if(ipv===6){let n=0;for(let i=0;i<96&&n<nodes;i++)n=rec(n,0);v4start=n}
    DB={db,rec,nodes,dataStart,searchSize,v4start,ipv};
  }catch{DB=null}
  return DB;
};

// فك ترميز قيمة MaxMind DB؛ base: بداية قسم البيانات للمؤشرات
function decode(db,off,base){
  const {byte,bytes}=db;
  const ctrl=byte(off++);let type=ctrl>>5;
  if(type===1){// مؤشر
    const ss=(ctrl>>3)&3,v=ctrl&7;let p;
    if(ss===0){p=(v<<8)|byte(off);off+=1}
    else if(ss===1){p=((v<<16)|(byte(off)<<8)|byte(off+1))+2048;off+=2}
    else if(ss===2){p=((v<<24)|(byte(off)<<16)|(byte(off+1)<<8)|byte(off+2))+526336;off+=3}
    else{p=((byte(off)<<24)>>>0)+(byte(off+1)<<16)+(byte(off+2)<<8)+byte(off+3);off+=4}
    return [decode(db,base+p,base)[0],off];
  }
  if(type===0){type=7+byte(off++)}
  let len=ctrl&31;
  if(len===29){len=29+byte(off++)}else if(len===30){len=285+((byte(off)<<8)|byte(off+1));off+=2}else if(len===31){len=65821+((byte(off)<<16)|(byte(off+1)<<8)|byte(off+2));off+=3}
  switch(type){
    case 2:return [bytes(off,len).toString('utf8'),off+len];
    case 3:return [bytes(off,8).readDoubleBE(0),off+8];
    case 4:return [bytes(off,len),off+len];
    case 5:case 6:case 9:case 10:{let n=0;for(let i=0;i<len;i++)n=n*256+byte(off+i);return [n,off+len]}
    case 8:{let n=0;for(let i=0;i<len;i++)n=(n<<8)|byte(off+i);return [n|0,off+len]}
    case 7:{const o={};for(let i=0;i<len;i++){let k,v;[k,off]=decode(db,off,base);[v,off]=decode(db,off,base);o[k]=v}return [o,off]}
    case 11:{const a=[];for(let i=0;i<len;i++){let v;[v,off]=decode(db,off,base);a.push(v)}return [a,off]}
    case 14:return [len!==0,off];
    case 15:return [bytes(off,4).readFloatBE(0),off+4];
    default:return [null,off+len];
  }
}

const ipBits=ip=>{
  if(net.isIPv4(ip))return ip.split('.').flatMap(x=>{const n=+x;return Array.from({length:8},(_,i)=>(n>>(7-i))&1)});
  if(net.isIPv6(ip)){const m=ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);if(m)return ipBits(m[1]);
    let [h,t]=ip.split('::');const hs=h?h.split(':'):[],ts=t!==undefined&&t?t.split(':'):[];const groups=t===undefined?hs:[...hs,...Array(8-hs.length-ts.length).fill('0'),...ts];
    return groups.flatMap(g=>{const n=parseInt(g||'0',16);return Array.from({length:16},(_,i)=>(n>>(15-i))&1)})}
  return null;
};

const nameOf=o=>o?.names?.ar||o?.names?.en||null;
let regionAr;try{regionAr=new Intl.DisplayNames(['ar'],{type:'region'})}catch{}
const CITY_AR={riyadh:'الرياض',jeddah:'جدة',mecca:'مكة المكرمة',makkah:'مكة المكرمة',medina:'المدينة المنورة',dammam:'الدمام',khobar:'الخبر','al khobar':'الخبر',dhahran:'الظهران',qatif:'القطيف','al qatif':'القطيف',jubail:'الجبيل','al jubail':'الجبيل',hofuf:'الأحساء','al hofuf':'الأحساء','al-hofuf':'الأحساء','al mubarraz':'الأحساء',taif:'الطائف',tabuk:'تبوك',buraidah:'بريدة',buraydah:'بريدة',unaizah:'عنيزة',hail:'حائل',abha:'أبها','khamis mushait':'خميس مشيط',najran:'نجران',jazan:'جازان',jizan:'جازان',yanbu:'ينبع','al kharj':'الخرج','hafar al-batin':'حفر الباطن','hafr al batin':'حفر الباطن',arar:'عرعر',sakakah:'سكاكا','ras tanura':'رأس تنورة',saihat:'سيهات',abqaiq:'بقيق',dubai:'دبي','abu dhabi':'أبوظبي',kuwait:'الكويت','kuwait city':'الكويت',manama:'المنامة',doha:'الدوحة',muscat:'مسقط',cairo:'القاهرة',amman:'عمّان'};
const cityAr=n=>{if(!n)return null;const k=n.replace(/\s*\(.*\)\s*$/,'').trim();return CITY_AR[k.toLowerCase()]||k};
// يرجع {country:'SA', country_name:'السعودية', city:'الدمام'} أو null
export const lookupGeo=ip=>{
  const g=open();if(!g)return null;
  const bits=ipBits(String(ip||''));if(!bits)return null;
  try{
    let node=bits.length===32&&g.ipv===6?g.v4start:0;
    for(let i=0;i<bits.length&&node<g.nodes;i++)node=g.rec(node,bits[i]);
    if(node<=g.nodes)return null;
    const off=node-g.nodes-16+g.searchSize+16;
    const r=decode(g.db,off,g.dataStart)[0];
    const cc=r?.country?.iso_code||null;let cn=null;try{cn=cc&&regionAr?regionAr.of(cc):null}catch{}return {country:cc,country_name:cn||nameOf(r?.country),city:cityAr(nameOf(r?.city))};
  }catch{return null}
};
export const geoReady=()=>!!open();
