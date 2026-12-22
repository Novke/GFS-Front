import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { Subscription, catchError, from, map, mergeMap, of } from 'rxjs';

import { NotificationStore } from '../../../../core/state/notification.store';
import { poeniTekst } from '../../../../shared/ui/fajl-test/fajl-nalaz';
import { brojStudenataTekst, sRecju } from '../../../../shared/util/mnozina';
import { FajlTestApi } from '../../data-access/fajl-test/fajl-test.api';
import { PregledFajlTesta, ZahtevPrimerka } from '../../data-access/fajl-test/fajl-test.models';
import { GrupaNalaza, grupeNalaza, imaPregled, imePrezime, razlogGreske, rucniPoeni } from '../../data-access/fajl-test/fajl-test.pravila';

/** Svi studenti za jedan zahtev, po istom nalazu, da se ista greška oceni isto (spec 8.4). */
@Component({
  selector: 'app-po-zahtevu',
  imports: [MatButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 data-po-zahtevu>{{ zahtev()?.rb }}. {{ zahtev()?.naziv }} <span class="tiho">do {{ poeni(zahtev()?.maxPoena) }} p</span></h2>
    @if (ucitava()) { <p class="tiho" role="status">Učitavam nalaze…</p> }
    @if (neucitano()) { <p class="greska" role="alert">Nalazi nisu učitani za {{ zaStudenata(neucitano()) }}; oni su grupisani samo po poenima.</p> }
    @if (greska(); as g) { <p class="greska" role="alert" data-grupa-greska>{{ g }}</p> }
    @for (g of grupe(); track g.kljuc) {
      <section class="grupa" data-grupa-nalaza>
        <h3>{{ poeni(g.celija.poeni) }} p · {{ studenata(g.studenti.length) }}</h3>
        @for (o of g.opis; track o) { <p>{{ o }}</p> }
        <p class="imena">
          @for (s of g.studenti; track s.primerakId) {
            <button type="button" (click)="otvori.emit(s.primerakId)">{{ ime(s.student) }}@if (rucno(s.primerakId) !== null) { (ručno {{ poeni(rucno(s.primerakId)) }}) }</button>
          }
        </p>
        <div class="red">
          <label>Ručni poeni <input inputmode="decimal" autocomplete="off" [value]="unos()[g.kljuc]?.poeni ?? ''" (input)="upisi(g.kljuc, { poeni: $any($event.target).value })" data-grupa-poeni /></label>
          <label class="siroko">Napomena <input maxlength="1000" autocomplete="off" [value]="unos()[g.kljuc]?.napomena ?? ''" (input)="upisi(g.kljuc, { napomena: $any($event.target).value })" data-grupa-napomena /></label>
          <button matButton="outlined" type="button" [disabled]="radi() || ucitava() || !bezRucnih(g).length" (click)="oceni(g)" data-oceni-grupu>
            Upiši za {{ zaStudenata(bezRucnih(g).length) }}
          </button>
        </div>
      </section>
    } @empty { <p>Nema predatih radova.</p> }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 12px; }
    h2, h3, p { margin: 0; }
    h2 { font-size: 20px; }
    h3 { font-size: 16px; }
    .tiho { color: var(--ink-2); font-size: 14px; font-weight: 400; }
    .grupa { display: flex; flex-direction: column; gap: 8px; padding: 12px 16px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); }
    .imena { display: flex; flex-wrap: wrap; gap: 4px 12px; }
    .imena button { min-height: 32px; padding: 0; border: 0; background: none; color: var(--primary); font: inherit; text-decoration: underline; cursor: pointer; }
    .red { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px; }
    label { display: flex; flex-direction: column; gap: 2px; width: 120px; color: var(--ink-2); font-size: 13px; }
    .siroko { flex: 1 1 200px; }
    input { box-sizing: border-box; width: 100%; min-height: 40px; padding: 6px 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); color: var(--ink); font: inherit; }
    .greska { padding: 8px 12px; border: 1px solid var(--danger); border-radius: var(--radius-sm); }
  `,
})
export class PoZahtevu {
  readonly testId = input.required<number>();
  readonly pregled = input.required<PregledFajlTesta>();
  readonly rb = input.required<number>();
  readonly otvori = output<number>();
  readonly izmenjen = output<PregledFajlTesta>();

  private readonly api = inject(FajlTestApi);
  private readonly poruke = inject(NotificationStore);
  private readonly nalazi = signal<ReadonlyMap<number, ZahtevPrimerka>>(new Map());
  protected readonly ucitava = signal(false);
  protected readonly neucitano = signal(0);
  protected readonly radi = signal(false);
  protected readonly greska = signal<string | null>(null);
  protected readonly unos = signal<Record<string, { poeni: string; napomena: string }>>({});
  protected readonly zahtev = computed(() => this.pregled().zahtevi.find(z => z.rb === this.rb()));
  protected readonly grupe = computed(() => grupeNalaza(this.pregled(), this.rb(), this.nalazi()));
  protected readonly poeni = poeniTekst;
  protected readonly ime = imePrezime;
  protected readonly studenata = brojStudenataTekst;
  protected readonly zaStudenata = (n: number) => sRecju(n, 'studenta', 'studenta', 'studenata');
  private zahtevi?: Subscription;

  constructor() {
    effect(onCleanup => {
      const [t, rb] = [this.testId(), this.rb()];
      untracked(() => {
        this.unos.set({});
        this.ucitaj(t, rb);
      });
      onCleanup(() => this.zahtevi?.unsubscribe());
    });
  }

  /** Pregled nosi samo udeo zahteva; stavke su u primerku, pa se čitaju po četiri. */
  private ucitaj(testId: number, rb: number): void {
    const mapa = new Map<number, ZahtevPrimerka>();
    this.nalazi.set(mapa);
    this.ucitava.set(true);
    this.neucitano.set(0);
    this.zahtevi = from(this.pregled().studenti.filter(imaPregled)).pipe(
      mergeMap(s => this.api.primerak(testId, s.primerakId, { tiho: true }).pipe(map(p => p.zahtevi.find(z => z.rb === rb) ?? null), catchError(() => of(null)),
        map(z => ({ id: s.primerakId, z }))), 4),
    ).subscribe({
      next: ({ id, z }) => { if (z) mapa.set(id, z); else this.neucitano.update(n => n + 1); },
      complete: () => { this.nalazi.set(new Map(mapa)); this.ucitava.set(false); },
    });
  }

  protected rucno(pid: number): number | null {
    return this.pregled().studenti.find(s => s.primerakId === pid)?.zahtevi.find(z => z.rb === this.rb())?.rucniPoeni ?? null;
  }

  protected bezRucnih(g: GrupaNalaza): number[] {
    return g.studenti.map(s => s.primerakId).filter(id => this.rucno(id) === null);
  }

  protected upisi(kljuc: string, p: Partial<{ poeni: string; napomena: string }>): void {
    this.unos.update(u => ({ ...u, [kljuc]: { ...(u[kljuc] ?? { poeni: '', napomena: '' }), ...p } }));
  }

  protected oceni(g: GrupaNalaza): void {
    const max = this.zahtev()?.maxPoena ?? 0;
    const u = this.unos()[g.kljuc];
    const n = rucniPoeni(u?.poeni ?? '', max);
    if (n === null || n === undefined) {
      this.greska.set(`Upiši poene od 0 do ${poeniTekst(max)}, u koracima od 0,25.`);
      return;
    }
    this.greska.set(null);
    this.radi.set(true);
    this.api.oceniGrupu(this.testId(), this.rb(), { primerakIds: this.bezRucnih(g), rucniPoeni: n, napomena: u?.napomena.trim() || null }, { tiho: true }).subscribe({
      next: p => { this.radi.set(false); this.poruke.uspeh('Poeni su upisani grupi.'); this.izmenjen.emit(p); },
      error: (e: unknown) => { this.radi.set(false); this.greska.set(razlogGreske(e)); },
    });
  }
}
