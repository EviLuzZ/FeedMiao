import fs from 'node:fs';
import path from 'node:path';

/**
 * Wraps a PNG file into a valid multi-compatible Windows .ico container (Vista+ PNG-in-ICO).
 * Zero external native dependencies — works cleanly on every Windows/Linux CI runner.
 */
const inputPng = path.resolve(process.argv[2] || 'icon.png');
const outputIco = path.resolve(process.argv[3] || 'icon.ico');

const pngBuffer = fs.readFileSync(inputPng);
if (pngBuffer.length < 24 || pngBuffer.readUInt32BE(0) !== 0x89504e47) {
  throw new Error(`Input file is not a valid PNG: ${inputPng}`);
}

const width = pngBuffer.readUInt32BE(16);
const height = pngBuffer.readUInt32BE(20);
const icoW = width >= 256 ? 0 : width;
const icoH = height >= 256 ? 0 : height;

// ICONDIR (6 bytes) + 1 ICONDIRENTRY (16 bytes) + PNG payload
const header = Buffer.alloc(22);
header.writeUInt16LE(0, 0); // Reserved
header.writeUInt16LE(1, 2); // Type: 1 = icon
header.writeUInt16LE(1, 4); // Image count: 1

header.writeUInt8(icoW, 6);
header.writeUInt8(icoH, 7);
header.writeUInt8(0, 8); // Color palette
header.writeUInt8(0, 9); // Reserved
header.writeUInt16LE(1, 10); // Color planes
header.writeUInt16LE(32, 12); // Bits per pixel
header.writeUInt32LE(pngBuffer.length, 14); // Image byte size
header.writeUInt32LE(22, 18); // Offset to PNG data

fs.writeFileSync(outputIco, Buffer.concat([header, pngBuffer]));
console.log(`Generated ${outputIco} (${width}x${height}, ${pngBuffer.length} bytes PNG)`);
