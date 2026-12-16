import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Observable, filter, switchMap } from 'rxjs';

import { ConfirmDialog } from '../../../shared/ui/confirm-dialog';
import { OnlineTestoviApi } from '../data-access/online-testovi.api';
import { KonzolaTesta, StudentKonzole } from '../data-access/online.models';
import { UnosDialog } from './unos-dialog';

type Student = Pick<StudentKonzole, 'primerakId' | 'ime' | 'prezime'>;

/**
 * Radnje online testa sa potvrdama, na jednom mestu za konzolu testa (`online-konzola`, `online-test`) i Učionicu uživo: isti
 * dijalozi i isti pozivi. Radnje nad studentom vraćaju `Observable` koji otvara dijalog i, posle potvrde, šalje zahtev (odustajanje =
 * završava bez vrednosti). Za tok testa (Pokreni, Završi smenu) daje samo potvrdu, a poziv pravi pozivalac (njegov `radi`).
 */
@Injectable({ providedIn: 'root' })
export class RadnjeTesta {
  private readonly api = inject(OnlineTestoviApi);
  private readonly dialog = inject(MatDialog);

  /** `s` `null` = „Produži svima“ (svima koji još rade). */
  produzi(testId: number, s: Student | null): Observable<KonzolaTesta> {
    return UnosDialog.otvori(this.dialog, {
      naslov: s ? `Produži: ${s.ime} ${s.prezime}` : 'Produži svima',
      tekst: s ? 'Koliko minuta dodaješ ovom studentu?' : 'Koliko minuta dodaješ svima koji još rade?',
      labela: 'Minuti', potvrdi: 'Produži', pocetno: '5', pomoc: 'Od 1 do 120.',
      proveri: v => (/^\d{1,3}$/u.test(v) && +v >= 1 && +v <= 120 ? null : 'Unesi ceo broj od 1 do 120.'),
    }).pipe(filter((v): v is string => typeof v === 'string'), switchMap(v => this.api.produzi(testId, Number(v), s?.primerakId ?? null)));
  }

  vrati(testId: number, s: Student): Observable<KonzolaTesta> {
    return ConfirmDialog.otvori(this.dialog, {
      naslov: 'Vratiti predat test?', tekst: `${s.ime} ${s.prezime} ponovo može da menja odgovore do svog roka.`, potvrdi: 'Vrati',
    }).pipe(filter(Boolean), switchMap(() => this.api.vrati(testId, s.primerakId)));
  }

  ponisti(testId: number, s: Student): Observable<KonzolaTesta> {
    return UnosDialog.otvori(this.dialog, {
      naslov: `Poništiti test: ${s.ime} ${s.prezime}?`,
      tekst: 'Primerak se zatvara i ne boduje se. Napomena ostaje uz primerak.',
      labela: 'Napomena', potvrdi: 'Poništi', destruktivno: true,
    }).pipe(filter((v): v is string => typeof v === 'string'), switchMap(n => this.api.ponisti(testId, s.primerakId, n)));
  }

  prepisivao(testId: number, s: Student, da: boolean): Observable<KonzolaTesta> {
    return this.api.prepisivao(testId, s.primerakId, da);
  }

  /** Napomena uz potvrdu indeksa posle zatvaranja smene (student je otišao); odustajanje završava bez vrednosti. */
  napomenaPotvrde(s: Pick<StudentKonzole, 'ime' | 'prezime'>): Observable<string> {
    return UnosDialog.otvori(this.dialog, {
      naslov: `Potvrditi indeks: ${s.ime} ${s.prezime}?`,
      tekst: 'Smena je zatvorena: napiši kako si proverio indeks (do 200 znakova).',
      labela: 'Napomena', potvrdi: 'Potvrdi',
      proveri: v => (v.length <= 200 ? null : 'Najviše 200 znakova.'),
    }).pipe(filter((v): v is string => typeof v === 'string'));
  }

  /** Potvrda indeksa; posle zatvaranja smene traži napomenu (`napomenaPotvrde`), pre toga šalje odmah. */
  potvrdi(testId: number, s: Student, smenaZatvorena: boolean): Observable<KonzolaTesta> {
    if (smenaZatvorena) {
      return this.napomenaPotvrde(s).pipe(switchMap(n => this.api.identitet(testId, s.primerakId, { potvrdjen: true, napomena: n })));
    }
    return this.api.identitet(testId, s.primerakId, { potvrdjen: true, napomena: null });
  }

  povuci(testId: number, s: Student): Observable<KonzolaTesta> {
    return ConfirmDialog.otvori(this.dialog, {
      naslov: `Povući potvrdu indeksa: ${s.ime} ${s.prezime}?`,
      tekst: 'Dok indeks nije potvrđen, test se ne računa i student ne vidi rezultat. Potvrda se povlači i na drugim testovima '
        + 'istog dana sa istog računara.',
      potvrdi: 'Povuci',
    }).pipe(filter(Boolean), switchMap(() => this.api.identitet(testId, s.primerakId, { potvrdjen: false, napomena: null })));
  }

  /** Potvrda „Pokreni“ (emituje samo posle potvrde). */
  potvrdaPokretanja(trajanjeMin: number | null | undefined): Observable<true> {
    return ConfirmDialog.otvori(this.dialog, {
      naslov: 'Pokrenuti test?',
      tekst: `Sat kreće za sve (${trajanjeMin ?? ''} min). Studenti koji su ušli odmah vide zadatke; kasniji ulaze do kraja smene.`,
      potvrdi: 'Pokreni',
    }).pipe(filter((v): v is true => v));
  }

  /** Potvrda „Završi smenu“ (emituje samo posle potvrde). */
  potvrdaZavrsetka(): Observable<true> {
    return ConfirmDialog.otvori(this.dialog, {
      naslov: 'Završiti smenu?',
      tekst: 'Svi koji još rade biće predati sa onim što je sačuvano. Posle toga niko ne može da menja odgovore.',
      potvrdi: 'Završi smenu',
      destruktivno: true,
    }).pipe(filter((v): v is true => v));
  }
}
