#!/bin/bash
# ============================================================
# إعداد خادم الإنتاج (server-07o2 على Tarout)
# الاستخدام: bash setup-production.sh
# ============================================================

set -e

echo "🚀 إعداد خادم الإنتاج..."

# 1. إنشاء مجلدات البيانات
echo "📁 إنشاء مجلدات التخزين..."
sudo mkdir -p /var/data/musleh/backups
sudo chmod 755 /var/data/musleh
sudo chmod 755 /var/data/musleh/backups

# 2. التحقق من Node.js
echo "🔍 التحقق من Node.js..."
node --version || (echo "❌ Node.js غير مثبت" && exit 1)

# 3. تثبيت المكتبات
echo "📦 تثبيت المكتبات..."
npm ci --omit=dev

# 4. إنشاء مفتاح سري
echo "🔐 إنشاء مفتاح سري آمن..."
APP_SECRET=$(openssl rand -hex 32)
echo "✅ المفتاح السري: $APP_SECRET"
echo "   ضعه في .env.production كـ: APP_SECRET=$APP_SECRET"

# 5. تثبيت PM2 (للمراقبة)
echo "⚙️ تثبيت PM2..."
npm install -g pm2 || sudo npm install -g pm2

# 6. بدء التطبيق
echo "▶️ بدء التطبيق..."
pm2 start server.js --name "musleh" --env /path/to/.env.production
pm2 save
pm2 startup

echo ""
echo "✅ تم الإعداد بنجاح!"
echo ""
echo "الخطوات التالية:"
echo "1. حدّث APP_SECRET في .env.production: $APP_SECRET"
echo "2. بدء التطبيق: pm2 start server.js --name 'musleh'"
echo "3. المراقبة: pm2 logs musleh --follow"
echo "4. تفعيل SSL/HTTPS: bash setup-ssl.sh (أنظر الملف)"
echo ""
