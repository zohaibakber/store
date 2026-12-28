import math
import struct
import sys
from pathlib import Path

UPM, ASCENT, DESCENT = 2048, 1984, -494
ADVANCE, RADIUS, CENTRE_Y = 1096, 330, 746


def glyph():
    reach = RADIUS / math.cos(math.pi / 8)
    points = [
        (
            round(ADVANCE / 2 + reach * math.cos(-math.pi / 4 * i - math.pi / 8)),
            round(CENTRE_Y + reach * math.sin(-math.pi / 4 * i - math.pi / 8)),
        )
        for i in range(8)
    ]
    xs, ys = [p[0] for p in points], [p[1] for p in points]
    out = struct.pack(">hhhhh", 1, min(xs), min(ys), max(xs), max(ys))
    out += struct.pack(">HH", len(points) - 1, 0)
    out += bytes(len(points))
    for axis in (0, 1):
        last = 0
        for point in points:
            out += struct.pack(">h", point[axis] - last)
            last = point[axis]
    return out + bytes(-len(out) % 4), (min(xs), min(ys), max(xs), max(ys))


def cmap():
    groups = [(0x20, 0x10FFFF, 1)]
    table = struct.pack(">HHIII", 13, 0, 16 + 12 * len(groups), 0, len(groups))
    table += b"".join(struct.pack(">III", *g) for g in groups)
    records = [(0, 6), (3, 10)]
    offset = 4 + 8 * len(records)
    head = struct.pack(">HH", 0, len(records))
    head += b"".join(struct.pack(">HHI", p, e, offset) for p, e in records)
    return head + table


def names():
    entries = {1: "Tabaaq Bullets", 2: "Regular", 4: "Tabaaq Bullets", 6: "TabaaqBullets-Regular"}
    strings, records = b"", b""
    for key, text in entries.items():
        data = text.encode("utf-16-be")
        records += struct.pack(">HHHHHH", 3, 1, 0x409, key, len(data), len(strings))
        strings += data
    return struct.pack(">HHH", 0, len(entries), 6 + len(records)) + records + strings


def checksum(data):
    data += bytes(-len(data) % 4)
    return sum(struct.unpack(f">{len(data) // 4}I", data)) & 0xFFFFFFFF


def font():
    outline, box = glyph()
    left = box[0]
    tables = {
        b"OS/2": struct.pack(
            ">HhHHH10hh10sIIII4sHHHhhhHHIIhhHHH",
            4, ADVANCE, 400, 5, 0,
            1300, 1200, 0, 270, 1300, 1200, 0, 950, 100, 530,
            0, bytes(10), 1, 0, 0, 0, b"NONE", 0x40, 0x20, 0xFFFF,
            ASCENT, DESCENT, 0, ASCENT, -DESCENT, 1, 0, 1118, 1490, 0, 0x20, 1,
        ),
        b"cmap": cmap(),
        b"glyf": outline,
        b"head": struct.pack(
            ">IIIIHHqqhhhhHHhhh",
            0x00010000, 0x00010000, 0, 0x5F0F3CF5, 0x000B, UPM, 0, 0,
            box[0], box[1], box[2], box[3], 0, 8, 2, 1, 0,
        ),
        b"hhea": struct.pack(
            ">IhhhHhhhhhhhhhhhH",
            0x00010000, ASCENT, DESCENT, 0, ADVANCE, left, ADVANCE - box[2], box[2],
            1, 0, 0, 0, 0, 0, 0, 0, 2,
        ),
        b"hmtx": struct.pack(">HhHh", ADVANCE, 0, ADVANCE, left),
        b"loca": struct.pack(">III", 0, 0, len(outline)),
        b"maxp": struct.pack(">IHHHHHHHHHHHHHH", 0x00010000, 2, 8, 1, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0),
        b"name": names(),
        b"post": struct.pack(">IIhhIIIII", 0x00030000, 0, -200, 100, 0, 0, 0, 0, 0),
    }
    count = len(tables)
    power = 2 ** int(math.log2(count))
    head = struct.pack(">IHHHH", 0x00010000, count, power * 16, int(math.log2(power)), count * 16 - power * 16)
    offset = len(head) + 16 * count
    records, body = b"", b""
    for tag, data in sorted(tables.items()):
        records += struct.pack(">4sIII", tag, checksum(data), offset + len(body), len(data))
        body += data + bytes(-len(data) % 4)
    out = head + records + body
    at = out.index(tables[b"head"][:16], len(head) + len(records))
    adjust = (0xB1B0AFBA - checksum(out)) & 0xFFFFFFFF
    return out[: at + 8] + struct.pack(">I", adjust) + out[at + 12 :]


if __name__ == "__main__":
    Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).with_name("Bullets.ttf")).write_bytes(font())
