#!/usr/bin/env bash
# رفع التغييرات إلى GitHub بأمر واحد
# الاستخدام: ./upload.sh "وصف التغيير"

set -e

cd "$(dirname "$0")"

if [ ! -d .git ]; then
  echo "خطأ: هذا المجلد ليس مستودع Git."
  exit 1
fi

BRANCH=$(git rev-parse --abbrev-ref HEAD)
MESSAGE="${1:-تحديث $(date '+%Y-%m-%d %H:%M')}"

echo "الفرع: $BRANCH"
git add -A
git status --short

if git diff --cached --quiet; then
  echo "لا توجد تغييرات جديدة للتسجيل."
else
  git commit -m "$MESSAGE"
fi

echo "سحب التحديثات من GitHub..."
git pull --rebase origin "$BRANCH"

echo "رفع التغييرات..."
git push origin "$BRANCH"

echo "تم الرفع بنجاح."
