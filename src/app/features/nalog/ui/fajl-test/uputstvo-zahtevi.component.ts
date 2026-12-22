import { ChangeDetectionStrategy, Component, computed, effect, input, signal, untracked } from '@angular/core';

import { renderMarkdown } from '../../../uzivo/ui/markdown';
import { FajlPolaganja } from '../../data-access/fajl-test/fajl-test.models';
import { formatPoena } from '../../data-access/testovi-studenta.pravila';

/**
 * Uputstvo i zahtevi tokom rada (spec 7.2). Kvačica precrtava zahtev koji je student uradio: samo njemu, u `localStorage` po testu i
 * studentu; serveru se ne šalje i ne znači da je zahtev tačan.
 */
@Component({
  selector: 'app-uputstvo-zahtevi',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let f = fajl();
    <section>
      <h2>Uputstvo</h2>
      <div class="uputstvo" [innerHTML]="uputstvo()" data-uputstvo></div>
    </section>
    <section>
      <div class="glava">
        <h2>Zahtevi</h2>
        <span class="tiho" data-uradjeno>obeležio si {{ uradjeni().size }} od {{ f.zahtevi.length }}</span>
      </div>
      <ol>
        @for (z of f.zahtevi; track z.rb) {
          <li [class.uradjen]="uradjeni().has(z.rb)" [attr.data-zahtev-rada]="z.rb">
            <label>
              <input type="checkbox" [checked]="uradjeni().has(z.rb)" (change)="promeni(z.rb)" />
              <span class="tekst">
                <span class="naziv">{{ z.rb }}. {{ z.naziv }}@if (z.zvezdica) { <span class="zvezda" title="Za višu ocenu" aria-hidden="true"> ★</span><span class="sr"> za višu ocenu</span> }</span>
                <span class="opis">{{ z.opis }}</span>
              </span>
            </label>
            <span class="poeni">{{ poeni(z.poeni) }} p</span>
          </li>
        }
      </ol>
    </section>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 20px; }
    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    h2 { margin: 0; font-size: 18px; }
    section { display: flex; flex-direction: column; gap: 10px; }
    .uputstvo { font-size: 16px; line-height: 1.5; overflow-wrap: anywhere; }
    .glava { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 12px; }
    .tiho { color: var(--ink-2); font-size: 14px; }
    ol { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
    li { display: flex; align-items: flex-start; gap: 12px; padding: 10px 12px; border: 1px solid var(--line); border-left: 4px solid var(--line);
      border-radius: var(--radius-sm); transition: border-color .2s ease; }
    li.uradjen { border-left-color: var(--primary); }
    label { display: flex; flex: 1; gap: 12px; min-width: 0; cursor: pointer; }
    input { flex: none; width: 22px; height: 22px; margin: 1px 0 0; accent-color: var(--primary); }
    input:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    .tekst { display: flex; flex-direction: column; gap: 2px; min-width: 0; overflow-wrap: anywhere; }
    .naziv { font-weight: 600; }
    .uradjen .naziv { text-decoration: line-through; }
    .opis { color: var(--ink-2); }
    .zvezda { color: var(--star); }
    .poeni { flex: none; font-family: var(--font-mono); }
  `,
})
export class UputstvoZahtevi {
  readonly fajl = input.required<FajlPolaganja>();
  /** Ključ u `localStorage` (test i student). */
  readonly kljuc = input.required<string>();

  protected readonly poeni = formatPoena;
  private readonly izvor = computed(() => this.fajl().uputstvo);
  protected readonly uputstvo = computed(() => renderMarkdown(this.izvor()));
  protected readonly uradjeni = signal<ReadonlySet<number>>(new Set());

  constructor() {
    effect(() => {
      const k = this.kljuc();
      untracked(() => this.uradjeni.set(procitaj(k)));
    });
  }

  protected promeni(rb: number): void {
    const s = new Set(this.uradjeni());
    if (!s.delete(rb)) s.add(rb);
    this.uradjeni.set(s);
    try {
      localStorage.setItem(this.kljuc(), JSON.stringify([...s]));
    } catch {
      // bez skladišta: kvačice žive dok je strana otvorena
    }
  }
}

function procitaj(kljuc: string): ReadonlySet<number> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(kljuc) ?? '[]');
    return new Set(Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : []);
  } catch {
    return new Set();
  }
}
