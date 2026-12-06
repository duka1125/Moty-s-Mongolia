#!/bin/bash
# Every Motors — сервер функц (и-мэйл) болон Firestore Rules-ийг шинэчлэх скрипт (Mac)
set -e
PROJECT=moty-s-mongolia
DIR="$HOME/everymotors-deploy"
FB="npx -y firebase-tools@latest"
say() { printf "\n\033[1;34m▶ %s\033[0m\n" "$1"; }
ok()  { printf "\033[1;32m✓ %s\033[0m\n" "$1"; }

say "1/4 Кодыг татаж байна (main)"
rm -rf "$DIR" && mkdir -p "$DIR" && cd "$DIR"
curl -fsSL -o code.zip https://github.com/duka1125/Moty-s-Mongolia/archive/refs/heads/main.zip
unzip -q code.zip && cd Moty-s-Mongolia-main
ok "Татагдлаа"

say "2/4 Firebase-д нэвтэрч байна (өмнө нь нэвтэрсэн бол шууд өнгөрнө)"
$FB login
ok "Нэвтэрсэн"

say "3/4 Firestore Rules шинэчилж байна"
$FB deploy --only firestore:rules --project $PROJECT
ok "Rules шинэчлэгдлээ"

say "4/4 И-мэйлийн сервер функцийг шинэчилж байна (2–5 минут)"
npm --prefix functions install --silent
$FB deploy --only functions --project $PROJECT --force
printf "\n\033[1;32m✅ Бүгд бэлэн! Claude-д «болсон» гэж бичээрэй.\033[0m\n"
