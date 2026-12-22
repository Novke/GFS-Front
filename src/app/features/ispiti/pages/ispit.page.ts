import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, numberAttribute, signal, untracked, viewChild } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs';

import { PORUKA_SISTEM, toApiError } from '../../../core/api/api-error';
import { NemaNesacuvanih } from '../../../shared/forms/unsaved-changes.guard';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog';
import { ErrorPanel, SkeletonRows } from '../../../shared/ui/list-states';
import { PageHeader } from '../../../shared/ui/page-header';
import { StatusChip } from '../../../shared/ui/status-chip';
import { isoDatum } from '../../../shared/util/termin';
import { IspitStore } from '../data-access/ispit.store';
import { SacuvajIspitCmd } from '../data-access/ispiti.models';
import {
  KARTICE_ISPITA, karticaIzUpita, KarticaIspita, NAZIV_STANJA_ISPITA, opisDatuma, TON_STANJA_ISPITA, uticajIzmene,
} from '../data-access/ispiti.pravila';
import { DanIspita } from '../ui/dan-ispita.component';
import { IspitForma } from '../ui/ispit-forma.component';
import { PotvrdaMejlaDialog } from '../ui/potvrda-mejla.dialog';
import { StudentiSmene } from '../ui/studenti-smene.component';
import { TestoviIspita } from '../ui/testovi-ispita.component';

/**
 * Ekran ispita (`/ispiti/:id?k=`), kartice Podaci · Studenti i smene · Testovi · Dan ispita (spec zakazivanja ispita 3). Kartica je u
 * URL-u (`?k=`); bez nje se bira po stanju ispita (`karticaIzUpita`). Podaci: forma, „Najavi”, „Otkaži ispit”, „Obriši” (nacrt).
 */
@Component({
  selector: 'app-ispit-page',
  imports: [
    DanIspita, ErrorPanel, IspitForma, MatButton, PageHeader, RouterLink, SkeletonRows, StatusChip, StudentiSmene, TestoviIspita,
  ],
  providers: [IspitStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.ispit(); as i) {
      <app-page-header [naslov]="i.naziv" [podnaslov]="podnaslov()">
        <app-status-chip akcije [tekst]="nazivStanja[i.stanje]" [ton]="tonStanja[i.stanje]" data-stanje-ispita />
      </app-page-header>
      <nav class="tabovi" aria-label="Delovi ispita">
        @for (t of kartice; track t.id) {
          <a class="tab" [class.aktivan]="kartica() === t.id" [routerLink]="[]" [queryParams]="{ k: t.id }" replaceUrl
             [attr.aria-current]="kartica() === t.id ? 'page' : null" [attr.data-kartica]="t.id">{{ t.naziv }}</a>
        }
      </nav>

      @switch (kartica()) {
        @case ('podaci') {
          @if (i.otkazan) {
            <p class="okvir opasno" data-otkazan>Ispit je otkazan. Studenti ga vide kao „Otkazan” još 7 dana.</p>
          } @else if (!i.najavljen) {
            <p class="okvir" data-nacrt>Nacrt: studenti ne vide ispit dok ga ne najaviš.</p>
          }
          <app-ispit-forma [ispit]="i" [salje]="store.radi() === 'cuvanje'" [greska]="greskaForme()" (sacuvaj)="sacuvaj($event)">
            @if (!i.najavljen && !i.otkazan) {
              <button matButton="outlined" type="button" [disabled]="store.radi() !== null" (click)="najavi()" data-najavi>Najavi</button>
            }
            @if (!i.najavljen) {
              <button matButton type="button" class="opasno" [disabled]="store.radi() !== null" (click)="obrisi()" data-obrisi>Obriši</button>
            } @else if (!i.otkazan) {
              <button matButton type="button" class="opasno" [disabled]="store.radi() !== null" (click)="otkazi()" data-otkazi>Otkaži ispit</button>
            }
          </app-ispit-forma>
        }
        @case ('studenti') {
          @if (i.najavljen) {
            <app-studenti-smene />
          } @else {
            <p class="tiho" data-pre-najave>Spisak nastaje kad najaviš ispit (bez prijave ulaze svi studenti grupe).</p>
          }
        }
        @case ('testovi') { <app-testovi-ispita /> }
        @case ('dan') { <app-dan-ispita /> }
      }
    } @else if (store.greskaUcitavanja(); as g) {
      <app-error-panel [poruka]="g" (ponovo)="store.ucitaj(id())" />
    } @else {
      <app-skeleton-rows [redovi]="6" />
    }
  `,
  styles: `
    :host { display: block; }
    .tabovi { display: flex; flex-wrap: wrap; gap: 4px; margin: 0 0 16px; border-bottom: 1px solid var(--line); }
    .tab { padding: 10px 14px; color: var(--ink-2); text-decoration: none; border-bottom: 3px solid transparent; margin-bottom: -1px;
      font-weight: 500; }
    .tab:hover { color: var(--ink); }
    .tab.aktivan { color: var(--primary); border-bottom-color: var(--primary); }
    .tab:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
    .okvir { margin: 0 0 12px; padding: 8px 12px; border: 1px solid var(--line); border-left-width: 4px; border-radius: var(--radius-sm); }
    .okvir.opasno { border-color: var(--danger); }
    .opasno { color: var(--danger); }
    .tiho { color: var(--ink-2); }
  `,
})
export class IspitPage implements NemaNesacuvanih {
  protected readonly store = inject(IspitStore);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly forma = viewChild(IspitForma);

  readonly id = input.required({ transform: numberAttribute });
  /** `?k=` (kartica). */
  readonly k = input<string | undefined>();

  protected readonly kartice = KARTICE_ISPITA;
  protected readonly nazivStanja = NAZIV_STANJA_ISPITA;
  protected readonly tonStanja = TON_STANJA_ISPITA;
  /** Odgovor servera na neuspelo čuvanje (npr. 409 `Neki studenti polažu samo taj test; ...`), u traci forme. */
  protected readonly greskaForme = signal<string | null>(null);

  protected readonly kartica = computed<KarticaIspita>(() => karticaIzUpita(this.k(), this.store.ispit(), isoDatum(new Date())));
  protected readonly podnaslov = computed(() => {
    const i = this.store.ispit();
    if (!i) return '';
    const mesto = i.mesto ? ` · ${i.mesto}` : '';
    return `${i.predmet.naziv} · ${i.grupa.naziv} · ${opisDatuma(i.datum)}${mesto}`;
  });
  private napustanje = false;

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => this.store.ucitaj(id));
    });
  }

  imaNesacuvanihIzmena(): boolean {
    return !this.napustanje && (this.forma()?.imaIzmena() ?? false);
  }

  protected sacuvaj(cmd: SacuvajIspitCmd): void {
    const i = this.store.ispit();
    if (!i || this.store.radi() !== null) return;
    this.greskaForme.set(null);
    const posalji = (c: SacuvajIspitCmd) => this.store.sacuvaj(c).subscribe({
      next: () => this.forma()?.oznaciSacuvano(),
      error: (e: unknown) => this.greskaForme.set(e instanceof HttpErrorResponse ? toApiError(e).reason : PORUKA_SISTEM),
    });
    // Izmena koju server javlja studentima (spec 3.3): pitaj pre slanja, sa kućicom za mejl.
    const uticaj = uticajIzmene(i, cmd);
    if (!uticaj) {
      posalji(cmd);
      return;
    }
    PotvrdaMejlaDialog.otvori(this.dialog, {
      naslov: 'Sačuvati promenu?', potvrdi: 'Sačuvaj',
      tekst: [uticaj === 'SVI'
        ? 'Ispit je najavljen: svi sa spiska dobijaju obaveštenje sa novim datumom i mestom.'
        : 'Raspored je objavljen: studenti izmenjene smene dobijaju obaveštenje sa novim vremenom i mestom.'],
    }).subscribe(izbor => {
      if (izbor) posalji({ ...cmd, posaljiMejl: izbor.posaljiMejl });
    });
  }

  protected najavi(): void {
    PotvrdaMejlaDialog.otvori(this.dialog, {
      naslov: 'Najaviti ispit?', potvrdi: 'Najavi',
      tekst: [
        'Od sada studenti vide ispit na svom nalogu (bez datuma: „Datum uskoro”).',
        this.store.ispit()?.prijava
          ? 'Studenti se prijavljuju sami do roka prijave.'
          : 'Na spisak ulaze svi studenti grupe sa svim testovima ispita.',
      ],
    }).subscribe(izbor => {
      if (izbor) this.store.najavi(izbor.posaljiMejl);
    });
  }

  protected otkazi(): void {
    PotvrdaMejlaDialog.otvori(this.dialog, {
      naslov: 'Otkazati ispit?', potvrdi: 'Otkaži ispit', destruktivno: true,
      tekst: ['Svi sa spiska dobijaju obaveštenje da je ispit otkazan. Testovi u pripremi se brišu.', 'Ovo se ne može vratiti.'],
    }).subscribe(izbor => {
      if (izbor) this.store.otkazi(izbor.posaljiMejl);
    });
  }

  protected obrisi(): void {
    ConfirmDialog.otvori(this.dialog, {
      naslov: 'Obrisati nacrt ispita?', potvrdi: 'Obriši', destruktivno: true,
      tekst: 'Nacrt nije najavljen, pa ga studenti nisu videli.',
    }).pipe(filter(Boolean)).subscribe(() => this.store.obrisi(() => {
      this.napustanje = true;
      void this.router.navigateByUrl('/ispiti');
    }));
  }
}
