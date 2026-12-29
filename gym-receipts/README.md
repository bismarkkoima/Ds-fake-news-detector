# RepReceipt

An Android app for gym instructors: record what each client paid and for which period, then send the
receipt on WhatsApp, save it as a PDF, print it, or share it as a picture.

- Works offline. Records stay on the phone (and in Android's own backup, if that is turned on).
- Shows who is paid up, whose time is ending, and what each month brought in.
- Android 8 and later. Glass refraction needs Android 13; Android 12 gets blur, older phones a solid tint.

## Build

Needs JDK 17+ and the Android SDK (API 36).

    ./gradlew testDebugUnitTest   # tests; screenshots go to app/build/screens
    ./gradlew assembleRelease     # app/build/outputs/apk/release

Release signing reads `keystore.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`),
which is not in git. Every update must be signed with the same key or phones will refuse to install it.

Photo sources are in `PHOTO-CREDITS.md`. The Archivo typeface is under the licence in `FONT-LICENSE.txt`.
