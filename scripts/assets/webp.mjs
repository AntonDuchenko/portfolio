// A sheet of plants (flora.mjs, spring.mjs) as a WebP texture.

import sharp from 'sharp';

/** Colour and alpha are scaled apart: together sharp multiplies one by the other, and the colour
 *  under the cut-out parts, which the edges are mipmapped with, is lost. `half`: only the upper (0) or
 *  the lower (1) half of the picture. */
export async function webp(file, { scale, quality, alpha = false, half }) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const rows = half === undefined ? info.height : info.height / 2, first = (half ?? 0) * rows * info.width, n = info.width * rows;
  const width = Math.round(info.width * scale), height = Math.round(rows * scale);
  const plane = async at => {                          // three equal channels: a lone one comes back as any number of them
    const one = Buffer.alloc(n * 3);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) one[i * 3 + k] = data[(first + i) * 4 + at(k)];
    const out = await sharp(one, { raw: { width: info.width, height: rows, channels: 3 } }).resize(width, height).raw().toBuffer({ resolveWithObject: true });
    if (out.info.channels !== 3) throw new Error(`${file}: ${out.info.channels} channels after the resize`);
    return out.data;
  };
  const rgb = await plane(k => k), cut = alpha ? await plane(() => 3) : null, channels = cut ? 4 : 3;
  const out = Buffer.alloc(width * height * channels);
  for (let i = 0; i < width * height; i++) for (let k = 0; k < channels; k++) out[i * channels + k] = k < 3 ? rgb[i * 3 + k] : cut[i * 3];
  return sharp(out, { raw: { width, height, channels } }).webp({ quality, alphaQuality: 85, exact: true, effort: 6 }).toBuffer();
}
