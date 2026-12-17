import {
  ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, ElementRef, computed, effect, inject, input, signal, untracked, viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { FajlKratko, jeHtml, nazivBezHtml, urlPrikazaNaloga } from '../../../shared/util/fajlovi';
import { naPrijavu } from '../data-access/na-prijavu';
import { porukaGreske } from '../data-access/nalog.pravila';
import { PortalApi } from '../data-access/portal.api';
import { adresaPredmeta, jeSegmentPredmeta } from '../data-access/adresa-predmeta';
import { idIzRute, trebaPrijava } from '../data-access/portal.pravila';
import { PredmetiStudenta } from '../data-access/predmeti-studenta';
import { PracenjePosete } from '../data-access/ucenje/pracenje-posete';
import { UcenjeApi } from '../data-access/ucenje/ucenje.api';

/** `ucitava` spisak, `nema` (tuđe, nepostojeće, ne-HTML), `greska` (mreža, server), `prikaz`, `napustio` (okvir je otišao sa materijala). */
type Stanje = 'ucitava' | 'nema' | 'greska' | 'prikaz' | 'napustio';

/** Sandbox okvira: samo skripte (koraci na klik). Nikad `allow-same-origin`, `allow-forms`, `allow-popups` ni `allow-top-navigation`. */
export const SANDBOX_MATERIJALA = 'allow-scripts';

/**
 * HTML materijal uz prezentaciju (`/student/<predmet>/materijal/:fajlId`, spec HTML materijala 2026-12-05, odluka 6):
 * tanka traka (← Nazad na predmet, naziv bez `.html`) i ispod nje materijal preko celog ostatka ekrana. Van ljuske tabova
 * (ceo ekran, bez donjih tabova) i lenja.
 *
 * `<predmet>` (šifra ili broj) razrešava spisak predmeta (`PredmetiStudenta`; predmet koji student nema je "Materijal nije
 * pronađen."), a adresa se zamenjuje kanonskom (broj predmeta sa šifrom postaje šifra).
 * Naziv i pravo daje postojeći spisak fajlova predmeta (`GET api/public/nalog/predmeti/<id>/fajlovi`): fajl kog tu nema
 * ili nije HTML je "Materijal nije pronađen." bez okvira. Materijal je `<iframe sandbox="allow-scripts"
 * referrerpolicy="no-referrer">` sa `src` = `api/public/nalog/fajlovi/<id>/prikaz`; server ga šalje sa
 * `Content-Security-Policy: sandbox allow-scripts; default-src 'none'; ...`, pa je i sam (otvoren u kartici) neprozirnog
 * porekla. Okvir se pravi kroz DOM sa `sandbox` i `src` postavljenim **pre** umetanja (bez `bypassSecurityTrust*` i bez
 * početnog `about:blank`). Ako se okvir učita drugi put (materijal je otišao na drugu adresu ili se sam osvežio), okvir se
 * uklanja i stranica nudi "Otvori ponovo": student ne ostaje na tuđoj strani koja izgleda kao GFS. 401 vodi na prijavu sa
 * povratkom ovde.
 *
 * Podaci o učenju (spec 4.2): server beleži otvaranje na `GET .../prikaz` okvira, pa merač posete `HTML` nastaje tek na prvom
 * učitavanju okvira i živi koliko i taj okvir (materijal koji je otišao, drugi fajl i kraj stranice ga završavaju; "Otvori
 * ponovo" je nova poseta tek kad se nov okvir učita). `okvir()` merača je uvek trenutni okvir ili `null`.
 */
@Component({
  selector: 'app-materijal-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="traka">
      <a class="nazad" [routerLink]="nazad()" data-nazad>← Nazad na predmet</a>
      <h1 class="naslov" data-naslov>{{ naslov() }}</h1>
    </header>
    @switch (stanje()) {
      @case ('nema') {
        <p class="poruka" role="alert" data-nema>Materijal nije pronađen.</p>
      }
      @case ('greska') {
        <div class="poruka" role="alert" data-greska>
          <p>{{ greska() }}</p>
          <button type="button" class="dugme" (click)="ucitaj()">Pokušaj ponovo</button>
        </div>
      }
      @case ('napustio') {
        <div class="poruka" role="alert" data-napustio>
          <p>Materijal je pokušao da otvori drugu stranu, pa je zatvoren.</p>
          <button type="button" class="dugme" (click)="prikazi()">Otvori ponovo</button>
        </div>
      }
    }
    @if (stanje() === 'ucitava' || (stanje() === 'prikaz' && !ucitan())) {
      <p class="ucitava" role="status" data-ucitava>Učitavam…</p>
    }
    <div class="okvir" #okvir></div>
  `,
  styles: `
    :host { position: fixed; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--surface); color: var(--ink); }
    .traka { display: flex; flex: none; align-items: center; gap: 12px; min-height: 48px; padding: 0 12px;
      border-bottom: 1px solid var(--line); background: var(--surface); }
    .nazad { display: inline-flex; flex: none; align-items: center; min-height: 44px; color: var(--primary); font-weight: 600; }
    .nazad:focus-visible, .dugme:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    .naslov { min-width: 0; margin: 0; overflow: hidden; font-size: 16px; text-overflow: ellipsis; white-space: nowrap; }
    .poruka { margin: 16px; color: var(--ink); }
    .poruka p { margin: 0 0 12px; }
    .dugme { min-height: 44px; padding: 0 16px; border: 1px solid var(--primary); border-radius: var(--radius-sm);
      background: var(--primary); color: var(--primary-ink); font: inherit; font-weight: 600; cursor: pointer; }
    .ucitava { margin: 16px; color: var(--ink-2); }
    .okvir { display: flex; flex: 1; min-height: 0; }
    /* okvir pravi kod (DOM), pa nema atribut enkapsulacije */
    .okvir ::ng-deep iframe { display: block; flex: 1; width: 100%; min-height: 0; border: 0; }
  `,
})
export class MaterijalPage {
  /** `predmet` (šifra ili broj) i `:fajlId` iz rute, `?deo=` deo Materijala iz kog je otvoren (`withComponentInputBinding`). */
  readonly predmet = input<string | null | undefined>(null);
  readonly fajlId = input<string | null | undefined>(null);
  readonly deo = input<string | null | undefined>(null);

  private readonly api = inject(PortalApi);
  private readonly router = inject(Router);
  private readonly dokument = inject(DOCUMENT);
  private readonly ucenjeApi = inject(UcenjeApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly predmeti = inject(PredmetiStudenta);
  private readonly okvir = viewChild<ElementRef<HTMLElement>>('okvir');

  /** Razrešen predmet; `undefined` dok se razrešava, `null` kad ga student nema. */
  private readonly predmetStudenta = signal<{ id: number; sifra?: string | null } | null | undefined>(undefined);
  private readonly predmetId = computed(() => this.predmetStudenta()?.id ?? null);
  private readonly fajlBroj = computed(() => idIzRute(this.fajlId()));
  protected readonly fajl = signal<FajlKratko | null>(null);
  protected readonly stanje = signal<Stanje>('ucitava');
  protected readonly greska = signal('');
  /** Okvir je javio prvo učitavanje (materijal je tu). */
  protected readonly ucitan = signal(false);
  protected readonly naslov = computed(() => {
    const f = this.fajl();
    return f ? nazivBezHtml(f.naziv) : 'Materijal';
  });
  /** Povratak na predmet, u isti deo Materijala (Ispiti otvaraju sa `?deo=ispiti`: `/student/uupr/ispiti`). */
  protected readonly nazad = computed(() => {
    const p = this.predmetStudenta();
    const d = this.deo();
    return p ? adresaPredmeta(p, d === 'ispiti' || d === 'vezbanje' ? d : null) : '/student/predmeti';
  });

  private zahtev?: Subscription;
  private razresavanje?: Subscription;
  /** Okvir koji je sad na strani (merač ga čita kroz `okvir()`), `null` kad ga nema. */
  private okvirMaterijala: HTMLIFrameElement | null = null;
  /** Merač posete materijala trenutnog okvira; najviše jedan živ. */
  private merac: PracenjePosete | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.zahtev?.unsubscribe();
      this.razresavanje?.unsubscribe();
    });
    effect(() => {
      this.predmet();
      untracked(() => this.razresi());
    });
    effect(() => {
      const p = this.predmetId();
      this.fajlBroj();
      if (p !== null) {
        untracked(() => this.ucitajFajlove(p));
      }
    });
    effect(() => {
      const p = this.predmetStudenta();
      const f = this.fajlBroj();
      if (p && f !== null) {
        untracked(() => this.predmeti.kanonizuj(`${adresaPredmeta(p)}/materijal/${f}`));
      }
    });
    // okvir postoji samo u stanju `prikaz`; svaki prelaz (nov fajl, napustio, kraj stranice) uklanja stari
    effect(onCleanup => {
      const mesto = this.okvir()?.nativeElement;
      const f = this.fajl();
      if (!mesto || !f || this.stanje() !== 'prikaz') {
        return;
      }
      const iframe = untracked(() => this.napraviOkvir(f));
      mesto.append(iframe);
      this.okvirMaterijala = iframe;
      onCleanup(() => {
        iframe.remove();
        this.okvirMaterijala = null;
        this.merac?.zavrsi();
        this.merac = null;
      });
    });
  }

  /** "Pokušaj ponovo": predmet iz adrese, ako još nije razrešen, inače spisak fajlova. */
  protected ucitaj(): void {
    const p = this.predmetStudenta();
    if (p) {
      this.ucitajFajlove(p.id);
    } else {
      this.razresi();
    }
  }

  /**
   * Predmet iz adrese. Isti predmet (npr. posle kanonske adrese, ista komponenta) ne dira prikaz; drugi pokreće učitavanje
   * fajlova (efekat nad `predmetId`).
   */
  private razresi(): void {
    this.razresavanje?.unsubscribe();
    const segment = this.predmet();
    if (!jeSegmentPredmeta(segment)) {
      this.predmetStudenta.set(null);
      this.fajl.set(null);
      this.stanje.set('nema');
      return;
    }
    if (this.predmetStudenta() === undefined) {
      this.stanje.set('ucitava');
    }
    this.razresavanje = this.predmeti.razresi(segment!).subscribe({
      next: p => {
        if (p === null) {
          this.zahtev?.unsubscribe();
          this.predmetStudenta.set(null);
          this.fajl.set(null);
          this.stanje.set('nema');
        } else if (p.id !== this.predmetStudenta()?.id) {
          this.predmetStudenta.set(p);
        }
      },
      error: (e: unknown) => this.neuspeh(e),
    });
  }

  private ucitajFajlove(predmet: number): void {
    this.zahtev?.unsubscribe();
    this.fajl.set(null);
    const id = this.fajlBroj();
    if (id === null) {
      this.stanje.set('nema');
      return;
    }
    this.stanje.set('ucitava');
    this.zahtev = this.api.fajlovi(predmet).subscribe({
      next: lista => {
        const f = (lista ?? []).flatMap(p => p.fajlovi ?? []).find(x => x.id === id && jeHtml(x)) ?? null;
        this.fajl.set(f);
        this.prikazi();
      },
      error: (e: unknown) => this.neuspeh(e),
    });
  }

  private neuspeh(e: unknown): void {
    if (trebaPrijava(e)) {
      void naPrijavu(this.router, e);
      return;
    }
    this.greska.set(porukaGreske(e));
    this.stanje.set('greska');
  }

  /** Prikaz (i "Otvori ponovo"): nov okvir pravi efekat iznad. */
  protected prikazi(): void {
    this.ucitan.set(false);
    this.stanje.set(this.fajl() ? 'prikaz' : 'nema');
  }

  /** `sandbox`, `referrerpolicy` i `src` pre umetanja; drugo učitavanje = materijal je otišao, okvir se uklanja. */
  private napraviOkvir(f: FajlKratko): HTMLIFrameElement {
    const iframe = this.dokument.createElement('iframe');
    iframe.setAttribute('sandbox', SANDBOX_MATERIJALA);
    iframe.setAttribute('referrerpolicy', 'no-referrer');
    iframe.setAttribute('title', nazivBezHtml(f.naziv));
    iframe.setAttribute('data-materijal', String(f.id));
    let ucitavanja = 0;
    iframe.addEventListener('load', () => {
      ucitavanja += 1;
      if (ucitavanja === 1) {
        this.ucitan.set(true);
        this.zapocniMerenje(f, iframe);
      } else {
        this.stanje.set('napustio');
      }
    });
    iframe.setAttribute('src', urlPrikazaNaloga(f.id));
    return iframe;
  }

  /**
   * Prvo učitavanje okvira koji je još na strani: server je zabeležio otvaranje, pa merač sme da šalje (spec 4.2).
   * Prvi `load` stiže i kad `/prikaz` odgovori 401/403/404; to ne smeta, jer server tada nema zabeleženo otvaranje
   * (posetu odbacuje sa 204), a 401/403 zaustavljaju merač.
   */
  private zapocniMerenje(f: FajlKratko, iframe: HTMLIFrameElement): void {
    if (this.okvirMaterijala !== iframe) {
      return;
    }
    this.merac?.zavrsi();
    this.merac = new PracenjePosete(
      { vrsta: 'HTML', objekatId: f.id, okvir: () => this.okvirMaterijala }, this.ucenjeApi, this.destroyRef);
  }
}
