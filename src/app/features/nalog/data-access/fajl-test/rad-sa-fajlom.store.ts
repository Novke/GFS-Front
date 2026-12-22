import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { inject } from '@angular/core';
import { patchState, signalStore, withHooks, withMethods, withProps, withState } from '@ngrx/signals';
import { Subscription, timeout } from 'rxjs';

import { razlogIzBloba, sacuvajNaDisk } from '../../../../shared/util/preuzimanje';
import { razlogServera } from '../nalog.pravila';
import { PolaganjeStore } from '../polaganje.store';
import { FajlTestStudentaApi } from './fajl-test.api';
import { VrstaPredatog } from './fajl-test.models';
import {
  greskaIzbora, PORUKA_MENJAO_SE, PORUKA_PONOVO_PREUZET, PORUKA_PREKID, SLANJE_ISTICE_MS, upozorenjeStarosti,
} from './fajl-test.pravila';

/** Fajl pročitan u memoriju: slanje ne zavisi od toga šta Word u međuvremenu radi sa fajlom na disku. */
interface Spreman { vrsta: VrstaPredatog; naziv: string; sadrzaj: Blob; izmenjen: number; }

interface Stanje {
  preuzima: boolean;
  porukaPreuzimanja: string | null;
  greskaPreuzimanja: string | null;
  /** Vrsta fajla koji se upravo šalje. */
  salje: VrstaPredatog | null;
  napredak: number;
  greska: { vrsta: VrstaPredatog; tekst: string } | null;
  upozorenje: { vrsta: VrstaPredatog; tekst: string } | null;
  /** Slanje prekinuto zbog veze: isti sadržaj se šalje ponovo bez novog biranja. */
  neposlato: Spreman | null;
}

const POCETNO: Stanje = {
  preuzima: false, porukaPreuzimanja: null, greskaPreuzimanja: null, salje: null, napredak: 0, greska: null, upozorenje: null, neposlato: null,
};

/** Preuzimanje i otpremanje na testu sa fajlom (spec 7.2). Pruža ga komponenta rada; važeće stanje fajla je u {@link PolaganjeStore}. */
export const RadSaFajlomStore = signalStore(
  withState<Stanje>(POCETNO),
  withProps(() => ({
    _api: inject(FajlTestStudentaApi), _polaganje: inject(PolaganjeStore), _dokument: inject(DOCUMENT), _pretplate: new Subscription(),
  })),
  withMethods(store => {
    const posalji = (testId: number, s: Spreman) => {
      const pre = s.vrsta === 'DOCX' ? store._polaganje.polaganje()?.fajl?.docx ?? null : null;
      patchState(store, { salje: s.vrsta, napredak: 0, greska: null, upozorenje: null, neposlato: null });
      store._pretplate.add(store._api.otpremi(testId, s.vrsta, s.sadrzaj, s.naziv, s.izmenjen).pipe(timeout({ each: SLANJE_ISTICE_MS }))
        .subscribe({
          next: e => {
            if (e.type === HttpEventType.UploadProgress && e.total) {
              patchState(store, { napredak: Math.round((100 * e.loaded) / e.total) });
            } else if (e.type === HttpEventType.Response && e.body) {
              const tekst = upozorenjeStarosti(pre, s.izmenjen, s.sadrzaj.size);
              store._polaganje.primiFajl(testId, e.body);
              patchState(store, { salje: null, upozorenje: tekst ? { vrsta: s.vrsta, tekst } : null });
            }
          },
          error: (e: unknown) => {
            const status = e instanceof HttpErrorResponse ? e.status : 0;
            const prekid = status === 0 || status >= 500 || status === 429;
            const tekst = razlogServera(e) ?? (status === 413 ? 'Fajl je prevelik.' : prekid ? PORUKA_PREKID : 'Fajl nije primljen. Pokušaj ponovo.');
            patchState(store, { salje: null, greska: { vrsta: s.vrsta, tekst }, neposlato: prekid ? s : null });
            store._polaganje.odbijenFajl(e);
          },
        }));
    };

    return {
      preuzmi(testId: number): void {
        if (store.preuzima()) return;
        const ponovo = !!store._polaganje.polaganje()?.fajl?.preuzet;
        patchState(store, { preuzima: true, greskaPreuzimanja: null });
        store._pretplate.add(store._api.pocetni(testId).pipe(timeout(SLANJE_ISTICE_MS)).subscribe({
          next: f => {
            sacuvajNaDisk(store._dokument, f);
            patchState(store, { preuzima: false, porukaPreuzimanja: ponovo ? PORUKA_PONOVO_PREUZET : `Sačuvan je u Downloads: ${f.naziv}` });
            store._polaganje.osvezi();
          },
          error: async (e: unknown) => {
            const razlog = e instanceof HttpErrorResponse ? await razlogIzBloba(e) : null;
            patchState(store, { preuzima: false, greskaPreuzimanja: razlog ?? 'Fajl nije preuzet. Proveri internet i pokušaj ponovo.' });
            store._polaganje.odbijenFajl(razlog && e instanceof HttpErrorResponse
              ? new HttpErrorResponse({ status: e.status, error: { reason: razlog } }) : e);
          },
        }));
      },

      async otpremi(testId: number, vrsta: VrstaPredatog, f: File, maxVelicina: number): Promise<void> {
        if (store.salje()) return;
        const greska = greskaIzbora(f, vrsta, maxVelicina);
        patchState(store, { upozorenje: null, neposlato: null, greska: greska ? { vrsta, tekst: greska } : null });
        if (greska) return;
        patchState(store, { salje: vrsta, napredak: 0 });
        try {
          const sadrzaj = new Blob([await f.arrayBuffer()], { type: f.type });
          posalji(testId, { vrsta, naziv: f.name, sadrzaj, izmenjen: f.lastModified });
        } catch {
          patchState(store, { salje: null, greska: { vrsta, tekst: PORUKA_MENJAO_SE } });
        }
      },

      ponovi(testId: number): void {
        const s = store.neposlato();
        if (s && !store.salje()) posalji(testId, s);
      },
    };
  }),
  withHooks({ onDestroy: store => store._pretplate.unsubscribe() }),
);
