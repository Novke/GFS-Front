import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { filter, Observable, switchMap, tap } from 'rxjs';

import { NotificationStore } from '../../../../core/state/notification.store';
import { ConfirmDialog } from '../../../../shared/ui/confirm-dialog';
import { FajlTestApi } from '../../data-access/fajl-test/fajl-test.api';
import { PrimerakFajlTesta } from '../../data-access/fajl-test/fajl-test.models';
import { KonzolaTesta } from '../../data-access/online.models';

/** Radnje nastavnika nad fajlom studenta (spec 8.3), iste za konzolu, učionicu i pregled. */
@Injectable({ providedIn: 'root' })
export class RadnjeFajla {
  private readonly api = inject(FajlTestApi);
  private readonly dialog = inject(MatDialog);
  private readonly dokument = inject(DOCUMENT);
  private readonly poruke = inject(NotificationStore);

  bezPecata(testId: number, primerakId: number, dozvoljeno: boolean): Observable<KonzolaTesta> {
    return this.api.bezPecata(testId, primerakId, dozvoljeno);
  }

  /** Bira `.docx`, traži potvrdu i šalje; odustajanje završava bez vrednosti. */
  otpremiUmesto(testId: number, s: { primerakId: number; ime: string; prezime: string }, predat: boolean): Observable<PrimerakFajlTesta> {
    return this.izaberi().pipe(
      switchMap(f => ConfirmDialog.otvori(this.dialog, {
        naslov: `Otpremiti umesto studenta: ${s.ime} ${s.prezime}?`,
        tekst: `„${f.name}“ postaje važeći fajl.${predat ? ' Rad je predat, pa se odmah ponovo pregleda.' : ''}`,
        potvrdi: 'Otpremi',
      }).pipe(filter(Boolean), switchMap(() => this.api.otpremiUmesto(testId, s.primerakId, f)))),
      tap(() => this.poruke.uspeh(`Fajl je otpremljen: ${s.ime} ${s.prezime}.`)),
    );
  }

  private izaberi(): Observable<File> {
    return new Observable(o => {
      const polje = this.dokument.createElement('input');
      polje.type = 'file';
      polje.accept = '.docx';
      polje.onchange = () => {
        const f = polje.files?.[0];
        if (f) o.next(f);
        o.complete();
      };
      polje.oncancel = () => o.complete();
      polje.click();
    });
  }
}
