/**
 * Encodes raw RGBA data into a BMP Blob.
 * 
 * BMP Format Basics:
 * - File Header (14 bytes)
 * - Info Header (40 bytes for BITMAPINFOHEADER)
 * - Pixel Data (BGR format, rows padded to 4-byte boundaries)
 */
export function encodeBMP(width: number, height: number, data: Uint8ClampedArray): Blob {
  const bytesPerPixel = 3; // 24-bit RGB (no alpha in standard BMP for broad compatibility, though 32-bit exists)
  // For maximum compatibility, we discard alpha or use 32-bit. 
  // Let's stick to 24-bit for "BMP" expectations unless alpha is critical. 
  // Actually, standard Windows BMP viewers often misinterpret 32-bit BMP alpha.
  // We will output 24-bit RGB to be safe.
  
  const rowSize = Math.ceil((width * bytesPerPixel) / 4) * 4; // Row size padded to 4 bytes
  const pixelArraySize = rowSize * height;
  const fileSize = 54 + pixelArraySize; // 14 (file header) + 40 (info header) + pixels

  const buffer = new ArrayBuffer(fileSize);
  const view = new DataView(buffer);
  
  // --- File Header ---
  // "BM" magic number
  view.setUint8(0, 0x42); 
  view.setUint8(1, 0x4D);
  // File size
  view.setUint32(2, fileSize, true);
  // Reserved
  view.setUint16(6, 0, true);
  view.setUint16(8, 0, true);
  // Offset to pixel data
  view.setUint32(10, 54, true);

  // --- Info Header (BITMAPINFOHEADER) ---
  view.setUint32(14, 40, true); // Header size
  view.setInt32(18, width, true); // Width
  view.setInt32(22, -height, true); // Height (negative = top-down)
  view.setUint16(26, 1, true); // Planes
  view.setUint16(28, 24, true); // Bit count (24-bit RGB)
  view.setUint32(30, 0, true); // Compression (BI_RGB)
  view.setUint32(34, pixelArraySize, true); // Image size
  view.setInt32(38, 2835, true); // X pixels per meter (approx 72 dpi)
  view.setInt32(42, 2835, true); // Y pixels per meter
  view.setUint32(46, 0, true); // Colors used
  view.setUint32(50, 0, true); // Important colors

  // --- Pixel Data ---
  const pixels = new Uint8Array(buffer, 54);
  
  // Data is RGBA, we need BGR for BMP
  // Also need to handle padding
  let srcIdx = 0;
  for (let y = 0; y < height; y++) {
    let destRowOffset = y * rowSize;
    for (let x = 0; x < width; x++) {
      const r = data[srcIdx];
      const g = data[srcIdx + 1];
      const b = data[srcIdx + 2];
      // Skip alpha [srcIdx + 3]
      
      // BGR
      pixels[destRowOffset + x * 3] = b;
      pixels[destRowOffset + x * 3 + 1] = g;
      pixels[destRowOffset + x * 3 + 2] = r;
      
      srcIdx += 4;
    }
    // Padding bytes are already 0 initialized by ArrayBuffer
  }

  return new Blob([buffer], { type: 'image/bmp' });
}