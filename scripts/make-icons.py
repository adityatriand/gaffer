#!/usr/bin/env python3
"""Generate simple PNG/ICO/ICNS placeholders for Tauri."""
from __future__ import annotations

import struct
import zlib
from pathlib import Path


def chunk(tag: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + tag + data + struct.pack(
        ">I", zlib.crc32(tag + data) & 0xFFFFFFFF
    )


def png_rgba(pixels: list[bytes], size: int) -> bytes:
    raw = b"".join(b"\x00" + row for row in pixels)
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)  # RGBA
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(
        b"IEND", b""
    )


def png_ico(png_bytes: bytes, size: int) -> bytes:
    header = struct.pack("<HHH", 0, 1, 1)
    entry = struct.pack("<BBBBHHII", size if size < 256 else 0, size if size < 256 else 0, 0, 0, 1, 32, len(png_bytes), 22)
    return header + entry + png_bytes


def main() -> None:
    root = Path(__file__).resolve().parents[1] / "src-tauri" / "icons"
    root.mkdir(parents=True, exist_ok=True)
    green = (13, 61, 36)
    gold = (212, 160, 23)

    def badge(size: int) -> bytes:
        r, g, b = green
        inner = max(4, size // 3)
        start = (size - inner) // 2
        rows: list[bytes] = []
        for y in range(size):
            row = bytearray()
            for x in range(size):
                if start <= x < start + inner and start <= y < start + inner:
                    row.extend((*gold, 255))
                else:
                    row.extend((r, g, b, 255))
            rows.append(bytes(row))
        return png_rgba(rows, size)

    (root / "32x32.png").write_bytes(badge(32))
    (root / "128x128.png").write_bytes(badge(128))
    (root / "128x128@2x.png").write_bytes(badge(256))
    (root / "icon.png").write_bytes(badge(512))
    (root / "icon.ico").write_bytes(png_ico(badge(32), 32))
    # icns: store a PNG-based ICNS (ic09 256px) — enough for tauri dev/build on macOS
    png256 = badge(256)
    icns = b"icns" + struct.pack(">I", 8 + 8 + len(png256)) + b"ic08" + struct.pack(">I", 8 + len(png256)) + png256
    (root / "icon.icns").write_bytes(icns)
    print(f"wrote icons in {root}")


if __name__ == "__main__":
    main()
