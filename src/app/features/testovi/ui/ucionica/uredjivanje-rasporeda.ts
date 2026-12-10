import { DestroyRef, Signal, inject, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { EMPTY, Observable, catchError, finalize, map, of, switchMap } from 'rxjs';

import { UcioniceApi } from '../../../../core/api/ucionice.api';
import type { RacunarInfo, UcionicaCmd, UcionicaInfo } from '../../../../core/api/ucionice.models';
import { ConfirmDialog } from '../../../../shared/ui/confirm-dialog';
import { Orijentacija, POCETNA_ORIJENTACIJA, ogranici, rotiraj, sacuvajTablu, ucitajTablu } from './ucionica.model';

/** Napomena ispod polja veličine (spec 8.1). */
export const VAZI_ZA_SVE_TESTOVE = 'Važi za sve testove u ovoj učionici.';

/**
 * Promena mesta posle prevlačenja: šalje je strana (`PUT …/primerci/{pid}/mesto` ili `DELETE`), jer samo ona zna ciljni primerak
 * (jedan test ili Učionica uživo). `ukloni-mesto` = spušten na traku „Nisu raspoređeni“.
 */
export type PromenaMesta =
  | { vrsta: 'smesti'; studentId: number; red: number; kolona: number }
  | { vrsta: 'ukloni-mesto'; studentId: number };

/** Koliko naučenih računara ostaje van nove veličine (oni se zaboravljaju). */
export function racunaraVanVelicine(racunari: readonly Pick<RacunarInfo, 'red' | 'kolona'>[], redovi: number, kolone: number): number {
  return racunari.filter(r => r.red > redovi || r.kolona > kolone).length;
}

/** Tekst potvrde smanjenja (spec 8.7); prva rečenica samo kad se zaboravlja bar jedan računar. */
export function tekstSmanjenja(n: number): string {
  const mesta = 'Mesta studenata van nove veličine brišu se sa testova koji nisu u toku.';
  return n > 0 ? `Računari na ${n} mesta van nove veličine biće zaboravljeni. ${mesta}` : mesta;
}

/** Bilo koja dimenzija manja. */
export function jeSmanjenje(u: Pick<UcionicaInfo, 'redovi' | 'kolone'>, cmd: Pick<UcionicaCmd, 'redovi' | 'kolone'>): boolean {
  return cmd.redovi < u.redovi || cmd.kolone < u.kolone;
}

/**
 * Potvrda smanjenja (8.1, 8.7; isto i na strani Učionice): broj računara van nove veličine sa servera (`GET …/racunari`), pa
 * „Smanjiti učionicu?“ / „Smanji“ / „Odustani“. `false` i kad čitanje računara ne uspe (grešku pokazuje globalni snackbar), jer bez
 * broja tekst ne bi rekao šta se zaboravlja.
 */
export function potvrdiSmanjenje(dialog: MatDialog, api: UcioniceApi, u: Pick<UcionicaInfo, 'id'>, cmd: UcionicaCmd): Observable<boolean> {
  return api.racunari(u.id).pipe(
    map(r => racunaraVanVelicine(r, cmd.redovi, cmd.kolone)),
    catchError(() => of(null)),
    switchMap(n => (n === null ? of(false) : ConfirmDialog.otvori(dialog, {
      naslov: 'Smanjiti učionicu?', tekst: tekstSmanjenja(n), potvrdi: 'Smanji', destruktivno: true,
    }))),
  );
}

/**
 * Izmene prikaza učionice (Učionica jednog testa i Učionica uživo; spec 8.1): veličina izabrane učionice na serveru (`PUT
 * /ucionice/{id}` kroz `UcioniceStanje`, na blur ili Enter, svako smanjenje uz potvrdu), strana table po učionici (samo u
 * pregledaču) i prevlačenje studenta na mesto (dodatak; sve radi i tastaturom kroz menije). Pravi se u kontekstu ubrizgavanja
 * (polje komponente).
 */
export class UredjivanjeRasporeda {
  /** `studentId` koji se trenutno prevlači */
  readonly vuceni = signal<number | null>(null);
  /** strana table izabrane učionice (`gfs.ucionica.tabla.v1`); prati izbor učionice */
  readonly tabla = linkedSignal<number | null, Orijentacija>({
    source: () => this.stanje.izabrana()?.id ?? null,
    computation: id => (id === null ? POCETNA_ORIJENTACIJA : ucitajTablu(id)),
  });

  private readonly dialog = inject(MatDialog);
  private readonly api = inject(UcioniceApi);
  private readonly unistena = inject(DestroyRef);
  /** polje čija izmena (potvrda ili zahtev) upravo traje */
  private menja: HTMLInputElement | null = null;

  /** `animacija`: izvodi promenu „Rotiraj“ (npr. `FlipRotacija.izvedi`, glatko); bez nje promena je trenutna. */
  constructor(
    private readonly stanje: {
      readonly izabrana: Signal<UcionicaInfo | null>;
      izmeni(id: number, cmd: UcionicaCmd): Observable<UcionicaInfo>;
      /** sveže stanje pre izmene (`UcioniceStanje.sveza`): učionica sa servera, `null` kad je više nema */
      sveza(id: number): Observable<UcionicaInfo | null>;
    },
    private readonly animacija: (promena: () => void) => void = p => p(),
  ) {}

  rotirajTablu(): void {
    const id = this.stanje.izabrana()?.id;
    if (id === undefined) return;
    this.animacija(() => {
      const o = rotiraj(this.tabla());
      this.tabla.set(o);
      sacuvajTablu(id, o);
    });
  }

  /**
   * Polja „Redova (klupa)“ i „Računara u redu“ (zovu se na blur i na Enter). Prazno ili nebroj vraća staru vrednost; ista vrednost kao
   * u prikazu ne šalje ništa. Inače se prvo čita sveže stanje (`sveza`; učionicu je možda u međuvremenu promenio drugi uređaj, a `PUT`
   * je cela zamena): naziv i druga dimenzija idu sa servera, vrednost koju server već ima ne šalje ništa, a smanjenje prema svežoj
   * veličini prvo traži potvrdu. „Odustani“, greška čitanja ili greška servera vraćaju vrednost iz prikaza (posle čitanja: svežu) u
   * polje. Dok jedna izmena traje (Enter pa blur istog polja), drugi poziv se ne šalje; drugo polje tada dobija svoju vrednost nazad.
   */
  dimenzija(polje: 'redovi' | 'kolone', el: HTMLInputElement): void {
    const u = this.stanje.izabrana();
    if (!u) return;
    const vrati = () => {
      el.value = String(this.stanje.izabrana()?.[polje] ?? u[polje]);
    };
    if (this.menja) {
      if (this.menja !== el) vrati();
      return;
    }
    const tekst = el.value.trim();
    const broj = Number(tekst);
    if (tekst === '' || !Number.isFinite(broj)) {
      vrati();
      return;
    }
    const n = ogranici(broj);
    el.value = String(n);
    if (n === u[polje]) return;

    this.menja = el;
    this.stanje.sveza(u.id).pipe(
      // obrisana na drugom uređaju: PUT dobija 404 „Učionica ne postoji.“ (kao kartica u Podešavanjima)
      map(s => s ?? u),
      switchMap(sveza => {
        const cmd: UcionicaCmd = { naziv: sveza.naziv, redovi: sveza.redovi, kolone: sveza.kolone, [polje]: n };
        if (cmd.redovi === sveza.redovi && cmd.kolone === sveza.kolone) return EMPTY;
        const potvrda = jeSmanjenje(sveza, cmd) ? potvrdiSmanjenje(this.dialog, this.api, sveza, cmd) : of(true);
        return potvrda.pipe(switchMap(da => {
          if (da) return this.stanje.izmeni(u.id, cmd);
          vrati();
          return EMPTY;
        }));
      }),
      finalize(() => {
        this.menja = null;
      }),
      takeUntilDestroyed(this.unistena),
    ).subscribe({ error: () => vrati() });
  }

  povuci(e: DragEvent, studentId: number): void {
    this.vuceni.set(studentId);
    e.dataTransfer?.setData('text/plain', String(studentId));
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  }

  preko(e: DragEvent): void {
    if (this.vuceni() !== null) e.preventDefault();
  }

  /** `mesto` = klupa u izabranoj učionici, `null` = traka „Nisu raspoređeni“; promenu šalje strana. */
  spusti(e: DragEvent, mesto: { red: number; kolona: number } | null): PromenaMesta | null {
    const id = this.vuceni();
    this.vuceni.set(null);
    if (id === null) return null;
    e.preventDefault();
    return mesto
      ? { vrsta: 'smesti', studentId: id, red: mesto.red, kolona: mesto.kolona }
      : { vrsta: 'ukloni-mesto', studentId: id };
  }
}
