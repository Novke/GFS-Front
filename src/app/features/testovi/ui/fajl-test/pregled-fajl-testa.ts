import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, filter } from 'rxjs';

import { JE_ID } from '../../../../core/route-matchers';
import { NotificationStore } from '../../../../core/state/notification.store';
import { poeniTekst, tonZahteva, vazeciPoeni } from '../../../../shared/ui/fajl-test/fajl-nalaz';
import { ErrorPanel, SkeletonRows } from '../../../../shared/ui/list-states';
import { sRecju } from '../../../../shared/util/mnozina';
import { FajlTestApi } from '../../data-access/fajl-test/fajl-test.api';
import { CelijaPregleda, FajlOnlineTesta, PregledFajlTesta, StudentPregleda } from '../../data-access/fajl-test/fajl-test.models';
import { NacrtOcene, filtrirani, imaPregled, imePrezime, nepotpunZbir, oznakeReda, razlogGreske, sledecaZalba } from '../../data-access/fajl-test/fajl-test.pravila';
import { OceniPonovoDialog } from './oceni-ponovo.dialog';
import { PoZahtevu } from './po-zahtevu';
import { RadUPregledu } from './rad-u-pregledu';

/**
 * Tab **Pregled** testa sa fajlom (spec 8.4): tabela studenti × zahtevi, rad jednog studenta (`?rad=<primerak>`) i jedan zahtev kroz sve
 * studente (`?zahtev=<rb>`). Šta je otvoreno stoji u adresi, pa „Nazad“ i osvežavanje rade.
 */
@Component({
  selector: 'app-pregled-fajl-testa',
  imports: [ErrorPanel, MatButton, MatCheckbox, PoZahtevu, RadUPregledu, SkeletonRows],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (greska(); as g) {
      <app-error-panel naslov="Pregled nije učitan." [poruka]="g" (ponovo)="ucitaj()" />
    } @else if (pregled(); as p) {
      <div class="traka">
        @if (rad() !== null || zahtev() !== null) {
          <button matButton="outlined" type="button" (click)="idi({ rad: null, zahtev: null })" data-nazad-na-tabelu>← Svi studenti</button>
        }
        <strong data-zalbe-ukupno [class.ima]="p.zalbeOtvorene > 0">Žalbe: {{ nereseno(p.zalbeOtvorene) }}</strong>
        @if (zahtev() === null) {
          <mat-checkbox [checked]="samoZalbe()" (change)="samoZalbe.set($event.checked)" data-samo-zalbe>Samo sa žalbama</mat-checkbox>
          <mat-checkbox [checked]="samoOznake()" (change)="samoOznake.set($event.checked)" data-samo-oznake>Samo sa oznakom</mat-checkbox>
        }
        <span class="razmak"></span>
        @if (rad() !== null) {
          <button matButton type="button" [disabled]="!susedi().pre" (click)="otvoriRad(susedi().pre, true)" data-prethodni>← Prethodni</button>
          <button matButton type="button" [disabled]="!susedi().posle" (click)="otvoriRad(susedi().posle, true)" data-sledeci>Sledeći →</button>
          <button matButton type="button" [disabled]="!sledecaZalba()" (click)="otvoriRad(sledecaZalba(), true)" data-sledeca-zalba>Sledeća žalba</button>
        } @else {
          <button matButton="outlined" type="button" (click)="oceniPonovo()" data-oceni-ponovo>Oceni ponovo</button>
        }
      </div>
      @if (rad(); as pid) {
        <app-rad-u-pregledu [testId]="testId()" [primerakId]="pid" [(nacrti)]="nacrti" (izmenjen)="osvezi(); promena.emit()" />
      } @else if (zahtev(); as rb) {
        <app-po-zahtevu [testId]="testId()" [pregled]="p" [rb]="rb" (otvori)="otvoriRad($event)" (izmenjen)="pregled.set($event); promena.emit()" />
      } @else {
        <div class="okvir" tabindex="0" role="region" aria-label="Pregled po studentima">
          <table>
            <thead><tr>
              <th scope="col">Student</th>
              @for (z of p.zahtevi; track z.rb) {
                <th scope="col"><button type="button" (click)="idi({ zahtev: z.rb, rad: null })" [attr.data-kolona]="z.rb"
                    [attr.aria-label]="'Po zahtevu ' + z.rb + ': ' + z.naziv">{{ z.rb }}. <span class="naziv">{{ z.naziv }}</span></button></th>
              }
              <th scope="col">Zbir</th><th scope="col">Oznake</th><th scope="col">Žalbe</th>
            </tr></thead>
            <tbody>
              @for (s of red(); track s.primerakId) {
                <tr [attr.data-red]="s.primerakId" (click)="otvoriRad(s.primerakId)">
                  <th scope="row"><button type="button" (click)="$event.stopPropagation(); otvoriRad(s.primerakId)">{{ ime(s.student) }}</button></th>
                  @for (z of p.zahtevi; track z.rb) {
                    @let c = celija(s, z.rb);
                    <td>@if (c && ima(s)) { <span class="celija" [class]="ton(c, z.maxPoena)">{{ vazeci(c) === null ? '?' : poeni(vazeci(c)) }}@if (c.rucniPoeni !== null) {<span title="ručni poeni">*<span class="sr"> ručno</span></span>}</span> } @else { — }</td>
                  }
                  <td class="zbir">{{ ima(s) ? poeni(s.poeni) : '—' }}@if (ima(s) && nepotpun(s)) { <span class="tiho razdvojen">nepotpuno</span> }</td>
                  <td>@for (o of oznake(s); track o) { <span class="znak">⚠ {{ o }}</span> } @empty { @if (s.stanje !== 'PREDAO') { <span class="tiho">nije predao</span> } }</td>
                  <td>@if (s.zalbeOtvorene) { <strong class="ima">{{ s.zalbeOtvorene }}</strong> } @else { 0 }</td>
                </tr>
              } @empty { <tr><td [attr.colspan]="p.zahtevi.length + 4">Nema studenata za ovaj filter.</td></tr> }
            </tbody>
          </table>
        </div>
      }
    } @else {
      <app-skeleton-rows [redovi]="6" />
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 14px; }
    .traka { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; }
    .razmak { flex: 1; }
    .ima { color: var(--warn); }
    .okvir { overflow-x: auto; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); }
    .okvir:focus-visible { outline: 3px solid var(--focus); }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { padding: 6px 8px; border-bottom: 1px solid var(--line); text-align: left; vertical-align: middle; }
    thead th { vertical-align: bottom; }
    tbody tr { cursor: pointer; }
    tbody tr:hover { box-shadow: inset 3px 0 0 var(--primary); }
    th button { min-height: 32px; padding: 2px 0; border: 0; background: none; color: var(--primary); font: inherit; font-weight: 600; text-align: left; cursor: pointer; }
    th button:focus-visible { outline: 3px solid var(--focus); }
    .naziv { font-weight: 400; }
    .celija { --ton: var(--muted); display: inline-block; min-width: 44px; padding: 2px 6px; border: 2px solid var(--ton); border-radius: 6px;
      font-family: var(--font-mono); text-align: center; }
    .pun { --ton: var(--ok); }
    .deo { --ton: var(--warn); }
    .nula { --ton: var(--danger); }
    .zbir { font-family: var(--font-mono); font-weight: 700; white-space: nowrap; }
    .tiho { color: var(--ink-2); font-family: var(--font-body, inherit); font-size: 12.5px; font-weight: 400; }
    .razdvojen { margin-left: 6px; }
    .znak { display: inline-block; margin: 1px 4px 1px 0; padding: 0 6px; border: 1px solid var(--danger); border-radius: 999px; color: var(--danger); font-size: 12.5px; font-weight: 700; white-space: nowrap; }
    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  `,
})
export class PregledFajlTestaComponent {
  readonly testId = input.required<number>();
  readonly fajl = input.required<FajlOnlineTesta>();
  /** Poeni ili pravila testa su promenjeni. */
  readonly promena = output<void>();

  private readonly api = inject(FajlTestApi);
  private readonly dialog = inject(MatDialog);
  private readonly poruke = inject(NotificationStore);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly unistenje = inject(DestroyRef);
  private readonly upit = toSignal(this.ruta.queryParamMap, { initialValue: this.ruta.snapshot.queryParamMap });
  protected readonly rad = computed(() => idIz(this.upit().get('rad')));
  protected readonly zahtev = computed(() => idIz(this.upit().get('zahtev')));
  protected readonly pregled = signal<PregledFajlTesta | null>(null);
  protected readonly greska = signal<string | null>(null);
  protected readonly samoZalbe = signal(false);
  protected readonly samoOznake = signal(false);
  protected readonly nacrti = signal<Record<string, NacrtOcene>>({});
  protected readonly red = computed(() => {
    const p = this.pregled();
    return p ? filtrirani(p, { zalbe: this.samoZalbe(), oznake: this.samoOznake() }) : [];
  });
  protected readonly susedi = computed(() => {
    const r = this.red();
    const i = r.findIndex(s => s.primerakId === this.rad());
    return { pre: i > 0 ? r[i - 1].primerakId : null, posle: r[i + 1]?.primerakId ?? null };
  });
  protected readonly sledecaZalba = computed(() => {
    const id = sledecaZalba(this.red(), this.rad());
    return id === this.rad() ? null : id;
  });
  protected readonly nereseno = (n: number) => sRecju(n, 'nerešena', 'nerešene', 'nerešenih');
  protected readonly poeni = poeniTekst;
  protected readonly ime = imePrezime;
  protected readonly vazeci = vazeciPoeni;
  protected readonly oznake = oznakeReda;
  protected readonly ima = imaPregled;
  protected readonly nepotpun = nepotpunZbir;
  private zahtevPregleda?: Subscription;

  constructor() {
    effect(onCleanup => {
      this.testId();
      untracked(() => this.ucitaj());
      onCleanup(() => this.zahtevPregleda?.unsubscribe());
    });
  }

  protected ucitaj(): void {
    this.pregled.set(null);
    this.greska.set(null);
    this.osvezi();
  }

  protected osvezi(): void {
    this.zahtevPregleda?.unsubscribe();
    this.zahtevPregleda = this.api.pregled(this.testId(), { tiho: true }).subscribe({
      next: p => this.pregled.set(p),
      error: (e: unknown) => (this.pregled() ? this.poruke.greska('Tabela nije osvežena.') : this.greska.set(razlogGreske(e))),
    });
  }

  protected celija(s: StudentPregleda, rb: number): CelijaPregleda | undefined {
    return s.zahtevi.find(z => z.rb === rb);
  }

  protected ton(c: CelijaPregleda, maxPoena: number): string {
    return tonZahteva({ ...c, maxPoena });
  }

  protected otvoriRad(id: number | null, zameni = false): void {
    if (id !== null) this.idi({ rad: id, zahtev: null }, zameni);
  }

  protected idi(p: { rad: number | null; zahtev: number | null }, replaceUrl = false): void {
    void this.router.navigate([], { relativeTo: this.ruta, queryParams: { tab: 'pregled', ...p }, queryParamsHandling: 'merge', replaceUrl });
  }

  protected oceniPonovo(): void {
    OceniPonovoDialog.otvori(this.dialog, { testId: this.testId(), fajl: this.fajl() })
      .pipe(filter(Boolean), takeUntilDestroyed(this.unistenje)).subscribe(() => {
        this.poruke.uspeh('Radovi su ponovo ocenjeni.');
        this.osvezi();
        this.promena.emit();
      });
  }
}

function idIz(v: string | null): number | null {
  return v !== null && JE_ID.test(v) ? Number(v) : null;
}
