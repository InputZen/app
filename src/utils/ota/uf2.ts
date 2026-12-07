// UF2 -> flat firmware image for the RP2040 (image byte 0 = flash address 0x10000000).
// Ported from the firmware session's kit (firmware-ota/js/uf2.js).
import {bootCrc32, crc32} from './crc32';

const MAGIC0 = 0x0a324655;
const MAGIC1 = 0x9e5d5157;
const MAGIC_END = 0x0ab16f30;
const FLAG_NOFLASH = 0x00000001;
const FLAG_FAMILY = 0x00002000;

export const FAMILY_RP2040 = 0xe48bff56;
export const FLASH_BASE = 0x10000000;
const FLASH_LIMIT = FLASH_BASE + 16 * 1024 * 1024; // the RP2040 can address 16 MB of XIP flash

export type Uf2Image = {
  image: Uint8Array;
  size: number;
  crc: number;
  pages: number;
  gaps: number;
  warnings: string[];
};

const hex = (n: number) => n.toString(16);

// Throws an Error with a readable message when the file is not a usable UF2.
export function parseUf2(buffer: ArrayBuffer): Uf2Image {
  if (buffer.byteLength === 0 || buffer.byteLength % 512 !== 0) {
    throw new Error(
      'Not a UF2 file: the size must be a multiple of 512 bytes.',
    );
  }
  const dv = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const count = buffer.byteLength / 512;
  const blocks: {addr: number; data: Uint8Array}[] = [];
  const warnings: string[] = [];
  let min = Infinity;
  let max = 0;

  for (let i = 0; i < count; i++) {
    const o = i * 512;
    if (
      dv.getUint32(o, true) !== MAGIC0 ||
      dv.getUint32(o + 4, true) !== MAGIC1 ||
      dv.getUint32(o + 508, true) !== MAGIC_END
    ) {
      throw new Error(`Not a UF2 file: block ${i} has a bad magic number.`);
    }
    const flags = dv.getUint32(o + 8, true);
    if (flags & FLAG_NOFLASH) continue;
    const addr = dv.getUint32(o + 12, true);
    const size = dv.getUint32(o + 16, true);
    const family = dv.getUint32(o + 28, true);
    if (!(flags & FLAG_FAMILY)) {
      throw new Error(
        `Block ${i} has no family ID, cannot tell which chip it is for.`,
      );
    }
    if (family !== FAMILY_RP2040) {
      throw new Error(
        `Block ${i} is for another chip (family 0x${hex(family)}). The BuildBox is an RP2040 (0x${hex(FAMILY_RP2040)}).`,
      );
    }
    if (size !== 256) {
      throw new Error(
        `Block ${i} has a ${size}-byte payload, expected 256.`,
      );
    }
    if (addr % 256 !== 0 || addr < FLASH_BASE || addr + 256 > FLASH_LIMIT) {
      throw new Error(
        `Block ${i} targets address 0x${hex(addr)}, outside the RP2040 flash.`,
      );
    }
    blocks.push({addr, data: bytes.subarray(o + 32, o + 32 + 256)});
    if (addr < min) min = addr;
    if (addr + 256 > max) max = addr + 256;
  }

  if (blocks.length === 0) {
    throw new Error('The UF2 file contains no flash data.');
  }
  if (min !== FLASH_BASE) {
    throw new Error(
      `The image does not start at 0x${hex(FLASH_BASE)} (starts at 0x${hex(min)}).`,
    );
  }

  const image = new Uint8Array(max - FLASH_BASE).fill(0xff);
  const seen = new Set<number>();
  for (const b of blocks) {
    const off = b.addr - FLASH_BASE;
    if (seen.has(off)) {
      warnings.push(
        `Page at 0x${hex(b.addr)} appears twice, the last one wins.`,
      );
    }
    seen.add(off);
    image.set(b.data, off);
  }
  const pages = image.length / 256;
  const gaps = pages - seen.size;
  if (gaps > 0) {
    warnings.push(
      `${gaps} page(s) inside the image have no data and are filled with 0xFF.`,
    );
  }

  return {image, size: image.length, crc: crc32(image), pages, gaps, warnings};
}

// The firmware's own version label ("FW V261206c") is a text inside the image: the BuildBox firmware
// carries its FW_VERSION string. Returns the first one found, or null (an image without it is
// probably not a BuildBox firmware, or an old build).
export function findFirmwareLabel(image: Uint8Array): string | null {
  const isLabelChar = (c: number) =>
    (c >= 0x30 && c <= 0x39) || // 0-9
    (c >= 0x41 && c <= 0x5a) || // A-Z
    (c >= 0x61 && c <= 0x7a) || // a-z
    c === 0x2e || // .
    c === 0x2d || // -
    c === 0x5f; // _
  for (let i = 0; i + 4 < image.length; i++) {
    // "FW V" followed by at least one label character
    if (
      image[i] === 0x46 &&
      image[i + 1] === 0x57 &&
      image[i + 2] === 0x20 &&
      image[i + 3] === 0x56 &&
      isLabelChar(image[i + 4])
    ) {
      let end = i + 4;
      while (end < image.length && end - i < 16 && isLabelChar(image[end])) {
        end++;
      }
      return String.fromCharCode(...image.subarray(i, end));
    }
  }
  return null;
}

// Sanity checks that an RP2040 firmware must pass. Returns a list of problems (empty = OK).
export function validateImage(image: Uint8Array, maxImage?: number): string[] {
  const problems: string[] = [];
  if (image.length < 512) return ['The image is too small to be a firmware.'];
  if (maxImage && image.length > maxImage) {
    problems.push(
      `The image is ${image.length} bytes but the keyboard can stage at most ${maxImage} bytes.`,
    );
  }
  const dv = new DataView(image.buffer, image.byteOffset, image.byteLength);
  // The boot ROM only starts a program whose first 256 bytes end with a valid CRC of the first 252.
  if (bootCrc32(image, 0, 252) !== dv.getUint32(252, true)) {
    problems.push(
      'The boot2 checksum (first 256 bytes) is wrong, the RP2040 would refuse to start this image.',
    );
  }
  // Vector table follows boot2: initial stack pointer in RAM, reset handler in flash.
  const sp = dv.getUint32(256, true);
  const reset = dv.getUint32(260, true) & ~1;
  if (sp < 0x20000000 || sp > 0x20042000) {
    problems.push(`The initial stack pointer 0x${hex(sp)} is not in RAM.`);
  }
  if (reset < FLASH_BASE + 256 || reset >= FLASH_BASE + image.length) {
    problems.push(`The reset handler 0x${hex(reset)} is not inside the image.`);
  }
  return problems;
}
