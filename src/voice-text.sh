#!/bin/sh
# يحوّل مقطعًا صوتيًا إلى نص عربي داخل الخادم، ويطبعه: sh voice-text.sh <whisper-cli> <ملف النموذج> <المقطع> <نوعه>
# رمز الخروج 4: المقطع أطول من 4 دقائق (الصفحة توقف التسجيل عند 3). 5: ملف لا يُقرأ. غيرهما: عطل في البرنامج
set -eu
cli=$1; model=$2; src=$3
case $4 in audio/webm) fmt=matroska;; audio/ogg) fmt=ogg;; audio/mp4) fmt=mov;; audio/mpeg) fmt=mp3;; audio/wav) fmt=wav;; *) exit 2;; esac
d=$(mktemp -d); trap 'rm -rf "$d"' EXIT
cp "$src" "$d/in"
# الملف من مستخدم: لا يُفتح بصلاحيات الخادم، ولا يُقرأ منه إلا الصوت
low=
if [ "$(id -u)" = 0 ]; then chown -R nobody "$d"; low='setpriv --reuid=nobody --regid=nogroup --clear-groups --no-new-privs'; fi
$low timeout -k 5 60 ffmpeg -nostdin -v error -protocol_whitelist file -f "$fmt" -i "$d/in" -vn -ac 1 -ar 16000 -c:a pcm_s16le -t 241 "$d/a.wav" >&2 || case $? in 124|126|127|137|143|228|243|244|254) exit 1;; *) exit 5;; esac # الأولى: مهلة أو برنامج ناقص أو قرص أو ذاكرة
[ "$(wc -c <"$d/a.wav")" -lt 7690000 ] || exit 4
$low timeout -k 5 280 nice -n 10 "$cli" -m "$model" -l ar -t 2 -nt -np -f "$d/a.wav" || exit 1
