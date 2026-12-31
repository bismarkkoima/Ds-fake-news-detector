# Boostline

A 3D car and engine builder that looks like an old in-dash tuning screen. One offline app for Android and Windows.

- **Car**: a full 3D coupe with about 180 named parts in 14 systems. Tap a part to see what it does, then move, turn, scale, colour, hide or copy it. Paint, mesh, wire and x-ray views, and a slider that pulls the car apart.
- **Engine**: 10 layouts from inline 3 to V12 and flat 6. Set bore and stroke and the engine rebuilds. Pistons, rods, cams and valves move in the real firing order.
- **Tune**: turbos, blower, nitrous, cams, internals, fuel, body kit, wings, wheels, stance and colours.
- **Map**: fuel and spark tables as a 3D block chart you can edit, with the knock limit drawn beside them.
- **Dyno**: power and torque curves, 0 to 100, quarter mile, and warnings when a setup would break the engine.
- **Files**: save builds, add your own shapes, open `.glb`, `.obj` and `.stl` models, export `.glb`, `.obj` and `.stl`.

Keys on PC: 1 to 6 change screen, S starts the engine, hold R to rev, Ctrl+Z undoes, F11 is full screen.

The power figures are estimates for comparing builds, not tuning advice for a real car.

## Build

    npm install
    npm run build        # dist/index.html, the whole app in one file
    npm test             # engine, tuning and geometry checks
    node tests/browser.cjs all        # end-to-end checks (needs Playwright)

**Android** (10 or later, no internet permission):

    cd android && ./gradlew assembleRelease lintRelease testReleaseUnitTest

**Windows**:

    cd desktop && npm install && npm run exe      # dist/desktop/Boostline.exe

Without `android/keystore.properties` the APK is signed with the building machine's debug key: fine to try, not for a store.

## Layout

`src/engine.ts`, `src/chassis.ts` and `src/body.ts` build the geometry from settings. `src/layouts.ts` holds firing orders and piston
motion, `src/sim.ts` the power model, `src/view.ts` the renderer, `src/main.ts` the screens.
