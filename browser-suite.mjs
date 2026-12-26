import {chromium} from 'playwright';
import {DatabaseSync} from 'node:sqlite';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const port=3021,base=`http://127.0.0.1:${port}`;
const dbFile=join(tmpdir(),`musaed-e2e-${Date.now()}.db`);
const server=spawn(process.execPath,['server.js'],{cwd:process.cwd(),env:{...process.env,PORT:String(port),DB_FILE:dbFile,BACKUP_DIR:dbFile+'.backups',ADMIN_EMAIL:'owner@t.sa',EMAIL_VERIFY_REQUIRED:'1',LAUNCH_CITIES:'الدمام',AI_SCHEDULER:'0',RESEND_API_KEY:''},stdio:'ignore'});
const errors=[],expectedDenials=[],results=[];
let browser;
try{
  let ready=false;
  for(let i=0;i<300;i++){
    if(server.exitCode!==null)throw Error(`server exited ${server.exitCode}`);
    try{if((await fetch(base+'/healthz',{signal:AbortSignal.timeout(1000)})).ok){ready=true;break}}catch{}
    await new Promise(r=>setTimeout(r,200));
  }
  if(!ready)throw Error('server did not become ready');
  browser=await chromium.launch({headless:true});
  const context=await browser.newContext({viewport:{width:390,height:844}});
  // المواقع الخارجية (ختم التوثيق ودخول Google) لا تُطلب أثناء الاختبار، وعدّاد الزوار طلب keepalive لا يراه Playwright مكتملًا فلا تهدأ الشبكة
  await context.route(u=>u.origin!==base||u.pathname==='/api/visit',r=>r.fulfill({status:200,contentType:'application/javascript',body:''}));
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push('pageerror: '+(e.stack||e.message).slice(0,300)));
  page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('403 (Forbidden)'))errors.push('console: '+m.text())});
  page.on('response',r=>{if(r.status()>=400&&r.url().includes('/api/')){if(r.status()===403&&r.url().includes('/api/helper/platform-invoices'))expectedDenials.push(r.url());else errors.push(`HTTP ${r.status()} ${r.url()}`)}});
  await page.goto(base,{waitUntil:'networkidle'});
  // بعد المهلة القصيرة ننتظر ظهور محتوى الصفحة، فلا تُحسب صفحة بطيئة صفحةً فارغة
  const settle=async()=>{await page.waitForTimeout(450);await page.waitForFunction(()=>document.querySelector('#app')?.innerText.trim(),null,{timeout:8000}).catch(()=>{})};
  // ختم التوثيق في القائمة: إطار يعدّ مرات تحميله، لأن نقله من مكانه يعيد تحميله ورسم القائمة فوقه يمحوه
  await page.evaluate(()=>{const f=document.createElement('iframe');f.onload=()=>window.sealLoads=(window.sealLoads||0)+1;document.querySelector('.sbc-verify-seal').append(f)});
  const publicRoutes=['#/about','#/contact','#/faq','#/complaints','#/terms','#/privacy','#/login','#/register','#/forgot'];
  for(const route of publicRoutes){
    await page.evaluate(h=>location.hash=h,route);await settle();
    const state=await page.locator('#app').innerText().catch(()=>'' );
    results.push({route,rendered:state.trim().length>0,heading:(await page.locator('#app h1,#app h2,#app h3').first().textContent().catch(()=>''))?.trim()||''});
  }
  results.push({interaction:'Seal stays in the menu while moving between pages',passed:await page.evaluate(()=>!!document.querySelector('#menu .sbc-verify-seal iframe')&&window.sealLoads===1)});
  await page.evaluate(()=>location.hash='#/faq');await page.waitForTimeout(450);
  for(const item of await page.locator('#app .faq-d summary').all())await item.click();
  results.push({interaction:'FAQ expanders',count:await page.locator('#app .faq-d[open]').count()});
  await page.evaluate(()=>location.hash='#/contact');await page.waitForTimeout(450);
  await page.locator('#ctf input[name=name]').fill('اختبار واجهة');
  await page.locator('#ctf input[name=email]').fill('e2e@test.t.sa');
  await page.locator('#ctf textarea[name=body]').fill('رسالة اختبار آلية للتأكد من زر التواصل.');
  await page.locator('#ctf button').click();
  await page.getByText('تم إرسال رسالتك، سنرد عليك قريبًا').waitFor({timeout:5000});
  results.push({interaction:'Contact form submit',passed:true});
  // زائر بالإنجليزية: خانة المدينة وقائمتها بلا كلمة عربية، واسم المؤسسة لا يُترجم، وصفحة الحساب تقوده إلى الدخول
  {const o=new DatabaseSync(dbFile);o.prepare("INSERT INTO settings(key,value) VALUES('org_name','مؤسسة فني مصلح التجارية')").run();o.close()}
  await page.evaluate(()=>{sessionStorage.setItem('lang','en');location.hash='#/register'});await page.reload({waitUntil:'networkidle'});
  const city=await page.locator('label:has(select[name=city])').evaluate(l=>[l.textContent,...[...l.querySelectorAll('optgroup')].map(g=>g.label)].join(' '));
  results.push({interaction:'English city field and its list have no Arabic',passed:/^City/.test(city)&&/coming soon/.test(city)&&!/[\u0600-\u06FF]/.test(city)});
  await page.evaluate(()=>location.hash='#/about');await settle();
  results.push({interaction:'Establishment name is not translated',passed:(await page.locator('.ab-hero').innerText()).includes('مؤسسة فني مصلح التجارية')});
  for(const h of ['#/platform-dues','#/agreement/1']){await page.evaluate(h=>location.hash=h,h);await settle();results.push({interaction:h+' sends a visitor to the login page',passed:await page.evaluate(()=>location.hash==='#/login'&&!!document.querySelector('#a input[name=password]'))})}
  await page.evaluate(()=>{sessionStorage.removeItem('lang');location.hash='#/register'});await page.reload({waitUntil:'networkidle'});
  await page.locator('input[name=name]').fill('مدير الاختبار');
  await page.locator('input[name=phone]').fill('0500001234');
  await page.locator('select[name=city]').selectOption('الدمام');
  await page.locator('input[name=email]').fill('owner@t.sa');
  await page.locator('input[name=password]').fill('TestPass123!');
  await page.locator('input[name=confirm]').fill('TestPass123!');
  await page.locator('input[name=age]').check();await page.locator('input[name=terms]').check();
  await page.locator('#a button.btn').click();
  await page.waitForFunction(()=>location.hash==='#/verify-email',{timeout:15000});
  const d=new DatabaseSync(dbFile);const promote=d.prepare("UPDATE users SET email_verified=1,role='admin' WHERE email='owner@t.sa'").run();d.close();
  if(!promote.changes)throw Error('UI registration did not create the test account');
  await page.reload({waitUntil:'networkidle'});
  await page.evaluate(()=>location.hash='#/manage');
  await page.setViewportSize({width:1365,height:900});
  await page.waitForSelector('#mgNav .mg-tab[data-t]',{timeout:10000});
  await page.waitForTimeout(250);
  const tabs=await page.locator('#mgNav .mg-tab[data-t]').all();
  if(tabs.length<20)throw Error(`Only ${tabs.length} admin tabs loaded`);
  for(const tab of tabs){
    const label=(await tab.innerText()).trim(),key=await tab.getAttribute('data-t');await tab.click();
    // القسم المطلوب صار هو المحدد في القائمة، وانتهى تحميله
    await page.waitForFunction(k=>document.querySelector('#mgNav .mg-tab.on')?.dataset.t===k&&!document.querySelector('#mgBody .skel')&&document.querySelector('#mgBody').innerText.trim(),key,{timeout:10000}).catch(()=>{});
    results.push({adminTab:label,loaded:(await page.locator('#mgBody').innerText().catch(()=>'' )).trim().length>0});
  }
  for(const route of ['#/profile','#/settings','#/wallet','#/profile/data','#/profile/password','#/profile/specs','#/chats','#/notifs','#/delete-account','#/insights','#/platform-dues']){
    await page.evaluate(h=>location.hash=h,route);await settle();
    results.push({userRoute:route,rendered:(await page.locator('#app').innerText().catch(()=>'' )).trim().length>0});
    // صفحة التخصصات تفتح نافذة ترحيب لمن ليس مقدم خدمة، فتُغلق كما يغلقها المستخدم
    if(await page.locator('.earn-ov').count())await page.locator('.earn-ov .earn-no').click();
  }
  // مغادرة صفحة قبل وصول بياناتها: لا تُكتب فوق الصفحة التالية
  results.push({interaction:'Leaving a slow page keeps the next one',passed:await page.evaluate(async()=>{const f=window.fetch,nap=ms=>new Promise(r=>setTimeout(r,ms));window.fetch=async(...a)=>{const r=await f(...a);await nap(300);return r};location.hash='#/wallet';await nap(60);location.hash='#/faq';await nap(900);window.fetch=f;return document.querySelector('#app').innerText.trim().startsWith('الأسئلة الشائعة')})});
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>location.hash='#/manage');await page.waitForSelector('#mgBurger',{timeout:10000});
  await page.locator('#mgBurger').click();
  results.push({interaction:'Admin mobile navigation open',passed:await page.locator('.mg-shell.open').count()===1});
  await page.locator('#mgScrim').click({position:{x:20,y:400}});
  results.push({interaction:'Admin mobile navigation close',passed:await page.locator('.mg-shell.open').count()===0});
  for(const width of [390,768,1365]){
    await page.setViewportSize({width,height:900});await page.goto(base,{waitUntil:'networkidle'});
    const m=await page.evaluate(()=>({width:innerWidth,doc:document.documentElement.scrollWidth,body:document.body.scrollWidth}));
    results.push({viewport:m.width,horizontalOverflow:m.doc>m.width||m.body>m.width});
  }
  const upd=page.locator('#upd'),resume=()=>page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await resume();await page.waitForTimeout(400);const quiet=await upd.count()===0;
  // نسخة أحدث على الخادم: بصمة app.js تتغير في الصفحة التي يسأل عنها التطبيق، لا في الصفحة التي يفتحها المتصفح
  await page.route(base+'/',async r=>{if(r.request().isNavigationRequest())return r.fallback();const a=await r.fetch();await r.fulfill({response:a,body:(await a.text()).replace(/app\.js\?v=\w+/,'app.js?v=newer')})});
  await resume();await upd.waitFor({timeout:5000});await page.unroute(base+'/');await Promise.all([page.waitForEvent('load'),upd.click()]);await page.waitForSelector('#hero');await page.waitForTimeout(400);
  results.push({interaction:'Update button shows for a newer version and goes after pressing',passed:quiet&&await upd.count()===0});
  console.log(JSON.stringify({routeCount:results.filter(r=>r.route).length,userRouteCount:results.filter(r=>r.userRoute).length,adminTabCount:results.filter(r=>r.adminTab).length,interactions:results.filter(r=>r.interaction),notLoaded:results.filter(r=>r.rendered===false||r.loaded===false||r.horizontalOverflow),errors,expectedDenials},null,2));
  if(errors.length||results.some(r=>r.rendered===false||r.loaded===false||r.horizontalOverflow||r.passed===false))process.exitCode=1;
}finally{
  if(browser)await browser.close();
  server.kill();
}
