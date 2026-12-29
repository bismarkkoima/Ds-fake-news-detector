"""Generates the demo icons, MIDI theme and WAV blip (all original, stdlib only)."""
import math, pathlib, struct, sys, wave, zlib
out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)

def png(path, size, fn):
    raw = b"".join(b"\0" + b"".join(bytes(fn(x / size, y / size)) for x in range(size)) for y in range(size))
    def ch(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + ch(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
                     + ch(b"IDAT", zlib.compress(raw, 9)) + ch(b"IEND", b""))

def ship(x, y):
    if .3 < x < .92 and abs(y - .5) < (.92 - x) * .32: return (232, 241, 255, 255)
    if .2 < x < .7 and abs(y - .5) < (.7 - x) * .7: return (47, 125, 246, 255)
    if .06 < x < .22 and abs(y - .5) < (x - .06) * .7: return (255, 159, 67, 255)
    if (int(x * 48) * 7 + int(y * 48) * 13) % 97 == 0: return (143, 166, 216, 255)
    return (7, 11, int(26 + y * 50), 255)

def keys(x, y):
    cx, cy = x * 3 % 1, y * 3 % 1
    if .15 < cx < .85 and .22 < cy < .78:
        return (47, 125, 246, 255) if int(x * 3) == 1 and int(y * 3) == 1 else (226, 236, 252, 255)
    return (18, 28, 52, 255)

png(out / "starhopper.png", 48, ship)
png(out / "keylab.png", 48, keys)

def var(n):
    b = [n & 127]
    while n > 127: n >>= 7; b.insert(0, n & 127 | 128)
    return bytes(b)
def track(ev):
    ev.sort(key=lambda e: (e[0], e[1][0] & 0xF0 != 0x80)); d, t = b"", 0
    for at, m in ev: d += var(at - t) + bytes(m); t = at
    d += var(max(0, 3072 - t)) + b"\xff\x2f\0"
    return b"MTrk" + struct.pack(">I", len(d)) + d
lead, bass = [(0, [0xC0, 80])], [(0, [0xC1, 38])]
for i, n in enumerate([69,72,76,81,79,76,72,76, 65,69,72,77,76,72,69,72, 67,71,74,79,77,74,71,74, 64,68,71,76,74,71,68,71]):
    lead += [(i * 96, [0x90, n, 78]), (i * 96 + 80, [0x80, n, 0])]
for i, n in enumerate([45,45,41,41,43,43,40,40]):
    for k in range(4): bass += [(i * 384 + k * 96, [0x91, n + 12 * (k % 2), 84]), (i * 384 + k * 96 + 70, [0x81, n + 12 * (k % 2), 0])]
tempo = b"MTrk" + struct.pack(">I", 11) + b"\0\xff\x51\x03" + (430000).to_bytes(3, "big") + b"\0\xff\x2f\0"
(out / "theme.mid").write_bytes(b"MThd" + struct.pack(">IHHH", 6, 1, 3, 192) + tempo + track(lead) + track(bass))

with wave.open(str(out / "blip.wav"), "wb") as f:
    f.setnchannels(1); f.setsampwidth(1); f.setframerate(11025)
    f.writeframes(bytes(int(128 + 90 * math.sin(2 * math.pi * (500 + i * .12) * i / 11025) * (1 - i / 4000)) for i in range(4000)))
