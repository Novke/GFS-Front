import { DOCUMENT, InjectionToken, inject } from '@angular/core';

import { uredjajIz } from '../../core/pwa/instalacija.pravila';

/**
 * Telefon ili računar (spec „Prijava na računaru” 5.1): od toga zavise kvačica „Zapamti me”, kartica „Radiš test u učionici?”
 * i strana `/test`. Fajl je na `JAVNO_DOZVOLJENO`, pa uvozi samo `@angular/core` i `core/pwa/instalacija.pravila` (bez uvoza).
 */
export type VrstaUredjaja = 'telefon' | 'racunar';

/**
 * Telefon je samo uređaj koji se predstavlja kao telefon ili tablet (Android, iPhone, iPad, i iPad kao „Macintosh” sa dodirom)
 * **i** ima grub pokazivač (`(pointer: coarse)`). Sve ostalo je računar: laptop sa ekranom na dodir (Windows User-Agent),
 * Chromebook, Android u „desktop” režimu, iPad sa trackpad-om i pregledač bez `matchMedia`. Greška u smeru „računar” znači samo
 * isključenu kvačicu i jednu prijavu kodom više; greška u drugom smeru bi ostavila nalog prijavljen na javnom računaru.
 */
export function vrstaUredjaja(userAgent: string, maxTouchPoints: number, grubPokazivac: boolean): VrstaUredjaja {
  return uredjajIz(userAgent, maxTouchPoints) !== 'racunar' && grubPokazivac ? 'telefon' : 'racunar';
}

/** Vrsta ovog uređaja, jednom po prozoru; specovi je zamenjuju (`{ provide: VRSTA_UREDJAJA, useValue: 'telefon' }`). */
export const VRSTA_UREDJAJA = new InjectionToken<VrstaUredjaja>('VRSTA_UREDJAJA', {
  providedIn: 'root',
  factory: () => {
    const prozor = inject(DOCUMENT).defaultView;
    if (!prozor) {
      return 'racunar';
    }
    const grubPokazivac = typeof prozor.matchMedia === 'function' && prozor.matchMedia('(pointer: coarse)').matches;
    return vrstaUredjaja(prozor.navigator?.userAgent ?? '', prozor.navigator?.maxTouchPoints ?? 0, grubPokazivac);
  },
});
