import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { Subscription } from 'rxjs';

import { LOCAL_ERRORS } from '../../../core/api/api-error';
import { medijUrl } from './portal.pravila';
import { odlaganjePonovo } from './testovi-studenta.pravila';

interface Ucitavanje {
  pokusaj: number;
  zahtev?: Subscription;
  tajmer?: ReturnType<typeof setTimeout>;
}

/**
 * Slike zadataka online testa unapred, u memoriji strane (zastoj servera usred testa): čim je test u toku, SVG svakog zadatka
 * se preuzme jednom (`api/public/mediji/<id>`) i drži kao `blob:` adresa, pa „Sledeći“ pokazuje sliku i zadatka koji student
 * nije otvorio dok server ne odgovara. Neuspelo preuzimanje se ponavlja (2, 4, 8, pa 15 s) dok ne uspe; 401, 403 i 404 se ne
 * ponavljaju (slika ostaje na mrežnoj adresi). Keš pregledača (`max-age` godinu dana) se ne uzima zdravo za gotovo: može biti
 * izbačen ili isključen. Pruža ga strana testa; `blob:` adrese se oslobađaju kad se strana zatvori.
 */
@Injectable()
export class SlikeTesta {
  private readonly http = inject(HttpClient);
  private readonly kontekst = new HttpContext().set(LOCAL_ERRORS, true);
  private readonly ucitavanja = new Map<string, Ucitavanje>();
  private readonly adrese = signal<Readonly<Record<string, string>>>({});
  private ugaseno = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.ugasi());
  }

  /** `blob:` adresa preuzete slike, ili `null` dok nije preuzeta. */
  adresa(svgId: string): string | null {
    return this.adrese()[svgId] ?? null;
  }

  /** Preuzmi sve još nepreuzete (ponovljen poziv sa istim id-jevima ne pravi nove zahteve). */
  ucitaj(svgIds: readonly (string | null | undefined)[]): void {
    for (const id of svgIds) {
      if (!id || this.ucitavanja.has(id) || this.ugaseno) continue;
      const u: Ucitavanje = { pokusaj: 0 };
      this.ucitavanja.set(id, u);
      this.preuzmi(id, u);
    }
  }

  private preuzmi(id: string, u: Ucitavanje): void {
    u.tajmer = undefined;
    u.zahtev = this.http.get(medijUrl(id), { responseType: 'blob', context: this.kontekst }).subscribe({
      next: b => {
        u.zahtev = undefined;
        if (this.ugaseno || typeof URL.createObjectURL !== 'function') return;
        // bez tipa pregledač ne bi prikazao SVG u <img>
        const blob = b.type ? b : new Blob([b], { type: 'image/svg+xml' });
        this.adrese.update(a => ({ ...a, [id]: URL.createObjectURL(blob) }));
      },
      error: (e: unknown) => {
        u.zahtev = undefined;
        const s = e instanceof HttpErrorResponse ? e.status : 0;
        if (this.ugaseno || s === 401 || s === 403 || s === 404) return;
        u.pokusaj += 1;
        u.tajmer = setTimeout(() => this.preuzmi(id, u), odlaganjePonovo(u.pokusaj));
      },
    });
  }

  private ugasi(): void {
    this.ugaseno = true;
    for (const u of this.ucitavanja.values()) {
      u.zahtev?.unsubscribe();
      if (u.tajmer !== undefined) clearTimeout(u.tajmer);
    }
    this.ucitavanja.clear();
    if (typeof URL.revokeObjectURL === 'function') {
      for (const a of Object.values(this.adrese())) URL.revokeObjectURL(a);
    }
  }
}
