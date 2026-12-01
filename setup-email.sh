#!/bin/bash
# Every Motors — баримтыг и-мэйлээр илгээх сервер функцийг асаах скрипт (Mac)
set -e
PROJECT=moty-s-mongolia
DIR="$HOME/everymotors-email"
FB="npx -y firebase-tools@latest"
say() { printf "\n\033[1;34m▶ %s\033[0m\n" "$1"; }
ok()  { printf "\033[1;32m✓ %s\033[0m\n" "$1"; }

say "1/6 Node.js шалгаж байна"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js суугаагүй байна. Нээгдэх хуудаснаас LTS хувилбарыг татаж суулгаад, Terminal-аа хааж нээгээд энэ командыг дахин ажиллуулна уу."
  open "https://nodejs.org/en/download" ; exit 1
fi
ok "Node $(node -v)"

say "2/6 Кодыг татаж байна"
rm -rf "$DIR" && mkdir -p "$DIR" && cd "$DIR"
curl -fsSL -o code.zip https://github.com/duka1125/Moty-s-Mongolia/archive/refs/heads/email-feature.zip
unzip -q code.zip && cd Moty-s-Mongolia-email-feature
ok "Татагдлаа"

say "3/6 Firebase-д нэвтрэх — хөтөч нээгдэнэ, Firebase-ийн Google бүртгэлээрээ нэвтэрнэ үү"
$FB login --no-tty >/dev/null 2>&1 || $FB login
ok "Нэвтэрсэн"

say "4/6 Firestore-ийн байршлыг шалгаж байна"
LOC=$($FB firestore:databases:get "(default)" --project $PROJECT --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);console.log((j.result||j).locationId||"")}catch(e){console.log("")}})')
case "$LOC" in
  nam5) REGION=us-central1 ;; eur3) REGION=europe-west1 ;; "") echo "Байршлыг олж чадсангүй."; exit 1 ;; *) REGION=$LOC ;;
esac
sed -i '' "s/REGION_TBD/$REGION/" functions/index.js
ok "Байршил: $LOC → функц $REGION-д ажиллана"

say "5/6 info@everymotors.mn-ийн нууц үгийг оруулна уу (бичихэд харагдахгүй, Enter дарна)"
$FB functions:secrets:set SMTP_PASS --project $PROJECT
ok "Нууц үг Firebase-ийн нууц хадгалах хэсэгт хадгалагдлаа"

say "6/6 Сервер функцийг асааж байна (2–5 минут)"
npm --prefix functions install --silent
if ! $FB deploy --only functions --project $PROJECT --force; then
  echo "Анх удаа асаахад Google-ийн эрх тохирох хүртэл хэдэн минут шаардлагатай байдаг. 90 секунд хүлээгээд дахин оролдоно..."
  sleep 90
  $FB deploy --only functions --project $PROJECT --force
fi
printf "\n\033[1;32m✅ Бүгд бэлэн! Claude-д «болсон, байршил: %s» гэж бичээрэй.\033[0m\n" "$REGION"
