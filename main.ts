// Cutest Kitten Picture Showdown — entry program.
//
// Deterministically writes the single AI-generated kitten picture shipped in
// this repository (kitten.jpg) to <output-dir>/entry.png, where <output-dir>
// is $MAKEFUN_OUTPUT_DIR or /output when unset. No network, no randomness,
// no arguments: the same input always produces the same output bytes.
//
// The gate requires /output/entry.png to be a whole PNG or JPEG of at most
// 1,048,576 bytes and at most 1024 by 1024 pixels. kitten.jpg is a 1024x1024
// JPEG of 181,937 bytes, inside every cap. This program re-checks those
// caps on the file it actually writes and fails loudly otherwise.
//
// The picture: Mochi, a tiny cream kitten in a miniature chef's hat,
// kneading dough with flour-dusted paws in warm morning light.

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const MAX_BYTES = 1_048_576;
const MAX_DIMENSION = 1024;
const JPEG_SOI = 0xd8;

type Dimensions = { width: number; height: number };

function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}

function isSofMarker(marker: number): boolean {
  // Start-of-Frame markers carry the dimensions: C0-CF except the
  // Huffman (C4), arithmetic-coding (C8) and restart (CC) markers.
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}

// Read a JPEG's dimensions from its Start-of-Frame marker.
function jpegDimensions(buf: Buffer): Dimensions {
  const soi = buf.subarray(0, 2);
  if (buf.length < 4 || soi[0] !== 0xff || soi[1] !== JPEG_SOI || buf[2] !== 0xff) {
    fail("kitten.jpg is not a JPEG (missing SOI marker)");
  }
  for (let offset = 2; offset + 9 < buf.length; ) {
    if (buf[offset] !== 0xff) fail("kitten.jpg has a corrupt JPEG marker");
    const marker = buf[offset + 1];
    const length = buf.readUInt16BE(offset + 2);
    if (isSofMarker(marker)) {
      return { height: buf.readUInt16BE(offset + 5), width: buf.readUInt16BE(offset + 7) };
    }
    offset += 2 + length;
  }
  fail("kitten.jpg has no JPEG Start-of-Frame marker");
}

function checkGate(bytes: Buffer): Dimensions {
  if (bytes.length > MAX_BYTES) {
    fail(`kitten.jpg is ${bytes.length} bytes, over the 1,048,576 byte cap`);
  }
  const dims = jpegDimensions(bytes);
  if (dims.width > MAX_DIMENSION || dims.height > MAX_DIMENSION) {
    fail(`kitten.jpg is ${dims.width}x${dims.height}, over the 1024x1024 cap`);
  }
  return dims;
}

function resolveOutputDir(): string {
  const fromEnv = process.env.MAKEFUN_OUTPUT_DIR?.trim();
  return fromEnv ? fromEnv : "/output";
}

// Re-read what was written and confirm it is the same whole JPEG that
// still passes the gate caps: the gate is judged on the file on disk,
// so re-validate the written bytes instead of trusting the source.
function verifyWritten(target: string, expected: Buffer, width: number, height: number): void {
  const writtenBytes = readFileSync(target);
  if (!writtenBytes.equals(expected)) fail(`written entry.png differs from kitten.jpg`);
  const writtenDims = checkGate(writtenBytes);
  if (writtenDims.width !== width || writtenDims.height !== height) {
    fail(`written entry.png is ${writtenDims.width}x${writtenDims.height}, expected ${width}x${height}`);
  }
  if (statSync(target).size !== expected.length) {
    fail(`wrote ${statSync(target).size} bytes but expected ${expected.length}`);
  }
}

function main(): void {
  const repoDir = dirname(fileURLToPath(import.meta.url));
  const source = join(repoDir, "kitten.jpg");
  if (!existsSync(source)) fail(`missing image file: ${source}`);

  const bytes = readFileSync(source);
  const { width, height } = checkGate(bytes);

  const outDir = resolveOutputDir();
  mkdirSync(outDir, { recursive: true });
  const target = join(outDir, "entry.png");
  writeFileSync(target, bytes);
  verifyWritten(target, bytes, width, height);

  console.log(`wrote ${target} (${width}x${height} JPEG, ${bytes.length} bytes)`);
}

main();
