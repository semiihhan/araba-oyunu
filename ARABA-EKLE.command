#!/bin/bash
cd "$(dirname "$0")"
[ -z "$1" ] && echo "Araba dosyasini bu dosyanin ustune surukle." && exit
[ -d arac-ekle/node_modules ] || (cd arac-ekle && npm install)
node arac-ekle/arac-ekle.mjs "$@"
