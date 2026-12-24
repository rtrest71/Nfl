#!/bin/bash
# Double-click in Finder to open the archive.
cd "$(dirname "$0")" || exit 1
command -v npm >/dev/null || { echo "Install Node.js 22 or newer from https://nodejs.org first."; read -r; exit 1; }
[ -d node_modules ] || npm ci || exit 1
(sleep 5; open "http://localhost:4310" 2>/dev/null) &
npm start
