process.env.PUSH_ALLOWED_HOSTS='push.example,push.test';
import {spawn} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {writeFileSync,readFileSync,existsSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
const ROOT=fileURLToPath(new URL('..',import.meta.url));
export const mk=(port)=>{
  const dir=join(tmpdir(),'it'+port+'_'+Date.now());mkdirSync(dir,{recursive:true});
  const DB=join(dir,'d.db'),MODE=join(dir,'mode'),LOG=join(dir,'log');
  writeFileSync(MODE,'ok');writeFileSync(LOG,'');
  const B='http://localhost:'+port;let srv,out='';
  const start=async(extra={})=>{
    srv=spawn('node',['--import',pathToFileURL(join(ROOT,'itest/fx.mjs')).href,'server.js'],{cwd:ROOT,env:{...process.env,PORT:port,DB_FILE:DB,FX_MODE:MODE,FX_LOG:LOG,RESEND_API_KEY:'k',APP_URL:'http://x.test',ADMIN_EMAIL:'admin@t.sa',REGISTER_PER_HOUR:'1000',ASSISTANT_PER_HOUR:'5000',...extra},stdio:['ignore','pipe','pipe']});
    srv.stdout.on('data',d=>out+=d);srv.stderr.on('data',d=>out+=d);
    for(let i=0;i<300;i++){if(srv.exitCode!==null)throw new Error('server exited '+srv.exitCode+': '+out);try{if((await fetch(B+'/healthz',{signal:AbortSignal.timeout(1000)})).ok)return}catch{}await new Promise(r=>setTimeout(r,200))}
    throw new Error('server did not start: '+out);
  };
  const stop=(sig='SIGTERM')=>new Promise(r=>{if(!srv||srv.exitCode!==null)return r();srv.once('exit',r);srv.kill(sig)});
  const cl=()=>{let ck='';return async(p,m='GET',b,opt={})=>{const t0=Date.now();const r=await fetch(B+'/api'+p,{method:m,headers:{'content-type':'application/json',cookie:ck},body:b?JSON.stringify(b):undefined,signal:opt.timeout?AbortSignal.timeout(opt.timeout):undefined});ck=r.headers.get('set-cookie')?.split(';')[0]||ck;return{s:r.status,j:await r.json().catch(()=>({})),ms:Date.now()-t0}}};
  const q=(sql,...a)=>{const d=new DatabaseSync(DB);try{return d.prepare(sql).all(...a)}finally{d.close()}};
  const x=(sql,...a)=>{const d=new DatabaseSync(DB);try{d.prepare(sql).run(...a)}finally{d.close()}};
  const mode=m=>writeFileSync(MODE,m);
  const log=()=>readFileSync(LOG,'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l));
  let ph=0;const phone=()=>'05'+String(70000000+(++ph)+port*100);
  const vfy=async c=>{const id=(await c('/me')).j.user.id;x("UPDATE users SET email_verified=1 WHERE id=?",id);return id};
  const catId=async()=>(await cl()('/skills')).j.categories.find(c=>c.name==='سباكة').id;
  const client=async e=>{const c=cl();const r=await c('/register','POST',{name:'عميل '+e,email:e+'@t.sa',password:'12345678',terms:1,age:1,phone:phone(),city:'جدة'});if(r.s!==200)throw new Error('reg '+JSON.stringify(r));const id=await vfy(c);return{c,id}};
  const helper=async e=>{const cat=await catId();const c=cl();const r=await c('/register','POST',{name:'مساعد '+e,email:e+'@t.sa',password:'12345678',terms:1,age:1,phone:phone(),city:'جدة',account_type:'helper',helper_type:'establishment',category_ids:[cat]});if(r.s!==200)throw new Error('reg '+JSON.stringify(r));x("UPDATE users SET created_at=datetime('now','-40 days') WHERE email=?",e+'@t.sa');const id=await vfy(c);return{c,id}};
  // اتفاق حتى مرحلة "تم تأكيد الإنجاز من العميل"
  const deal=async(o,h,amount=200)=>{const a=await o.c(`/direct/${h.id}/agreements`,'POST',{amount,description:'اختبار تكامل'});if(a.s!==200)throw new Error('agr '+JSON.stringify(a));const id=a.j.id;await h.c(`/agreements/${id}/approve`,'POST');await h.c(`/agreements/${id}/request-completion`,'POST');await o.c(`/agreements/${id}/confirm-completion`,'POST');return id};
  return{B,DB,start,stop,cl,q,x,mode,log,vfy,client,helper,deal,out:()=>out,pid:()=>srv.pid};
};
