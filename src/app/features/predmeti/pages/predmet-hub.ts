import { ChangeDetectionStrategy, Component, computed, DOCUMENT, effect, ElementRef, inject, input, OnInit, untracked } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatOption } from '@angular/material/core';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatSelect } from '@angular/material/select';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, IsActiveMatchOptions, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';

import { BreadcrumbService } from '../../../core/layout/breadcrumbs';
import { JE_ID } from '../../../core/route-matchers';
import { NotificationStore } from '../../../core/state/notification.store';
import { PreferencesStore } from '../../../core/state/preferences.store';
import { ReferenceStore } from '../../../core/state/reference.store';
import { ErrorPanel, SkeletonRows } from '../../../shared/ui/list-states';
import { kopirajTekst } from '../../../shared/util/kopiraj';
import { adresaZaStudente, uAdresu } from '../../../shared/util/sifra-predmeta';
import { formatSkolskaGodina, opcijeSkolskihGodina } from '../../../shared/util/skolska-godina';
import { PredmetStore } from '../data-access/predmet.store';
import { parseGodinaHuba, parseGrupaHuba } from '../data-access/predmeti.models';
import { TABOVI_PREDMETA } from '../predmeti.routes';
import { SifraDialog } from '../ui/sifra-dialog';

/** Opcije birača grupe: grupe sa nastavom u godini; izabrana grupa koje tu nema (stari link) se dodaje na kraj. */
export function opcijeGrupaHuba(
  saNastavom: readonly { id: number; naziv: string }[],
  izabrana: number | null,
  sve: readonly { id: number; naziv: string }[],
): { id: number; naziv: string }[] {
  const opcije = saNastavom.map(g => ({ id: g.id, naziv: g.naziv }));
  if (izabrana !== null && !opcije.some(g => g.id === izabrana)) {
    opcije.push({ id: izabrana, naziv: sve.find(g => g.id === izabrana)?.naziv ?? 'Nepoznata grupa' });
  }
  return opcije;
}

/**
 * Hub predmeta (`/predmeti/:id/{pregled,predavanja,domaci,testovi,studenti,ocene,podesavanja}`): zaglavlje sa nazivom, šifrom
 * (spec šifre predmeta 3.3: bez šifre traka „Predmet nema šifru…“ i „Dodaj šifru“, sa šifrom „Promeni“ i link za studente sa
 * kopiranjem) i
 * biračima školske godine i grupe (query parametri `godina`, `grupa`, koje tabovi nasleđuju; liste ih čitaju kao svoje
 * filtere) i tabovi kao child rute. `PredmetStore` je ovde, pa ga tabovi dele. Neispravan `godina`/`grupa` u linku
 * pada na tekuću godinu / sve grupe, bez navigacije.
 */
@Component({
  selector: 'app-predmet-hub',
  imports: [
    ErrorPanel, MatButton, MatFormField, MatIcon, MatIconButton, MatLabel, MatOption, MatSelect, RouterLink, RouterLinkActive, RouterOutlet,
    SkeletonRows,
  ],
  providers: [PredmetStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.predmet()) {
      <header class="zaglavlje">
        <div class="naslov-blok">
          <h1>{{ store.naziv() }}</h1>
          <p class="podnaslov">Školska godina {{ skolskaGodina() }}{{ nazivGrupe() ? ' · ' + nazivGrupe() : ' · sve grupe' }}</p>
          @if (store.predmet(); as p) {
            @if (p.sifra) {
              <div class="sifra" data-sifra-predmeta>
                <span>Šifra <strong data-sifra-vrednost>{{ p.sifra }}</strong></span>
                <button matButton type="button" class="malo" (click)="izmeniSifru()" data-promeni-sifru>Promeni</button>
                <span class="link-studenta">
                  <a [href]="'student/' + uAdresu(p.sifra, p.id)" target="_blank" rel="noopener" data-link-studenta>{{ adresaStudenta() }}</a>
                  <button matIconButton type="button" aria-label="Kopiraj link za studente" (click)="kopirajLink()" data-kopiraj-link>
                    <mat-icon svgIcon="content_copy" aria-hidden="true" />
                  </button>
                </span>
              </div>
            } @else {
              <div class="sifra nema" role="status" data-sifra-nema>
                <span>Predmet nema šifru. Studenti vide adresu sa brojem (/student/{{ p.id }}).</span>
                <button matButton="outlined" type="button" class="malo" (click)="izmeniSifru()" data-dodaj-sifru>Dodaj šifru</button>
              </div>
            }
          }
        </div>
        <div class="biraci">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Školska godina</mat-label>
            <mat-select [value]="godinaH()" (selectionChange)="promeni({ godina: $event.value })" data-birac-godine>
              @for (g of godine(); track g.vrednost) {
                <mat-option [value]="g.vrednost">{{ g.labela }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Grupa</mat-label>
            <mat-select [value]="grupaH() ?? 0" (selectionChange)="promeni({ grupa: $event.value || null })" data-birac-grupe>
              <mat-option [value]="0">Sve grupe</mat-option>
              @for (g of grupe(); track g.id) {
                <mat-option [value]="g.id">{{ g.naziv }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        </div>
      </header>

      <nav class="tabovi" aria-label="Odeljci predmeta">
        @for (t of tabovi; track t.putanja) {
          <a [routerLink]="t.putanja" [queryParams]="parametriTaba()" routerLinkActive="aktivan" [routerLinkActiveOptions]="aktivanTab" ariaCurrentWhenActive="page"
            [attr.data-tab]="t.putanja">{{ t.naslov }}</a>
        }
      </nav>
      <router-outlet />
    } @else if (store.imaGresku()) {
      <app-error-panel [naslov]="store.statusGreske() === 404 ? 'Predmet ne postoji.' : 'Predmet nije učitan.'" [poruka]="store.greska()"
        (ponovo)="store.osveziPredmet()" />
      <a matButton routerLink="/predmeti"><mat-icon svgIcon="arrow_back" aria-hidden="true" />Svi predmeti</a>
    } @else {
      <app-skeleton-rows [redovi]="6" />
    }
  `,
  styles: `
    :host { display: block; }
    .zaglavlje { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px 16px; margin-bottom: 12px; }
    .naslov-blok { flex: 1 1 260px; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
    h1 { font-size: 26px; overflow-wrap: anywhere; }
    .podnaslov { margin: 0; color: var(--muted); }
    .sifra { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin-top: 2px; color: var(--ink-2); }
    .sifra strong { color: var(--ink); font-family: var(--font-mono, monospace); letter-spacing: 0.04em; }
    .sifra.nema { padding: 6px 6px 6px 12px; border: 1px solid var(--warn); border-radius: var(--radius-sm); background: var(--warn-soft);
      color: var(--ink); }
    .link-studenta { display: inline-flex; align-items: center; gap: 2px; min-width: 0; }
    .link-studenta a { overflow-wrap: anywhere; }
    .malo { min-height: 36px; }
    .biraci { display: flex; flex-wrap: wrap; gap: 8px; }
    .biraci mat-form-field { width: 180px; }
    .tabovi { display: flex; gap: 4px; margin-bottom: 16px; border-bottom: 1px solid var(--line); overflow-x: auto; }
    .tabovi a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 14px; border-bottom: 2px solid transparent;
      color: var(--muted); font-weight: 600; text-decoration: none; white-space: nowrap; }
    .tabovi a:hover { color: var(--ink); }
    .tabovi a.aktivan { color: var(--ink); border-bottom-color: var(--primary); }
    @media (max-width: 599.98px) {
      h1 { font-size: 22px; }
      .biraci { width: 100%; }
      .biraci mat-form-field { flex: 1 1 140px; width: auto; }
    }
  `,
})
export class PredmetHub implements OnInit {
  protected readonly store = inject(PredmetStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly mrvice = inject(BreadcrumbService);
  private readonly preference = inject(PreferencesStore);
  private readonly reference = inject(ReferenceStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly dialog = inject(MatDialog);
  private readonly poruke = inject(NotificationStore);
  private readonly dokument = inject(DOCUMENT);
  protected readonly uAdresu = uAdresu;
  /** `gfs.trif.rs/student/uupr` (spec šifre predmeta 3.3: link za studente u zaglavlju). */
  protected readonly adresaStudenta = computed(() => {
    const p = this.store.predmet();
    return p ? adresaZaStudente(this.dokument.baseURI, p.sifra, p.id) : '';
  });

  /** Id iz putanje i query parametri (`withComponentInputBinding`). */
  readonly id = input<string>();
  readonly godina = input<string>();
  readonly grupa = input<string>();

  protected readonly tabovi = TABOVI_PREDMETA;
  /**
   * Tab je aktivan po putanji, bez obzira na query parametre: link uvek nosi `godina`, a URL je može nemati
   * (`/predmeti/5`, link iz bočne navigacije) ili imati parametre liste (strana, sort).
   */
  protected readonly aktivanTab: IsActiveMatchOptions = { paths: 'subset', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' };
  protected readonly pId = computed(() => (JE_ID.test(this.id() ?? '') ? Number(this.id()) : null));
  protected readonly godinaH = computed(() => parseGodinaHuba(this.godina()));
  protected readonly grupaH = computed(() => parseGrupaHuba(this.grupa()));
  protected readonly skolskaGodina = computed(() => formatSkolskaGodina(this.godinaH()));

  /** Tekuća i pet prethodnih godina; godina iz linka koje među njima nema se dodaje. */
  protected readonly godine = computed(() => {
    const opcije = opcijeSkolskihGodina(6);
    const g = this.godinaH();
    if (!opcije.some(o => o.vrednost === g)) {
      opcije.push({ vrednost: g, labela: formatSkolskaGodina(g) });
      opcije.sort((a, b) => b.vrednost - a.vrednost);
    }
    return opcije;
  });
  protected readonly grupe = computed(() => opcijeGrupaHuba(this.store.grupe(), this.grupaH(), this.reference.grupe()));
  protected readonly nazivGrupe = computed(() => {
    const g = this.grupaH();
    return g === null ? null : (this.grupe().find(x => x.id === g)?.naziv ?? null);
  });
  /**
   * Tabovi nose godinu (uvek eksplicitno, da lista u tabu ne vrati svoje zapamćene filtere preko izbora huba) i grupu;
   * ostali parametri (strana, sort, pretraga liste) ostaju u tabu u kom su.
   */
  protected readonly parametriTaba = computed(() => ({ godina: this.godinaH(), grupa: this.grupaH() }));

  private readonly oznaka = computed(
    () => {
      const p = this.store.predmet();
      return p ? { id: p.id, naziv: this.store.naziv() } : null;
    },
    { equal: (a, b) => a?.id === b?.id && a?.naziv === b?.naziv },
  );

  constructor() {
    effect(() => {
      const id = this.pId();
      const godina = this.godinaH();
      if (id !== null) {
        untracked(() => this.store.ucitaj(id, godina));
      }
    });
    effect(() => {
      const g = this.grupaH();
      untracked(() => this.store.postaviGrupu(g));
    });
    effect(() => {
      const o = this.oznaka();
      if (o) {
        untracked(() => {
          this.mrvice.postavi(o.naziv);
          this.preference.zabeleziNedavno({ tip: 'predmet', id: o.id, naslov: o.naziv, url: `/predmeti/${o.id}` });
        });
      }
    });
    // Mrvice se računaju iznova na svaku navigaciju (i prelazak između tabova, kad se hub ne pravi ponovo): vrati naziv.
    this.router.events
      .pipe(
        filter(e => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        const o = this.oznaka();
        if (o) {
          this.mrvice.postavi(o.naziv);
        }
        this.pokaziAktivanTab();
      });
    // na uskom ekranu traka tabova se skroluje: aktivan tab (npr. Podešavanja iz linka) mora biti vidljiv
    effect(() => {
      if (this.store.predmet()) {
        this.pokaziAktivanTab();
      }
    });
  }

  private pokaziAktivanTab(): void {
    setTimeout(() => this.host.querySelector<HTMLElement>('.tabovi a.aktivan')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }));
  }

  ngOnInit(): void {
    this.reference.ucitaj();
  }

  /** „Dodaj šifru“ / „Promeni“: dijalog šalje `PATCH predmeti/{id}/sifra`, zaglavlje odmah pokazuje novu šifru. */
  protected izmeniSifru(): void {
    const p = this.store.predmet();
    if (!p) {
      return;
    }
    SifraDialog.otvori(this.dialog, p).subscribe(novi => {
      if (novi) {
        this.store.postaviPredmet(novi);
        this.poruke.uspeh(`Šifra predmeta je ${novi.sifra}.`);
      }
    });
  }

  protected kopirajLink(): void {
    const p = this.store.predmet();
    if (!p) {
      return;
    }
    const url = new URL(`student/${uAdresu(p.sifra, p.id)}`, this.dokument.baseURI).href;
    void kopirajTekst(url, this.dokument).then(ok =>
      ok ? this.poruke.uspeh('Link za studente je kopiran.') : this.poruke.greska('Kopiranje nije uspelo. Označi adresu i kopiraj je ručno.'),
    );
  }

  /** Nova godina ili grupa: ostaje isti tab, lista u tabu se vraća na prvu stranu. */
  protected promeni(izmena: { godina?: number; grupa?: number | null }): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { godina: this.godinaH(), grupa: this.grupaH(), ...izmena, strana: null },
      queryParamsHandling: 'merge',
    });
  }
}
