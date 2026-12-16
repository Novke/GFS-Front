import { HttpErrorResponse } from '@angular/common/http';
import { computed, DOCUMENT, inject, signal } from '@angular/core';
import { patchState, signalStore, withComputed, withHooks, withMethods, withProps, withState } from '@ngrx/signals';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { RxStomp, RxStompState } from '@stomp/rx-stomp';
import {
  EMPTY, Observable, Subject, Subscription, TimeoutError, catchError, concatMap, defer, exhaustMap, filter, finalize, map, of,
  pipe, startWith, switchMap, tap, timeout, timer,
} from 'rxjs';
import { CekiranjeApi, linkCekiranja } from '../../../core/api/cekiranje.api';
import { ekranPredavanja } from '../../../core/ekran/kanal-ekrana';
import { formatDatum } from '../../../shared/util/datum.pipe';
import type { CekiranjeQr } from '../ui/prijava-ekran.component';
import { IzvodjenjaApi } from './izvodjenja.api';
import { dozvoljeneKomande } from './izvodjenje-pravila';
import { NotificationStore } from '../../../core/state/notification.store';
import { razlogGreske } from './razlog-greske';
import { ServerskiSat } from './sat';
import { STOMP_FABRIKA } from './stomp';
import { NastavnickoStanje, TipKomande, Utisanje } from './uzivo.models';
import { UzivoPutanje } from '../uzivo-putanje';

export type Veza = 'povezivanje' | 'povezan' | 'prekinut';

export interface IzvodjenjeState {
  stanje: NastavnickoStanje | null;
  veza: Veza;
  greska: string | null;
  /** Bar jedna komanda čeka odgovor servera. */
  salje: boolean;
}

/** Komanda bez odgovora ovoliko dugo se odustaje, da red ne stane (stanje ionako stiže kroz STOMP). */
export const KOMANDA_TIMEOUT_MS = 15_000;
/** Grupa poruka komandi u `NotificationStore`: nova poruka sklanja prethodnu. */
export const GRUPA_PORUKA = 'uzivo-komanda';
const PORUKA_TIMEOUT = 'Server ne odgovara. Pokušaj ponovo.';
/**
 * Stranica skrivena bar ovoliko (telefon ili laptop je spavao): posle povratka se socket prekida i otvara iznova, jer
 * polumrtva veza posle spavanja inače čeka heartbeat (do ~20 s) pre nego što rx-stomp primeti da je pala.
 */
export const PONOVO_POVEZI_POSLE_MS = 5_000;

/** Dok je QR za čekiranje na ekranu, token se čita na 3 s (menja se na 10 s, važi 20-30 s). */
export const QR_CEKIRANJE_MS = 3_000;

/** Poslednji odgovor `GET predavanja/{id}/cekiranje` dok je QR na ekranu (bez imena: na tablu ide samo broj). */
interface CekiranjeNaTabli { token: string | null; broj: number; datumNijeDanas: boolean; }

interface Posao { zahtev: () => Observable<NastavnickoStanje>; greska: string; }

const POCETNO: IzvodjenjeState = { stanje: null, veza: 'povezivanje', greska: null, salje: false };

const link = (putanja: string) => new URL(putanja, document.baseURI).href;

/**
 * Stanje jednog izvođenja za nastavnika (publika i konzola; jedna instanca po stranici, `providers: [IzvodjenjeStore]`).
 *
 * - `init(id)`: `GET stanje`, pa STOMP (`api/ws`) sa pretplatama na `/topic/izvodjenja/{id}/nastavnik` (snimak posle
 *   svake promene) i `/app/izvodjenja/{id}/nastavnik-pocetno` (snimak odmah, i posle svakog ponovnog povezivanja).
 *   Na 404/410 (pogrešan id, izvođenje ne postoji) STOMP se ne otvara, inače bi se večno ponovo povezivao; na druge
 *   greške (mreža, 5xx) se otvara, pa stanje stiže kroz početni snimak. HTTP zahtev je deo veze: novi `init` i
 *   `destroy` ga otkazuju.
 * - `prihvati`: server je jedini izvor istine; snimak sa manjom verzijom od trenutne se odbacuje, a jednaka verzija se
 *   prihvata (posle odgovora studenata server šalje svežije rezultate bez promene verzije). Usklađuje `ServerskiSat`.
 *   Zato dva `GET stanje` pri buđenju (`visibilitychange` i `online`) mogu nakratko da pokažu malo starije brojeve
 *   odgovora iste verzije, do sledećeg snimka kroz STOMP; to je prihvaćeno.
 * - `komanda`, `preimenuj`, `izbaci`, `sakrij`: jedan red (`concatMap`), pa brzo `→ → →` stiže na server redom i nijedna
 *   komanda se ne gubi dok prethodna čeka. Odgovor (novo stanje) ide kroz `prihvati`; greška (409, 400, ...) postavlja
 *   `greska` iz `reason` i prikazuje se 3 s; 410 (izvođenje završeno) još i ponovo učita stanje.
 * - `osvezi`: `GET stanje` kroz `prihvati` (greška tiho; stanje ionako stiže i kroz STOMP). `ponovoPovezi`: odbacuje
 *   socket (`forceDisconnect`, uz `discardWebsocketOnCommFailure` iz `napraviStomp` odmah, i kad je socket tiho mrtav),
 *   rx-stomp se sam ponovo poveže i dobije početni snimak; `veza` pri tome prolazi `povezan -> prekinut -> povezan`, pa
 *   publika prvi snimak posle toga ne animira. Posle `destroy` ni `osvezi` ni `posleVracanja` ne rade ništa.
 * - `posleVracanja(skrivenoMs)` (uz `pratiPovratak`): stranica je ponovo vidljiva ili je mreža ponovo tu; uvek `osvezi`, a
 *   posle `PONOVO_POVEZI_POSLE_MS` i više (ili `Infinity` za `online`) još i `ponovoPovezi`.
 * - `qrLink`: šta je u QR-u na tabli. Izvođenje sa predavanja ima jedan QR, čekiranje (spec ekrana predavanja): dok je QR
 *   na ekranu (prijava ili taster Q) to je link čekiranja (`student/cas/<token>`, token sa `GET predavanja/{id}/cekiranje`
 *   na 3 s dok je tab vidljiv), i za predavanje od drugog dana (tabla tada piše upozorenje, `cekiranjeQr.datum`); student
 *   se čekira i odmah ulazi u izvođenje. Dok tokena još nema `''` (tabla crta mesto za QR); neuspeo upit ostavlja
 *   poslednji token, a odgovor bez tokena (predavanje završeno) daje `cekiranjeQr.zatvoreno`. Ulaz kodom (`joinLink`) ostaje samo izvođenju bez predavanja: gost tu ne ulazi, a student mora da
 *   bude čekiran.
 * - `cekiranjeQr`: `null` bez predavanja; inače broj čekiranih (iz istog upita; dok ga nema, iz snimka) i datum predavanja
 *   kad nije današnje.
 * - `publikaLink`: izvođenje sa predavanja ide na Ekran tog predavanja (`predavanja/<id>/ekran`, jedan prozor za ceo čas),
 *   ostala na svoju publiku.
 */
export const IzvodjenjeStore = signalStore(
  withState<IzvodjenjeState>(POCETNO),
  withProps(() => ({
    _sat: new ServerskiSat(),
    /** Prvo viđeno preostalo vreme po rundi (pun krug tajmera kad pitanje nema ograničenje). */
    _prvoPreostalo: new Map<number, number>(),
    /** Čekiranje dok je QR predavanja na ekranu (`null` = QR nije na ekranu ili prvi upit još nije stigao). */
    _cekiranje: signal<CekiranjeNaTabli | null>(null),
  })),
  withComputed(({ stanje, _sat, _prvoPreostalo }) => ({
    sat: computed(() => _sat),
    dozvoljene: computed(() => dozvoljeneKomande(stanje())),
    joinLink: computed(() => {
      const kod = stanje()?.izvodjenje.kod;
      return kod ? link('uzivo/' + kod) : '';
    }),
    konzolaLink: computed(() => {
      const id = stanje()?.izvodjenje.id;
      return id ? link(`izvodjenja/${id}/konzola`) : '';
    }),
    publikaLink: computed(() => {
      const iz = stanje()?.izvodjenje;
      if (!iz) return '';
      return link(iz.predavanje ? ekranPredavanja(iz.predavanje.id) : `izvodjenja/${iz.id}/publika`);
    }),
    daljinskiLink: computed(() => {
      const id = stanje()?.izvodjenje.id;
      return id ? link(UzivoPutanje.izvodjenjeDaljinski(id)) : '';
    }),
    /** Predavanje čiji QR za čekiranje treba da bude na ekranu sada; `null` = QR (ako ga ima) je ulazak u izvođenje. */
    _qrPredavanje: computed(() => {
      const s = stanje();
      const p = s?.izvodjenje.predavanje;
      return s && p && s.izvodjenje.status === 'AKTIVNO' && (s.prikaz === 'PRIJAVA' || s.qrPrikazan) ? p.id : null;
    }),
    /** Pun krug tajmera: vreme pitanja, a bez ograničenja prvo preostalo vreme viđeno u toj rundi. */
    ukupnoMs: computed(() => {
      const s = stanje();
      const r = s?.runda;
      if (!s || !r) return null;
      const sekunde = s.trenutniSlajd?.pitanje?.vremeSekunde;
      if (sekunde) return sekunde * 1000;
      const preostalo = r.preostaloMs ?? (r.rokMs !== null ? _sat.preostalo(r.rokMs) : null);
      if (preostalo === null) return null;
      if (!_prvoPreostalo.has(r.id)) _prvoPreostalo.set(r.id, preostalo);
      return _prvoPreostalo.get(r.id)!;
    }),
  })),
  withComputed(({ stanje, joinLink, _cekiranje }) => ({
    qrLink: computed(() => {
      if (!stanje()?.izvodjenje.predavanje) return joinLink();
      const token = _cekiranje()?.token;
      return token ? linkCekiranja(token) : '';
    }),
    cekiranjeQr: computed<CekiranjeQr | null>(() => {
      const s = stanje();
      const p = s?.izvodjenje.predavanje;
      if (!s || !p) return null;
      const c = _cekiranje();
      const qr: CekiranjeQr = { broj: c?.broj ?? s.brojCekiranih ?? 0, datum: c?.datumNijeDanas ? formatDatum(p.datum, 'kratko') : null };
      return c && c.token === null ? { ...qr, zatvoreno: true } : qr;
    }),
  })),
  withMethods(store => {
    const cekiranje = inject(CekiranjeApi);
    const dokument = inject(DOCUMENT);
    return {
      /**
       * Prati `_qrPredavanje`: dok nije `null`, čita čekiranje na 3 s (tab vidljiv). Predavanje od drugog dana ostaje QR
       * čekiranja, a tabla piše upozorenje sa datumom (kao projektor predavanja). Greška ostavlja poslednji odgovor;
       * `null` (QR ode sa ekrana ili drugo predavanje) ga briše, pa star token nikad ne stoji na tabli.
       */
      _pratiCekiranje: rxMethod<number | null>(
        pipe(
          switchMap(id =>
            id === null
              ? of(null)
              : timer(0, QR_CEKIRANJE_MS).pipe(
                  filter(() => !dokument.hidden),
                  exhaustMap(() =>
                    cekiranje.info(id).pipe(
                      map((i): CekiranjeNaTabli => ({ token: i.token ?? null, broj: i.cekirani.length, datumNijeDanas: i.datumNijeDanas })),
                      catchError(() => EMPTY),
                    ),
                  ),
                  startWith(null),
                ),
          ),
          tap(c => store._cekiranje.set(c)),
        ),
      ),
    };
  }),
  withMethods(store => {
    const api = inject(IzvodjenjaApi);
    const obavestenja = inject(NotificationStore);
    const fabrika = inject(STOMP_FABRIKA);

    let izvodjenjeId: number | null = null;
    let stomp: RxStomp | null = null;
    let veza = new Subscription();
    let naCekanju = 0;
    const red = new Subject<Posao>();

    const redPretplata = red.pipe(
      concatMap(p => defer(p.zahtev).pipe(
        timeout(KOMANDA_TIMEOUT_MS),
        tap(s => {
          patchState(store, { greska: null });
          prihvati(s);
        }),
        catchError(e => {
          prijaviGresku(e, p.greska);
          return EMPTY;
        }),
        finalize(() => {
          naCekanju = Math.max(0, naCekanju - 1);
          patchState(store, { salje: naCekanju > 0 });
        }),
      )),
    ).subscribe();

    function prihvati(s: NastavnickoStanje): void {
      if (izvodjenjeId !== null && s.izvodjenje?.id !== izvodjenjeId) return;
      const t = store.stanje();
      if (t && s.verzija < t.verzija) return;
      store._sat.azuriraj(s.serverVremeMs);
      // Prvi snimak (npr. STOMP posle neuspelog GET-a) briše zastarelu grešku učitavanja.
      patchState(store, t ? { stanje: s } : { stanje: s, greska: null });
    }

    function prihvatiPoruku(telo: string): void {
      try {
        prihvati(JSON.parse(telo) as NastavnickoStanje);
      } catch {
        // neispravna poruka se preskače; sledeći snimak je ionako ceo
      }
    }

    function prijaviGresku(e: unknown, podrazumevano: string): void {
      const poruka = e instanceof TimeoutError ? PORUKA_TIMEOUT : razlogGreske(e, podrazumevano);
      patchState(store, { greska: poruka });
      // Kratka poruka (ne greška koja čeka zatvaranje): nastavnik pritiska komande u brzom nizu, nova zamenjuje staru.
      obavestenja.info(poruka, { grupa: GRUPA_PORUKA });
      if (e instanceof HttpErrorResponse && e.status === 410) osvezi();
    }

    function osvezi(): void {
      if (izvodjenjeId === null) return;
      veza.add(api.stanje(izvodjenjeId).subscribe({ next: prihvati, error: () => undefined }));
    }

    function ponovoPovezi(): void {
      try {
        stomp?.stompClient.forceDisconnect();
      } catch {
        // socket je već zatvoren ili se zatvara; rx-stomp se ionako ponovo povezuje
      }
    }

    function povezi(id: number): void {
      const s = fabrika('api/ws');
      stomp = s;
      let biloPovezano = false;
      veza.add(s.connectionState$.subscribe(st => {
        if (st === RxStompState.OPEN) biloPovezano = true;
        patchState(store, { veza: st === RxStompState.OPEN ? 'povezan' : biloPovezano ? 'prekinut' : 'povezivanje' });
      }));
      veza.add(s.watch(`/topic/izvodjenja/${id}/nastavnik`).subscribe(m => prihvatiPoruku(m.body)));
      veza.add(s.watch(`/app/izvodjenja/${id}/nastavnik-pocetno`).subscribe(m => prihvatiPoruku(m.body)));
    }

    function posalji(zahtev: () => Observable<NastavnickoStanje>, greska: string): void {
      if (izvodjenjeId === null) return;
      naCekanju++;
      patchState(store, { salje: true });
      red.next({ zahtev, greska });
    }

    function zatvoriVezu(): void {
      veza.unsubscribe();
      veza = new Subscription();
      void stomp?.deactivate();
      stomp = null;
    }

    return {
      init(id: number): void {
        zatvoriVezu();
        izvodjenjeId = id;
        patchState(store, { ...POCETNO });
        veza.add(api.stanje(id).subscribe({
          next: s => {
            prihvati(s);
            povezi(id);
          },
          error: e => {
            patchState(store, { greska: razlogGreske(e, 'Izvođenje nije učitano.') });
            const nePostoji = e instanceof HttpErrorResponse && (e.status === 404 || e.status === 410);
            if (!nePostoji) povezi(id);
          },
        }));
      },

      prihvati,
      osvezi,
      ponovoPovezi,

      posleVracanja(skrivenoMs: number): void {
        osvezi();
        if (skrivenoMs >= PONOVO_POVEZI_POSLE_MS) ponovoPovezi();
      },

      komanda(tip: TipKomande, vrednost?: number | null): void {
        posalji(() => api.komanda(izvodjenjeId!, { tip, vrednost: vrednost ?? null }), 'Komanda nije izvršena.');
      },

      preimenuj(ucesnikId: number, ime: string): void {
        posalji(() => api.preimenuj(izvodjenjeId!, ucesnikId, ime), 'Preimenovanje nije uspelo.');
      },

      izbaci(ucesnikId: number, predavanje = false): void {
        posalji(() => api.izbaci(izvodjenjeId!, ucesnikId, predavanje), 'Izbacivanje nije uspelo.');
      },

      utisaj(ucesnikId: number, utisan: Utisanje | null): void {
        posalji(() => api.utisaj(izvodjenjeId!, ucesnikId, utisan), 'Utišavanje nije uspelo.');
      },

      sakrijUcesnika(rundaId: number, ucesnikId: number, sakriven: boolean): void {
        posalji(() => api.sakrijUcesnika(izvodjenjeId!, rundaId, ucesnikId, sakriven), 'Izmena nije uspela.');
      },

      sakrij(rundaId: number, kljuc: string, sakriven: boolean): void {
        posalji(() => api.sakrij(izvodjenjeId!, rundaId, kljuc, sakriven), 'Izmena nije uspela.');
      },

      /** Zatvara STOMP vezu (završeno izvođenje); poslednje stanje ostaje za završni ekran, komande i dalje rade. */
      zatvori(): void {
        zatvoriVezu();
      },

      /** Zatvara STOMP vezu i red komandi (zove se i iz `onDestroy`). */
      destroy(): void {
        zatvoriVezu();
        izvodjenjeId = null;
        redPretplata.unsubscribe();
      },
    };
  }),
  withHooks({
    onInit(store) {
      store._pratiCekiranje(store._qrPredavanje);
    },
    onDestroy(store) {
      store.destroy();
    },
  }),
);
