import { Injectable, computed, signal } from '@angular/core';

import type { StudentJa } from './nalog.models';

/** `localStorage`: ovaj pregledač je prijavljen kao računar u učionici (vidi {@link SesijaStudenta.racunarUPregledacu}). */
const KLJUC_RACUNARA = 'gfs-racunar';

/**
 * Poslednji `GET api/public/nalog/ja` u ovom tabu (postavljaju ga Početna, Ja, strana `/test` i, samo na računaru, ljuska tabova
 * kad ga nijedna strana još nije pročitala), bez sopstvenog zahteva. Iz njega
 * ljuska tabova zna da je sesija **RACUNAR** (prijava računara u laboratoriji, online testovi faza 2): tada nema ponude za
 * instalaciju ni push-a, a stalno stoji „Prijavljen: Ime · Nisi ti? Odjavi“. Ograničenje: trake i kartica „Radiš test u učionici?”
 * pojave se tek kad je `ja` poznat (Početna ga čita odmah posle prijave, a na računaru i ljuska na svakoj strani, pa je to
 * praktično uvek; telefon koji uđe pravo na drugu stranu ljuske čeka Početnu ili Ja).
 *
 * Oznaka računara (9.12.2026, računar vidi samo test): strana `/test` je postavlja posle prijave računara, a briše je svaka odjava
 * računara i izbor testa kad sesija nije RACUNAR. Čuvar `samoTestNaRacunaru` po njoj šalje računar na test i kad `ja` još nije
 * poznat, bez ijednog zahteva na telefonu (telefon je nikad nema).
 */
@Injectable({ providedIn: 'root' })
export class SesijaStudenta {
  readonly ja = signal<StudentJa | null>(null);
  readonly racunar = computed(() => this.ja()?.nacin === 'RACUNAR');
  /** Ova sesija je kratka KOD sesija (bez kvačice „Zapamti me”, T21); stari backend bez polja je `false`. */
  readonly kratka = computed(() => this.ja()?.kratkaSesija === true);

  /** Ovaj pregledač ima prijavu računara (oznaka sa `/test`; deli je svaki tab, kao i kolačić). */
  racunarUPregledacu(): boolean {
    try {
      return localStorage.getItem(KLJUC_RACUNARA) === '1';
    } catch {
      return false;
    }
  }

  oznaciRacunar(da: boolean): void {
    try {
      if (da) {
        localStorage.setItem(KLJUC_RACUNARA, '1');
      } else {
        localStorage.removeItem(KLJUC_RACUNARA);
      }
    } catch {
      // bez skladišta (privatni prozor sa zabranom): čuvar se oslanja samo na `ja`
    }
  }
}
