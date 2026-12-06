"""Generates the app icons (bridge on saffron) as PNG using only the standard library."""
import math
import os
import struct
import zlib

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "icons")
os.makedirs(OUT, exist_ok=True)


def png(size, maskable=False):
    rows = []
    pad = 0.18 if maskable else 0.0
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            u, v = x / size, y / size
            t = (u + v) / 2
            r, g, b = int(234 + (245 - 234) * t), int(88 + (158 - 88) * t), int(12 + (11 - 12) * t)  # saffron gradient
            # bridge: arch ring + deck + pillars, scaled into the safe zone
            s = 1 - 2 * pad
            uu, vv = (u - pad) / s, (v - pad) / s
            ink = False
            if 0 <= uu <= 1 and 0 <= vv <= 1:
                d = math.hypot(uu - 0.5, (vv - 0.78) * 1.0)
                ink = (0.30 <= d <= 0.38 and vv < 0.78) or (0.62 <= vv <= 0.70 and 0.08 <= uu <= 0.92) or (0.80 <= vv <= 0.90 and (0.12 <= uu <= 0.2 or 0.8 <= uu <= 0.88))
            if ink:
                r, g, b = 255, 255, 255
            row += bytes((r, g, b))
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


for name, size, mask in [("icon-192.png", 192, False), ("icon-512.png", 512, False), ("maskable-512.png", 512, True), ("apple-touch-icon.png", 180, False)]:
    with open(os.path.join(OUT, name), "wb") as f:
        f.write(png(size, mask))
    print("wrote", name)
