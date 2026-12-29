# GlassME

A Java ME (J2ME) emulator that plays Nokia-style `.jar` games in a phone or desktop browser, with a liquid glass interface and a multi-touch Nokia keypad. It has no runtime dependencies and no bundler.

## Run it

```bash
cd glassme
node serve.mjs            # Node 18+; prints a localhost and a network address
```

Open the network address on a phone on the same Wi-Fi. Any static HTTPS host also works; over HTTPS the app can be installed to the home screen and used offline.

Two original demos are included: **Star Hopper** (a game) and **Key Lab** (shows held keys, pointer, frame rate, audio, and storage). Add your own `.jar` files with **Add games**, or select a `.jar` and its `.jad` together.

## Structure

| Folder | Contents |
| --- | --- |
| `emulator-core/` | JVM interpreter (`vm.js`), native methods, software renderer, audio synthesiser, snapshots (`machine.js`). `java/` is the CLDC/MIDP/Nokia class library, compiled to `runtime.jar`. The page uses only `engine.js`; the VM runs in a worker. |
| `keypad-input/` | Key codes, multi-touch keypad, pointer cursor |
| `library-storage/` | JAR/JAD import and IndexedDB storage |
| `ui-glass/` | Design tokens, library, player, settings drawer |
| `demo-midlets/`, `demos/` | Demo source and built JARs |
| `tests/` | Unit, engine, and browser tests |

The brief suggested building on FreeJ2ME or J2ME Loader. This engine is written from scratch instead, so it is self-contained and can snapshot a whole running game, which a JVM hosted by CheerpJ cannot. The cost is that it is younger and has not been tested with commercial games. `engine.js` is the only seam the UI depends on, so another core can be put behind it.

## Compatibility

| Works | Does not |
| --- | --- |
| CLDC 1.1, MIDP 2.0 `lcdui`, `lcdui.game`, `rms`, `media` | 3D (M3G, Mascot Capsule) |
| Nokia `FullCanvas`, `DirectGraphics`, `Sound`, `DeviceControl` | AMR audio: browsers cannot decode it, so those sounds are silent |
| MIDI, WAV, MP3, tone sequences, Nokia ringtones | Network, SMS, Bluetooth, file and camera APIs |
| Small parts of the Siemens and Samsung APIs (vibration, light, sound) | Other vendor APIs |

iPhone browsers do not offer vibration to web pages, so haptics work on Android only.

## Keys

| Key | Code | Desktop |
| --- | --- | --- |
| Up / Down / Left / Right / OK | -1 / -2 / -3 / -4 / -5 | Arrows, Enter |
| Left / right soft key | -6 / -7 | Q / W |
| Call | -10 | |
| End | opens the game menu | Esc |
| 0-9, *, # | 48-57, 42, 35 | Digits, `-`, `=` |

Hold `#` to mute. The number keys can be hidden with the gamepad button (Game Mode).

## Build

The compiled JARs are committed, so this is only needed after changing Java code (JDK 8-21, Python 3 for the demos):

```bash
npm run build:runtime && npm run build:demos && npm run build:fixtures
```

## Verification checklist

Automated:

```bash
npm test             # VM, library, RMS, graphics, save states, parsers
npm run test:e2e     # real touch events in Chromium; needs Playwright installed
```

By hand on a phone:

1. **Multi-touch**: open Key Lab. Hold Right on the pad and press 5. `Held` must show `[-4, 53]`. Slide round the pad: diagonals show two directions. Release: `[]`.
2. **Haptics**: each press gives one short tick (Android). Turn off *Key vibration*: no ticks.
3. **Audio**: in Key Lab press 1 (tone), 2 (MIDI), 3 (WAV), # (Nokia sound). Open the menu while MIDI plays: it stops, then continues on Resume.
4. **Save states**: in Star Hopper, save mid-game, play on, then load the save. Position, score, and music return to that moment.
5. **Resume**: leave with *Library*, close the browser, reopen. The card says *Tap to resume*.
6. **High scores**: in Key Lab press 0 twice, restart from the menu. `RMS` still shows the count.
7. **Background**: switch apps mid-game and return. The game has not moved on.
8. **Cursor**: tap the arrow button and drag on the pad. OK draws a circle at the dot.
9. **Display**: try 15/30/60 FPS, Fit/Integer/Smooth, 128 × 128, landscape, and both themes.
