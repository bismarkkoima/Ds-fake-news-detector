# Car models

Every car for the [Boostline](../boostline) app lives here, one file per car. This is the only copy, so update the cars in this folder.

| Car | File | Needs app |
| --- | --- | --- |
| Lexus LX 2025 | `Lexus-LX-2025.json` | 1.2 (1.6 for its real cabin) |
| Range Rover Sport 2026 | `Range-Rover-Sport-2026.json` | 1.3 |
| VW Arteon R-Line 2018 | `VW-Arteon-R-Line-2018.json` | 1.4 |
| BMW X6 xDrive35d M Sport 2026 | `BMW-X6-xDrive35d-2026.json` | 1.5 |
| Lamborghini Urus 2021 | `Lamborghini-Urus-2021.json` | 1.6 |
| Toyota Crown Limited 2026 | `Toyota-Crown-2026.json` | 1.7 |
| Toyota RAV4 Limited 2026 | `Toyota-RAV4-2026.json` | 1.7 |
| Toyota Land Cruiser 300 ZX | `Toyota-Land-Cruiser-300.json` | 1.8 |

## Use a car

Download its file, open Boostline, and press **Load a car file** on the Car screen.

## Update or add a car

1. In Boostline, change the car, then press **Save this car as a file** (Car or Files screen).
2. Rename the saved file. To update a car, use its file name from the table above. For a new car, use `Maker-Model-Year.json`.
3. On GitHub, open this folder and choose **Add file → Upload files**. A file with the same name replaces the old one.
4. For a new car, add a line to the table above.

The app's tests open every `.json` file in this folder, so a broken file shows up there.
