import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CAT_PALETTES } from '../src/core/constants';

function asset(path: string): Buffer {
  expect(path).toMatch(/^\.\/(assets|icons)\//);
  return readFileSync(new URL('../public/' + path, import.meta.url));
}

describe('garden artwork', () => {
  it('keeps the five stored avatar slots distinct and pairs every kitten with its own frame', () => {
    expect(CAT_PALETTES).toHaveLength(5);
    expect(new Set(CAT_PALETTES.map((cat) => cat.src)).size).toBe(5);
    expect(new Set(CAT_PALETTES.map((cat) => cat.frame)).size).toBe(5);
    for (const cat of CAT_PALETTES) {
      expect(asset(cat.src).toString('ascii', 8, 12)).toBe('WEBP');
      expect(asset(cat.frame).toString('ascii', 1, 4)).toBe('PNG');
      expect(cat.frame.split('/').pop()).toBe(cat.src.split('/').pop()?.replace('.webp', '.png'));
    }
  });

  it('ships square PWA icons at their declared sizes for both icon purposes', () => {
    const manifest = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'));
    for (const size of [192, 512]) {
      const icons = manifest.icons.filter((icon: { sizes: string }) => icon.sizes === `${size}x${size}`);
      expect(icons.map((icon: { purpose: string }) => icon.purpose).sort()).toEqual(['any', 'maskable']);
      for (const icon of icons) {
        const png = asset(icon.src);
        expect(png.readUInt32BE(16)).toBe(size);
        expect(png.readUInt32BE(20)).toBe(size);
      }
    }
  });
});
