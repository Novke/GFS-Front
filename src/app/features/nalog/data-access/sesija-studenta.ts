import { Injectable, computed, signal } from '@angular/core';

import type { StudentJa } from './nalog.models';

/** `localStorage`: ovaj pregledač je prijavljen kao računar u učionici (vidi {@link SesijaStudenta.racunarUPregledacu}). */
const KLJUC_RACUNARA = 'gfs-racunar';

/**
 * Poslednji `GET api/public/nalog/ja` u ovom tabu (postavljaju ga Početna, Ja i strana `/r`), bez sopstvenog zahteva. Iz njega
 * ljuska tabova zna da je sesija **RACUNAR** (prijava računara u laboratoriji, online testovi faza 2): tada nema ponude za
 * instalaciju ni push-a, a stalno stoji „Prijavljen: Ime · Nisi ti? Odjavi“. Ograničenje: traka se pojavi tek kad je `ja`
 * poznat (Početna ga čita odmah posle prijave, pa je to praktično uvek).
 *
 * Oznaka računara (9.12.2026, računar vidi samo test): strana `/r` je postavlja posle prijave računara, a briše je svaka odjava
 * računara i izbor testa kad sesija nije RACUNAR. Čuvar `samoTestNaRacunaru` po njoj šalje računar na test i kad `ja` još nije
 * poznat, bez ijednog zahteva na telefonu (telefon je nikad nema).
 */
@Injectable({ providedIn: 'root' })
export class SesijaStudenta {
  readonly ja = signal<StudentJa | null>(null);
  readonly racunar = computed(() => this.ja()?.nacin === 'RACUNAR');

  /** Ovaj pregledač ima prijavu računara (oznaka sa `/r`; deli je svaki tab, kao i kolačić). */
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
