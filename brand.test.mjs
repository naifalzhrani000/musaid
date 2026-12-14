import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
const PUB=new URL('./public/',import.meta.url).pathname;
test('الشعار الجديد موجود وصالح',()=>{
  for(const f of ['brand-name','brand-name-white','brand-full','brand-full-white']){
    const b=readFileSync(join(PUB,f+'.png'));
    assert.equal(b.subarray(1,4).toString(),'PNG',f);
    assert.equal(b[25],6,f+' يجب أن يكون RGBA');
  }
});
test('لا أثر لشعار اليد القديم',()=>{
  for(const f of ['hand.png','logo-new.png','splash.webp']) assert.equal(existsSync(join(PUB,f)),false,f+' يجب أن يكون محذوفًا');
  const old=/hand\.png|logo-new\.png|splash\.webp|class=mark(-lg)?\b/;
  const files=[...readdirSync(PUB).filter(f=>/\.(js|css|html|webmanifest)$/.test(f)).map(f=>join(PUB,f)),new URL('./server.js',import.meta.url).pathname];
  for(const f of files) assert.equal(old.test(readFileSync(f,'utf8')),false,f);
});
