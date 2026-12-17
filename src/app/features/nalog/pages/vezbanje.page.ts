import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { VrednostPolja } from '../../uzivo/ui/polja-zadatka';
import { naPrijavu } from '../data-access/na-prijavu';
import { porukaGreske } from '../data-access/nalog.pravila';
import { PortalApi } from '../data-access/portal.api';
import { ProveraVezbanja, RazlogIzvlacenja, ResenjeVezbanja, TipVezbanja, ZadatakVezbanja } from '../data-access/portal.models';
import { adresaPredmeta, jeSegmentPredmeta } from '../data-access/adresa-predmeta';
import { idIzRute, nivoIzUpita, nivoZaCitac, status, trebaPrijava, ucinak, zvezdice } from '../data-access/portal.pravila';
import { PredmetiStudenta } from '../data-access/predmeti-studenta';
import { PracenjePosete } from '../data-access/ucenje/pracenje-posete';
import { UcenjeApi } from '../data-access/ucenje/ucenje.api';
import { NalogOkvir } from '../ui/nalog-okvir.component';
import { VezbanjeUnos } from '../ui/vezbanje-unos.component';

const NIJE_OTVOREN = 'Ovaj tip nije otvoren za vežbanje.';

/**
 * Vežbanje jednog tipa (`/student/<predmet>/vezbanje/:tipId[?nivo=1-3]`, spec studentskog dela 5.4): bez bodova, ceo tip
 * (sve aktivne varijante, svi nivoi ili izabran nivo). `GET predmeti/{id}/vezbanje` daje naziv, put i broj zadataka po nivou
 * (tip koga nema u odgovoru nije otvoren grupi studenta: poruka, bez zahteva za zadatak), pa `POST vezbanje` izvlači zadatak
 * (server preskače poslednjih 5). "Proveri" i "Prikaži rešenje" idu preko id-ja pokušaja; tuđ ili zatvoren je 404.
 * 401 vodi na prijavu sa povratkom ovde. Promena nivoa izvlači novi zadatak tog nivoa. `<predmet>` (šifra ili broj) razrešava
 * spisak predmeta (`PredmetiStudenta`), a adresa se zamenjuje kanonskom (broj predmeta sa šifrom postaje šifra); predmet koji
 * student nema je "Ovaj tip nije otvoren za vežbanje.", kao tip koga nema.
 *
 * Podaci o učenju (spec 4.2 i 4.3): svako izvlačenje kaže razlog (`PRVI` otvaranje, `NIVO` promena nivoa, `NOVI` dugme), pa
 * server zna koji je zadatak preskočen. Merač posete `VEZBANJE` (objekat = tip) nastaje posle prvog uspešnog izvlačenja (server
 * prihvata posetu tek uz izvučen zadatak tog tipa); promena nivoa i "Sledeći" ga ne prave ponovo, a tip zatvoren u međuvremenu
 * (404) ga završava.
 */
@Component({
  selector: 'app-vezbanje-page',
  imports: [MatButton, MatProgressSpinner, NalogOkvir, RouterLink, VezbanjeUnos],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-nalog-okvir naslov="Vežbanje">
      @if (adresaNazad(); as nazad) {
        <a class="nazad" [routerLink]="nazad">← Nazad na predmet</a>
      }
      @if (tip(); as t) {
        <h2>{{ t.naziv }}</h2>
        @if (t.putanja.length) {
          <p class="putanja">{{ t.putanja.join(' › ') }}</p>
        }
        <p class="ucinak" data-ucinak>Tvoj učinak: {{ ucinakTipa() }}</p>
        <div class="nivoi" role="group" aria-label="Nivo zadatka">
          <button type="button" class="nivo" [attr.aria-pressed]="izabranNivo() === null" [disabled]="salje()" (click)="izaberiNivo(null)">
            Svi <span class="broj">({{ t.ukupno }})</span>
          </button>
          @for (n of [1, 2, 3]; track n) {
            <button type="button" class="nivo" [attr.aria-pressed]="izabranNivo() === n" [disabled]="salje() || !t.poNivou[n - 1]"
                    [attr.aria-label]="nivoCitac(n) + ', zadataka: ' + t.poNivou[n - 1]" (click)="izaberiNivo(n)" [attr.data-nivo]="n">
              <span aria-hidden="true">{{ zvezdice(n) }} <span class="broj">({{ t.poNivou[n - 1] }})</span></span>
            </button>
          }
        </div>
        @if (greska(); as g) {
          <p class="poruka opasnost" role="alert" data-greska>{{ g }}</p>
        }
        @if (zadatak(); as z) {
          <p class="nivo-zadatka">Nivo <span aria-hidden="true">{{ zvezdice(z.nivo) }}</span><span class="citac">{{ z.nivo }} od 3</span></p>
          <app-vezbanje-unos [zadatak]="z" [provera]="provera()" [resenje]="resenje()" [salje]="salje()"
                             (proveri)="proveri($event)" (prikaziResenje)="prikaziResenje()" (sledeci)="novi('NOVI')" />
        } @else if (salje()) {
          <p class="stanje" role="status"><mat-progress-spinner mode="indeterminate" diameter="20" aria-hidden="true" />Biram zadatak...</p>
        } @else {
          <button type="button" mat-flat-button class="dugme" (click)="novi('NOVI')">Novi zadatak</button>
        }
      } @else if (nijeOtvoren()) {
        <h2>Vežbanje</h2>
        <p class="poruka info" role="alert" data-nije-otvoren>{{ nijeOtvorenPoruka }}</p>
      } @else if (greska(); as g) {
        <h2>Vežbanje</h2>
        <p class="poruka opasnost" role="alert">{{ g }}</p>
        <button type="button" mat-flat-button class="dugme" (click)="ucitajTip()">Pokušaj ponovo</button>
      } @else {
        <h2>Vežbanje</h2>
        <p class="stanje" role="status"><mat-progress-spinner mode="indeterminate" diameter="20" aria-hidden="true" />Učitavanje...</p>
      }
    </app-nalog-okvir>
  `,
  styles: `
    h2 { margin: 0 0 4px; font-size: 18px; overflow-wrap: anywhere; }
    .nazad { display: inline-flex; align-items: center; min-height: 44px; margin: -8px 0 4px; color: var(--primary); font-weight: 600; }
    .putanja { margin: 0 0 4px; color: var(--ink-2); font-size: 14px; overflow-wrap: anywhere; }
    .ucinak { margin: 0 0 12px; color: var(--ink-2); font-size: 14px; }
    .nivoi { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 14px; }
    .nivo { min-height: 44px; padding: 0 12px; border: 1px solid var(--line); border-radius: 999px; background: var(--surface);
      color: var(--ink); font: inherit; font-weight: 600; cursor: pointer; }
    .nivo[aria-pressed='true'] { border-color: var(--primary); background: var(--primary-soft); color: var(--primary-soft-ink); }
    .nivo:disabled { opacity: 0.5; cursor: default; }
    .nivo:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    .broj { color: var(--muted); font-weight: 400; }
    .nivo[aria-pressed='true'] .broj { color: inherit; }
    .nivo-zadatka { margin: 0 0 6px; color: var(--ink-2); }
    .citac { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    .stanje { display: flex; align-items: center; justify-content: center; gap: 10px; margin: 0; padding: 24px 0; color: var(--muted); }
    .dugme { width: 100%; min-height: 48px; font-size: 16px; }
    .poruka { margin: 0 0 16px; padding: 12px 16px; border: 1px solid transparent; border-radius: var(--radius-sm); }
    .poruka.opasnost { background: var(--danger-soft); border-color: var(--danger); color: var(--danger); }
    .poruka.info { border-color: var(--line); }
  `,
})
export class VezbanjePage implements OnInit {
  /** `predmet` (šifra ili broj) i `:tipId` iz rute, `?nivo=` iz upita (`withComponentInputBinding`). */
  readonly predmet = input<string | null | undefined>(null);
  readonly tipId = input<string | null | undefined>(null);
  readonly nivo = input<string | null | undefined>(null);

  private readonly api = inject(PortalApi);
  private readonly router = inject(Router);
  private readonly ucenjeApi = inject(UcenjeApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly predmeti = inject(PredmetiStudenta);

  /** Razrešen predmet (`null` dok se razrešava ili kad ga student nema). */
  private readonly predmetStudenta = signal<{ id: number; sifra?: string | null } | null>(null);
  protected readonly adresaNazad = computed(() => {
    const p = this.predmetStudenta();
    return p ? adresaPredmeta(p) : null;
  });
  private readonly tipIdBroj = computed(() => idIzRute(this.tipId()));
  protected readonly tip = signal<TipVezbanja | null>(null);
  protected readonly nijeOtvoren = signal(false);
  protected readonly nijeOtvorenPoruka = NIJE_OTVOREN;
  protected readonly izabranNivo = signal<number | null>(null);
  protected readonly zadatak = signal<ZadatakVezbanja | null>(null);
  protected readonly provera = signal<ProveraVezbanja | null>(null);
  protected readonly resenje = signal<ResenjeVezbanja | null>(null);
  protected readonly salje = signal(false);
  protected readonly greska = signal<string | null>(null);
  /** Učinak ove sesije se dodaje na učinak sa servera (prva provera svakog zadatka), bez ponovnog učitavanja stabla. */
  private readonly sesija = signal({ provereno: 0, tacno: 0 });
  protected readonly ucinakTipa = computed(() => {
    const t = this.tip();
    const s = this.sesija();
    return t ? ucinak({ provereno: t.provereno + s.provereno, tacno: t.tacno + s.tacno }) : '';
  });
  protected readonly zvezdice = zvezdice;
  protected readonly nivoCitac = nivoZaCitac;

  private zahtev?: Subscription;
  private proverenPokusaj: number | null = null;
  /** Merač posete tipa `meracTip`; najviše jedan živ. */
  private merac: PracenjePosete | null = null;
  private meracTip: number | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => this.zahtev?.unsubscribe());
  }

  ngOnInit(): void {
    this.izabranNivo.set(nivoIzUpita(this.nivo()));
    this.ucitajTip();
  }

  /** Predmet iz adrese (jednom; posle kanonske adrese strana ostaje ista), pa tip. */
  protected ucitajTip(): void {
    const segment = this.predmet();
    const tipId = this.tipIdBroj();
    this.greska.set(null);
    if (!jeSegmentPredmeta(segment) || tipId === null) {
      this.nijeOtvoren.set(true);
      return;
    }
    const poznat = this.predmetStudenta();
    if (poznat) {
      this.ucitajTipPredmeta(poznat.id, tipId);
      return;
    }
    this.zahtev?.unsubscribe();
    this.zahtev = this.predmeti.razresi(segment!).subscribe({
      next: p => {
        if (p === null) {
          this.nijeOtvoren.set(true);
          return;
        }
        this.predmetStudenta.set(p);
        this.predmeti.kanonizuj(`${adresaPredmeta(p)}/vezbanje/${tipId}`);
        this.ucitajTipPredmeta(p.id, tipId);
      },
      error: (e: unknown) => this.neuspeh(e),
    });
  }

  private ucitajTipPredmeta(predmet: number, tipId: number): void {
    this.zahtev?.unsubscribe();
    this.zahtev = this.api.vezbanje(predmet).subscribe({
      next: teme => {
        const t = (teme ?? []).flatMap(x => x.tipovi).find(x => x.tipId === tipId) ?? null;
        this.tip.set(t);
        this.nijeOtvoren.set(t === null);
        if (t) {
          const n = this.izabranNivo();
          if (n !== null && !t.poNivou[n - 1]) {
            this.izabranNivo.set(null);
          }
          this.novi('PRVI');
        }
      },
      error: (e: unknown) => this.neuspeh(e),
    });
  }

  protected izaberiNivo(n: number | null): void {
    if (this.salje() || this.izabranNivo() === n) {
      return;
    }
    this.izabranNivo.set(n);
    void this.router.navigate([], { queryParams: { nivo: n }, replaceUrl: true });
    this.novi('NIVO');
  }

  /**
   * Zadatak tipa. `NOVI` je dugme "Novi zadatak" / "Sledeći zadatak" (uvek novo izvlačenje, `novi: true`); otvaranje strane
   * (`PRVI`) i promena nivoa (`NIVO`) dobijaju od servera netaknut zadatak iz poslednjih 10 minuta, ako ga ima (osvežavanje ne
   * troši izvlačenja).
   */
  protected novi(razlog: RazlogIzvlacenja): void {
    const t = this.tip();
    if (!t || this.salje()) {
      return;
    }
    this.pocni();
    this.zahtev = this.api.noviZadatak(t.tipId, this.izabranNivo(), razlog === 'NOVI', razlog).subscribe({
      next: z => {
        this.salje.set(false);
        this.provera.set(null);
        this.resenje.set(null);
        this.zadatak.set(z);
        this.zapocniMerenje(t.tipId);
      },
      error: (e: unknown) => {
        this.zadatak.set(null);
        this.neuspeh(e);
      },
    });
  }

  protected proveri(polja: Record<string, VrednostPolja>): void {
    const z = this.zadatak();
    if (!z || this.salje()) {
      return;
    }
    this.pocni();
    this.zahtev = this.api.provera(z.pokusajId, polja).subscribe({
      next: p => {
        this.salje.set(false);
        this.provera.set(p);
        if (this.proverenPokusaj !== z.pokusajId && this.resenje() === null) {   // posle rešenja se ne broji (kao na serveru)
          this.proverenPokusaj = z.pokusajId;
          this.sesija.update(s => ({ provereno: s.provereno + 1, tacno: s.tacno + (p.tacno ? 1 : 0) }));
        }
      },
      error: (e: unknown) => this.neuspeh(e),
    });
  }

  protected prikaziResenje(): void {
    const z = this.zadatak();
    if (!z || this.salje()) {
      return;
    }
    this.pocni();
    this.zahtev = this.api.resenje(z.pokusajId).subscribe({
      next: r => {
        this.salje.set(false);
        this.resenje.set(r);
      },
      error: (e: unknown) => this.neuspeh(e),
    });
  }

  /** Merač posle prvog uspešnog izvlačenja tipa; isti tip ga ne pravi ponovo (spec 4.2). */
  private zapocniMerenje(tipId: number): void {
    if (this.merac !== null && this.meracTip === tipId) {
      return;
    }
    this.merac?.zavrsi();
    this.merac = new PracenjePosete({ vrsta: 'VEZBANJE', objekatId: tipId }, this.ucenjeApi, this.destroyRef);
    this.meracTip = tipId;
  }

  private pocni(): void {
    this.zahtev?.unsubscribe();
    this.salje.set(true);
    this.greska.set(null);
  }

  /**
   * 401: prijava; 404: tip više nije otvoren (zatvoren u međuvremenu); ostalo poruka servera (409 "nema zadataka" ili "upravo
   * na času", 429 "previše novih zadataka").
   */
  private neuspeh(e: unknown): void {
    this.salje.set(false);
    const s = status(e);
    if (trebaPrijava(e)) {
      void naPrijavu(this.router, e);
    } else if (s === 404) {
      this.tip.set(null);
      this.zadatak.set(null);
      this.nijeOtvoren.set(true);
      this.merac?.zavrsi();
      this.merac = null;
      this.meracTip = null;
    } else {
      this.greska.set(porukaGreske(e));
    }
  }
}
