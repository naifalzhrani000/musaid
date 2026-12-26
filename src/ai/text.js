// تحليل نصوص عربي بقواعد ثابتة (بلا نموذج لغوي): تصنيف الشكاوى، وكشف محاولات تبادل بيانات الاتصال أو الدفع خارج المنصة.
import {normAr} from '../core.js';

// الرقم بأي خط أو شكل (٥ ۵ ५ ５ 𝟓 ⁵ ⑤) يصير رقمًا عاديًا. الطول لا يتغير، لأن مواضع الإخفاء تُحسب عليه
const isDigit=n=>/\p{Nd}/u.test(String.fromCodePoint(n));
export const latinDigits=s=>String(s||'').replace(/(?!\d)[\p{Nd}\p{No}]/gu,ch=>{let d=ch.normalize('NFKC');if(!/^\d$/.test(d)){const n=ch.codePointAt(0);if(!isDigit(n))return ch;let zero=n;while(isDigit(zero-1))zero--;d=String((n-zero)%10)}return d.padEnd(ch.length,'\u200b')});
// يخفي الأرقام الطويلة قبل تخزين أي مقتطف في نتائج الذكاء
export const maskDigits=s=>latinDigits(s).replace(/\d{4,}/g,m=>m.slice(0,2)+'•'.repeat(m.length-2)).slice(0,140);

const STRONG=['بدون عموله','خارج المنصه','تحويل مباشر','حول لي','حول علي','ادفع لي مباشر','نتفق خارج','بدون المنصه','لا تدفع عن طريق'];
const WEAK=['واتساب','واتس','رقمي','سناب','تليجرام','تلقرام'];

// ---------- أرقام التواصل ----------
// الرقم يُكتب بالأرقام أو بالكلمات («صفر خمسة خمسة») أو بخلطهما. للمحادثة، وللنص المستخرج من الرسالة الصوتية
const NUM_WORD=new Map(['صفر زيرو zero','واحد واحده وحده one','اثنين اثنان ثنين اتنين two','ثلاثه ثلاث تلاته three','اربعه اربع four','خمسه خمس five','سته ست six','سبعه سبع seven','ثمانيه ثماني ثمان ثمنيه تمانيه eight','تسعه تسع nine',
  'عشره عشر عشرين ثلاثين تلاتين اربعين خمسين ستين سبعين ثمانين تمانين تسعين احدعش اثنعش ثلاثطعش اربعطعش خمسطعش ستطعش سبعطعش ثمنطعش تسعطعش ميه مئه مايه ميتين مئتين ثلاثميه اربعميه خمسميه ستميه سبعميه ثمانميه تسعميه'].flatMap((g,i)=>g.split(' ').map(w=>[w,i>9?'x':String(i)])));
const FILL=new Set('و ثم بعدين وبعدين بعده وبعده يعني شرطه نقطه'.split(' '));
const PLAIN_GAP=/^[\s\-.\u200b-\u200f\u061c\u2066-\u2069()\/+]*$/;
// التاريخ ورابط خرائط Google ليسا رقم تواصل
const DAY='(?:0?[1-9]|[12]\\d|3[01])',MON='(?:0?[1-9]|1[0-2])',YEAR='(?:20[2-4]\\d|14[4-6]\\d)',S='[-\\/.]';
const TOKEN=new RegExp(`https?:\\/\\/(?:(?:www\\.|maps\\.)?google\\.[a-z.]+\\/(?:maps|\\?)|maps\\.app\\.goo\\.gl|goo\\.gl\\/maps)\\S*|(?<!\\d)(?:${DAY}${S}${MON}${S}${YEAR}|${YEAR}${S}${MON}${S}${DAY})(?!\\d)|\\d|\\p{L}[\\p{L}\\p{M}]*|[^\\d\\p{L}]+`,'gu');
// يعيد [بداية، نهاية] كل رقم تواصل. المقاسات («120-240-35») وقوائم الأسعار («150، 200، 350») ليست أرقام تواصل
export const findNumbers=s=>{
  const t=latinDigits(s),out=[];let run=[],gap='';
  const close=()=>{
    const n=run.length,hits=[],join=(i,j)=>run.slice(i,j).map(x=>x.d).join('');
    if(n>=7&&run.filter(x=>x.w).length>=3)hits.push([0,n]);
    else if(n>=7){
      for(let i=0,j;i<n;i=j){let glued=1,most=1;for(j=i+1;j<n&&run[j].plain&&!run[j].w&&!run[j-1].w;j++){glued=run[j].a===run[j-1].b?glued+1:1;most=Math.max(most,glued)}
        const d=join(i,j);if(most>=7||d.length>=10||(d.length>=7&&t[run[i].a-1]==='+')||/^(?:0\d{6}|966\d{4}|5\d{8}$)/.test(d))hits.push([i,j])}
      for(const m of join(0,n).matchAll(/(?:966|0)5\d{8}/g))if(!hits.some(([i,j])=>m.index<j&&m.index+m[0].length>i))hits.push([m.index,m.index+m[0].length]);
    }
    hits.sort((x,y)=>x[0]-y[0]).forEach(([i,j])=>out.push([run[i].a,run[j-1].b]));run=[];gap='';
  };
  for(const {0:x,index:a} of t.matchAll(TOKEN)){
    const b=a+x.length,w=/^\p{L}/u.test(x)?normAr(x):'',d=/^\d$/.test(x)?x:NUM_WORD.get(w)||NUM_WORD.get(w.replace(/^و/,''));
    if(d){run.push({a,b,d,w:!!w,plain:PLAIN_GAP.test(gap)});gap=''}
    else if(/^[^\d\p{L}]/u.test(x)||(run.length&&FILL.has(w)))gap+=x;
    else{close();if(/(?<![\d.])(?:966|0)[.,]?5(?:[.,]?\d){8}(?!\d)/.test(x))out.push([a,b])}
  }
  close();return out;
};
const MASKED=new Map(); // المحادثة نفسها تُفتح مرارًا، فلا يُعاد فحص النص نفسه كل مرة
export const maskText=s=>{const t=String(s??''),seen=MASKED.get(t);if(seen!==undefined)return seen;let r='',at=0;for(const[a,b]of findNumbers(t)){r+=t.slice(at,a)+'••••••';at=b}r=(r+t.slice(at)).replace(/\p{Cs}/gu,'');if(MASKED.size>=2000)MASKED.clear();MASKED.set(t,r);return r};
// موضع رقم التواصل في نص مسموع، أو -1. الرقم يُنطق رقمًا رقمًا، ويسمع البرنامج بينه ما ليس منه («صفر 5.5 هو 1.2.3»)، فيُسمح بكلمتين غريبتين
export const heardNumber=s=>{
  const hit=findNumbers(s)[0];if(hit)return hit[0];
  const u=[];let odd=0;
  for(const {0:x,index:a} of latinDigits(s).matchAll(/\d+|\p{L}[\p{L}\p{M}]*/gu)){
    const w=/^\d/.test(x)?'':normAr(x),d=w?NUM_WORD.get(w)||NUM_WORD.get(w.replace(/^و/,'')):x;
    if(d)u.push({a,d,odd});else if(!FILL.has(w))odd++;
  }
  const i=u.findIndex((x,i)=>{const near=u.slice(i).filter(y=>y.odd-x.odd<=2).map(y=>y.d);
    return near.filter(d=>d.length===1).length>=7&&near.filter(d=>/^\d$/.test(d)).length>=4||/(?:966|0)5\d{7}/.test(near.join(''))});
  return i<0?-1:u[i].a;
};

// يعيد درجة الاشتباه وأسبابها. التواصل داخل المنصة في كل المراحل، فالجوال والبريد يُحتسبان قبل الاتفاق وبعده
export const bypassSignals=body=>{
  const raw=latinDigits(body),compact=raw.replace(/[\s\-.\u200b-\u200f]/g,''),n=normAr(raw),why=[];let score=0;
  if(/SA\d{22}/i.test(compact)){score+=2;why.push('رقم آيبان في المحادثة')}
  if(/(?:\+?9665|009665|05)\d{8}/.test(compact)){score+=1;why.push('رقم جوال في المحادثة')}
  if(/[\w.+-]+@[\w-]+\.[\w.]+/.test(raw)){score+=1;why.push('بريد إلكتروني في المحادثة')}
  for(const k of STRONG)if(n.includes(k)){score+=2;why.push('عبارة: '+k);break}
  for(const k of WEAK)if(n.includes(k)){score+=1;why.push('عبارة: '+k);break}
  return{score,why};
};

const CATS=[
  ['abuse','إساءة أو تهديد',3,['شتم',' سب ','تحرش','تهديد','هددني','اساءه','قذف','ابتزاز','يسبني']],
  ['fraud','احتيال',3,['احتيال','نصب','نصاب','سرق','مزور','تزوير','وهمي','حرامي','خدعني']],
  ['payment','مبلغ أو دفع',2,['دفع','دفعت','تحويل','فلوس','مبلغ','استرجاع','استرداد','عموله','فاتوره','رجع لي']],
  ['off_platform','تعامل خارج المنصة',2,['واتساب','خارج المنصه','بدون عموله','تحويل مباشر']],
  ['quality','جودة أو تأخير',1,['جوده','سيء','سيئ','تاخر','متاخر','ما انجز','لم ينجز','ما اكمل','ناقص','ما جا','ما حضر','لم يحضر']],
  ['account','مشكلة حساب',1,['حسابي','دخول','كلمه المرور','تفعيل','توثيق','ايقاف حسابي']],
  ['spam','إعلان أو إزعاج',1,['اعلان','سبام','مزعج','ترويج']]
];
export const classify=text=>{
  const n=' '+normAr(text)+' ';let best=null;
  for(const [key,label,pri,words] of CATS){const hits=words.filter(w=>n.includes(w)).length;if(hits&&(!best||pri>best.pri||(pri===best.pri&&hits>best.hits)))best={key,label,pri,hits}}
  return best?{cat:best.key,label:best.label,priority:best.pri}:{cat:'other',label:'عام',priority:1};
};
export const PRIORITY_SEV={3:'high',2:'medium',1:'low'};

// قوالب ردود مقترحة (تُعرض للإدارة ولا تُرسل تلقائيًا)
export const REPLY={
  abuse:'نأسف لما حدث. أخذنا البلاغ بجدية، وسنراجع المحادثة ونتخذ الإجراء المناسب. يرجى تزويدنا بأي صور أو تفاصيل إضافية.',
  fraud:'شكرًا لإبلاغنا. نراجع الواقعة الآن. يرجى إرفاق ما لديك من إثباتات (محادثات، إيصالات، صور) ولا تحوّل أي مبلغ خارج المنصة.',
  payment:'استلمنا بلاغك المتعلق بالدفع. سنراجع سجل الاتفاق ونوافيك بالنتيجة. يرجى ذكر رقم الطلب والمبلغ إن لم تكن ذكرتهما.',
  off_platform:'نذكّر بأن الاتفاق والدفع يتمان عبر المنصة لحمايتك وفق الشروط. سنراجع البلاغ ونتخذ ما يلزم.',
  quality:'نأسف لتجربتك. سنراجع تفاصيل الطلب. يرجى إرفاق صور أو وصف ما لم يُنجز لنتمكن من البت في الأمر.',
  account:'استلمنا طلبك المتعلق بالحساب وسنعود إليك قريبًا. يرجى ذكر البريد المسجل ووصف المشكلة بدقة.',
  spam:'شكرًا لإبلاغنا، سنراجع المحتوى المذكور ونزيله إن كان مخالفًا.',
  other:'شكرًا لتواصلك. استلمنا رسالتك وسنرد عليك قريبًا.'
};
