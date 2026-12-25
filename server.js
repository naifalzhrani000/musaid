import {SKILL_SEED, ASSIST_CITIES, CANCEL_REASONS} from './data.js';
import {record as recordMetric} from './src/metrics.js';
import {DatabaseSync} from 'node:sqlite';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';
import net from 'node:net';
const apiHits=new Map(),uploads=new Map();
const INDEX_RAW=fs.readFileSync(new URL('./public/index.html',import.meta.url),'utf8');const INDEX_HTML=()=>{const b=(process.env.APP_URL||'').replace(/\/$/,'');let h=b?INDEX_RAW.replace('content="/og.png"',`content="${b}/og.png"`):INDEX_RAW;/* رابط كل ملف ثابت يتغير مع محتواه: يمنع بقاء نسخة قديمة في كاش المتصفح أو Cloudflare */return h.replace(/(src|href)="\/(app\.css|app\.js|splash\.js|qr\.js|lang-boot\.js|i18n-en\.js)"/g,(m,a,f)=>`${a}="/${f}?v=${STATIC['/'+f].etag.replace(/"/g,'')}"`)/* والأيقونات كذلك: سفاري يحفظ الأيقونة برابطها، فبقي يعرض الشعار القديم */.replace(/href="(\/(?:logo|icon-192)\.png)"/g,(m,f)=>`href="${f}?v=${crypto.createHash('sha1').update(fileMem(f)).digest('hex').slice(0,16)}"`)};
const MEM=new Map();const fileMem=rel=>{let b=MEM.get(rel);if(!b){b=fs.readFileSync(new URL('./public'+rel,import.meta.url));MEM.set(rel,b)}return b};
// صفحة index: تُجهَّز مضغوطة مع ETag مرة واحدة (وتُعاد فقط إذا تغيّر APP_URL)
const IDX={base:null};const indexEntry=()=>{const b=(process.env.APP_URL||'').replace(/\/$/,'');if(IDX.base!==b){const html=Buffer.from(INDEX_HTML(),'utf8');Object.assign(IDX,{base:b,html,gz:zlib.gzipSync(html,{level:9}),etag:'"'+crypto.createHash('sha1').update(html).digest('hex').slice(0,16)+'"'})}return IDX};
const STATIC={};for(const f of ['app.css','app.js','admin.js','admin.css','regions.js','calls.js','splash.js','qr.js','lang-boot.js','i18n-en.js']){const body=fs.readFileSync(new URL('./public/'+f,import.meta.url));STATIC['/'+f]={type:f.endsWith('.css')?'text/css; charset=utf-8':'application/javascript; charset=utf-8',body,gz:zlib.gzipSync(body,{level:9}),etag:'"'+crypto.createHash('sha1').update(body).digest('hex').slice(0,16)+'"'}};
/* app.js يحمّل admin.js وadmin.css وregions.js وcalls.js ديناميكيًا: نُلحق بصمة كل ملف برابطه عند التشغيل */{const A=STATIC['/app.js'],body=Buffer.from(['/admin.js','/admin.css','/regions.js','/calls.js'].reduce((t,f)=>t.replace('="'+f+'"','="'+f+'?v='+STATIC[f].etag.replace(/"/g,'')+'"'),A.body.toString('utf8')),'utf8');Object.assign(A,{body,gz:zlib.gzipSync(body,{level:9}),etag:'"'+crypto.createHash('sha1').update(body).digest('hex').slice(0,16)+'"'})}
import {PORT, db, err, userOf, netKey, R, get, pushCfg, pushKeyProblem, vacuumTo, backupTo, FILES_DIR, sweepFiles, ssePush, cityStatus, openedCities} from './src/core.js';
import {pipeline} from 'node:stream';
// اسم الكوكي مثبّت في بداية الاسم: لا يطابق مثل xsid أو mysid
const sidOf=req=>/(?:^|;\s*)sid=(\w+)/.exec(req.headers.cookie||'')?.[1];
import './src/routes/messages.js';
import './src/routes/calls.js';
import './src/routes/booking.js';
import './src/routes/shared.js';
import {PHONE_TAKEN} from './src/routes/account.js';
import './src/routes/oauth.js';
import './src/routes/follow.js';
import './src/routes/regions.js';
import './src/routes/accounting.js';
import './src/routes/discounts.js';
import './src/routes/admin.js';
import './src/routes/visits.js';
import './src/health-alert.js';
import './src/routes/ai.js';
import './src/routes/tiktok.js';
import './src/routes/youtube.js';
import {startScheduler as startAi} from './src/ai/center.js';
// ---- عنوان العميل: لا يُقرأ من الرأس إلا خلف وكيل موثوق (TRUST_PROXY=1) ----
const TRUST_PROXY=process.env.TRUST_PROXY==='1';
// CF_PROXY=1: نقرأ cf-connecting-ip فقط إذا جاء الاتصال فعلًا من عنوان Cloudflare، وإلا يستطيع أي أحد كتابة الترويسة بنفسه
// النطاقات من https://www.cloudflare.com/ips/ (راجعها عند تحديث Cloudflare لها)
const CF_NETS=new net.BlockList();for(const s of ['173.245.48.0/20','103.21.244.0/22','103.22.200.0/22','103.31.4.0/22','141.101.64.0/18','108.162.192.0/18','190.93.240.0/20','188.114.96.0/20','197.234.240.0/22','198.41.128.0/17','162.158.0.0/15','104.16.0.0/13','104.24.0.0/14','172.64.0.0/13','131.0.72.0/22'])CF_NETS.addSubnet(s.split('/')[0],+s.split('/')[1],'ipv4');for(const s of ['2400:cb00::/32','2606:4700::/32','2803:f800::/32','2405:b500::/32','2405:8100::/32','2a06:98c0::/29','2c0f:f248::/32'])CF_NETS.addSubnet(s.split('/')[0],+s.split('/')[1],'ipv6');
const isCf=a=>{a=String(a||'').trim().replace(/^::ffff:/i,'');const t=net.isIP(a);return t?CF_NETS.check(a,t===4?'ipv4':'ipv6'):false};
const clientIp=req=>{const xff=TRUST_PROXY?String(req.headers['x-forwarded-for']||'').split(',').pop().trim():'';const edge=xff||req.socket.remoteAddress||'';if(process.env.CF_PROXY==='1'&&req.headers['cf-connecting-ip']&&isCf(edge)){const c=String(req.headers['cf-connecting-ip']).trim();if(net.isIP(c))return c}return edge};
// ---- بريد عند وصول رسالة جديدة (مرة كل 15 دقيقة لكل محادثة) ----
// ---- نسخ احتياطي تلقائي دوري ----
// في الإنتاج: /var/data/musleh/backups | محلياً: ./backups
const BACKUP_DIR=process.env.BACKUP_DIR||path.join(path.dirname(path.resolve(process.env.DB_FILE||'data.db')),'backups');
const BACKUP_EVERY=Math.max(60,+process.env.BACKUP_EVERY_SECONDS||24*3600);
const BACKUP_KEEP=Math.max(1,+process.env.BACKUP_KEEP||14);
// قبل النسخ: نتأكد أن المساحة الحرة تكفي النسخة مع هامش، وإلا نتخطى النسخة بدل أن نملأ القرص ويتوقف الموقع
const diskFree=dir=>{try{const s=fs.statfsSync(dir);return{free:s.bavail*s.bsize,total:s.blocks*s.bsize}}catch{return null}};
// المرفقات لا تتغير بعد كتابتها، فننسخ الجديد منها فقط إلى backups/files. لا نحذف منه شيئًا، لأن النسخ القديمة للقاعدة قد تشير إليها
const mirrorFiles=()=>{const dst=path.join(BACKUP_DIR,'files');fs.mkdirSync(dst,{recursive:true,mode:0o700});let n=0;for(const x of fs.readdirSync(FILES_DIR)){if(!/^\d+$/.test(x))continue;const t=path.join(dst,x);if(fs.existsSync(t))continue;try{fs.copyFileSync(path.join(FILES_DIR,x),t+'.tmp');fs.renameSync(t+'.tmp',t);n++}catch(e){console.error('backup: تعذر نسخ المرفق',x,e.message)}}if(n)console.log('backup: نُسخ',n,'مرفقًا جديدًا');return n};
// أي تعديل ناجح على محادثة أو اتفاق يُعلم الطرفين عبر SSE. نحدد الطرفين قبل التنفيذ، لأن الحذف يزيل الصف
const chatPair=(method,p,u)=>{if(method==='GET'||!u)return null;let m;try{if((m=/^\/api\/direct\/message\/(\d+)$/.exec(p))){const r=get('SELECT from_id,to_id FROM direct_messages WHERE id=?',+m[1]);return r?[r.from_id,r.to_id]:null}if((m=/^\/api\/direct\/(\d+)(\/|$)/.exec(p)))return [u.id,+m[1]];if((m=/^\/api\/bookings\/(\d+)\//.exec(p))){const r=get('SELECT client_id,helper_id FROM bookings WHERE id=?',+m[1]);return r?[r.client_id,r.helper_id]:null}if((m=/^\/api\/agreements\/(\d+)\//.exec(p))){const r=get('SELECT a_id,b_id FROM agreements WHERE id=?',+m[1]);return r?[r.a_id,r.b_id]:null}}catch{}return null};
const runBackup=async()=>{fs.mkdirSync(BACKUP_DIR,{recursive:true,mode:0o700});const dbFile=path.resolve(process.env.DB_FILE||'data.db');let need=0;for(const x of [dbFile,dbFile+'-wal'])try{need+=fs.statSync(x).size}catch{}const d=diskFree(BACKUP_DIR);if(d){if(d.free<need*1.5+200*1048576)throw new Error(`المساحة الحرة غير كافية (${Math.round(d.free/1048576)}MB متاحة، والقاعدة ${Math.round(need/1048576)}MB). تم تخطي النسخة؛ وسّع القرص أو قلّل BACKUP_KEEP`);if(d.total&&d.free/d.total<0.15)console.warn(`disk: المساحة الحرة أقل من 15% (${Math.round(d.free/1048576)}MB)`)}const f=path.join(BACKUP_DIR,`backup-${new Date().toISOString().replace(/[:.]/g,'-')}.db`);await backupTo(f);mirrorFiles();
  const old=fs.readdirSync(BACKUP_DIR).filter(x=>/^backup-.*\.db$/.test(x)).sort().reverse().slice(BACKUP_KEEP);for(const x of old)fs.unlinkSync(path.join(BACKUP_DIR,x));return f};
const pruneFailed=()=>{db.exec("DELETE FROM failed_searches WHERE at<datetime('now','-30 days')");db.exec('DELETE FROM failed_searches WHERE id NOT IN (SELECT id FROM failed_searches ORDER BY id DESC LIMIT 5000)')};
let backing=false;const backupTick=async()=>{if(backing)return;backing=true;try{pruneFailed();db.prepare('DELETE FROM sessions WHERE exp<?').run(Date.now());db.prepare('DELETE FROM login_attempts WHERE t<?').run(Date.now()-864e5);const f=await runBackup();console.log('backup: تم إنشاء نسخة احتياطية',path.basename(f))}catch(e){console.error('backup: فشل النسخ الاحتياطي:',e.message)}finally{backing=false}};
// صيانة خفيفة كل ساعة: تحديث إحصاءات الفهارس وترحيل ملف WAL
setInterval(()=>{try{db.exec('PRAGMA optimize');db.exec('PRAGMA wal_checkpoint(PASSIVE)')}catch{}try{const n=sweepFiles();if(n)console.log('files: حُذف',n,'ملفًا يتيمًا')}catch(e){console.error('files: فشل التنظيف',e.message)}},3600e3).unref();
process.on('unhandledRejection',r=>console.error('[unhandledRejection]',r&&r.stack||r));
setTimeout(backupTick,5000).unref();
setInterval(backupTick,BACKUP_EVERY*1000).unref();
const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,'http://x');if(url.pathname.startsWith('/api')){const t0=process.hrtime.bigint();const hr=String(req.headers['x-request-id']||'');const rid=/^[\w.-]{1,64}$/.test(hr)?hr:crypto.randomUUID();req.rid=rid;res.setHeader('X-Request-Id',rid);res.on('finish',()=>{const ms=Number(process.hrtime.bigint()-t0)/1e6;recordMetric(req.method,url.pathname,res.statusCode,ms);console.log(JSON.stringify({rid,m:req.method,p:url.pathname,s:res.statusCode,ms:Math.round(ms)}))})}res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');res.setHeader('Permissions-Policy','camera=(), microphone=(self), geolocation=(self)');res.setHeader('Strict-Transport-Security','max-age=31536000');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' https://accounts.google.com https://eauthenticate.saudibusiness.gov.sa; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob: https://tile.openstreetmap.org; connect-src 'self' https://accounts.google.com; frame-src https://accounts.google.com https://eauthenticate.saudibusiness.gov.sa; media-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
if(/^\/fonts\/[a-z0-9-]+\.woff2$/.test(url.pathname)){res.setHeader('Content-Type','font/woff2');res.setHeader('Cache-Control','public, max-age=604800');return res.end(fileMem(url.pathname))}
if(STATIC[url.pathname]){const S=STATIC[url.pathname];res.setHeader('Content-Type',S.type);res.setHeader('ETag',S.etag);res.setHeader('Cache-Control','no-cache');res.setHeader('Vary','Accept-Encoding');if(req.headers['if-none-match']===S.etag){res.statusCode=304;return res.end()}if(String(req.headers['accept-encoding']||'').includes('gzip')){res.setHeader('Content-Encoding','gzip');res.setHeader('Content-Length',S.gz.length);return res.end(S.gz)}res.setHeader('Content-Length',S.body.length);return res.end(S.body)}
/* عناوين يطلبها سفاري من نفسه دون أن تذكرها الصفحة */if(url.pathname==='/favicon.ico')url.pathname='/logo.png';else if(/^\/apple-touch-icon(-\d+x\d+)?(-precomposed)?\.png$/.test(url.pathname))url.pathname='/icon-192.png';
if(/^\/(logo|logo-new|brand-full|brand-full-white|brand-word|brand-word-white|admin-logo|icon-192|icon-512|icon-maskable-192|icon-maskable-512|og|business-logo)\.png$/.test(url.pathname)){res.setHeader('Content-Type',url.pathname.endsWith('.webp')?'image/webp':url.pathname.endsWith('.jpg')?'image/jpeg':'image/png');res.setHeader('Cache-Control','public,max-age=86400');return res.end(fileMem(url.pathname))}
if(url.pathname==='/healthz'){try{db.prepare('SELECT 1').get();res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');return res.end('{"ok":true}')}catch{res.statusCode=503;return res.end('{"ok":false}')}}
if(url.pathname==='/sw.js'){res.setHeader('Content-Type','application/javascript; charset=utf-8');res.setHeader('Cache-Control','no-cache');return res.end(fileMem('/sw.js'))}
if(url.pathname==='/manifest.webmanifest'){res.setHeader('Content-Type','application/manifest+json; charset=utf-8');res.setHeader('Cache-Control','public,max-age=86400');return res.end(fileMem('/manifest.webmanifest'))}
/* ملفات إثبات ملكية النطاق (مثل المركز السعودي للأعمال): اسم سداسي عشري بطول 64 داخل public */if(/^\/[a-f0-9]{64}\.txt$/.test(url.pathname)){const p=new URL('./public'+url.pathname,import.meta.url);if(fs.existsSync(p)){res.setHeader('Content-Type','text/plain; charset=utf-8');res.setHeader('Cache-Control','no-cache');return res.end(fs.readFileSync(p))}}
if(url.pathname==='/robots.txt'){res.setHeader('Content-Type','text/plain; charset=utf-8');const base=(process.env.APP_URL||'').replace(/\/$/,'');return res.end(`User-agent: *\nAllow: /\nDisallow: /api/\n${base?`Sitemap: ${base}/sitemap.xml\n`:''}`)}
if(url.pathname==='/sitemap.xml'){const base=(process.env.APP_URL||'').replace(/\/$/,'');if(!base){res.statusCode=404;return res.end('not found')}res.setHeader('Content-Type','application/xml; charset=utf-8');return res.end(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${base}/</loc></url></urlset>`)}
if(!url.pathname.startsWith('/api')){const E=indexEntry();res.setHeader('Content-Type','text/html;charset=utf-8');res.setHeader('ETag',E.etag);res.setHeader('Cache-Control','no-cache');res.setHeader('Vary','Accept-Encoding');if(req.headers['if-none-match']===E.etag){res.statusCode=304;return res.end()}if(String(req.headers['accept-encoding']||'').includes('gzip')){res.setHeader('Content-Encoding','gzip');res.setHeader('Content-Length',E.gz.length);return res.end(E.gz)}res.setHeader('Content-Length',E.html.length);return res.end(E.html)}
// قبل قراءة المحتوى: مصدر الطلب، ثم حد الطلبات للشبكة، ثم تسجيل الدخول للرفع. فلا يحجز زائر ذاكرة الخادم بملفات كبيرة
if(req.method!=='GET'&&req.headers.origin){let oh='';try{oh=new URL(req.headers.origin).host}catch{}if(oh!==req.headers.host)throw err(403,'مرفوض')}
const ip=clientIp(req),netId=netKey(ip),hitsNow=Date.now(),wh=(apiHits.get(netId)||[]).filter(t=>hitsNow-t<60000);if(wh.length>=2000){apiHits.set(netId,wh);throw err(429,'طلبات كثيرة جدًا، حاول بعد دقيقة')}wh.push(hitsNow);apiHits.set(netId,wh);
if(apiHits.size>20000){for(const[k,v]of apiHits)if(hitsNow-v[v.length-1]>60000)apiHits.delete(k);let x=apiHits.size-15000;for(const k of apiHits.keys()){if(x--<=0)break;apiHits.delete(k)}}
if(/^\/api\/upload(-audio)?$/.test(url.pathname)){const id=userOf(sidOf(req))?.id;if(!id)throw err(401,'سجّل الدخول أولًا');const n=uploads.get(id)||0;if(n>=6)throw err(429,'انتظر حتى ينتهي رفع الملفات السابقة');uploads.set(id,n+1);res.on('close',()=>{const k=uploads.get(id)-1;if(k>0)uploads.set(id,k);else uploads.delete(id)})}
let bytes=0;const chunks=[];const preTok=sidOf(req);const preAdmin=url.pathname==='/api/admin/restore/preview'&&userOf(preTok)?.role==='admin';/* أجزاء مقطع تيك توك (3MB لكل جزء بصيغة base64) للمشرف فقط */const preTiktok=url.pathname==='/api/admin/tiktok/chunk'&&userOf(preTok)?.role==='admin';for await(const ch of req){bytes+=ch.length;const cap=url.pathname==='/api/upload'?7e6:url.pathname==='/api/upload-audio'?4e6:preAdmin?3e7:preTiktok?45e5:1e5;if(bytes>cap)throw err(413,'الطلب كبير');chunks.push(ch)}
const bodyBuf=Buffer.concat(chunks),raw=bodyBuf.toString('utf8');
const tok=sidOf(req);
const me=userOf(tok),pair=chatPair(req.method,url.pathname,me);
/* الإطلاق التدريجي: من مدينته لم تُفتح بعد يتصفح ويعدّل حسابه، ولا يطلب خدمة ولا يتفق مع مساعد */
if(me&&req.method!=='GET'&&/^\/api\/(assistant$|direct\/|agreements\/|pledge$|wallet\/redeem$)/.test(url.pathname)){const cs=cityStatus(me);if(cs!=='open')throw err(403,cs==='unset'?'حدّد مدينتك من حسابك أولًا':`خدمات مُصلح متاحة حاليًا في ${openedCities().join(' و')}، وقريبًا في مدينتك بإذن الله`)}
for(const[m,re,f]of R){const x=m===req.method&&re.exec(url.pathname);if(x){const body=raw?JSON.parse(raw):{};if(!body||typeof body!=='object'||Array.isArray(body))throw err(400,'بيانات غير صالحة');const out=await f({u:me,tok,b:body,bin:null,q:Object.fromEntries(url.searchParams),p:x.slice(1),res,ip,net:netId,ua:req.headers['user-agent'],hdr:req.headers,rawBody:raw});if(out?.stream)return;if(pair)setImmediate(()=>{ssePush(pair[0],'chat',pair[1]);ssePush(pair[1],'chat',pair[0])});if(out?.redirect){res.statusCode=302;res.setHeader('Location',out.redirect);res.setHeader('Cache-Control','no-store');return res.end()}
if(out?.etag){res.setHeader('ETag',out.etag);if(String(req.headers['if-none-match']||'').replace(/^W\//,'')===out.etag){res.statusCode=304;res.setHeader('Cache-Control',out.cache);return res.end()}}
if(out?.file){const L=fs.statSync(out.file).size;res.setHeader('Content-Type',out.mime);res.setHeader('Cache-Control',out.cache||'private, max-age=86400');res.setHeader('Accept-Ranges','bytes');const rg=/bytes=(\d*)-(\d*)/.exec(req.headers.range||'');let s=0,e=L-1;if(rg&&(rg[1]!==''||rg[2]!=='')){if(rg[1]===''){s=Math.max(0,L-+rg[2])}else{s=+rg[1];e=rg[2]!==''?Math.min(+rg[2],L-1):L-1}if(s>e||s>=L){res.statusCode=416;res.setHeader('Content-Range',`bytes */${L}`);return res.end()}res.statusCode=206;res.setHeader('Content-Range',`bytes ${s}-${e}/${L}`)}res.setHeader('Content-Length',e-s+1);return pipeline(fs.createReadStream(out.file,{start:s,end:e}),res,x=>{if(x&&x.code!=='ERR_STREAM_PREMATURE_CLOSE')console.error('stream:',x.message)})}
if(out?.raw){res.setHeader('Content-Type',out.mime);res.setHeader('Cache-Control',out.cache||'no-store');res.setHeader('Accept-Ranges','bytes');const rg=/bytes=(\d*)-(\d*)/.exec(req.headers.range||'');if(rg&&(rg[1]!==''||rg[2]!=='')){const L=out.raw.length;let s,e;if(rg[1]===''){s=Math.max(0,L-+rg[2]);e=L-1}else{s=+rg[1];e=rg[2]!==''?Math.min(+rg[2],L-1):L-1}if(s>e||s>=L){res.statusCode=416;res.setHeader('Content-Range',`bytes */${L}`);return res.end()}res.statusCode=206;res.setHeader('Content-Range',`bytes ${s}-${e}/${L}`);res.setHeader('Content-Length',e-s+1);return res.end(out.raw.subarray(s,e+1))}res.setHeader('Content-Length',out.raw.length);return res.end(out.raw)}
res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');const js=JSON.stringify(out);
if(js&&js.length>1024&&/\bgzip\b/.test(String(req.headers['accept-encoding']||''))){const gz=await new Promise((ok,no)=>zlib.gzip(js,{level:4},(e,b)=>e?no(e):ok(b)));res.setHeader('Content-Encoding','gzip');res.setHeader('Vary','Accept-Encoding');return res.end(gz)}
return res.end(js)}}
throw err(404,'غير موجود')}catch(e){if(!e.s||e.s>=500)console.error('[unhandled]',String(req.url).split('?')[0],e.stack||e.message);if(!e.s&&/UNIQUE constraint failed: users\.(national_id|phone)/.test(String(e.message)))Object.assign(e,{s:409,message:PHONE_TAKEN});const s=e.s||(e instanceof SyntaxError?400:500);res.statusCode=s;res.setHeader('Content-Type','application/json');res.end(JSON.stringify({error:e.s?e.message:s===400?'بيانات غير صالحة':'خطأ في الخادم'}))}});
server.headersTimeout=15000;server.requestTimeout=60000;server.keepAliveTimeout=65000;
server.listen(PORT,()=>{console.log('http://localhost:'+PORT);startAi();if(!process.env.VAPID_PUBLIC_KEY||!process.env.VAPID_PRIVATE_KEY)console.warn('push: مفاتيح VAPID غير مضبوطة، لن تصل إشعارات الدفع للجوال');else if(pushKeyProblem())console.warn('push: '+pushKeyProblem()+' — إشعارات الدفع معطّلة حتى تُصحَّح المفاتيح في الاستضافة');else if(/example\.(com|org|net)/i.test(pushCfg().subject))console.warn('push: غيّر VAPID_SUBJECT إلى بريد حقيقي (آبل ترفض أحيانًا example.com)');if(!process.env.MAIL_FROM||/resend\.dev/i.test(process.env.MAIL_FROM))console.warn('mail: MAIL_FROM يستخدم نطاق Resend التجريبي، وسيذهب البريد إلى الرسائل المزعجة. وثّق نطاقك في Resend')});
for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>{console.log('shutdown:',sig);server.close(()=>{try{db.exec('PRAGMA wal_checkpoint(TRUNCATE)');db.close()}catch{}process.exit(0)});setTimeout(()=>process.exit(0),8000).unref()});
