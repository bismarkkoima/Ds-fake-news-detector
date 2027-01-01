# HEIF encoder

Browsers can show HEIF pictures on some systems but cannot write them, so the app carries its own encoder, `heif.js` (WebAssembly in one file, no internet needed).

| Part | Version | Licence |
| --- | --- | --- |
| [libheif](https://github.com/strukturag/libheif), writes the file | 1.21.2 | LGPL 3, `LICENSE-libheif.txt` |
| [kvazaar](https://github.com/ultravideo/kvazaar), compresses the picture | 2.3.2 | BSD 3-clause, `LICENSE-kvazaar.txt` |
| `heif.c`, the few lines that connect them to the app | | part of Boostline |

Both libraries are unchanged. To build `heif.js` again, or with another libheif, install [Emscripten](https://emscripten.org) and run `sh build.sh` from an empty folder.

HEIF pictures use HEVC compression, which is covered by patents in some countries. That matters if the app is ever sold: ask about a licence, or leave HEIF out (remove the choice in `src/main.ts`).
