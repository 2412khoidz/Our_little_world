import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';

const source = process.argv[2];
assert(source, 'Usage: node scripts/pack-private-bonding.mjs <packed preview strips folder>');
const clips = ['nam-tay', 'om-dung', 'tua-vai', 'hon-ma', 'hon-moi', 'hon-than-mat'];
const frameWidth = 48;
const frameHeight = 32;
const frameCount = 8;
const atlas = new PNG({ width: frameWidth * frameCount, height: frameHeight * clips.length });

// The preview's sofa is painted into the shoulder-lean strip. Remove its
// connected tan upholstery so the world scene can render its own furniture.
function removePreviewSofa(frame) {
  const { width, height, data } = frame;
  const queue = [];
  function visit(x, y) {
    if (x < 0 || x >= width || y < 14 || y >= height) return;
    const offset = (y * width + x) * 4;
    const [r, g, b, alpha] = data.subarray(offset, offset + 4);
    if (alpha === 0 || r < 142 || g < 94 || r - g < 24 || r - g > 84 || g - b < 19 || g - b > 77) return;
    data.fill(0, offset, offset + 4);
    queue.push([x, y]);
  }
  for (let y = 14; y < height; y++) {
    for (let x = 1; x < width - 1; x++) {
      const offset = (y * width + x) * 4;
      if (!data[offset - 1] || !data[offset + 7]) visit(x, y);
    }
  }
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i];
    visit(x - 1, y);
    visit(x + 1, y);
    visit(x, y - 1);
    visit(x, y + 1);
  }
  const seatSwatches = [[219, 174, 131], [180, 137, 96]];
  for (let y = 14; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4;
      const isSeat = y >= 27 && seatSwatches.some((rgb) =>
        rgb.every((color, channel) => Math.abs(color - data[offset + channel]) <= 21));
      if (isSeat || x < 9 || x > 39) data.fill(0, offset, offset + 4);
    }
  }
}

for (const [row, clip] of clips.entries()) {
  const strip = PNG.sync.read(readFileSync(join(source, clip + '.png')));
  assert.equal(strip.width, atlas.width, clip);
  assert.equal(strip.height, frameHeight, clip);
  for (let index = 0; index < frameCount; index++) {
    const frame = new PNG({ width: frameWidth, height: frameHeight });
    PNG.bitblt(strip, frame, index * frameWidth, 0, frameWidth, frameHeight, 0, 0);
    if (clip === 'tua-vai') removePreviewSofa(frame);
    PNG.bitblt(frame, atlas, 0, 0, frameWidth, frameHeight, index * frameWidth, row * frameHeight);
  }
}

writeFileSync('public/assets/private-unified/bonding.png', PNG.sync.write(atlas));
console.log('Packed six gameplay poses into the local private bonding atlas.');
