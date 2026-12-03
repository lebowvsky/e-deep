import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { QrCode } from './QrCode';
import { QR_MARGIN, qrMatrixOf, qrPath, qrViewSize, type QrMatrix } from './qrMatrix';

/** A 3 × 3 matrix: a diagonal, and a full last row. */
const SMALL: QrMatrix = {
  size: 3,
  isDark: (x, y) => x === y || y === 2,
};

/** The dark modules a path draws, from its `M x y h n …` runs. */
function modulesOf(path: string): Set<string> {
  const modules = new Set<string>();
  for (const [, x, y, run] of path.matchAll(/M(\d+) (\d+)h(\d+)/g)) {
    for (let i = 0; i < Number(run); i += 1) modules.add(`${Number(x) + i},${Number(y)}`);
  }
  return modules;
}

describe('qrPath', () => {
  it('draws each horizontal run once, shifted by the quiet zone', () => {
    expect(qrPath(SMALL)).toBe('M4 4h1v1h-1zM5 5h1v1h-1zM4 6h3v1h-3z');
    expect(qrViewSize(SMALL.size)).toBe(3 + 2 * QR_MARGIN);
  });

  it('draws exactly the dark modules of a real code, none in the margin', () => {
    const matrix = qrMatrixOf('https://edeep.example/invite/Qm8rT2xV9kL4pZ7w');
    const drawn = modulesOf(qrPath(matrix));
    let dark = 0;
    for (let y = 0; y < matrix.size; y += 1) {
      for (let x = 0; x < matrix.size; x += 1) {
        if (!matrix.isDark(x, y)) continue;
        dark += 1;
        expect(drawn.has(`${x + QR_MARGIN},${y + QR_MARGIN}`)).toBe(true);
      }
    }
    expect(drawn.size).toBe(dark);
    const coordinates = [...drawn].flatMap((module) => module.split(',').map(Number));
    expect(Math.min(...coordinates)).toBe(QR_MARGIN);
    expect(Math.max(...coordinates)).toBe(QR_MARGIN + matrix.size - 1);
  });

  it('encodes at correction level M, not the smaller default level L', () => {
    // This link takes 29 modules at level L (lean-qr's default) and 33 at level M.
    expect(qrMatrixOf('https://edeep.example/invite/Qm8rT2xV9kL4pZ7w').size).toBe(33);
  });
});

describe('QrCode', () => {
  it('is one image with its accessible name, drawn by one path', () => {
    const { container } = render(
      <QrCode value="https://edeep.example/invite/abc" label="QR code" />,
    );

    const image = screen.getByRole('img', { name: 'QR code' });
    expect(image.getAttribute('viewBox')).toMatch(/^0 0 (\d+) \1$/);
    expect(container.querySelectorAll('path')).toHaveLength(1);
  });
});
