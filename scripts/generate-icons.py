import struct, zlib

def dist_seg(px, py, ax, ay, bx, by):
    vx, vy = bx - ax, by - ay
    wx, wy = px - ax, py - ay
    t = max(0.0, min(1.0, (wx * vx + wy * vy) / (vx * vx + vy * vy)))
    cx, cy = ax + t * vx, ay + t * vy
    return ((px - cx) ** 2 + (py - cy) ** 2) ** 0.5

def make_icon(size, path):
    bg = (15, 118, 110, 255)      # brand-700
    fg = (255, 255, 255, 255)
    teal = (15, 118, 110, 255)
    rows = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            nx, ny = x / size, y / size
            color = bg
            # lingkaran putih
            if ((nx - 0.5) ** 2 + (ny - 0.5) ** 2) ** 0.5 <= 0.34:
                color = fg
                # centang teal di dalam lingkaran
                d1 = dist_seg(nx, ny, 0.36, 0.52, 0.46, 0.62)
                d2 = dist_seg(nx, ny, 0.46, 0.62, 0.65, 0.40)
                if min(d1, d2) <= 0.042:
                    color = teal
            row.extend(color)
        rows.append(bytes(row))
    raw = b''.join(rows)

    def chunk(tag, data):
        c = struct.pack('>I', len(data)) + tag + data
        return c + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)

    png = b'\x89PNG\r\n\x1a\n'
    png += chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(raw, 9))
    png += chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(png)

make_icon(192, 'public/pwa-192.png')
make_icon(512, 'public/pwa-512.png')
print('icons generated')
