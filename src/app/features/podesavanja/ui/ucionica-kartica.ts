import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, linkedSignal, output, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { EMPTY, Subscription, filter, finalize, map, of, switchMap } from 'rxjs';

import { PORUKA_SISTEM, toApiError } from '../../../core/api/api-error';
import { UcioniceApi } from '../../../core/api/ucionice.api';
import type { RacunarInfo, UcionicaCmd, UcionicaInfo } from '../../../core/api/ucionice.models';
import { NotificationStore } from '../../../core/state/notification.store';
import { ErrorPanel } from '../../../shared/ui/list-states';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog';
import { StatusChip } from '../../../shared/ui/status-chip';
import { DatumPipe } from '../../../shared/util/datum.pipe';
import { NAZIV_OBAVEZAN, VELICINA_VAN_OPSEGA } from '../../testovi/ui/ucionica/nova-ucionica.dialog';
import { MAX_DIMENZIJA, MIN_DIMENZIJA, nazivMesta } from '../../testovi/ui/ucionica/ucionica.model';
import { jeSmanjenje, potvrdiSmanjenje } from '../../testovi/ui/ucionica/uredjivanje-rasporeda';

/** Poruka uz onemogućeno brisanje poslednje učionice (spec 8.7). */
export const MORA_BAR_JEDNA = 'Mora da postoji bar jedna učionica.';

interface Greske { naziv?: string; redovi?: string; kolone?: string }

/** Ceo broj klupa ili računara u redu u opsegu 1-10, inače `null`. */
function velicina(t: string): number | null {
  const s = t.trim();
  const n = Number(s);
  return s !== '' && Number.isInteger(n) && n >= MIN_DIMENZIJA && n <= MAX_DIMENZIJA ? n : null;
}

/**
 * Polje koje prati jednu vrednost sa servera: upisano, a nesačuvano ostaje dok se baš ta vrednost na serveru ne promeni (spisak se
 * učitava ponovo posle nove ili obrisane učionice, pa stižu novi objekti, a brisanje može da promeni „Glavna“ ili broj računara).
 */
function poljeSaServera(izvor: () => string) {
  return linkedSignal<string, string>({ source: izvor, computation: (s, pre) => (pre && pre.source === s ? pre.value : s) });
}

/**
 * Kartica jedne učionice na strani Podešavanja → Učionice (spec 8.7): „Naziv“, „Redova (klupa)“, „Računara u redu“ i „Sačuvaj“ (cela
 * zamena, `PUT ucionice/{id}` posle čitanja svežeg stanja; svako smanjenje prvo traži istu potvrdu kao traka mreže, „Odustani“ vraća
 * veličinu u polja), oznaka „Glavna“, „Računari (N)“ (`GET ucionice/{id}/racunari`, tiho, greška u panelu sa „Pokušaj ponovo“) sa
 * „Zaboravi računar“ i „Obriši učionicu“ (onemogućeno na poslednjoj). Posle svakog poziva prikaz je odgovor servera; greške servera
 * pokazuje globalni snackbar.
 */
@Component({
  selector: 'app-ucionica-kartica',
  imports: [DatumPipe, ErrorPanel, MatButton, MatFormField, MatHint, MatIcon, MatInput, MatLabel, StatusChip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let u = ucionica();
    <section class="kartica" [attr.aria-labelledby]="id() + '-naslov'">
      <div class="glava">
        <h2 [id]="id() + '-naslov'">{{ u.naziv }}</h2>
        @if (u.glavna) { <app-status-chip data-glavna tekst="Glavna" ton="info" /> }
      </div>

      <form class="polja" (submit)="$event.preventDefault(); sacuvaj()" novalidate>
        <mat-form-field appearance="outline" class="naziv">
          <mat-label>Naziv</mat-label>
          <input matInput [value]="naziv()" (input)="naziv.set($any($event.target).value); greske.set({})" autocomplete="off"
                 maxlength="60" [attr.aria-invalid]="!!greske().naziv" data-polje-naziv />
          @if (greske().naziv; as g) { <mat-hint class="greska" role="alert" data-greska-naziv>{{ g }}</mat-hint> }
        </mat-form-field>
        <mat-form-field appearance="outline" class="broj">
          <mat-label>Redova (klupa)</mat-label>
          <input matInput type="number" inputmode="numeric" [min]="MIN" [max]="MAX" [value]="redovi()"
                 (input)="redovi.set($any($event.target).value); greske.set({})" [attr.aria-invalid]="!!greske().redovi" data-polje-redovi />
          @if (greske().redovi; as g) { <mat-hint class="greska" role="alert" data-greska-redovi>{{ g }}</mat-hint> }
        </mat-form-field>
        <mat-form-field appearance="outline" class="broj">
          <mat-label>Računara u redu</mat-label>
          <input matInput type="number" inputmode="numeric" [min]="MIN" [max]="MAX" [value]="kolone()"
                 (input)="kolone.set($any($event.target).value); greske.set({})" [attr.aria-invalid]="!!greske().kolone" data-polje-kolone />
          @if (greske().kolone; as g) { <mat-hint class="greska" role="alert" data-greska-kolone>{{ g }}</mat-hint> }
        </mat-form-field>
        <button matButton="filled" type="submit" class="sacuvaj" [disabled]="radi() === 'cuva'" data-sacuvaj>Sačuvaj</button>
      </form>

      <h3 data-racunari-naslov>Računari ({{ racunari()?.length ?? u.racunara }})</h3>
      @if (racunariGreska(); as g) {
        <app-error-panel naslov="Računari nisu učitani." [poruka]="g" (ponovo)="ucitajRacunare()" />
      } @else if (racunari(); as lista) {
        @if (lista.length === 0) {
          <p class="uvod" data-nema-racunara>
            Nijedan računar još nije naučio mesto. Računar nauči mesto kad studenta prijavljenog preko /test postaviš na klupu.
          </p>
        } @else {
          <div class="omot">
            <table>
              <thead>
                <tr>
                  <th scope="col">Mesto</th><th scope="col">Pregledač</th><th scope="col">Naučio</th><th scope="col">Poslednji put</th>
                  <th scope="col"><span class="sr-only">Radnja</span></th>
                </tr>
              </thead>
              <tbody>
                @for (r of lista; track r.id) {
                  <tr [attr.data-racunar]="r.id">
                    <th scope="row">{{ mesto(r) }}</th>
                    <td>{{ r.opis || '—' }}</td>
                    <td>{{ r.naucio | datum: 'sa-vremenom' }}</td>
                    <td>{{ r.poslednjiPut | datum: 'sa-vremenom' }}</td>
                    <td class="radnja">
                      <button matButton type="button" class="destruktivno" [attr.aria-label]="'Zaboravi računar sa mesta ' + mesto(r)"
                              [disabled]="zaboravlja() === r.id" (click)="zaboravi(r)" data-zaboravi>Zaboravi računar</button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      } @else {
        <p class="uvod" role="status">Učitavanje…</p>
      }

      <div class="dno">
        <button matButton="outlined" type="button" class="destruktivno" disabledInteractive [disabled]="poslednja() || radi() === 'brise'"
                [attr.aria-describedby]="poslednja() ? id() + '-poslednja' : null" (click)="obrisi()" data-obrisi>
          <mat-icon svgIcon="delete" aria-hidden="true" />Obriši učionicu
        </button>
        @if (poslednja()) { <span class="napomena" [id]="id() + '-poslednja'">{{ MORA_BAR_JEDNA }}</span> }
      </div>
    </section>
  `,
  styles: `
    :host { display: block; }
    .kartica { padding: 16px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface);
      box-shadow: var(--shadow); min-width: 0; }
    .glava { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; margin-bottom: 12px; }
    h2 { margin: 0; font-size: 17px; overflow-wrap: anywhere; }
    h3 { margin: 8px 0; font-size: 15px; }
    .polja { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 0 12px; }
    .naziv { flex: 2 1 16rem; min-width: 0; }
    .broj { flex: 1 1 9rem; min-width: 0; }
    .sacuvaj { margin-top: 10px; }
    .greska { color: var(--danger); }
    .uvod { margin: 0; color: var(--ink-2); }
    .omot { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { padding: 6px 8px; text-align: left; border-bottom: 1px solid var(--line); vertical-align: middle; }
    thead th { color: var(--muted); font-size: 13px; font-weight: 600; white-space: nowrap; }
    tbody th { font-weight: 600; white-space: nowrap; }
    .radnja { text-align: right; }
    .dno { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-top: 16px; }
    .napomena { color: var(--muted); font-size: 14px; }
    .destruktivno { --mat-button-text-label-text-color: var(--danger); --mat-button-outlined-label-text-color: var(--danger); }
  `,
})
export class UcionicaKartica implements OnInit {
  readonly ucionica = input.required<UcionicaInfo>();
  /** Jedina učionica: brisanje je onemogućeno (server bi rekao 409 „Mora da postoji bar jedna učionica.“). */
  readonly poslednja = input(false);
  /** Odgovor servera posle „Sačuvaj“. */
  readonly sacuvana = output<UcionicaInfo>();
  /** Učionica je obrisana na serveru (204). */
  readonly obrisana = output<UcionicaInfo>();

  private readonly api = inject(UcioniceApi);
  private readonly dialog = inject(MatDialog);
  private readonly obavestenja = inject(NotificationStore);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly MIN = MIN_DIMENZIJA;
  protected readonly MAX = MAX_DIMENZIJA;
  protected readonly MORA_BAR_JEDNA = MORA_BAR_JEDNA;
  protected readonly mesto = (r: Pick<RacunarInfo, 'red' | 'kolona'>) => nazivMesta(r.red, r.kolona);

  protected readonly id = computed(() => `uc-${this.ucionica().id}`);
  protected readonly naziv = poljeSaServera(() => this.ucionica().naziv);
  protected readonly redovi = poljeSaServera(() => String(this.ucionica().redovi));
  protected readonly kolone = poljeSaServera(() => String(this.ucionica().kolone));
  protected readonly greske = signal<Greske>({});
  /** izmena koja upravo traje (od potvrde do odgovora servera) */
  protected readonly radi = signal<'cuva' | 'brise' | null>(null);
  /** `null` dok se spisak računara učitava */
  protected readonly racunari = signal<RacunarInfo[] | null>(null);
  protected readonly racunariGreska = signal<string | null>(null);
  /** id računara čije zaboravljanje upravo traje */
  protected readonly zaboravlja = signal<number | null>(null);

  /** jedna potvrda u isto vreme (drugi klik ne otvara drugu) */
  private potvrdaOtvorena = false;
  private ucitavanjeRacunara?: Subscription;

  constructor() {
    this.destroyRef.onDestroy(() => this.ucitavanjeRacunara?.unsubscribe());
  }

  ngOnInit(): void {
    this.ucitajRacunare();
  }

  protected ucitajRacunare(): void {
    this.ucitavanjeRacunara?.unsubscribe();
    this.racunariGreska.set(null);
    this.ucitavanjeRacunara = this.api.racunari(this.ucionica().id, { tiho: true }).subscribe({
      next: lista => this.racunari.set(lista ?? []),
      error: (e: unknown) => {
        this.racunari.set(null);
        this.racunariGreska.set(e instanceof HttpErrorResponse ? toApiError(e).reason : PORUKA_SISTEM);
      },
    });
  }

  /**
   * „Sačuvaj“: greške polja pre slanja. Pošto je `PUT` cela zamena, a strana spisak ne osvežava sama, prvo se čita sveže stanje
   * (`GET ucionice`; učionicu je možda u međuvremenu promenio drugi uređaj): polje koje nastavnik nije dirao šalje svežu vrednost, a
   * smanjenje (bilo koja dimenzija manja od sveže) prvo traži potvrdu sa brojem računara van nove veličine; „Odustani“ vraća svežu
   * veličinu u polja (upisan naziv ostaje). Posle uspeha polja su odgovor servera, pa poruka i nov spisak računara (smanjenje ih je
   * možda zaboravilo).
   */
  protected sacuvaj(): void {
    if (this.radi()) return;
    const u = this.ucionica();
    const naziv = this.naziv().trim();
    const redovi = velicina(this.redovi());
    const kolone = velicina(this.kolone());
    const g: Greske = {
      naziv: naziv ? undefined : NAZIV_OBAVEZAN,
      redovi: redovi === null ? VELICINA_VAN_OPSEGA : undefined,
      kolone: kolone === null ? VELICINA_VAN_OPSEGA : undefined,
    };
    if (g.naziv || g.redovi || g.kolone || redovi === null || kolone === null) {
      this.greske.set(g);
      return;
    }
    this.radi.set('cuva');
    this.api.spisak().pipe(
      // obrisana na drugom uređaju: PUT dobija 404 „Učionica ne postoji.“
      map(lista => lista.find(x => x.id === u.id) ?? u),
      switchMap(sveza => {
        const cmd: UcionicaCmd = {
          naziv: naziv === u.naziv ? sveza.naziv : naziv,
          redovi: redovi === u.redovi ? sveza.redovi : redovi,
          kolone: kolone === u.kolone ? sveza.kolone : kolone,
        };
        return (jeSmanjenje(sveza, cmd) ? potvrdiSmanjenje(this.dialog, this.api, sveza, cmd) : of(true)).pipe(
          switchMap(da => {
            if (da) return this.api.izmeni(u.id, cmd);
            this.vratiVelicinu(sveza);
            return EMPTY;
          }),
        );
      }),
      finalize(() => this.radi.set(null)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: nova => {
        this.naziv.set(nova.naziv);
        this.redovi.set(String(nova.redovi));
        this.kolone.set(String(nova.kolone));
        this.obavestenja.uspeh(`Učionica „${nova.naziv}“ je sačuvana.`);
        this.sacuvana.emit(nova);
        this.ucitajRacunare();
      },
      error: () => undefined, // poruku servera (čitanje, 409, 400) daje globalni snackbar; upisane vrednosti ostaju
    });
  }

  protected zaboravi(r: RacunarInfo): void {
    if (this.potvrdaOtvorena || this.zaboravlja() !== null) return;
    const u = this.ucionica();
    const mesto = this.mesto(r);
    this.potvrdaOtvorena = true;
    ConfirmDialog.otvori(this.dialog, {
      naslov: `Zaboraviti računar sa mesta ${mesto}?`,
      tekst: 'Sledeći student na tom računaru neće biti smešten sam. Kad ga postaviš na mesto, računar ponovo nauči mesto.',
      potvrdi: 'Zaboravi',
      destruktivno: true,
    }).pipe(
      finalize(() => (this.potvrdaOtvorena = false)),
      filter(Boolean),
      switchMap(() => {
        this.zaboravlja.set(r.id);
        return this.api.zaboravi(u.id, r.id).pipe(finalize(() => {
          this.zaboravlja.set(null);
          this.ucitajRacunare(); // i posle greške (npr. 404: već zaboravljen): prikaz je stanje servera
        }));
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => this.obavestenja.uspeh(`Računar sa mesta ${mesto} je zaboravljen.`),
      error: () => undefined, // poruku servera daje globalni snackbar
    });
  }

  /** `disabledInteractive` ne blokira klik, pa isti uslov kao `[disabled]` stoji i ovde. */
  protected obrisi(): void {
    if (this.poslednja() || this.radi() || this.potvrdaOtvorena) return;
    const u = this.ucionica();
    const n = this.racunari()?.length ?? u.racunara;
    this.potvrdaOtvorena = true;
    ConfirmDialog.otvori(this.dialog, {
      naslov: `Obrisati učionicu „${u.naziv}“?`,
      tekst: `Zaboravljaju se računari u njoj (${n}) i sva mesta studenata u njoj, osim na testu koji je u toku (tada se učionica ne briše).`,
      potvrdi: 'Obriši',
      destruktivno: true,
    }).pipe(
      finalize(() => (this.potvrdaOtvorena = false)),
      filter(Boolean),
      switchMap(() => {
        this.radi.set('brise');
        return this.api.obrisi(u.id).pipe(finalize(() => this.radi.set(null)));
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        this.obavestenja.uspeh(`Učionica „${u.naziv}“ je obrisana.`);
        this.obrisana.emit(u);
      },
      error: () => undefined, // 409 (test u toku, poslednja) pokazuje globalni snackbar; kartica ostaje
    });
  }

  private vratiVelicinu(u: UcionicaInfo): void {
    this.redovi.set(String(u.redovi));
    this.kolone.set(String(u.kolone));
  }
}
