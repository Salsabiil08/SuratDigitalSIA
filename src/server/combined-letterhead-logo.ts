import sharp from 'sharp';

const pixelLimit = 16_000_000;

export async function replaceCombinedSigLogo(image: Uint8Array, logo: Uint8Array) {
  const source = sharp(image, { limitInputPixels: pixelLimit });
  const metadata = await source.metadata().catch(() => undefined);
  if (!metadata?.width || !metadata.height || metadata.width / metadata.height < 4) return;
  const { data, info: { width, height, channels } } = await source
    .toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const red = (offset: number) => data[offset + 3]! > 200 && data[offset]! > 145 &&
    data[offset]! - data[offset + 1]! > 65 && data[offset]! - data[offset + 2]! > 45;
  let redLeft = width, redRight = -1, top = height, rightLogo = false;
  const leftLimit = Math.floor(width * 0.22);
  const topLimit = Math.floor(height * 0.6);
  for (let y = 0; y < topLimit; y++) {
    for (let x = 0; x < leftLimit; x++) {
      if (!red((y * width + x) * channels)) continue;
      redLeft = Math.min(redLeft, x);
      redRight = Math.max(redRight, x);
      top = Math.min(top, y);
    }
    for (let x = Math.floor(width * 0.62); x < width && !rightLogo; x++) {
      rightLogo = red((y * width + x) * channels);
    }
  }
  const redWidth = redRight - redLeft + 1;
  if (!rightLogo || redWidth < width * 0.018 || redWidth > width * 0.05) return;

  let left = width, right = -1, bottom = -1;
  const scanBottom = Math.min(height, top + Math.ceil(redWidth * 2.25));
  for (let y = top; y < scanBottom; y++) {
    for (let x = 0; x < leftLimit; x++) {
      const offset = (y * width + x) * channels;
      const dark = data[offset + 3]! > 100 &&
        Math.max(data[offset]!, data[offset + 1]!, data[offset + 2]!) < 180;
      if (!dark && !red(offset)) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      bottom = y;
    }
  }
  const markWidth = right - left + 1, markHeight = bottom - top + 1;
  if (markWidth < width * 0.07 || markWidth > width * 0.15 ||
      markWidth / markHeight < 1.4 || markWidth / markHeight > 2.05 ||
      Math.abs((left + right) - (redLeft + redRight)) > markWidth * 0.2) return;

  // Preserve the surrounding banner, including the other logo, text and line.
  const x = Math.max(left - 1, 0), y = Math.max(top - 1, 0);
  const patchWidth = Math.min(width - x, markWidth + (left - x) + 1);
  const patchHeight = Math.min(height - y, markHeight + (top - y) + 1);
  const mark = await sharp(logo).resize(markWidth, markHeight, {
    fit: 'contain', background: '#ffffff',
  }).png().toBuffer();
  const patch = await sharp({
    create: { width: patchWidth, height: patchHeight, channels: 4, background: '#ffffff' },
  }).composite([{ input: mark, left: left - x, top: top - y }]).png().toBuffer();
  return sharp(data, { raw: { width, height, channels } })
    .composite([{ input: patch, left: x, top: y }]).png().toBuffer();
}
