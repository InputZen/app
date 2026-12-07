// CRC helpers for the firmware updater (ported from the firmware session's kit, firmware-ota/js/crc32.js).
//  - crc32():     standard CRC-32 (zlib/IEEE, reflected). Used to check the image end to end.
//  - bootCrc32(): the RP2040 boot2 checksum (CRC-32/MPEG-2: poly 0x04C11DB7, init 0xFFFFFFFF,
//                 no reflection, no final xor). The boot ROM checks it over the first 252 bytes.

const TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  TABLE[n] = c >>> 0;
}

export function crc32(
  bytes: Uint8Array,
  start = 0,
  end = bytes.length,
): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function bootCrc32(
  bytes: Uint8Array,
  start = 0,
  end = bytes.length,
): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) {
    c ^= bytes[i] << 24;
    for (let k = 0; k < 8; k++)
      c = c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1;
    c >>>= 0;
  }
  return c >>> 0;
}
