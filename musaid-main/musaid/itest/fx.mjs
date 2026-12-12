// preload: يعترض كل fetch خارجي (Resend / Push) ويحاكي أعطال الطرف الثاني. لا يعدّل كود المشروع.
import {readFileSync,appendFileSync} from 'node:fs';
const real=globalThis.fetch;
globalThis.fetch=async(url,opts={})=>{
  const u=String(url);
  if(!u.startsWith('https://'))return real(url,opts);
  let mode='ok';try{mode=readFileSync(process.env.FX_MODE,'utf8').trim()}catch{}
  let body={};try{body=JSON.parse(opts.body)}catch{}
  appendFileSync(process.env.FX_LOG,JSON.stringify({t:Date.now(),url:u,mode,to:body.to?.[0],subject:body.subject,html:body.html})+'\n');
  if(mode==='ok')return new Response('{"id":"x"}',{status:200});
  if(mode==='500')return new Response('boom',{status:500});
  if(mode==='410')return new Response('gone',{status:410});
  if(mode==='429')return new Response('slow down',{status:429});
  if(mode==='neterr')throw new TypeError('fetch failed');
  if(mode==='hang')return new Promise((_,rej)=>{const sg=opts.signal;if(sg)sg.addEventListener('abort',()=>rej(sg.reason||new Error('aborted')))});        // لا يرد أبدًا
  if(mode.startsWith('slow:')){await new Promise(r=>setTimeout(r,+mode.slice(5)));return new Response('{}',{status:200})}
  if(mode==='lost'){throw new TypeError('socket hang up')} // الطرف الثاني نفّذ لكن الرد ضاع
  return new Response('{}',{status:200});
};
