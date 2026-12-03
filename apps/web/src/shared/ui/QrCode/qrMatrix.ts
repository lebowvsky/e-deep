import { correction, generate } from 'lean-qr';

/** Light modules around the code (ISO/IEC 18004 quiet zone): cameras need it to find the code. */
export const QR_MARGIN = 4;

export interface QrMatrix {
  /** Modules per side, the margin excluded. */
  size: number;
  /** `true` for a dark module, row by row. */
  isDark: (x: number, y: number) => boolean;
}

/** The modules of `value`, at correction level M (≈ 15 % of the code can be lost), fixed. */
export function qrMatrixOf(value: string): QrMatrix {
  const code = generate(value, {
    minCorrectionLevel: correction.M,
    maxCorrectionLevel: correction.M,
  });
  return { size: code.size, isDark: (x, y) => code.get(x, y) };
}

/**
 * One SVG path for every dark module, the margin included in the coordinates: each horizontal run
 * of dark modules is one rectangle (`M x y h n v1 h -n z`). The view box is `qrViewSize(size)`.
 */
export function qrPath({ size, isDark }: QrMatrix, margin: number = QR_MARGIN): string {
  const parts: string[] = [];
  for (let y = 0; y < size; y += 1) {
    let x = 0;
    while (x < size) {
      if (!isDark(x, y)) {
        x += 1;
        continue;
      }
      const start = x;
      while (x < size && isDark(x, y)) x += 1;
      const run = x - start;
      parts.push(`M${start + margin} ${y + margin}h${run}v1h-${run}z`);
    }
  }
  return parts.join('');
}

/** Side of the view box: the modules and the margin on both sides. */
export const qrViewSize = (size: number, margin: number = QR_MARGIN) => size + 2 * margin;
