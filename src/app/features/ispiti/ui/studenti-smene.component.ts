import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { filter } from 'rxjs';

import { ConfirmDialog } from '../../../shared/ui/confirm-dialog';
import { IzborTestovaUlazaDialog } from '../../../shared/ui/izbor-testova-ulaza.dialog';
import { hhmm } from '../../../shared/util/termin';
import { IspitStore } from '../data-access/ispit.store';
import { IspitSmena, IspitStudent } from '../data-access/ispiti.models';
import { brojPoTestu, mozeRasporediti, NAZIV_IZVORA, opisSmene, razlogBezObjave, studentiPoSmeni } from '../data-access/ispiti.pravila';
import { DodajStudentaDialog } from './dodaj-studenta.dialog';
import { PotvrdaMejlaDialog } from './potvrda-mejla.dialog';

interface Kolona { id: number | null; naslov: string; kapacitet: number | null; studenti: IspitStudent[] }

/**
 * Kartica „Studenti i smene” (spec zakazivanja ispita 3.4, 3.5, 5, 7): spisak u kolonama po smenama (i „Bez smene”), broj po testu,
 * „Rasporedi nasumično” / „Promešaj ponovo” (dok raspored nije objavljen), „Objavi raspored” (potvrda sa „Pošalji mejl studentima”),
 * „Dodaj studenta”, i meni po studentu: „Premesti u smenu …”, „Testovi…”, „Ukloni sa spiska”. Posle objave premeštanje traži potvrdu i
 * javlja samo tom studentu. Grupa testa se nigde ne pokazuje.
 */
@Component({
  selector: 'app-studenti-smene',
  imports: [MatButton, MatIcon, MatIconButton, MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.spisak(); as sp) {
      @let i = store.ispit()!;
      <div class="vrh">
        <p class="zbir" data-zbir-spiska>Na spisku: {{ sp.studenti.length }}
          @for (t of i.testovi; track t.id) { <span class="test">· {{ t.tipTesta.naziv }}: {{ poTestu().get(t.id) ?? 0 }}</span> }
        </p>
        <span class="razmak"></span>
        @if (!i.otkazan) {
          <button matButton="outlined" type="button" [disabled]="store.radi() !== null" (click)="dodaj()" data-dodaj-studenta>
            <mat-icon svgIcon="person_add" aria-hidden="true" />Dodaj studenta
          </button>
          @if (mozeRasporediti()) {
            <button matButton="outlined" type="button" [disabled]="store.radi() !== null" (click)="rasporedi()" data-rasporedi>
              <mat-icon svgIcon="swap_horiz" aria-hidden="true" />{{ imaRasporeda() ? 'Promešaj ponovo' : 'Rasporedi nasumično' }}
            </button>
          }
          @if (!sp.rasporedObjavljen) {
            <button matButton="filled" type="button" [disabled]="store.radi() !== null || razlog() !== null" (click)="objavi()"
                    [attr.aria-describedby]="razlog() ? 'razlog-objave' : null" data-objavi-raspored>Objavi raspored</button>
          }
        }
      </div>
      @if (sp.rasporedObjavljen) {
        <p class="info" data-raspored-objavljen>Raspored je objavljen: svaki student vidi svoju smenu. Premeštanje sada javlja samo tom studentu.</p>
      } @else if (razlog(); as r) {
        <p class="tiho" id="razlog-objave">Objava rasporeda: {{ r }}</p>
      }
      @if (i.prijava && !sp.rasporedObjavljen) {
        <p class="tiho">Studenti se prijavljuju sami do roka prijave; spisak raste kako stižu prijave.</p>
      }

      <div class="kolone">
        @for (k of kolone(); track k.id) {
          <section class="kolona" [class.bez]="k.id === null && k.studenti.length > 0" [attr.aria-label]="k.naslov" [attr.data-kolona]="k.id ?? 'bez'">
            <h3>{{ k.naslov }} <span class="broj">{{ k.studenti.length }}@if (k.kapacitet) { / {{ k.kapacitet }} }</span></h3>
            <ul>
              @for (s of k.studenti; track s.studentId) {
                <li [attr.data-student]="s.studentId">
                  <span class="ime">{{ s.prezime }} {{ s.ime }}</span>
                  <span class="indeks">{{ s.indeks }}@if (s.godina) {/{{ s.godina }}}</span>
                  @if (i.testovi.length > 1) {
                    <span class="testovi">{{ naziviTestova(s) }}</span>
                  }
                  @if (s.izvor !== 'SPISAK') { <span class="izvor">{{ nazivIzvora[s.izvor] }}</span> }
                  <button matIconButton type="button" class="meni" [matMenuTriggerFor]="meni" [matMenuTriggerData]="{ s }"
                          [disabled]="store.radi() !== null || !!i.otkazan" [attr.aria-label]="'Radnje: ' + s.ime + ' ' + s.prezime"
                          data-meni-studenta>
                    <mat-icon svgIcon="more_vert" aria-hidden="true" />
                  </button>
                </li>
              } @empty {
                <li class="prazno">{{ k.id === null ? 'Svi imaju smenu.' : 'Niko.' }}</li>
              }
            </ul>
          </section>
        }
      </div>

      <mat-menu #meni="matMenu">
        <ng-template matMenuContent let-s="s">
          @for (sm of sp.smene; track sm.id) {
            @if (sm.id !== s.smenaId) {
              <button mat-menu-item type="button" (click)="premesti(s, sm)" [attr.data-premesti]="sm.id">Premesti u smenu {{ sm.rb }} ({{ vreme(sm) }})</button>
            }
          }
          @if (s.smenaId !== null && !sp.rasporedObjavljen) {
            <button mat-menu-item type="button" (click)="premesti(s, null)" data-bez-smene>Bez smene</button>
          }
          @if (i.testovi.length > 1) {
            <button mat-menu-item type="button" (click)="testovi(s)" data-testovi-studenta>Testovi…</button>
          }
          <button mat-menu-item type="button" class="opasno" (click)="ukloni(s)" data-ukloni-studenta>Ukloni sa spiska</button>
        </ng-template>
      </mat-menu>
    } @else {
      <p class="tiho">Učitavanje spiska…</p>
    }
  `,
  styles: `
    :host { display: block; }
    .vrh { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 8px; }
    .zbir { margin: 0; font-size: 16px; font-weight: 600; }
    .test { margin-left: 6px; font-weight: 400; color: var(--ink-2); }
    .razmak { flex: 1; }
    .info { margin: 0 0 12px; padding: 8px 12px; border: 1px solid var(--ok); border-radius: var(--radius-sm); }
    .tiho { margin: 0 0 12px; color: var(--ink-2); font-size: 14px; }
    .kolone { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; }
    .kolona { border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); min-width: 0; }
    .kolona.bez { border: 2px dashed var(--warn); }
    h3 { display: flex; justify-content: space-between; gap: 8px; margin: 0; padding: 10px 12px; border-bottom: 1px solid var(--line);
      font-size: 14px; }
    .broj { font-family: var(--font-mono); color: var(--ink-2); }
    ul { margin: 0; padding: 4px 0; list-style: none; }
    li { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 0 6px; padding: 4px 4px 4px 12px; font-size: 14px; }
    li + li { border-top: 1px solid var(--line); }
    .ime { overflow-wrap: anywhere; }
    .indeks, .testovi, .izvor { grid-column: 1; color: var(--ink-2); font-size: 12.5px; }
    .indeks { font-family: var(--font-mono); }
    .meni { grid-column: 2; grid-row: 1 / span 4; }
    .prazno { color: var(--muted); }
    .opasno { color: var(--danger); }
  `,
})
export class StudentiSmene {
  protected readonly store = inject(IspitStore);
  private readonly dialog = inject(MatDialog);

  protected readonly nazivIzvora = NAZIV_IZVORA;
  protected readonly poTestu = computed(() => brojPoTestu(this.store.spisak() ?? { studenti: [] }));
  protected readonly mozeRasporediti = computed(() => {
    const sp = this.store.spisak();
    return !!sp && mozeRasporediti(sp);
  });
  protected readonly imaRasporeda = computed(() => (this.store.spisak()?.studenti ?? []).some(s => s.smenaId !== null));
  protected readonly razlog = computed(() => {
    const i = this.store.ispit();
    const sp = this.store.spisak();
    return i && sp ? razlogBezObjave(i, sp) : null;
  });
  protected readonly kolone = computed<Kolona[]>(() => {
    const sp = this.store.spisak();
    if (!sp) return [];
    const po = studentiPoSmeni(sp);
    const smene = [...sp.smene].sort((a, b) => a.rb - b.rb);
    const kolone: Kolona[] = smene.map(s => ({ id: s.id, naslov: opisSmene(s), kapacitet: s.kapacitet, studenti: po.get(s.id) ?? [] }));
    const bez = po.get(null) ?? [];
    if (bez.length > 0 || !sp.rasporedObjavljen) kolone.push({ id: null, naslov: 'Bez smene', kapacitet: null, studenti: bez });
    return kolone;
  });

  constructor() {
    this.store.ucitajSpisak();
  }

  protected vreme(s: IspitSmena): string {
    return hhmm(s.pocetak);
  }

  protected naziviTestova(s: IspitStudent): string {
    const testovi = this.store.ispit()?.testovi ?? [];
    return testovi.filter(t => s.testIds.includes(t.id)).map(t => t.tipTesta.naziv).join(', ') || 'bez testova';
  }

  protected rasporedi(): void {
    if (!this.imaRasporeda()) {
      this.store.rasporedi();
      return;
    }
    ConfirmDialog.otvori(this.dialog, {
      naslov: 'Promešati ponovo?', potvrdi: 'Promešaj',
      tekst: 'Svi studenti dobijaju nove smene; ručna premeštanja se gube. Studenti još ništa ne vide dok ne objaviš raspored.',
    }).pipe(filter(Boolean)).subscribe(() => this.store.rasporedi());
  }

  protected objavi(): void {
    const sp = this.store.spisak();
    if (!sp || this.razlog() !== null) return;
    PotvrdaMejlaDialog.otvori(this.dialog, {
      naslov: 'Objaviti raspored?', potvrdi: 'Objavi raspored',
      tekst: [`Svaki od ${sp.studenti.length} studenata vidi svoju smenu (datum, vreme, mesto i testove koje polaže).`,
        'Grupa testa se ne objavljuje.'],
    }).subscribe(izbor => {
      if (izbor) this.store.objaviRaspored(izbor.posaljiMejl);
    });
  }

  protected premesti(s: IspitStudent, sm: IspitSmena | null): void {
    const sp = this.store.spisak();
    if (!sp) return;
    if (!sp.rasporedObjavljen) {
      this.store.izmeniStudenta(s.studentId, sm?.id ?? null, s.testIds, false);
      return;
    }
    if (!sm) return;
    PotvrdaMejlaDialog.otvori(this.dialog, {
      naslov: `Premestiti u smenu ${sm.rb}?`, potvrdi: 'Premesti',
      tekst: [`${s.ime} ${s.prezime} prelazi u smenu ${sm.rb} (${hhmm(sm.pocetak)}). Raspored je objavljen, pa student dobija novu smenu.`],
      mejl: 'Pošalji mejl studentu',
    }).subscribe(izbor => {
      if (izbor) this.store.izmeniStudenta(s.studentId, sm.id, s.testIds, izbor.posaljiMejl);
    });
  }

  protected testovi(s: IspitStudent): void {
    const testovi = (this.store.ispit()?.testovi ?? []).map(t => ({ id: t.id, naziv: t.tipTesta.naziv }));
    IzborTestovaUlazaDialog.otvori(this.dialog, {
      ime: `${s.ime} ${s.prezime}`, testovi, izabrani: s.testIds, naslov: 'Testovi studenta',
      opis: `Koje testove ispita polaže ${s.ime} ${s.prezime}?`, potvrdi: 'Sačuvaj',
    }).subscribe(ids => {
      if (ids) this.store.izmeniStudenta(s.studentId, s.smenaId, ids, false);
    });
  }

  protected ukloni(s: IspitStudent): void {
    ConfirmDialog.otvori(this.dialog, {
      naslov: 'Ukloniti sa spiska?', potvrdi: 'Ukloni', destruktivno: true,
      tekst: `${s.ime} ${s.prezime} više neće polagati ovaj ispit (i nestaje iz testova u pripremi).`,
    }).pipe(filter(Boolean)).subscribe(() => this.store.ukloniStudenta(s.studentId));
  }

  protected dodaj(): void {
    this.store.kandidati$().subscribe(k => {
      DodajStudentaDialog.otvori(this.dialog, k).subscribe(izabran => {
        if (izabran) this.store.dodajStudenta(izabran.studentId, null);
      });
    });
  }
}
