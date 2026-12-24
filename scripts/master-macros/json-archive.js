// ZIP32, stored entries with UTF-8 names. One local download avoids browser
// restrictions on multiple downloads and needs no external script or service.
const crcTable = Uint32Array.from({length: 256}, (_, value) => {
    for (let i = 0; i < 8; i++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
    return value;
});

function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
    return (crc ^ 0xffffffff) >>> 0;
}

export function jsonArchive(files, now = new Date()) {
    const encoder = new TextEncoder();
    const entries = [], directory = [];
    const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    let offset = 0, size = 0;
    for (const file of files) {
        const name = encoder.encode(file.name);
        const data = encoder.encode(file.json);
        const local = new DataView(new ArrayBuffer(30));
        local.setUint32(0, 0x04034b50, true);
        local.setUint16(4, 20, true);
        local.setUint16(6, 0x0800, true); // UTF-8
        local.setUint16(10, time, true);
        local.setUint16(12, date, true);
        local.setUint32(14, crc32(data), true);
        local.setUint32(18, data.length, true);
        local.setUint32(22, data.length, true);
        local.setUint16(26, name.length, true);
        entries.push(local, name, data);

        const central = new DataView(new ArrayBuffer(46));
        central.setUint32(0, 0x02014b50, true);
        central.setUint16(4, 20, true);
        new Uint8Array(central.buffer, 6, 26).set(new Uint8Array(local.buffer, 4));
        central.setUint32(42, offset, true);
        directory.push(central, name);
        offset += local.byteLength + name.length + data.length;
        size += central.byteLength + name.length;
        if (offset + size >= 0xffffffff || files.length >= 0xffff || name.length >= 0xffff) {
            throw new RangeError("Character export exceeds ZIP32 limits");
        }
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, size, true);
    end.setUint32(16, offset, true);
    return new Blob([...entries, ...directory, end], {type: "application/zip"});
}
