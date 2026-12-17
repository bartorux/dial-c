#!/bin/bash
# Builds js/raw-decoder.js from LibRaw with Emscripten (3.1.6 used). No threads: GitHub Pages cannot enable them.
set -e; cd "$(dirname "$0")"; L=${LIBRAW:?Set LIBRAW to a checkout of https://github.com/LibRaw/LibRaw (built from 81b02b2)}
F="-O3 -msimd128 -fexceptions -DLIBRAW_NOTHREADS -DNO_LCMS -DNO_JPEG -DNO_JASPER -I$L -w"
SRC=$(sed -n '/^lib_libraw_a_SOURCES/,/^$/p' $L/Makefile.am | tr -d '\\' | grep -oE 'src/[A-Za-z0-9_/]+\.cpp' | sort -u)
mkdir -p o; for s in $SRC; do o=o/$(echo $s | tr / _).o; [ -f $o ] || echo "em++ $F -c $L/$s -o $o"; done | xargs -P 2 -I{} sh -c "{}"
em++ $F wrap.cpp o/*.o -o libraw.js -s SINGLE_FILE=1 -s MODULARIZE=1 -s EXPORT_NAME=LibRawModule -s ENVIRONMENT=worker,node -s ALLOW_MEMORY_GROWTH=1 -s INITIAL_MEMORY=64MB -s MAXIMUM_MEMORY=2GB -s TOTAL_STACK=2MB -s FILESYSTEM=0 -s EXPORTED_FUNCTIONS=_malloc,_free -s EXPORTED_RUNTIME_METHODS=UTF8ToString
ls -la libraw.js
cat libraw.js worker.js | node -e 'const s=require("fs").readFileSync(0,"utf8");require("fs").writeFileSync(process.argv[1],"/* LibRaw (https://www.libraw.org), LGPL-2.1 or CDDL-1.0. Built by tools/raw/build.sh */\nwindow.RAW_LIB="+JSON.stringify(s)+";\n")' "${OUT:-../../js/raw-decoder.js}"
