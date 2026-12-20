// أسماء المدن والمحافظات بالعربي (قاعدة المواقع المجانية تعطيها بالإنجليزي). المفتاح بحروف صغيرة ومن دون «al»
export const CITY_AR={
// المنطقة الشرقية
dammam:'الدمام',khobar:'الخبر',dhahran:'الظهران',qatif:'القطيف',jubail:'الجبيل',hofuf:'الأحساء',hufuf:'الأحساء',ahsa:'الأحساء',hasa:'الأحساء',mubarraz:'الأحساء',
'ras tanura':'رأس تنورة',saihat:'سيهات',sayhat:'سيهات',safwa:'صفوى',safwah:'صفوى',tarout:'تاروت',tarut:'تاروت',awamiyah:'العوامية',abqaiq:'بقيق',buqayq:'بقيق',
'hafar al-batin':'حفر الباطن','hafr al batin':'حفر الباطن','hafar al batin':'حفر الباطن',khafji:'الخفجي','nairyah':'النعيرية',nuayriyah:'النعيرية',
'qaryat al ulya':'قرية العليا',udhailiyah:'العضيلية',thuqbah:'الثقبة','king khalid military city':'مدينة الملك خالد العسكرية',qaisumah:'القيصومة',
'king abdullah economic city':'مدينة الملك عبدالله الاقتصادية',salwa:'سلوى',
// الرياض
riyadh:'الرياض',kharj:'الخرج',diriyah:'الدرعية',dawadmi:'الدوادمي',majmaah:'المجمعة',zulfi:'الزلفي',quwayiyah:'القويعية',wadi:'وادي الدواسر','wadi ad-dawasir':'وادي الدواسر',
'wadi al dawasir':'وادي الدواسر',afif:'عفيف',shaqra:'شقراء',muzahimiyah:'المزاحمية',rumah:'رماح',hotat:'حوطة بني تميم','hawtat bani tamim':'حوطة بني تميم',
'al aflaj':'الأفلاج',aflaj:'الأفلاج',layla:'ليلى',sulayyil:'السليل',dilam:'الدلم',ghat:'الغاط',thadiq:'ثادق',huraymila:'حريملاء',duruma:'ضرما',
// مكة
jeddah:'جدة',jiddah:'جدة',mecca:'مكة المكرمة',makkah:'مكة المكرمة',taif:'الطائف',rabigh:'رابغ',qunfudhah:'القنفذة',qunfudah:'القنفذة',lith:'الليث',
khulais:'خليص',jumum:'الجموم',turubah:'تربة',ranyah:'رنية',khurmah:'الخرمة',
// المدينة
medina:'المدينة المنورة',madinah:'المدينة المنورة',yanbu:'ينبع','yanbu al bahr':'ينبع',ula:'العلا',badr:'بدر',mahd:'مهد الذهب','mahd adh dhahab':'مهد الذهب',henakiyah:'الحناكية',khaybar:'خيبر',
// القصيم وحائل
buraidah:'بريدة',buraydah:'بريدة',unaizah:'عنيزة',unayzah:'عنيزة',rass:'الرس',bukayriyah:'البكيرية',badaya:'البدائع',mithnab:'المذنب',hail:'حائل',baqaa:'بقعاء',
// الجنوب
abha:'أبها','khamis mushait':'خميس مشيط','khamis mushayt':'خميس مشيط',bisha:'بيشة',namas:'النماص',muhayil:'محايل عسير','muhayil asir':'محايل عسير',
najran:'نجران',sharurah:'شرورة',jazan:'جازان',jizan:'جازان',sabya:'صبيا','abu arish':'أبو عريش',samtah:'صامطة',baha:'الباحة',bahah:'الباحة',baljurashi:'بلجرشي',
// الشمال
tabuk:'تبوك',duba:'ضباء',umluj:'أملج',tayma:'تيماء',arar:'عرعر',rafha:'رفحاء',turaif:'طريف',sakakah:'سكاكا',sakaka:'سكاكا',qurayyat:'القريات',jawf:'الجوف',dumat:'دومة الجندل',
// الخليج والعرب
dubai:'دبي','abu dhabi':'أبوظبي',sharjah:'الشارقة',ajman:'عجمان','al ain':'العين',kuwait:'الكويت','kuwait city':'الكويت',manama:'المنامة',doha:'الدوحة',muscat:'مسقط',
cairo:'القاهرة',alexandria:'الإسكندرية',amman:'عمّان',beirut:'بيروت',baghdad:'بغداد',sanaa:'صنعاء',khartoum:'الخرطوم',
};
export const cityAr=n=>{
  if(!n)return null;const raw=String(n).replace(/\s*\(.*\)\s*$/,'').trim();
  if(/[\u0600-\u06FF]/.test(raw))return raw;
  const k=raw.toLowerCase().replace(/[’']/g,'');
  const bare=k.replace(/^(al|ad|ar|as|ash|at|az|adh|an)[-\s]/,'');
  return CITY_AR[k]||CITY_AR[bare]||CITY_AR[bare.replace(/-/g,' ')]||raw;
};
