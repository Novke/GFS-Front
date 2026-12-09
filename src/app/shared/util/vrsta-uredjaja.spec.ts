import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { VRSTA_UREDJAJA, vrstaUredjaja } from './vrsta-uredjaja';

const PIXEL_7 =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
/** iPad u „desktop” režimu se predstavlja kao Mac; razlikuje ga samo `maxTouchPoints > 1`. */
const IPAD_KAO_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const WINDOWS_CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MAC_CHROME =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

describe('vrstaUredjaja', () => {
  it('androidSaGrubimJeTelefon', () => {
    expect(vrstaUredjaja(PIXEL_7, 5, true)).toBe('telefon');
  });

  it('iphoneJeTelefon', () => {
    expect(vrstaUredjaja(IPHONE_SAFARI, 5, true)).toBe('telefon');
  });

  it('ipadMacintoshSaDodiromJeTelefon', () => {
    expect(vrstaUredjaja(IPAD_KAO_MAC, 5, true)).toBe('telefon');
  });

  it('windowsNaDodirJeRacunar', () => {
    // laptop sa ekranom na dodir: Windows User-Agent je računar i kad pregledač prijavi grub pokazivač
    expect(vrstaUredjaja(WINDOWS_CHROME, 10, true)).toBe('racunar');
  });

  it('androidBezGrubogJeRacunar', () => {
    // Android u „desktop” režimu ili sa mišem: bez `(pointer: coarse)` nije telefon
    expect(vrstaUredjaja(PIXEL_7, 5, false)).toBe('racunar');
  });

  it('macBezDodiraJeRacunar', () => {
    expect(vrstaUredjaja(MAC_CHROME, 0, false)).toBe('racunar');
  });
});

describe('VRSTA_UREDJAJA', () => {
  it('tokenUJsdomuJeRacunar', () => {
    // jsdom nema matchMedia: grub pokazivač se ne vidi, pa je i inače „telefon” računar
    expect(TestBed.inject(VRSTA_UREDJAJA)).toBe('racunar');
  });

  /** Lažni `document.defaultView` (TestBed ga daje fabrici tokena kroz `DOCUMENT`). */
  function saProzorom(defaultView: unknown) {
    TestBed.configureTestingModule({ providers: [{ provide: DOCUMENT, useValue: { defaultView } }] });
    return TestBed.inject(VRSTA_UREDJAJA);
  }

  it('fabrika čita navigator i (pointer: coarse) iz prozora dokumenta', () => {
    const upiti: string[] = [];
    const prozor = {
      navigator: { userAgent: PIXEL_7, maxTouchPoints: 5 },
      matchMedia: (upit: string) => {
        upiti.push(upit);
        return { matches: upit === '(pointer: coarse)' };
      },
    };
    expect(saProzorom(prozor)).toBe('telefon');
    expect(upiti).toEqual(['(pointer: coarse)']);
  });

  it('bez matchMedia je računar i na Android telefonu', () => {
    expect(saProzorom({ navigator: { userAgent: PIXEL_7, maxTouchPoints: 5 } })).toBe('racunar');
  });

  it('bez prozora je računar', () => {
    expect(saProzorom(null)).toBe('racunar');
  });
});
