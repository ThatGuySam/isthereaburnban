import { localClock, localDayWindow, US_ZONES } from "../lib/dates";
import { sha256 } from "../lib/hash";
import { fetchSource } from "../lib/http";

export const MAP_URL = "https://maps.dnr.state.mn.us/for/fire_maps/maps/burning_restrictions_large.png";
const stride = 510 * 3 + 1;
const reviewed = "f7f5d848cec3010b752f65cad0cb4e922719b27227ef45657b1d25ee775c9133";

// Only the reviewed DNR RGB export: exact IHDR, IDAT chunks, IEND, no filters or overlays.
async function scanlines(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const header = [137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,1,254,0,0,2,88,8,2,0,0,0];
  const invalid = new Error("Minnesota DNR: unexpected map format");
  if (!header.every((b, i) => bytes[i] === b)) throw invalid;
  const compressed = new Uint8Array(bytes.length);
  let size = 0;
  let i = 33;
  while (i + 12 < bytes.length) {
    const length = view.getUint32(i);
    if (view.getUint32(i + 4) !== 0x49444154 || i + 12 + length > bytes.length) throw invalid;
    compressed.set(bytes.subarray(i + 8, i + 8 + length), size);
    size += length;
    i += 12 + length;
  }
  if (i + 12 !== bytes.length || view.getUint32(i) || view.getUint32(i + 4) !== 0x49454e44) throw invalid;
  const reader = new Response(compressed.subarray(0, size)).body!
    .pipeThrough(new DecompressionStream("deflate")).getReader();
  const pixels = new Uint8Array(600 * stride);
  let offset = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (offset + value.length > pixels.length) {
      await reader.cancel();
      throw invalid;
    }
    pixels.set(value, offset);
    offset += value.length;
  }
  if (offset !== pixels.length) throw invalid;
  for (let y = 0; y < 600; y++) if (pixels[y * stride]) throw invalid;
  return pixels;
}

// Fixed-position YYYY-MM-DD. Each byte describes eight ink pixels in one row
// of a digit. Compare all digits, rejecting unclear or ambiguous matches.
// FreeType Nimbus Sans Bold 16px with −0.5 and −0.25px offsets, plus
// DNR reference shapes for 0, 1, 2 and 6 from the December 11 export.
const digits = [
  ["007c66c6c7c7c3c7c7e67e3c", "003e6663e3c3c3e3e3677e3c", "103c6666e7e7e7e766667e3c"],
  ["000c3c7c1c1c1c1c1c1c1c1c", "000c3c7c1c0c0c0c0c0c0c0c", "0c1c3c7c6c0c0c0c0c0c0c0c"],
  ["107ee6c7c7060e1c7060ffff", "087e67e343070e1c3870ffff", "087e66c706060c1c3070ffff"],
  ["107eeec6061c1e0607c7fe7c", "187e66e7060e1e0703e77f3e"],
  ["000e1e3e2e6e4eceff0e0e0e", "000e1e1e366646ceff0e0606"],
  ["007e7e6058fee60707c7fe7c", "007f7e60687e670303e77e7c"],
  ["083e66e0c0fee6e7c3e77e3c", "083e7760e0fef7e3e3637e3e", "083e66e0c0fee6e7e7c67e3c"],
  ["00ffff060c0c181838303030", "00ffff06060c1c1818303030"],
  ["107ee6c6e67e7ee7c3c7fe7e", "087e6763673e7ee7c3e37f7e"],
  ["107ce6c6c7c7ff7f07c6fe7c", "007c66e7c3e77f7f03467e7c"],
].map(variants => variants.map(hex => hex.match(/../g)!.map(byte => parseInt(byte, 16))));

function printedDate(pixels: Uint8Array) {
  for (let y = 71; y < 85; y++) for (let x = 296; x < 382; x++) {
    const i = y * stride + 1 + x * 3;
    if (pixels[i] !== pixels[i + 1] || pixels[i] !== pixels[i + 2] ||
        ((y < 72 || y > 83 || x < 298 || x > 379) && pixels[i] < 128)) {
      throw new Error("Minnesota DNR: unexpected date background");
    }
  }
  const ink = (x: number, y: number) => pixels[y * stride + 1 + x * 3] < 128;
  return [298,307,316,325,334,339,348,357,362,371].map((x, index) => {
    if (index === 4 || index === 7) {
      if (!ink(x + 2, 79) || ink(x + 2, 74)) throw new Error("Minnesota DNR: map date separator");
      return "-";
    }
    const distance = (rows: number[]) => {
      let errors = 0;
      for (let y = 0; y < 12; y++) for (let bit = 0; bit < 8; bit++) {
        if (ink(x + bit, 72 + y) !== Boolean(rows[y] & (128 >> bit))) errors++;
      }
      return errors;
    };
    const scores = digits.map((variants, digit) => ({ digit, errors: Math.min(...variants.map(distance)) }))
      .sort((a, b) => a.errors - b.errors);
    if (scores[0].errors > 14 || scores[1].errors - scores[0].errors < 4) {
      throw new Error("Minnesota DNR: unreadable map date");
    }
    return String(scores[0].digit);
  }).join("");
}

export async function permitMapWindow(bytes: Uint8Array, modified: string, now: Date, received = now) {
  const published = new Date(modified);
  const zone = US_ZONES.Central;
  const { date } = localClock(now, zone);
  if (!Number.isFinite(+published) || published.toUTCString() !== modified || published > received ||
      received < now || localClock(received, zone).date !== date ||
      localClock(published, zone).date !== date) throw new Error("Minnesota DNR: outdated map export");
  const pixels = await scanlines(bytes);
  if (printedDate(pixels) !== date) throw new Error("Minnesota DNR: map date mismatch");
  // Mask only the date after reading it. Every boundary, color and legend must match.
  for (let y = 71; y < 85; y++) pixels.fill(0, y * stride + 1 + 296 * 3, y * stride + 1 + 382 * 3);
  if (await sha256(pixels.buffer) !== reviewed) throw new Error("Minnesota DNR: permit map changed");
  return { sourceUpdated: published.toISOString(), validUntil: localDayWindow(date, zone).validUntil };
}

export async function fetchPermitMap(now: Date) {
  const reply = await fetchSource(MAP_URL, { maxBytes: 100_000, redirect: "manual", maxResponseAgeMs: 3_600_000 });
  if (reply.notModified || reply.response.headers.get("content-type") !== "image/png") {
    throw new Error("Minnesota DNR: missing map export");
  }
  return permitMapWindow(new Uint8Array(await reply.response.arrayBuffer()), reply.validators.lastModified ?? "", now, new Date());
}
