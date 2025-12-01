import { DdsHeader } from '../types';

// Constants
const DDS_MAGIC = 0x20534444; // "DDS "
const DDSD_MIPMAPCOUNT = 0x20000;
const DDPF_FOURCC = 0x4;
const FOURCC_DXT1 = 0x31545844;
const FOURCC_DXT3 = 0x33545844;
const FOURCC_DXT5 = 0x35545844;

/**
 * Parses a DDS file ArrayBuffer and returns raw RGBA pixel data.
 */
export function decodeDDS(buffer: ArrayBuffer): { width: number; height: number; data: Uint8ClampedArray; format: string } {
  const header = parseHeader(buffer);
  let data: Uint8ClampedArray;
  
  const dataOffset = 128; // Standard DDS header size
  const dataView = new DataView(buffer, dataOffset);

  if (header.pixelFormatFlags & DDPF_FOURCC) {
    switch (header.fourCC) {
      case 'DXT1':
        data = decodeDXT1(dataView, header.width, header.height);
        break;
      case 'DXT3':
        data = decodeDXT3(dataView, header.width, header.height);
        break;
      case 'DXT5':
        data = decodeDXT5(dataView, header.width, header.height);
        break;
      default:
        throw new Error(`Unsupported compressed format: ${header.fourCC}`);
    }
  } else {
    // Uncompressed
    // Support 32-bit (8888), 24-bit (888), and 16-bit (565, 1555, 4444)
    if (header.bitCount === 32 || header.bitCount === 24 || header.bitCount === 16) {
       data = decodeRGBA(dataView, header.width, header.height, header);
    } else {
      throw new Error(`Unsupported bit count: ${header.bitCount}`);
    }
  }

  return {
    width: header.width,
    height: header.height,
    data,
    format: header.fourCC || `RGB${header.bitCount}`
  };
}

function parseHeader(buffer: ArrayBuffer): DdsHeader {
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== DDS_MAGIC) {
    throw new Error('Invalid DDS magic number');
  }

  const height = view.getUint32(12, true);
  const width = view.getUint32(16, true);
  const mipMapCount = view.getUint32(28, true);
  const pixelFormatFlags = view.getUint32(80, true);
  const fourCCVal = view.getUint32(84, true);
  
  // Convert FourCC to string
  const fourCC = String.fromCharCode(
    fourCCVal & 0xff,
    (fourCCVal >> 8) & 0xff,
    (fourCCVal >> 16) & 0xff,
    (fourCCVal >> 24) & 0xff
  );

  const bitCount = view.getUint32(88, true);
  const rMask = view.getUint32(92, true);
  const gMask = view.getUint32(96, true);
  const bMask = view.getUint32(100, true);
  const aMask = view.getUint32(104, true);

  return { height, width, mipMapCount, pixelFormatFlags, fourCC, bitCount, rMask, gMask, bMask, aMask };
}

// --- Decompression Helpers ---

// Color conversion 565 -> 888
function unpack565(color: number): [number, number, number] {
  const r = (color >> 11) & 0x1f;
  const g = (color >> 5) & 0x3f;
  const b = color & 0x1f;
  return [
    (r << 3) | (r >> 2),
    (g << 2) | (g >> 4),
    (b << 3) | (b >> 2)
  ];
}

function decodeDXT1(view: DataView, width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  let offset = 0;

  for (let y = 0; y < height; y += 4) {
    for (let x = 0; x < width; x += 4) {
      const c0 = view.getUint16(offset, true);
      const c1 = view.getUint16(offset + 2, true);
      const bits = view.getUint32(offset + 4, true);
      offset += 8;

      const [r0, g0, b0] = unpack565(c0);
      const [r1, g1, b1] = unpack565(c1);

      const colors = [
        [r0, g0, b0, 255],
        [r1, g1, b1, 255],
        [0, 0, 0, 255],
        [0, 0, 0, 255]
      ];

      if (c0 > c1) {
        colors[2] = [(2 * r0 + r1) / 3, (2 * g0 + g1) / 3, (2 * b0 + b1) / 3, 255];
        colors[3] = [(r0 + 2 * r1) / 3, (g0 + 2 * g1) / 3, (b0 + 2 * b1) / 3, 255];
      } else {
        colors[2] = [(r0 + r1) / 2, (g0 + g1) / 2, (b0 + b1) / 2, 255];
        colors[3] = [0, 0, 0, 0]; // Transparent
      }

      for (let ly = 0; ly < 4; ly++) {
        for (let lx = 0; lx < 4; lx++) {
          if (x + lx >= width || y + ly >= height) continue;
          
          const code = (bits >> ((ly * 4 + lx) * 2)) & 0x3;
          const pixel = colors[code];
          
          const idx = ((y + ly) * width + (x + lx)) * 4;
          rgba[idx] = pixel[0];
          rgba[idx + 1] = pixel[1];
          rgba[idx + 2] = pixel[2];
          rgba[idx + 3] = pixel[3];
        }
      }
    }
  }
  return rgba;
}

function decodeDXT3(view: DataView, width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  let offset = 0;

  for (let y = 0; y < height; y += 4) {
    for (let x = 0; x < width; x += 4) {
      // 8 bytes alpha (4 bits per pixel)
      const alphaBits1 = view.getUint32(offset, true);
      const alphaBits2 = view.getUint32(offset + 4, true);
      offset += 8;

      // Color part (Same as DXT1)
      const c0 = view.getUint16(offset, true);
      const c1 = view.getUint16(offset + 2, true);
      const colorBits = view.getUint32(offset + 4, true);
      offset += 8;

      const [r0, g0, b0] = unpack565(c0);
      const [r1, g1, b1] = unpack565(c1);

      const colors = [
        [r0, g0, b0],
        [r1, g1, b1],
        [(2 * r0 + r1) / 3, (2 * g0 + g1) / 3, (2 * b0 + b1) / 3],
        [(r0 + 2 * r1) / 3, (g0 + 2 * g1) / 3, (b0 + 2 * b1) / 3]
      ];

      for (let ly = 0; ly < 4; ly++) {
        for (let lx = 0; lx < 4; lx++) {
          if (x + lx >= width || y + ly >= height) continue;

          // Alpha
          const pixelIndex = ly * 4 + lx;
          let alpha: number;
          if (pixelIndex < 8) {
            alpha = (alphaBits1 >> (pixelIndex * 4)) & 0xF;
          } else {
            alpha = (alphaBits2 >> ((pixelIndex - 8) * 4)) & 0xF;
          }
          // Expand 4-bit alpha to 8-bit
          alpha = (alpha << 4) | alpha;

          // Color
          const code = (colorBits >> (pixelIndex * 2)) & 0x3;
          const col = colors[code];

          const idx = ((y + ly) * width + (x + lx)) * 4;
          rgba[idx] = col[0];
          rgba[idx + 1] = col[1];
          rgba[idx + 2] = col[2];
          rgba[idx + 3] = alpha;
        }
      }
    }
  }
  return rgba;
}

function decodeDXT5(view: DataView, width: number, height: number): Uint8ClampedArray {
    const rgba = new Uint8ClampedArray(width * height * 4);
    let offset = 0;
  
    for (let y = 0; y < height; y += 4) {
      for (let x = 0; x < width; x += 4) {
        const a0 = view.getUint8(offset);
        const a1 = view.getUint8(offset + 1);
        const alphaBitsLow = view.getUint32(offset + 2, true);
        const alphaBitsHigh = view.getUint16(offset + 6, true);
        const alphaBits = BigInt(alphaBitsLow) | (BigInt(alphaBitsHigh) << 32n);
        
        offset += 8;
  
        // Colors
        const c0 = view.getUint16(offset, true);
        const c1 = view.getUint16(offset + 2, true);
        const colorBits = view.getUint32(offset + 4, true);
        offset += 8;
  
        // Alpha Table
        const alphas = new Float32Array(8);
        alphas[0] = a0;
        alphas[1] = a1;
        if (a0 > a1) {
            for(let i=2; i<8; i++) alphas[i] = ((8-i)*a0 + (i-1)*a1)/7;
        } else {
            for(let i=2; i<6; i++) alphas[i] = ((6-i)*a0 + (i-1)*a1)/5;
            alphas[6] = 0;
            alphas[7] = 255;
        }
  
        // Color Table
        const [r0, g0, b0] = unpack565(c0);
        const [r1, g1, b1] = unpack565(c1);
        const colors = [
          [r0, g0, b0],
          [r1, g1, b1],
          [(2 * r0 + r1) / 3, (2 * g0 + g1) / 3, (2 * b0 + b1) / 3],
          [(r0 + 2 * r1) / 3, (g0 + 2 * g1) / 3, (b0 + 2 * b1) / 3]
        ];
  
        for (let ly = 0; ly < 4; ly++) {
          for (let lx = 0; lx < 4; lx++) {
            if (x + lx >= width || y + ly >= height) continue;
  
            const pixelIndex = ly * 4 + lx;
            
            // Alpha Index (3 bits per pixel)
            const alphaCode = Number((alphaBits >> BigInt(pixelIndex * 3)) & 7n);
            const alpha = alphas[alphaCode];
  
            // Color Index (2 bits per pixel)
            const colorCode = (colorBits >> (pixelIndex * 2)) & 0x3;
            const col = colors[colorCode];
  
            const idx = ((y + ly) * width + (x + lx)) * 4;
            rgba[idx] = col[0];
            rgba[idx + 1] = col[1];
            rgba[idx + 2] = col[2];
            rgba[idx + 3] = alpha;
          }
        }
      }
    }
    return rgba;
  }

function decodeRGBA(view: DataView, width: number, height: number, header: DdsHeader): Uint8ClampedArray {
    const rgba = new Uint8ClampedArray(width * height * 4);
    let offset = 0;
    
    // Helper: calculate right shift needed to normalize mask to LSB
    const getShift = (mask: number) => {
        if (mask === 0) return 0;
        let shift = 0;
        while ((mask & 1) === 0) { mask >>>= 1; shift++; }
        return shift;
    };

    // Helper: calculate max value for a given mask (e.g., mask 0xF800 -> 0x1F = 31)
    const getMax = (mask: number) => {
        if (mask === 0) return 0;
        return mask >>> getShift(mask);
    };
    
    const rShift = getShift(header.rMask);
    const gShift = getShift(header.gMask);
    const bShift = getShift(header.bMask);
    const aShift = getShift(header.aMask);

    const rMax = getMax(header.rMask);
    const gMax = getMax(header.gMask);
    const bMax = getMax(header.bMask);
    const aMax = getMax(header.aMask);

    const bitCount = header.bitCount;
    const bytesPerPixel = bitCount / 8;
    
    for (let i = 0; i < width * height; i++) {
        let val = 0;
        
        // Read raw value based on bit depth
        if (bitCount === 32) {
             val = view.getUint32(offset, true);
        } else if (bitCount === 16) {
             val = view.getUint16(offset, true);
        } else if (bitCount === 24) {
             // Read 3 bytes (LSB first: B, G, R)
             // Assumes little-endian storage which matches standard mask logic (B=FF, G=FF00, R=FF0000)
             const b0 = view.getUint8(offset);
             const b1 = view.getUint8(offset + 1);
             const b2 = view.getUint8(offset + 2);
             val = b0 | (b1 << 8) | (b2 << 16);
        }

        offset += bytesPerPixel;

        // Extract and scale to 8-bit
        let r = 0, g = 0, b = 0, a = 255; // Default Alpha to 255 (opaque)

        if (header.rMask) {
             const raw = (val & header.rMask) >>> rShift;
             // Scale: (raw * 255) / max
             r = (raw * 255) / rMax;
        }

        if (header.gMask) {
             const raw = (val & header.gMask) >>> gShift;
             g = (raw * 255) / gMax;
        }

        if (header.bMask) {
             const raw = (val & header.bMask) >>> bShift;
             b = (raw * 255) / bMax;
        }

        if (header.aMask) {
             const raw = (val & header.aMask) >>> aShift;
             a = (raw * 255) / aMax;
        }

        rgba[i * 4] = r;
        rgba[i * 4 + 1] = g;
        rgba[i * 4 + 2] = b;
        rgba[i * 4 + 3] = a;
    }
    
    return rgba;
}
