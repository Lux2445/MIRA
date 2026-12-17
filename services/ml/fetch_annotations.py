import binascii
import pathlib
import struct
import urllib.request
import zlib

root = pathlib.Path(__file__).resolve().parents[2] / "datasets/slovo"
data = (root / "zip-tail.bin").read_bytes()
p = 0
while True:
    p = data.find(b"PK\x01\x02", p)
    if p < 0:
        break
    h = struct.unpack_from("<4s6H3I5H2I", data, p)
    name = data[p + 46 : p + 46 + h[10]].decode()
    if name.endswith(".csv"):
        print(name, h)
        off = h[-1]
        size = h[8]
        extra = data[p + 46 + h[10] : p + 46 + h[10] + h[11]]
        q = 0
        while q < len(extra):
            tag, n = struct.unpack_from("<HH", extra, q)
            if tag == 1:
                off = struct.unpack_from("<Q", extra, q + 4)[0]
            q += 4 + n
        req = urllib.request.Request(
            "https://rndml-team-cv.obs.ru-moscow-1.hc.sbercloud.ru/datasets/slovo/slovo.zip",
            headers={"Range": f"bytes={off}-{off+size+4096}"},
        )
        b = urllib.request.urlopen(req, timeout=60).read()
        local = struct.unpack_from("<4s5H3I2H", b)
        start = 30 + local[-2] + local[-1]
        raw = b[start : start + size]
        if h[4] == 8:
            raw = zlib.decompress(raw, -15)
        if binascii.crc32(raw) & 0xFFFFFFFF != h[7]:
            raise ValueError("Annotation CRC mismatch")
        (root / pathlib.Path(name).name).write_bytes(raw)
    p += 46 + h[10] + h[11] + h[12]
