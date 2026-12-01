// قارئ zip صغير بدون مكتبات (يدعم الضغط العادي deflate والتخزين) — يكفي لملفات البوتات
const zlib = require("zlib");
function parse(buf) {
    let i = buf.length - 22; const min = Math.max(0, buf.length - 65557);
    for (; i >= min; i--) if (buf.readUInt32LE(i) === 0x06054b50) break;
    if (i < min) throw new Error("ملف zip تالف أو مب zip");
    const count = buf.readUInt16LE(i + 10), cdOff = buf.readUInt32LE(i + 16);
    if (count === 0xffff || cdOff === 0xffffffff) throw new Error("zip64 مب مدعوم");
    const entries = []; let p = cdOff;
    for (let n = 0; n < count; n++) {
        if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("zip تالف");
        const flags = buf.readUInt16LE(p + 8), method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), size = buf.readUInt32LE(p + 24);
        const nlen = buf.readUInt16LE(p + 28), elen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), lho = buf.readUInt32LE(p + 42);
        const name = buf.slice(p + 46, p + 46 + nlen).toString("utf8").replace(/\\/g, "/");
        entries.push({
            entryName: name, isDirectory: name.endsWith("/"), header: { size },
            getData() {
                if (flags & 1) throw new Error("zip مشفّر مب مدعوم");
                const start = lho + 30 + buf.readUInt16LE(lho + 26) + buf.readUInt16LE(lho + 28), data = buf.slice(start, start + csize);
                if (method === 0) return data;
                if (method === 8) return zlib.inflateRawSync(data, { maxOutputLength: 200 * 1024 * 1024 });
                throw new Error("طريقة ضغط غير مدعومة");
            }
        });
        p += 46 + nlen + elen + clen;
    }
    return entries;
}
module.exports = class Zip { constructor(b) { this._e = parse(b); } getEntries() { return this._e; } };
