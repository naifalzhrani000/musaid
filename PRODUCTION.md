# دليل الإنتاج - موقع مُصلح

تم نشر موقع مُصلح على خادم Tarout: **server-07o2**

## 🔧 معلومات الخادم

| المعلومة | القيمة |
|---------|--------|
| **الاسم** | server-07o2 |
| **الحالة** | ✅ يعمل |
| **IP** | 34.166.231.191 |
| **نظام التشغيل** | Ubuntu 24.04 LTS |
| **المعالج/الذاكرة** | 1 vCPU, 2GB RAM, 30GB disk |
| **السعر** | 0.23 SAR/ساعة ≈ 165.6 SAR/شهر |
| **الموقع** | الدمام، السعودية |

---

## 📊 مشكلة حذف البيانات (تم حلها)

### المشكلة الأصلية
بيانات المستخدمين كانت تُحذف مع كل تحديث لأن قاعدة البيانات (`data.db`) كانت في مجلد المشروع.

### الحل
نقل قاعدة البيانات إلى مجلد دائم خارج المشروع:

```bash
# المسار الجديد
/var/data/musleh/data.db      # قاعدة البيانات
/var/data/musleh/backups/     # النسخ الاحتياطية
```

### كيفية عمل الحل
1. متغير البيئة `DB_FILE=/var/data/musleh/data.db`
2. التطبيق يستخدم هذا المسار دائماً
3. التحديثات والرفع لـ GitHub **لا تؤثر** على البيانات
4. البيانات آمنة ودائمة 🔒

---

## 🚀 الخطوة 1: الإعداد الأولي

تم تحضير كل شيء. الآن على الخادم:

```bash
# دخول الخادم
ssh -i ~/.ssh/tarout-server-server-07o2.pem root@34.166.231.191

# الانتقال إلى مجلد المشروع
cd /app/musleh  # أو حيثما تم نشر المشروع

# تشغيل script الإعداد
bash setup-production.sh
```

هذا يقوم بـ:
- ✅ إنشاء مجلدات التخزين
- ✅ تثبيت المكتبات
- ✅ توليد مفتاح سري آمن
- ✅ تثبيت PM2 (للمراقبة)

---

## 🔐 الخطوة 2: تعيين المتغيرات البيئية

تحديث ملف `.env.production` على الخادم:

```bash
# تعديل الملف
sudo nano /app/musleh/.env.production
```

**المتغيرات المهمة:**

```env
NODE_ENV=production
PORT=3000
DB_FILE=/var/data/musleh/data.db
BACKUP_DIR=/var/data/musleh/backups
APP_SECRET=<المفتاح الذي وليده الـ script>
ADMIN_EMAIL=your-email@example.com
APP_URL=http://34.166.231.191
```

---

## ▶️ الخطوة 3: بدء التطبيق

```bash
# بدء التطبيق مع PM2
pm2 start server.js --name "musleh" --env /app/musleh/.env.production

# حفظ التكوين
pm2 save

# تفعيل البدء التلقائي عند إعادة تشغيل الخادم
pm2 startup
```

**التحقق من الحالة:**

```bash
# عرض الحالة
pm2 status

# عرض السجلات الحية
pm2 logs musleh --follow

# الموقع
http://34.166.231.191
```

---

## 🔒 الخطوة 4: تفعيل HTTPS/SSL (مهم!)

بعد ربط النطاق المخصص:

```bash
bash setup-ssl.sh yourdomain.sa
```

مثال:
```bash
bash setup-ssl.sh musleh.sa
```

هذا يقوم بـ:
- ✅ إصدار شهادة Let's Encrypt
- ✅ تفعيل HTTPS
- ✅ تجديد تلقائي كل 60 يوم
- ✅ إعادة توجيه HTTP → HTTPS

---

## 💾 الخطوة 5: النسخ الاحتياطية

النسخ الاحتياطية **تعمل تلقائياً**:

- **المدة**: كل 24 ساعة
- **الاحتفاظ**: آخر 14 نسخة
- **المسار**: `/var/data/musleh/backups/`

**التحقق اليدوي:**

```bash
# عرض النسخ المحفوظة
ls -lh /var/data/musleh/backups/

# حجم الاستخدام
du -sh /var/data/musleh/
```

---

## 📈 الخطوة 6: المراقبة والتنبيهات

### عرض الحالة

```bash
# حالة عامة
pm2 status

# إحصائيات الموارد
pm2 monit

# السجلات
pm2 logs musleh --lines 100
```

### إعادة تشغيل الموقع

```bash
# إيقاف مؤقت
pm2 stop musleh

# بدء
pm2 start musleh

# إعادة بدء
pm2 restart musleh
```

### عرض الأخطاء

```bash
# الأخطاء الأخيرة
pm2 logs musleh --err

# مع التتبع الحي
pm2 logs musleh --follow --err
```

---

## 🔄 تحديث الموقع

عند تحديث الكود:

```bash
# 1. سحب التحديثات
git pull origin main

# 2. تثبيت المكتبات (إن لزم)
npm ci --omit=dev

# 3. إعادة بدء التطبيق
pm2 restart musleh

# 4. التحقق
pm2 logs musleh --follow
```

**البيانات آمنة!** ✅
- قاعدة البيانات في `/var/data/musleh/data.db`
- لن تُحذف أو تتأثر بالتحديثات

---

## 🚨 استكشاف الأخطاء

### الموقع لا يستجيب

```bash
# تحقق من الحالة
pm2 status

# عرض الأخطاء
pm2 logs musleh --err

# إعادة بدء
pm2 restart musleh
```

### مشكلة في قاعدة البيانات

```bash
# التحقق من الملف
ls -lh /var/data/musleh/data.db

# الصلاحيات
chmod 644 /var/data/musleh/data.db

# إعادة بدء
pm2 restart musleh
```

### مساحة التخزين

```bash
# عرض الاستخدام
df -h

# مساحة البيانات
du -sh /var/data/musleh/

# تنظيف النسخ القديمة (إن لزم)
# يتم تلقائياً (احتفظ 14 نسخة فقط)
```

---

## 📝 الملفات المهمة

| الملف | الوصف |
|------|-------|
| `.env.production` | متغيرات الإنتاج |
| `setup-production.sh` | script الإعداد |
| `setup-ssl.sh` | script تفعيل HTTPS |
| `/var/data/musleh/data.db` | قاعدة البيانات |
| `/var/data/musleh/backups/` | النسخ الاحتياطية |

---

## 🎯 التحقق النهائي

```bash
# 1. الموقع يعمل
curl http://34.166.231.191

# 2. البيانات محفوظة
ls -la /var/data/musleh/data.db

# 3. النسخ الاحتياطية تعمل
ls /var/data/musleh/backups/ | head -3

# 4. التطبيق مراقب
pm2 status
```

---

## 📞 الدعم

أي مشكلة؟

1. ✅ تحقق من السجلات: `pm2 logs musleh`
2. ✅ تحقق من المساحة: `df -h`
3. ✅ أعد البدء: `pm2 restart musleh`
4. ✅ تحقق من الملفات: `/var/data/musleh/`

---

**آخر تحديث:** 2026-12-15  
**الحالة:** ✅ جاهز للإنتاج
