# Boostline

A 3D car and engine builder that looks like an old in-dash tuning screen. One offline app for Android and Windows.

- **Car**: three built-in cars, plus any car file you load. About 180 to 220 named parts in 14 systems. Tap a part to see what it does, then move, turn, scale, reshape, colour, hide or copy it. Paint, mesh, wire and x-ray views, and a slider that pulls the car apart.
- **Sit inside**: look around the cabin from the driver's, passenger's or back seat. Drag to look, pinch or scroll to zoom, tap a part to change it.
- **Engine**: 10 layouts from inline 3 to V12 and flat 6. Set bore and stroke and the engine rebuilds. Pistons, rods, cams and valves move in the real firing order.
- **Tune**: turbos, blower, nitrous, cams, internals, fuel, wheels, stance, body kits, off-road gear, cabin, paint finishes and colours.
- **Map**: fuel and spark tables as a 3D block chart you can edit, with the knock limit drawn beside them.
- **Dyno**: power and torque curves, 0 to 100, quarter mile, and warnings when a setup would break the engine.
- **Files**: save builds, add your own shapes, open `.glb`, `.obj` and `.stl` models, export `.glb`, `.obj` and `.stl`.

Keys on PC: 1 to 6 change screen, I sits inside the car, P opens the photo studio, S starts the engine, hold R to rev, Ctrl+Z undoes, F11 is full screen.

The power figures are estimates for comparing builds, not tuning advice for a real car.

## Pictures

**Screenshot** saves what is on this screen without buttons or labels: the car, the engine, a single part, the map or the dyno graph.

**Photo studio** (key P) puts the model in front of a backdrop first. Choose the whole car, only the engine, or the part you had selected; a photo studio, a garage,
a design studio, white, black, or cut out; the side to look from; the shape (16:9, 1:1, 4:5, 9:16) and the size (Full HD, 4K, 8K).

| File type | Good for |
| --- | --- |
| PNG | every pixel exactly as drawn, and cut-out pictures with a see-through background |
| JPEG | opens everywhere, small |
| HEIF (`.heic`) | as good as JPEG here, used by newer phones; Windows may ask for its HEIF extension |

Pictures go to Pictures/Boostline, which is part of the gallery on Android. Other files go to Downloads/Boostline. In a browser everything is a normal download.

The three rooms are real 3D rooms (`src/sets.ts`), so they also light the car and show up in its paint. Their light is worked out once when a room opens;
`src/stage.ts` puts the model in and draws its soft shadow. Large pictures are drawn in pieces at twice the size and then shrunk, so they also work on small graphics
chips. HEIF is written by an encoder that comes with the app, see [`vendor/heif`](vendor/heif).

## Car files

A car is a small `.json` file, separate from the app. All car models are in the folder [`car-models`](../car-models) at the top of this repository: `Lexus-LX-2025.json`,
`Range-Rover-Sport-2026.json`, `VW-Arteon-R-Line-2018.json` (needs app 1.4), `BMW-X6-xDrive35d-2026.json` (needs app 1.5),
`Lamborghini-Urus-2021.json` (needs app 1.6), `Toyota-Crown-2026.json` and `Toyota-RAV4-2026.json` (need app 1.7),
`Toyota-Land-Cruiser-300.json` (needs app 1.8). Press **Load a car file** on the
Car screen to add it to the car list. **Edit body shape** puts a side photo behind the car's outline so you can drag the lines to match;
save the result as a new car file on the Files screen. `src/shape.ts` documents every field.

The Lexus is traced from four photos whose camera positions were worked out first, so its lines land on the photos, and it is built to its
listed size. Nose, bumpers, lamps, grille and spoilers are separate traced panels (`sheets` in the car file). It is not made from factory
data, details the photos do not show are guesses, and it carries no logos.

Its cabin (needs app 1.6, older versions show a plain one) is placed through the solved camera of the straight view in
[Lexus's own 2022 LX brochure](https://www.lexus.com/content/dam/lexus/documents/fcv/MY22_LX_POG.pdf), turned round for right-hand drive: both screens, the
middle stack, shifter, console, wheel, instruments and the arched door handles. Switch positions, seats and roof console follow the drawings in the
[LX 600 quick guide](https://assets.sia.toyota.com/publications/en/om-s/OM60V46U/pdf/OM60V46U.pdf). Both show an LX 600, which shares its cabin design with the
LX 500d. The seat and trim colour is the one this car had before, not the brochure's. The rear bench, the boot and the lower door panels are partly guesses.

The Range Rover Sport (S D300) goes a step further. Its body is a set of smooth surfaces fitted to photos through solved camera positions, with
every panel cut out along the real panel lines (`skin` in the car file, `src/skin.ts` in the app). It also brings its own cabin: dash, screens,
steering wheel, console, seats and trims. Dragging the outline on **Edit body shape** stretches the measured body and everything in it. Its roof is
1.77 m high, as in the photos; the maker lists 1.82 m. The straight side and the whole rear were not in the owner's photos, so freely licensed
photos of the same model were used to measure those. No photo is part of the app, and there are no logos.

The VW Arteon (2.0 TSI R-Line, the coupe built before the 2020 update) is made the same way, from photos of three Arteons. The black coupe gives
the front, the rear, the cabin and the wheels. The doors, sills and bonnet creases were read from a white coupe and the straight side from a
wagon, because reflections hide them on black paint. The rear seats, the boot and the underside are not in the photos, so those are guesses.

The BMW X6 (xDrive35d M Sport, the 2023 facelift, right-hand drive) is made the same way from the owner's photos, which show the front, the
rear, the wheels and the cabin. The straight side and the rear three-quarter view were not among them, so those were measured in two freely
licensed photo sets of an earlier X6 with the same doors, windows and rear
([1](https://www.pexels.com/photo/a-bmw-x6-at-the-side-of-the-road-10054992/), [2](https://www.pexels.com/photo/a-black-bmw-at-the-side-of-the-road-10054996/)).
The engine is set to the 286 PS listed for this model in Japan ([source](https://car.motor-fan.jp/catalog/model/x6/grade/10154485)); the app has no
diesel, so it runs on petrol there. The rear bench, the boot, the door trims' lower half and the underside are not in the photos, so those are guesses.

The Lamborghini Urus (2021, right-hand drive) has a body of flat facets and sharp folds, which smooth nets cannot follow. Its panels were solved
as a faceted surface through the folds seen in the photos and are stored as ready-made meshes (`b` in a panel, `src/skin.ts` in the app); its
cabin is stored the same way. The sale listing it was asked for could not be opened by an automated visitor, so the shape comes from freely
licensed photos of several Uruses ([front](https://www.pexels.com/photo/red-lamborghini-urus-parked-on-street-close-up-photo-12253005/),
[side](https://www.pexels.com/photo/white-lamborghini-urus-in-garage-15489298/), [rear](https://www.pexels.com/photo/back-of-an-orange-lamborghini-urus-26673801/),
[cabin](https://www.pexels.com/photo/lamborghini-car-interior-19223070/), [seats](https://www.pexels.com/photo/black-and-yellow-seat-of-lamborghini-18536578/))
and the yellow factory trim of [this one](https://www.pexels.com/photo/yellow-lamborghini-urus-9145472/). Size and power follow
[CarExpert](https://www.carexpert.com.au/lamborghini/urus/exterior-and-dimensions) and
[Top Gear](https://topgear.com/car-reviews/lamborghini/urus/40t-fsi-v8-5dr-auto/spec). The rear bench, the boot, the roof lining and the underside are guesses.

The Toyota Crown and the Toyota RAV4 (both 2026, Limited grade) are made like the Urus and also bring their own wheels (`wheel` in the car file; pick
another rim style and the app's rims take their place). They are measured in Toyota's press photos of the
[Crown](https://pressroom.toyota.com/album/2026-toyota-crown/), the [2023 Crown](https://pressroom.toyota.com/album/2023-toyota-crown/), which has the same body, and the
[RAV4](https://pressroom.toyota.com/album/2026-toyota-rav4/), outside and inside. Those show left-hand-drive cars; the cabins are turned round for right-hand drive
and can be switched back. The RAV4 came out 8 cm longer in the photos than Toyota lists, so the file also carries the listed length and the app draws the nose and the tail in to
it. Both run Toyota's 2.5-litre hybrid. The app has no electric motors, so it drives them on the petrol engine alone: about 180 hp, where Toyota gives 236 hp for the
RAV4's whole system ([source](https://pressroom.toyota.com/the-next-adventure-begins-2026-rav4-arrives-this-winter/)). The underside, the boot floor and whatever the photos do not show
are guesses.

The Toyota Land Cruiser 300 (ZX, right-hand drive, seven seats) is made the same way, from Toyota's
[launch photos](https://global.toyota/en/album/images/35758437/) and the pages of [toyota.jp](https://toyota.jp/landcruiser300/), outside and inside: three rows of
seats, walnut, perforated leather, the boot and its own 20-inch wheels. It has Toyota's listed length (4.985 m) and width (1.98 m). Its roof is about 5 cm
lower than the listed 1.925 m, because the car stands that much lower in the photos. It runs the 3.5-litre twin-turbo petrol V6, tuned to about the listed
415 PS and 650 Nm; the app counts stronger engine internals as fitted, because its standard ones would not hold that torque. The engine bay, the underside and
the rear of the third row are partly guesses. Walnut, perforated leather and the beige trim (`wood`, `perf` and `sand`) came with app 1.8, and so did `deck`, the
height of the boot floor, which keeps springs, wires and the floor pan below it. Older apps leave those pieces out.

## Build

    npm install
    npm run build        # dist/index.html, the whole app in one file
    npm test             # engine, tuning and geometry checks
    node tests/browser.cjs all        # end-to-end checks (needs Playwright); or one of layout, parts, tuning, files, cars, inside, picture

**Android** (10 or later, no internet permission):

    cd android && ./gradlew assembleRelease lintRelease testReleaseUnitTest

**Windows**:

    cd desktop && npm install && npm run exe      # dist/desktop/Boostline.exe

Without `android/keystore.properties` the APK is signed with the building machine's debug key: fine to try, not for a store.

The app icon comes from `art/icon.jpg`; after changing it run `python3 art/icons.py` to make every Android and Windows size.

## Layout

`src/engine.ts`, `src/chassis.ts` and `src/body.ts` build the geometry from settings and a car file (`src/shape.ts`). `src/trace.ts` is the photo tracing screen. `src/layouts.ts` holds firing orders and piston
motion, `src/sim.ts` the power model, `src/view.ts` the renderer, `src/sets.ts` and `src/stage.ts` the photo rooms,
`src/picture.ts` picture sizes and file types, `src/state.ts` saves and the car list (the meshes are in the browser's database), `src/boot.ts` the start, `src/main.ts` the screens.
