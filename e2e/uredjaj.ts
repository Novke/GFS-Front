import { devices, type Page } from '@playwright/test';

/*
 * Telefon ili računar u e2e-u (T21, spec „Prijava na računaru” 5.1 i 7.3). Projekat je `Desktop Chrome` (Windows User-Agent), pa
 * je svaki spec bez ovoga „računar” (`VRSTA_UREDJAJA`), i kad ima `isMobile` i uzak ekran. Telefon traži oba: User-Agent telefona
 * (`TELEFON`) i grub pokazivač (`grubPokazivac`).
 */

const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices['Pixel 7'];

/** Pixel 7 (Android Chrome) za `test.use(TELEFON)`, isti obrazac kao `uzivo-javno.spec.ts` (bez `defaultBrowserType`). */
export const TELEFON = { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch };

/**
 * Pre `page.goto`: `matchMedia('(pointer: coarse)')` daje `matches: true`, a `(pointer: fine)` `false`; ostali upiti idu
 * pregledaču. Emulacija dodira ne garantuje grub pokazivač, a `VRSTA_UREDJAJA` ga čita jednom po prozoru.
 */
export async function grubPokazivac(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const izvorni = window.matchMedia.bind(window);
    const pokazivac = /^\(\s*pointer\s*:\s*(coarse|fine)\s*\)$/u;
    window.matchMedia = (upit: string): MediaQueryList => {
      const lista = izvorni(upit);
      const m = pokazivac.exec(upit.trim());
      if (!m) {
        return lista;
      }
      const matches = m[1] === 'coarse';
      return new Proxy(lista, {
        get(cilj, kljuc) {
          if (kljuc === 'matches') {
            return matches;
          }
          const v: unknown = Reflect.get(cilj, kljuc, cilj);
          return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(cilj) : v;
        },
      });
    };
  });
}
