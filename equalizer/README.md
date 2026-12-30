# Liquid Glass Equalizer

A 10-band equalizer and music player with a real 3D deck (WebGL), 24 presets, and an Android app that
keeps equalizing after you close it.

- **Deck**: two speaker-cone dials and ten glass-tube faders, lit by the music. Drag, use arrow keys, or double-tap to reset.
- **Sound**: preamp with auto headroom, 10 bands, bass boost, vocal clarity, mid/side virtualizer, balance,
  reverb (studio, room, hall, plate), loudness and a limiter. Every change is smoothed, so nothing clicks.
- **Player**: MP3, WAV, FLAC and OGG from your device, a queue, and three built-in demo tracks.
- **Keys**: Space plays, M mutes, B bypasses.

## Web

    npm install
    npm run dev                 # develop
    npm test                    # unit tests
    npm run build               # one self-contained file: dist/index.html
    node tests/browser.cjs      # end-to-end sound and interface checks (needs Playwright)

A browser page plays in the background only while its tab exists, and can only change its own music.

## Android

    npm run build
    cd android && ./gradlew assembleRelease lintRelease testReleaseUnitTest

The APK lands in `android/app/build/outputs/apk/release/`. Android 9 or later. No internet permission.

- `EqService` is a foreground service: it holds the system-wide equalizer and keeps the player alive
  when the app is swiped away. Its notification has the controls and an off button.
- **Other apps**: phones differ in what they let through, so the in-app test tries four methods by ear:
  classic effects or the precise 31-band one, each on all sound (audio session 0) or on players that
  announce their session. The effect is rebuilt when a player starts or the output changes.
- Players with an Equalizer button can open the app directly, which attaches it to that player.
- With the classic effects, preamp and balance do not reach other apps.
- Reverb applies only to music played inside the app.
- "Force stop" in system settings always ends an app. Some brands also end background apps to save
  battery: set the app's battery use to Unrestricted.

To sign for a store, create `android/keystore.properties` with `storeFile`, `storePassword`, `keyAlias` and
`keyPassword`. Both it and `*.jks` are ignored by git. Without it, the build uses the local debug key.

## Credits

Material Symbols (Apache 2.0), Plus Jakarta Sans and JetBrains Mono (OFL), three.js and React (MIT).
