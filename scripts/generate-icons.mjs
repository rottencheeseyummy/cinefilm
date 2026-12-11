import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, 'build-assets');
fs.mkdirSync(ASSETS_DIR, { recursive: true });

// Pure-JS RGBA rasterizer for the minimalist Cinefilm aperture-monolith icon
function renderIconRGBA(size) {
  const buf = Buffer.alloc(size * size * 4);
  const bg = [7, 9, 8, 255];
  const frame = [243, 240, 232, 255];
  const border = [42, 46, 44, 255];
  const sprocket = [116, 118, 114, 255];
  const volt = [212, 255, 63, 255];

  const cornerR = size * 0.215;

  function setPx(x, y, col) {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const idx = (y * size + x) * 4;
    buf[idx] = col[0];
    buf[idx + 1] = col[1];
    buf[idx + 2] = col[2];
    buf[idx + 3] = col[3];
  }

  function inRoundedRect(x, y, rx, ry, rw, rh, rad) {
    const cx = Math.max(rx + rad, Math.min(x, rx + rw - rad));
    const cy = Math.max(ry + rad, Math.min(y, ry + rh - rad));
    const dx = x - cx;
    const dy = y - cy;
    return dx * dx + dy * dy <= rad * rad;
  }

  // Play triangle vertices
  const p1 = [size * 0.435, size * 0.395];
  const p2 = [size * 0.615, size * 0.5];
  const p3 = [size * 0.435, size * 0.605];
  function sign(px, py, ax, ay, bx, by) {
    return (px - bx) * (ay - by) - (ax - bx) * (py - by);
  }
  function inTriangle(px, py) {
    const d1 = sign(px, py, p1[0], p1[1], p2[0], p2[1]);
    const d2 = sign(px, py, p2[0], p2[1], p3[0], p3[1]);
    const d3 = sign(px, py, p3[0], p3[1], p1[0], p1[1]);
    const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
    const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
    return !(hasNeg && hasPos);
  }

  const strokeW = Math.max(2, Math.round(size * 0.044));
  const fx1 = Math.round(size * 0.23);
  const fx2 = Math.round(size * 0.77);
  const fy1 = Math.round(size * 0.28);
  const fy2 = Math.round(size * 0.72);
  const dotCx = size * 0.75;
  const dotCy = size * 0.21;
  const dotR = size * 0.032;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!inRoundedRect(x, y, 0, 0, size, size, cornerR)) {
        setPx(x, y, [0, 0, 0, 0]);
        continue;
      }
      let col = bg;

      // Subtle outer hairline border
      const outerPad = Math.max(2, Math.round(size * 0.045));
      const outerThick = Math.max(1, Math.round(size * 0.014));
      if (
        inRoundedRect(x, y, outerPad, outerPad, size - outerPad * 2, size - outerPad * 2, cornerR * 0.82) &&
        !inRoundedRect(
          x,
          y,
          outerPad + outerThick,
          outerPad + outerThick,
          size - (outerPad + outerThick) * 2,
          size - (outerPad + outerThick) * 2,
          Math.max(1, cornerR * 0.82 - outerThick)
        )
      ) {
        col = border;
      }

      // Film gate frame
      const inOuterBox = x >= fx1 && x <= fx2 && y >= fy1 && y <= fy2;
      const inInnerBox =
        x >= fx1 + strokeW && x <= fx2 - strokeW && y >= fy1 + strokeW && y <= fy2 - strokeW;
      if (inOuterBox && !inInnerBox) {
        col = frame;
      }

      // Film sprocket ticks inside left/right gate
      const tickW = Math.round(size * 0.065);
      const tickH = Math.max(2, Math.round(size * 0.025));
      const tickYs = [0.38, 0.5, 0.62].map((f) => Math.round(size * f));
      for (const ty of tickYs) {
        if (Math.abs(y - ty) <= tickH / 2) {
          if (
            (x >= fx1 + strokeW && x <= fx1 + strokeW + tickW) ||
            (x <= fx2 - strokeW && x >= fx2 - strokeW - tickW)
          ) {
            col = sprocket;
          }
        }
      }

      // Volt aperture play triangle
      if (inTriangle(x, y)) {
        col = volt;
      }

      // Volt corner tally dot
      const ddx = x - dotCx;
      const ddy = y - dotCy;
      if (ddx * ddx + ddy * ddy <= dotR * dotR) {
        col = volt;
      }

      setPx(x, y, col);
    }
  }
  return buf;
}

// CRC32 for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}
function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 4)] = 0; // filter None
    rgba.copy(raw, y * (1 + width * 4) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function encodeICO(pngEntries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // icon type
  header.writeUInt16LE(pngEntries.length, 4);

  let offset = 6 + pngEntries.length * 16;
  const dirEntries = [];
  const dataChunks = [];
  for (const { size, png } of pngEntries) {
    const dir = Buffer.alloc(16);
    dir[0] = size >= 256 ? 0 : size;
    dir[1] = size >= 256 ? 0 : size;
    dir[2] = 0;
    dir[3] = 0;
    dir.writeUInt16LE(1, 4); // planes
    dir.writeUInt16LE(32, 6); // bpp
    dir.writeUInt32LE(png.length, 8);
    dir.writeUInt32LE(offset, 12);
    offset += png.length;
    dirEntries.push(dir);
    dataChunks.push(png);
  }
  return Buffer.concat([header, ...dirEntries, ...dataChunks]);
}

const androidOnly = process.argv.includes('--android-only');

if (!androidOnly) {
  // Generate 512x512 master PNG
  const png512 = encodePNG(512, 512, renderIconRGBA(512));
  fs.writeFileSync(path.join(ASSETS_DIR, 'icon.png'), png512);
  fs.writeFileSync(path.join(ROOT, 'public', 'icon-512.png'), png512);

  // Generate multi-resolution ICO (16, 32, 48, 64, 128, 256)
  const icoSizes = [16, 32, 48, 64, 128, 256];
  const icoEntries = icoSizes.map((size) => ({
    size,
    png: encodePNG(size, size, renderIconRGBA(size)),
  }));
  fs.writeFileSync(path.join(ASSETS_DIR, 'icon.ico'), encodeICO(icoEntries));
}

// Also write Android mipmap PNGs if android/ already exists
const androidRes = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');
if (fs.existsSync(androidRes)) {
  const mipmaps = [
    ['mipmap-mdpi', 48],
    ['mipmap-hdpi', 72],
    ['mipmap-xhdpi', 96],
    ['mipmap-xxhdpi', 144],
    ['mipmap-xxxhdpi', 192],
  ];
  for (const [folder, size] of mipmaps) {
    const dir = path.join(androidRes, folder);
    if (fs.existsSync(dir)) {
      const png = encodePNG(size, size, renderIconRGBA(size));
      fs.writeFileSync(path.join(dir, 'ic_launcher.png'), png);
      fs.writeFileSync(path.join(dir, 'ic_launcher_round.png'), png);
      fs.writeFileSync(path.join(dir, 'ic_launcher_foreground.png'), png);
    }
  }

  // Generate 320x180 Android TV Leanback Banner (drawable/tv_banner.png)
  const bw = 320;
  const bh = 180;
  const banner = Buffer.alloc(bw * bh * 4);
  const bg = [7, 9, 8, 255];
  const frameCol = [243, 240, 232, 255];
  const lineCol = [42, 46, 44, 255];
  const volt = [212, 255, 63, 255];
  const setB = (x, y, col) => {
    if (x < 0 || y < 0 || x >= bw || y >= bh) return;
    const i = (y * bw + x) * 4;
    banner[i] = col[0];
    banner[i + 1] = col[1];
    banner[i + 2] = col[2];
    banner[i + 3] = col[3];
  };
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      let col = bg;
      if (y < 6 || y >= bh - 6 || x < 6 || x >= bw - 6) col = lineCol;
      if (y >= bh - 10 && y < bh - 6 && x >= 24 && x <= 116) col = volt;
      // Aperture emblem on left
      if (x >= 32 && x <= 116 && y >= 50 && y <= 130) {
        const border = x < 39 || x > 109 || y < 57 || y > 123;
        if (border) col = frameCol;
      }
      // Play triangle inside emblem
      const p1 = [64, 72], p2 = [92, 90], p3 = [64, 108];
      const sgn = (px, py, ax, ay, bx, by) => (px - bx) * (ay - by) - (ax - bx) * (py - by);
      const d1 = sgn(x, y, p1[0], p1[1], p2[0], p2[1]);
      const d2 = sgn(x, y, p2[0], p2[1], p3[0], p3[1]);
      const d3 = sgn(x, y, p3[0], p3[1], p1[0], p1[1]);
      if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) col = volt;
      // Minimalist geometric bars representing "CINEFILM TV" on right
      if (x >= 142 && x <= 284 && y >= 68 && y <= 84) col = frameCol;
      if (x >= 142 && x <= 240 && y >= 94 && y <= 104) col = lineCol;
      if (x >= 142 && x <= 202 && y >= 114 && y <= 122) col = volt;
      setB(x, y, col);
    }
  }
  const drawableDir = path.join(androidRes, 'drawable');
  fs.mkdirSync(drawableDir, { recursive: true });
  fs.writeFileSync(path.join(drawableDir, 'tv_banner.png'), encodePNG(bw, bh, banner));
}

console.log('Generated build-assets/icon.png, build-assets/icon.ico, and public/icon-512.png');
