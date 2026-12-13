import { afterEach, describe, expect, it, vi } from 'vitest';

import { uInstaliranojAplikaciji } from './instalirana-aplikacija';

/** `matchMedia` koji odgovara samo na upit `display-mode: standalone`; jsdom ga nema. */
function matchMedia(standalone: boolean): void {
  vi.stubGlobal('matchMedia', (upit: string) => ({ matches: standalone && upit === '(display-mode: standalone)', media: upit }));
}

/** `navigator.standalone` (samo Safari na iPhone-u ga ima); `undefined` = svojstvo ne postoji. */
function iphoneStandalone(v: unknown): void {
  Object.defineProperty(navigator, 'standalone', { configurable: true, value: v });
}

describe('uInstaliranojAplikaciji', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (navigator as unknown as Record<string, unknown>)['standalone'];
  });

  it('display-mode: standalone (Android, računar)', () => {
    matchMedia(true);
    expect(uInstaliranojAplikaciji()).toBe(true);
  });

  it('obična kartica pregledača', () => {
    matchMedia(false);
    expect(uInstaliranojAplikaciji()).toBe(false);
  });

  it.each([
    ['true (iPhone sa početnog ekrana)', true, true],
    ['false (Safari)', false, false],
    ['nije boolean', 'true', false],
  ])('navigator.standalone %s', (_opis, v, ocekivano) => {
    matchMedia(false);
    iphoneStandalone(v);
    expect(uInstaliranojAplikaciji()).toBe(ocekivano);
  });

  it('bez matchMedia (jsdom, stari pregledač): odlučuje samo navigator.standalone', () => {
    expect(uInstaliranojAplikaciji()).toBe(false);
    iphoneStandalone(true);
    expect(uInstaliranojAplikaciji()).toBe(true);
  });

  it('matchMedia koji baca: false, bez izuzetka', () => {
    vi.stubGlobal('matchMedia', () => {
      throw new Error('nema');
    });
    expect(uInstaliranojAplikaciji()).toBe(false);
  });

  it('van pregledača (nema navigator-a): false, bez izuzetka', () => {
    vi.stubGlobal('navigator', undefined);
    expect(uInstaliranojAplikaciji()).toBe(false);
  });
});
