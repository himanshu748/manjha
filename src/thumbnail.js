// Downsample packed SmartSpectra frames before they cross the process boundary.
// For planar YUV the luma plane alone is enough to check lighting and framing.
function thumbnail(buf, width, height, stride, format) {
  const bpp = [3, 3, 4, 4, 1, 1, 2][format];
  if (!bpp || width <= 0 || height <= 0 || stride < width * bpp || buf.length < stride * height) return;
  const scale = Math.min(1, 320 / width, 240 / height);
  const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
  const rgba = new Uint8ClampedArray(w * h * 4);
  const bgr = format === 1 || format === 3;
  for (let y = 0, dest = 0; y < h; y++) {
    const row = Math.floor(y * height / h) * stride;
    for (let x = 0; x < w; x++) {
      const i = row + Math.floor(x * width / w) * bpp;
      rgba[dest++] = buf[i + (bgr ? 2 : 0)];
      rgba[dest++] = buf[i + (bpp >= 3 ? 1 : 0)];
      rgba[dest++] = buf[i + (bpp >= 3 && !bgr ? 2 : 0)];
      rgba[dest++] = 255;
    }
  }
  return { width: w, height: h, pixels: rgba.buffer };
}

module.exports = { thumbnail };
