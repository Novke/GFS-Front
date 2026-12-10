import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';

import { NalogApi } from './nalog.api';
import { SesijaStudenta } from './sesija-studenta';

/** Traka „Odjavi se” kad odjava ne uspe (429 iz učionice iza jednog NAT-a, 5xx, mreža): student ostaje na strani i pokušava ponovo. */
export const PORUKA_ODJAVA_NIJE_USPELA = 'Odjava nije uspela. Pokušaj ponovo.';

/**
 * Izlaz sa sesije ovog pregledača (T21, spec 5.2 i 5.7): `POST odjava` samo ovog uređaja, `ja` na `null`, bez oznake računara, pa
 * `navigateByUrl` sa `replaceUrl`.
 *
 * - `pokreni()`: dugme „Prijavi ovaj računar za test” (kartica u ljusci naloga, strana testa na 403). Računar u učionici često drži tuđu
 *   zaostalu sesiju (priča 7), pa se nikad ne nastavlja u njoj: odjava, pa `/test`, gde računar bez sesije odmah dobija QR. Greška
 *   odjave se ignoriše (kao `odjaviPaPrijavi` na `/test`): `/test` sam ponovo pita `stanje` i zatečenu sesiju pokazuje.
 * - `odjavi(neuspeh)`: traka „Odjavi se”, pravilo taba Ja: samo uspeh ili 401 (sesije već nema) znače da je odjavljen, pa strana
 *   prijave `nalog` sa porukom „Odjavljen si sa ovog uređaja.” (stanje istorije `info`). Svaka druga greška ne dira ništa i javlja
 *   {@link PORUKA_ODJAVA_NIJE_USPELA} pozivaocu: na javnom računaru student ne sme da ode misleći da je odjavljen, a kolačić ostao.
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
    const dalje = () => this.izadji('test');
    this.posalji(dalje, dalje);
  }

  odjavi(neuspeh: (poruka: string) => void): void {
    const dalje = () => this.izadji('nalog', 'Odjavljen si sa ovog uređaja.');
    this.posalji(dalje, e => (e instanceof HttpErrorResponse && e.status === 401 ? dalje() : neuspeh(PORUKA_ODJAVA_NIJE_USPELA)));
  }

  private posalji(uspeh: () => void, greska: (e: unknown) => void): void {
    if (this.uToku) {
      return;
    }
    this.uToku = true;
    this.nalog.odjavi().subscribe({
      next: () => {
        this.uToku = false;
        uspeh();
      },
      error: (e: unknown) => {
        this.uToku = false;
        greska(e);
      },
    });
  }

  private izadji(cilj: 'test' | 'nalog', info?: string): void {
    this.sesija.ja.set(null);
    this.sesija.oznaciRacunar(false);
    void this.router.navigateByUrl(cilj, info ? { replaceUrl: true, state: { info } } : { replaceUrl: true });
  }
}
