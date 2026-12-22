import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const PUB=fileURLToPath(new URL('./public/',import.meta.url));
test('الشعار الجديد موجود وصالح',()=>{
  for(const f of ['brand-name','brand-name-white','brand-full','brand-full-white']){
    const b=readFileSync(join(PUB,f+'.png'));
    assert.equal(b.subarray(1,4).toString(),'PNG',f);
    assert.equal(b[25],6,f+' يجب أن يكون RGBA');
  }
});
test('لا أثر لشعار اليد القديم',()=>{
  // logo-new.png ليس قديمًا: منذ 15 ديسمبر 2026 يحمل شعار «مُصلح» الجديد
  for(const f of ['hand.png','splash.webp']) assert.equal(existsSync(join(PUB,f)),false,f+' يجب أن يكون محذوفًا');
  const old=/hand\.png|splash\.webp|class=mark(-lg)?\b/;
  const files=[...readdirSync(PUB).filter(f=>/\.(js|css|html|webmanifest)$/.test(f)).map(f=>join(PUB,f)),fileURLToPath(new URL('./server.js',import.meta.url))];
  for(const f of files) assert.equal(old.test(readFileSync(f,'utf8')),false,f);
});
