// مواعيد نشر مقاطع تيك توك المجدولة: ثلاثة يوميًا (3 عصرًا و6 مساءً و10 مساءً) بتوقيت السعودية (UTC+3 طوال السنة)
// ملف مستقل بلا قاعدة بيانات، يستخدمه الخادم وأداة الإضافة من سطر الأوامر
export const SLOT_HOURS = [15, 18, 22];
export const KSA_MS = 3 * 3600e3;

// أقرب n مواعيد بعد اللحظة after (بالملّي ثانية)، مع تخطي المواعيد المحجوزة taken (أرقام ms)
export function nextSlots(n, taken = [], after = Date.now()) {
  const busy = new Set(taken.map(Number));
  const out = [];
  const d = new Date(after + KSA_MS);
  let day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  for (let guard = 0; out.length < n && guard < 400; guard++, day += 864e5) {
    for (const h of SLOT_HOURS) {
      const at = day + h * 3600e3 - KSA_MS;
      if (at > after + 60e3 && !busy.has(at)) out.push(at);
      if (out.length >= n) break;
    }
  }
  return out;
}

// "2026-12-19T09:00" بتوقيت السعودية → ms، أو null إن لم يكن صالحًا
export function parseKsa(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})$/.exec(String(s || '').trim());
  if (!m) return null;
  const at = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - KSA_MS;
  return Number.isFinite(at) ? at : null;
}
