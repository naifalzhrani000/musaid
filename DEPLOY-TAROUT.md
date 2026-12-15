# دليل النشر على طروق (خادم Ubuntu 24.04)

هذا الدليل لخادم CPU من طروق بنظام Ubuntu 24.04. الحجم المتوسط (2 معالج، 4 غيغابايت ذاكرة، 50 غيغابايت تخزين) يكفي المشروع، والحجم الصغير يكفي في البداية.

الترتيب: المتصفح ← Caddy (يتولى HTTPS على المنفذين 80 و443) ← الموقع (Node على المنفذ 3000 داخل الخادم فقط).

## 1. قبل البدء
- أنشئ الخادم من لوحة طروق، واحتفظ بمفتاح SSH.
- عند مزوّد الدومين أضف سجل `A` يشير إلى عنوان IP الخادم، مثلًا `musleh.sa` و`www`. انتظر حتى يعمل السجل قبل الخطوة 6.

## 2. الدخول وتحديث النظام
```bash
ssh root@IP_الخادم
apt update && apt upgrade -y
apt install -y curl unzip ufw
```

## 3. الجدار الناري
```bash
ufw allow OpenSSH
ufw allow 80
ufw allow 443
ufw enable
```
لا تفتح المنفذ 3000؛ لا يصل إليه إلا Caddy من داخل الخادم.

## 4. تثبيت Node 22
```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs
node -v   # يجب أن يكون 22.13 أو أحدث
```

## 5. رفع المشروع وتجهيز المجلدات
من جهازك (PowerShell):
```powershell
scp musleh-v19-fixed2.zip root@IP_الخادم:/root/
```
على الخادم:
```bash
useradd --system --home /opt/musleh --shell /usr/sbin/nologin musleh
mkdir -p /opt/musleh /var/data/backups
unzip -o /root/musleh-v19-fixed2.zip -d /opt/musleh
chown -R musleh:musleh /opt/musleh /var/data
chmod 700 /var/data
```
لا يحتاج الموقع إلى `npm install` في الإنتاج، لأنه لا يعتمد على أي حزم خارجية.

## 6. ملف الإعدادات (الأسرار)
```bash
nano /etc/musleh.env
```
```
PORT=3000
DB_FILE=/var/data/data.db
BACKUP_DIR=/var/data/backups
APP_URL=https://musleh.sa
TRUST_PROXY=1
EMAIL_VERIFY_REQUIRED=1
ADMIN_EMAIL=بريدك@دومينك
APP_SECRET=ضع_هنا_ناتج_الأمر_التالي
RESEND_API_KEY=
MAIL_FROM=مُصلح <noreply@musleh.sa>
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=mailto:بريدك@دومينك
GOOGLE_CLIENT_ID=
```
لتوليد `APP_SECRET`:
```bash
openssl rand -hex 32
```
ثم احمِ الملف:
```bash
chown root:musleh /etc/musleh.env && chmod 640 /etc/musleh.env
```
- مفاتيح VAPID تولّدها بالأمر الموجود في README.
- `APP_SECRET` لا تغيّره بعد التشغيل، لأن تغييره يُبطل الرموز المرسلة وقتها.

## 7. تشغيل الموقع كخدمة دائمة (systemd)
```bash
nano /etc/systemd/system/musleh.service
```
```ini
[Unit]
Description=Musleh
After=network.target

[Service]
User=musleh
WorkingDirectory=/opt/musleh
EnvironmentFile=/etc/musleh.env
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=3
KillSignal=SIGTERM
TimeoutStopSec=15
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=/var/data
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```
```bash
systemctl daemon-reload
systemctl enable --now musleh
systemctl status musleh
curl http://127.0.0.1:3000/healthz   # يجب أن يرجع {"ok":true}
```

## 8. HTTPS عبر Caddy
```bash
apt install -y debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
apt update && apt install -y caddy
nano /etc/caddy/Caddyfile
```
```
musleh.sa, www.musleh.sa {
    encode gzip
    request_body {
        max_size 35MB
    }
    reverse_proxy 127.0.0.1:3000
}
```
```bash
systemctl reload caddy
```
يحصل Caddy على شهادة HTTPS ويجدّدها تلقائيًا. افتح `https://musleh.sa` وتأكد أن الموقع يعمل.

> لماذا `TRUST_PROXY=1`؟ Caddy يضع عنوان الزائر الحقيقي في `X-Forwarded-For`، والموقع يقرأ آخر عنوان فيه. بدون هذا الإعداد يرى الموقع كل الزوار بعنوان واحد (127.0.0.1)، فتُطبَّق حدود المحاولات على الجميع معًا.
>
> `CF_PROXY=1` لا تضعه إلا إذا وضعت الموقع خلف Cloudflare (السحابة البرتقالية).

## 9. تفعيل حساب المدير
سجّل في الموقع بالبريد الموجود في `ADMIN_EMAIL`، ثم وثّقه بالرمز الذي يصلك. يصير الحساب مديرًا تلقائيًا.

## 10. النسخ الاحتياطي
- الموقع ينشئ نسخة يومية في `/var/data/backups`، ويحتفظ بآخر 14 نسخة.
- هذه النسخ على القرص نفسه، فلو تلف الخادم ضاعت معه. انسخها خارج الخادم أسبوعيًا على الأقل. مثلًا من جهازك:
  ```powershell
  scp -r root@IP_الخادم:/var/data/backups .\musleh-backups
  ```
- إذا كانت طروق تقدم لقطات (Snapshots) للخادم، ففعّلها أيضًا.

## 11. المتابعة
```bash
journalctl -u musleh -f          # اللوج المباشر
journalctl -u musleh --since today | grep -E "backup|disk|mail|push"
df -h /var/data                   # المساحة المتبقية
```

## 12. تحديث الموقع بإصدار جديد
```bash
systemctl stop musleh
cp /var/data/data.db /var/data/backups/before-update-$(date +%F).db
unzip -o /root/الإصدار-الجديد.zip -d /opt/musleh
chown -R musleh:musleh /opt/musleh
systemctl start musleh && curl http://127.0.0.1:3000/healthz
```
عند تغيير ملفات الواجهة غيّر قيمة `CACHE` في `public/sw.js`، كي يحصل الجوال على الملفات الجديدة.

## 13. التحديثات الأمنية للنظام
```bash
apt install -y unattended-upgrades
dpkg-reconfigure -plow unattended-upgrades
```

## قائمة تحقق قبل الإطلاق
- [ ] `https://دومينك/healthz` يرجع `{"ok":true}`
- [ ] المنفذ 3000 مغلق من الخارج: `curl http://IP_الخادم:3000` يجب أن يفشل
- [ ] رمز تفعيل البريد يصل (وراجع مجلد الرسائل المزعجة)
- [ ] حساب المدير يعمل
- [ ] نسخة احتياطية ظهرت في `/var/data/backups` بعد دقائق من التشغيل
- [ ] «إرسال إشعار تجريبي» من صفحة الحساب يعمل
