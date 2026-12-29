// Writes the notification icons from the same Material Symbols the app uses. Run: node scripts/android-icons.mjs
import { readFileSync, writeFileSync } from 'node:fs'
const src = readFileSync(new URL('../src/ui/icons.ts', import.meta.url), 'utf8')
const map = { ic_note: 'equalizer', ic_play: 'play_arrow', ic_pause: 'pause', ic_next: 'skip_next', ic_previous: 'skip_previous', ic_power: 'power_settings_new' }
for (const [file, name] of Object.entries(map)) {
  const d = src.match(new RegExp(` ${name}: \\['[^']+', '([^']+)'`))[1]
  writeFileSync(new URL(`../android/app/src/main/res/drawable/${file}.xml`, import.meta.url),
`<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="24dp" android:height="24dp" android:viewportWidth="960" android:viewportHeight="960">
    <group android:translateY="960"><path android:fillColor="#FFFFFFFF" android:pathData="${d}" /></group>
</vector>
`)
}
