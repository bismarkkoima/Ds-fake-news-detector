#!/bin/sh
# Builds heif.js from source. Needs git, cmake and Emscripten (emcc on the path); run it in an empty folder: sh path/to/build.sh
set -e
here=$(cd "$(dirname "$0")" && pwd)
[ -d libheif ] || git clone -q --depth 1 -b v1.21.2 https://github.com/strukturag/libheif
[ -d kvazaar ] || git clone -q --depth 1 -b v2.3.2 https://github.com/ultravideo/kvazaar
flags="-O3 -msimd128"
emcmake cmake -S kvazaar -B k -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DBUILD_TESTS=OFF -DCMAKE_C_FLAGS="$flags" -DCMAKE_INSTALL_PREFIX="$PWD/i" -DCMAKE_DISABLE_FIND_PACKAGE_Threads=ON
cmake --build k -j4 --target kvazaar
mkdir -p i/include i/lib && cp kvazaar/src/kvazaar.h i/include/ && cp "$(find k -name libkvazaar.a | head -1)" i/lib/
emcmake cmake -S libheif -B h -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DENABLE_PLUGIN_LOADING=OFF -DENABLE_MULTITHREADING_SUPPORT=OFF -DENABLE_PARALLEL_TILE_DECODING=OFF \
  -DWITH_KVAZAAR=ON -DWITH_KVAZAAR_PLUGIN=OFF -DKVAZAAR_INCLUDE_DIR="$PWD/i/include" -DKVAZAAR_LIBRARY="$PWD/i/lib/libkvazaar.a" \
  -DWITH_LIBDE265=OFF -DWITH_X265=OFF -DWITH_AOM_DECODER=OFF -DWITH_AOM_ENCODER=OFF -DWITH_DAV1D=OFF -DWITH_SvtEnc=OFF -DWITH_RAV1E=OFF -DWITH_LIBSHARPYUV=OFF -DWITH_UNCOMPRESSED_CODEC=OFF \
  -DWITH_OpenH264_DECODER=OFF -DWITH_HEADER_COMPRESSION=OFF -DWITH_GDK_PIXBUF=OFF -DWITH_EXAMPLES=OFF -DBUILD_TESTING=OFF -DCMAKE_CXX_FLAGS_RELEASE="-Oz -DNDEBUG" -DCMAKE_CXX_FLAGS="-msimd128 -fexceptions -D__EMSCRIPTEN_STANDALONE_WASM__"
cmake --build h -j4 --target heif
emcc $flags -Ilibheif/libheif/api -Ih -c "$here/heif.c" -o heif.o
em++ $flags -fexceptions heif.o "$(find h -name libheif.a | head -1)" i/lib/libkvazaar.a -o "$here/heif.js" \
  -sSINGLE_FILE=1 -sSINGLE_FILE_BINARY_ENCODE=0 -sMODULARIZE=1 -sEXPORT_NAME=Heif -sENVIRONMENT=web,worker -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=2GB -sSTACK_SIZE=5MB -sFILESYSTEM=0 -sEXPORTED_FUNCTIONS=_malloc,_free -sEXPORTED_RUNTIME_METHODS=HEAPU8,UTF8ToString
