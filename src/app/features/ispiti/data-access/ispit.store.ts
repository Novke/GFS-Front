import { HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { patchState, signalStore, withHooks, withMethods, withProps, withState } from '@ngrx/signals';
import { catchError, EMPTY, Observable, Subscription, tap } from 'rxjs';

import { PORUKA_SISTEM, toApiError } from '../../../core/api/api-error';
import { NotificationStore } from '../../../core/state/notification.store';
import { IspitiApi } from './ispiti.api';
import { DanIspita, IspitDetails, KandidatIspita, SacuvajIspitCmd, SpisakIspita } from './ispiti.models';
import { porukaObavestavanja } from './ispiti.pravila';

/** Koja radnja je u toku (dugmad se gase dok traje; jedna u isto vreme). */
export type RadnjaIspita =
  | 'cuvanje' | 'najava' | 'otkazivanje' | 'brisanje' | 'raspored' | 'objava' | 'priprema' | 'student' | 'ulaz' | null;

interface IspitState {
  ispit: IspitDetails | null;
  spisak: SpisakIspita | null;
  dan: DanIspita | null;
  ucitava: boolean;
  greskaUcitavanja: string | null;
  radi: RadnjaIspita;
  /** Preskočeni testovi poslednje pripreme (server: „Word: nema šablon, test napravi ručno”). */
  preskoceno: string[];
}

function poruka(e: unknown): string {
  return e instanceof HttpErrorResponse ? toApiError(e).reason : PORUKA_SISTEM;
}

/**
 * Stanje ekrana ispita (`/ispiti/:id`, sve četiri kartice). Daje ga stranica (`providers`). Svaka radnja ide kroz `radnja`: jedna
 * u isto vreme, greška servera (400/409) u traku poruka, a odgovor zamenjuje ono što je server vratio (detalj ili spisak). Spisak,
 * kandidati i dan ispita se čitaju tek kad ih kartica traži.
 */
export const IspitStore = signalStore(
  withState<IspitState>({
    ispit: null, spisak: null, dan: null, ucitava: false, greskaUcitavanja: null, radi: null, preskoceno: [],
  }),
  withProps(() => ({
    _api: inject(IspitiApi),
    _poruke: inject(NotificationStore),
    _veze: new Set<Subscription>(),
  })),
  withMethods(store => {
    const id = () => store.ispit()?.id ?? 0;

    /** Jedna radnja: posle uspeha `primeni`, greška u traku poruka (bez snackbar-a interceptora: sve je tiho). */
    function radnja<T>(vrsta: Exclude<RadnjaIspita, null>, poziv: Observable<T>, primeni: (r: T) => void): void {
      if (store.radi() !== null) return;
      patchState(store, { radi: vrsta });
      const veza = poziv.subscribe({
        next: r => {
          patchState(store, { radi: null });
          primeni(r);
        },
        error: (e: unknown) => {
          patchState(store, { radi: null });
          store._poruke.greska(poruka(e));
        },
      });
      store._veze.add(veza);
    }

    const javiObavestavanje = (r: { obavesteno: number | null; neposlato: number | null }, poslato: boolean, uvod: string) => {
      const p = porukaObavestavanja(r, poslato);
      if (p.greska) store._poruke.greska(`${uvod} ${p.tekst}`);
      else store._poruke.uspeh(`${uvod} ${p.tekst}`);
    };

    return {
      ucitaj(ispitId: number): void {
        patchState(store, { ucitava: true, greskaUcitavanja: null, ispit: null, spisak: null, dan: null, preskoceno: [] });
        store._veze.add(store._api.detalj(ispitId, { tiho: true }).subscribe({
          next: d => patchState(store, { ispit: d, ucitava: false }),
          error: (e: unknown) => patchState(store, { ucitava: false, greskaUcitavanja: poruka(e) }),
        }));
      },
      /** Čuvanje forme (Podaci); vraća tok da stranica zna kad je gotovo i pokaže grešku u traci forme. */
      sacuvaj(cmd: SacuvajIspitCmd): Observable<IspitDetails> {
        patchState(store, { radi: 'cuvanje' });
        return store._api.izmeni(id(), cmd, { tiho: true }).pipe(tap({
          next: d => {
            patchState(store, { ispit: d, radi: null, spisak: null, dan: null });
            if (d.obavesteno !== null || cmd.posaljiMejl === false) javiObavestavanje(d, cmd.posaljiMejl !== false, 'Ispit je sačuvan.');
            else store._poruke.uspeh('Ispit je sačuvan.');
          },
          error: () => patchState(store, { radi: null }),
        }));
      },
      najavi(posaljiMejl: boolean): void {
        radnja('najava', store._api.najavi(id(), posaljiMejl, { tiho: true }), d => {
          patchState(store, { ispit: d, spisak: null });
          javiObavestavanje(d, posaljiMejl, 'Ispit je najavljen.');
        });
      },
      otkazi(posaljiMejl: boolean): void {
        radnja('otkazivanje', store._api.otkazi(id(), posaljiMejl, { tiho: true }), d => {
          patchState(store, { ispit: d, spisak: null, dan: null });
          javiObavestavanje(d, posaljiMejl, 'Ispit je otkazan.');
        });
      },
      obrisi(posle: () => void): void {
        radnja('brisanje', store._api.obrisi(id(), { tiho: true }), () => {
          store._poruke.uspeh('Ispit je obrisan.');
          posle();
        });
      },
      ucitajSpisak(): void {
        store._veze.add(store._api.spisak(id(), { tiho: true }).subscribe({
          next: s => patchState(store, { spisak: s }),
          error: (e: unknown) => store._poruke.greska(poruka(e)),
        }));
      },
      /** Ko sme na ispit, a nije na spisku (za „Dodaj studenta”); greška ide u traku poruka i tok se završava bez vrednosti. */
      kandidati$(): Observable<KandidatIspita[]> {
        return store._api.kandidati(id(), { tiho: true }).pipe(catchError((e: unknown) => {
          store._poruke.greska(poruka(e));
          return EMPTY;
        }));
      },
      rasporedi(): void {
        radnja('raspored', store._api.rasporedi(id(), { tiho: true }), s => {
          patchState(store, { spisak: s });
          store._poruke.uspeh('Studenti su raspoređeni po smenama.');
        });
      },
      objaviRaspored(posaljiMejl: boolean): void {
        radnja('objava', store._api.objaviRaspored(id(), posaljiMejl, { tiho: true }), s => {
          const ispit = store.ispit();
          patchState(store, { spisak: s, ispit: ispit ? { ...ispit, stanje: 'RASPORED_OBJAVLJEN' } : ispit });
          javiObavestavanje(s, posaljiMejl, 'Raspored je objavljen.');
          store._veze.add(store._api.detalj(id(), { tiho: true }).subscribe({ next: d => patchState(store, { ispit: d }), error: () => undefined }));
        });
      },
      /** Premeštanje u smenu i izbor testova jednog studenta (posle objave javlja samo njemu, kad je `posaljiMejl`). */
      izmeniStudenta(studentId: number, smenaId: number | null, testIds: number[], posaljiMejl: boolean): void {
        radnja('student', store._api.izmeniStudenta(id(), studentId, { smenaId, testIds, posaljiMejl }, { tiho: true }), s => {
          patchState(store, { spisak: s });
          if (s.rasporedObjavljen && posaljiMejl) javiObavestavanje(s, true, 'Sačuvano.');
        });
      },
      dodajStudenta(studentId: number, testIds: number[] | null): void {
        radnja('student', store._api.dodajStudenta(id(), studentId, testIds, { tiho: true }), s => {
          patchState(store, { spisak: s });
          store._poruke.uspeh('Student je dodat na spisak.');
        });
      },
      ukloniStudenta(studentId: number): void {
        radnja('student', store._api.ukloniStudenta(id(), studentId, { tiho: true }), s => {
          patchState(store, { spisak: s });
          store._poruke.uspeh('Student je uklonjen sa spiska.');
        });
      },
      pripremiTestove(): void {
        radnja('priprema', store._api.pripremiTestove(id(), { tiho: true }), p => {
          patchState(store, { ispit: p.ispit, preskoceno: p.preskoceno, dan: null });
          store._poruke.uspeh(p.napravljeno > 0 ? `Napravljeno testova: ${p.napravljeno}.` : 'Svi testovi su već napravljeni.');
        });
      },
      ucitajDan(): void {
        store._veze.add(store._api.dan(id(), { tiho: true }).subscribe({
          next: d => patchState(store, { dan: d }),
          // osvežavanje na 10 s: prolazna greška zadržava poslednje stanje i ne puni traku poruka
          error: (e: unknown) => { if (!store.dan()) store._poruke.greska(poruka(e)); },
        }));
      },
      otvoriUlaz(smenaId: number): void {
        radnja('ulaz', store._api.otvoriUlaz(id(), smenaId, false, { tiho: true }), d => {
          patchState(store, { dan: d });
          store._poruke.uspeh('Ulaz je otvoren.');
        });
      },
    };
  }),
  withHooks({
    onDestroy(store) {
      store._veze.forEach(v => v.unsubscribe());
    },
  }),
);
export type IspitStore = InstanceType<typeof IspitStore>;
