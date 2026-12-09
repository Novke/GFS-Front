import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';

import { NalogApi } from './nalog.api';
import { SesijaStudenta } from './sesija-studenta';

/**
 * Izlaz sa sesije ovog pregledača (T21, spec 5.2 i 5.7): `POST odjava` samo ovog uređaja (greška se ignoriše, kao `odjaviPaPrijavi` na
 * `/test`), `ja` na `null`, bez oznake računara, pa `navigateByUrl` sa `replaceUrl`.
 *
 * - `pokreni()`: dugme „Prijavi ovaj računar za test” (kartica u ljusci naloga, strana testa na 403). Računar u učionici često drži tuđu
 *   zaostalu sesiju (priča 7), pa se nikad ne nastavlja u njoj: odjava, pa `/test`, gde računar bez sesije odmah dobija QR.
 * - `odjavi()`: traka „Odjavi se”, ista tri koraka, pa strana prijave `nalog`.
 *
 * Dok odjava traje, nov poziv ne radi ništa (dvostruki klik); posle nje servis je opet spreman (živi koliko i tab).
 */
@Injectable({ providedIn: 'root' })
export class PrelazNaRacunar {
  private readonly nalog = inject(NalogApi);
  private readonly sesija = inject(SesijaStudenta);
  private readonly router = inject(Router);
  private uToku = false;

  pokreni(): void {
    this.odjaviPa('test');
  }

  odjavi(): void {
    this.odjaviPa('nalog');
  }

  private odjaviPa(cilj: 'test' | 'nalog'): void {
    if (this.uToku) {
      return;
    }
    this.uToku = true;
    const dalje = () => {
      this.uToku = false;
      this.sesija.ja.set(null);
      this.sesija.oznaciRacunar(false);
      void this.router.navigateByUrl(cilj, { replaceUrl: true });
    };
    this.nalog.odjavi().subscribe({ next: dalje, error: dalje });
  }
}
