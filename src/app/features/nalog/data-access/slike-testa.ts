import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { Subscription } from 'rxjs';

import { LOCAL_ERRORS } from '../../../core/api/api-error';
import { medijUrl } from './portal.pravila';
import { odlaganjePonovo } from './testovi-studenta.pravila';

/**
 * Raspored preuzimanja (ceo razred je iza JEDNE NAT adrese; prod nginx broji `/api/public/mediji/` po adresi i u `gfs_uzivo`,
 * 10 r/s uz nalet 120, i u `gfs_api`, 30 r/s uz nalet 60; svi prelaze u U_TOKU u istih 5 s čekaonice):
 * - slika zadatka koji student gleda ide odmah, jednim zahtevom: 60 klijenata = 60 zahteva u prvih ~5 s (~12 r/s, u naletu
 *   obe zone);
 * - ostale jedna po jedna: prva posle slučajnih 2-12 s, svaka sledeća tek kad prethodna završi plus slučajnih 8-12 s, dakle
 *   ~0,1 r/s po klijentu, 60 klijenata ~6 r/s (prvih 60 iz reda se razliva preko 10 s, isto ~6 r/s);
 * - test sa 13 zadataka: 12 iz reda za najviše 12 + 11 x 12 = 144 s (prosek 7 + 11 x 10 = 117 s), uz trajanje zahteva
 *   ~2,5 min; zadatak na koji student pređe ranije preskače red.
 * Neuspeh (429, mreža, 5xx) produžava razmak reda za odlaganje 2, 4, 8, 15 s, a sliku koju student gleda ponavlja posle istog
 * odlaganja; oba sa rasipanjem 0,5-1,5x, da 60 klijenata ne pokušava u isti mah.
 */
export const PRVA_IZ_REDA_MS: readonly [number, number] = [2_000, 12_000];
export const RAZMAK_REDA_MS: readonly [number, number] = [8_000, 12_000];

const izmedju = ([od, do_]: readonly [number, number]) => od + Math.random() * (do_ - od);
const saRasipanjem = (ms: number) => Math.round(ms * (0.5 + Math.random()));

interface Slika {
  blob?: string;
  /** 401, 403, 404: ne ponavlja se, slika ostaje na mrežnoj adresi. */
  konacno?: boolean;
  uLetu: boolean;
  /** Student ju je gledao: neuspeh se ponavlja odmah posle odlaganja, ne čeka red. */
  hitno: boolean;
  pokusaj: number;
  tajmer?: ReturnType<typeof setTimeout>;
  zahtev?: Subscription;
}

/**
 * Slike zadataka online testa u memoriji strane (`blob:`), da zastoj servera usred testa ne ostavi zadatak bez slike, a da
 * početak testa ne zaguši zajedničku adresu učionice (raspored gore). {@link trazi} je slika koju student gleda (odmah, preskače
 * red), {@link ucitaj} su sve ostale (red, jedna po jedna). Jedna slika nikad nema dva zahteva u isto vreme; vidljiva slika
 * dolazi samo odavde (nema posebnog `<img>` zahteva za istu sliku). Pruža je strana testa; `blob:` adrese se oslobađaju kad se
 * strana zatvori.
 */
@Injectable()
export class SlikeTesta {
  private readonly http = inject(HttpClient);
  private readonly kontekst = new HttpContext().set(LOCAL_ERRORS, true);
  private readonly slike = new Map<string, Slika>();
  private readonly red: string[] = [];
  private readonly adrese = signal<Readonly<Record<string, string>>>({});
  private tajmerReda?: ReturnType<typeof setTimeout>;
  private redULetu = false;
  private redPokrenut = false;
  private neuspehaReda = 0;
  private ugaseno = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.ugasi());
  }

  /** `blob:` adresa preuzete slike (mrežna posle 401/403/404), ili `null` dok nije preuzeta. */
  adresa(svgId: string): string | null {
    return this.adrese()[svgId] ?? null;
  }

  /** Sve slike testa u red (ponovljen poziv dodaje samo nove); preuzimanje počinje posle slučajnog odlaganja. */
  ucitaj(svgIds: readonly (string | null | undefined)[]): void {
    if (this.ugaseno) return;
    for (const id of svgIds) {
      if (!id || this.red.includes(id)) continue;
      if (!this.slike.has(id)) this.slike.set(id, { uLetu: false, hitno: false, pokusaj: 0 });
      this.red.push(id);
    }
    if (this.tajmerReda === undefined && !this.redULetu && this.red.some(x => this.ceka(x))) {
      this.zakaziRed(izmedju(this.redPokrenut ? RAZMAK_REDA_MS : PRVA_IZ_REDA_MS));
      this.redPokrenut = true;
    }
  }

  /** Slika koju student gleda: odmah, ako već nije preuzeta, u letu ili ne čeka ponovni pokušaj. */
  trazi(svgId: string | null | undefined): void {
    if (!svgId || this.ugaseno) return;
    let s = this.slike.get(svgId);
    if (!s) {
      s = { uLetu: false, hitno: false, pokusaj: 0 };
      this.slike.set(svgId, s);
    }
    if (s.blob || s.konacno) return;
    s.hitno = true;
    if (!s.uLetu && s.tajmer === undefined) this.preuzmi(svgId, s, false);
  }

  /**
   * Veza se vratila (kraj zastoja): slika koju student gleda odmah, ne posle odlaganja od ranijeg neuspeha. Zahtevi koji su
   * visili kroz zastoj se prekidaju, a zakazani ponovni pokušaji brišu: ostale slike preuzima red istim razmakom kao i pre,
   * ili {@link trazi} čim student pređe na taj zadatak.
   */
  vezaVracena(svgId: string | null | undefined): void {
    for (const s of this.slike.values()) {
      s.zahtev?.unsubscribe();
      s.zahtev = undefined;
      clearTimeout(s.tajmer);
      s.tajmer = undefined;
      s.uLetu = false;
      s.hitno = false;
      s.pokusaj = 0;
    }
    if (this.redULetu) {
      this.redULetu = false; // prekinut zahtev iz reda
      this.zakaziRed(izmedju(RAZMAK_REDA_MS));
    }
    this.trazi(svgId);
  }

  /** Još nije preuzeta (ni konačno odbijena). */
  private ceka(id: string): boolean {
    const s = this.slike.get(id)!;
    return !s.blob && !s.konacno;
  }

  private zakaziRed(ms: number): void {
    if (this.ugaseno) return;
    this.tajmerReda = setTimeout(() => {
      this.tajmerReda = undefined;
      const id = this.red.find(x => this.ceka(x) && !this.slike.get(x)!.uLetu && this.slike.get(x)!.tajmer === undefined);
      if (id !== undefined) {
        this.redULetu = true;
        this.preuzmi(id, this.slike.get(id)!, true);
      } else if (this.red.some(x => this.ceka(x))) {
        this.zakaziRed(izmedju(RAZMAK_REDA_MS)); // ostale su u letu ili čekaju ponovni pokušaj kao trenutne
      }
    }, ms);
  }

  private posleReda(uspeh: boolean): void {
    this.redULetu = false;
    this.neuspehaReda = uspeh ? 0 : this.neuspehaReda + 1;
    this.zakaziRed(izmedju(RAZMAK_REDA_MS) + (uspeh ? 0 : saRasipanjem(odlaganjePonovo(this.neuspehaReda))));
  }

  private preuzmi(id: string, s: Slika, izReda: boolean): void {
    s.uLetu = true;
    s.zahtev = this.http.get(medijUrl(id), { responseType: 'blob', context: this.kontekst }).subscribe({
      next: b => {
        s.uLetu = false;
        s.zahtev = undefined;
        s.pokusaj = 0;
        if (this.ugaseno || typeof URL.createObjectURL !== 'function') return;
        // bez tipa pregledač ne bi prikazao SVG u <img>
        s.blob = URL.createObjectURL(b.type ? b : new Blob([b], { type: 'image/svg+xml' }));
        this.adrese.update(a => ({ ...a, [id]: s.blob! }));
        if (izReda) this.posleReda(true);
      },
      error: (e: unknown) => {
        s.uLetu = false;
        s.zahtev = undefined;
        if (this.ugaseno) return;
        const st = e instanceof HttpErrorResponse ? e.status : 0;
        if (st === 401 || st === 403 || st === 404) {
          s.konacno = true;
          this.adrese.update(a => ({ ...a, [id]: medijUrl(id) }));
        } else {
          s.pokusaj += 1;
          if (s.hitno) {
            s.tajmer = setTimeout(() => {
              s.tajmer = undefined;
              if (!s.blob && !s.uLetu) this.preuzmi(id, s, false);
            }, saRasipanjem(odlaganjePonovo(s.pokusaj)));
          }
          if (izReda) {
            // na kraj reda, da jedna slika koja ne prolazi ne zadržava ostale
            this.red.splice(this.red.indexOf(id), 1);
            this.red.push(id);
          }
        }
        if (izReda) this.posleReda(!!s.konacno);
      },
    });
  }

  private ugasi(): void {
    this.ugaseno = true;
    if (this.tajmerReda !== undefined) clearTimeout(this.tajmerReda);
    for (const s of this.slike.values()) {
      s.zahtev?.unsubscribe();
      if (s.tajmer !== undefined) clearTimeout(s.tajmer);
      if (s.blob && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(s.blob);
    }
    this.slike.clear();
  }
}
