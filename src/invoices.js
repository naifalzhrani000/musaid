// فواتير عمولة المنصة. حالتها تُقرأ من عمولاتها نفسها، فلا تبقى «غير مسددة» بعد تسجيل السداد أو إلغاء العمولة.
import {all} from './core.js';

const stateOf=(saved,sts)=>{
  const only=(...l)=>sts.length>0&&sts.every(s=>l.includes(s));
  if(only('void'))return 'void';
  if(only('void','refunded'))return 'refunded';
  return saved==='paid'||only('void','refunded','paid','settled','refund_due')?'paid':'unpaid';
};

// where: شرط SQL ثابت من الكود، والقيم في args
export const platformInvoices=(where,...args)=>all(`SELECT p.*,u.name helper FROM platform_invoices p JOIN users u ON u.id=p.helper_id WHERE ${where} ORDER BY p.id DESC`,...args).map(p=>{
  let ids=[];try{ids=JSON.parse(p.commission_ids||'[]').map(Number).filter(Boolean)}catch{}
  const cs=ids.length?all(`SELECT status,paid_at FROM agreement_commissions WHERE id IN (${ids.map(()=>'?').join(',')})`,...ids):[];
  const status=stateOf(p.status,cs.map(c=>c.status)),paid=status==='paid'||status==='refunded';
  return{id:p.id,number:p.number,helper:p.helper,amount:p.amount,status,issued_at:p.issued_at,paid_at:paid?p.paid_at||cs.map(c=>c.paid_at).filter(Boolean).sort().pop()||null:null,note:p.paid_note||''};
});
