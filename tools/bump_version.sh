#!/bin/sh
# Stamp index.html's own script/style links with a timestamp so browsers fetch fresh copies
# after each release (GitHub Pages caches files for 10 minutes). Run before committing a release.
cd "$(dirname "$0")/.." || exit 1
V=$(date +%Y%m%d%H%M)
sed -i '' -E 's#(href|src)="(styles\.css|config\.js|rules\.js|ingest\.js|store\.js|app\.js)(\?v=[^"]*)?"#\1="\2?v='"$V"'"#g' index.html
echo "index.html assets stamped v=$V"
