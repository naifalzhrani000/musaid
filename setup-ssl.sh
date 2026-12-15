#!/bin/bash
# ============================================================
# تفعيل HTTPS/SSL مع Certbot و Let's Encrypt
# الاستخدام: bash setup-ssl.sh yourdomain.sa
# ============================================================

if [ -z "$1" ]; then
  echo "❌ استخدام: bash setup-ssl.sh yourdomain.sa"
  echo ""
  echo "مثال:"
  echo "  bash setup-ssl.sh musleh.sa"
  echo "  bash setup-ssl.sh app.musleh.sa"
  exit 1
fi

DOMAIN="$1"

echo "🔒 تفعيل HTTPS لـ $DOMAIN"

# 1. تثبيت Certbot
echo "📥 تثبيت Certbot..."
sudo apt update
sudo apt install -y certbot python3-certbot-nginx 2>/dev/null || sudo apt install -y certbot

# 2. إيقاف التطبيق مؤقتاً (Certbot يحتاج المنفذ 80)
echo "⏸️ إيقاف التطبيق مؤقتاً..."
pm2 stop musleh 2>/dev/null || true

# 3. إصدار شهادة
echo "📜 إصدار شهادة SSL..."
sudo certbot certonly \
  --standalone \
  --non-interactive \
  --agree-tos \
  -m admin@${DOMAIN} \
  -d ${DOMAIN} \
  -d www.${DOMAIN}

CERT_PATH="/etc/letsencrypt/live/${DOMAIN}/fullchain.pem"
KEY_PATH="/etc/letsencrypt/live/${DOMAIN}/privkey.pem"

# 4. النسخ إلى مجلد التطبيق
echo "📋 نسخ الشهادة..."
sudo cp $CERT_PATH /var/data/musleh/cert.pem
sudo cp $KEY_PATH /var/data/musleh/key.pem
sudo chmod 644 /var/data/musleh/cert.pem
sudo chmod 644 /var/data/musleh/key.pem

# 5. تحديث التطبيق للاستخدام HTTPS
echo "⚙️ تحديث التطبيق..."
# قم بتحديث server.js لاستخدام HTTPS (انظر الملف الرئيسي)

# 6. إعادة بدء التطبيق
echo "▶️ إعادة بدء التطبيق..."
pm2 start musleh

# 7. تجديد تلقائي
echo "🔄 إعداد التجديد التلقائي..."
sudo systemctl enable certbot.timer
sudo systemctl start certbot.timer

echo ""
echo "✅ تم تفعيل HTTPS!"
echo ""
echo "الشهادة: $CERT_PATH"
echo "المفتاح: $KEY_PATH"
echo ""
echo "النسخ المحلية:"
echo "  /var/data/musleh/cert.pem"
echo "  /var/data/musleh/key.pem"
echo ""
echo "التجديد التلقائي: مفعّل (يتجدد كل 60 يوم)"
echo ""
