#!/usr/bin/env bash
# رفع التغييرات إلى GitHub بأمر واحد
# الاستخدام: ./upload.sh "وصف التغيير"
# إذا لم تكتب وصفًا، يُستخدم وصف افتراضي مع التاريخ.

set -e

# الانتقال إلى مجلد السكربت نفسه (يجب أن يكون داخل مجلد المستودع)
cd "$(dirname "$0")"

if [ ! -d .git ]; then
  echo "خطأ: هذا المجلد ليس مستودع Git."
  exit 1
fi

BRANCH=$(git rev-parse --abbrev-ref HEAD)
MESSAGE="${1:-تحديث $(date '+%Y-%m-%d %H:%M')}"

echo "الفرع: $BRANCH"
echo "التغييرات:"
git add -A
git status --short

if git diff --cached --quiet; then
  echo "لا توجد تغييرات جديدة للرفع."
  exit 0
fi

git commit -m "$MESSAGE"
git push origin "$BRANCH"

echo "تم الرفع بنجاح."
