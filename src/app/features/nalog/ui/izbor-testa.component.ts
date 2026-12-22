import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';

import { DatumPipe } from '../../../shared/util/datum.pipe';
import { porukaGreske, razlogServera } from '../data-access/nalog.pravila';
import { TestoviStudentaApi } from '../data-access/testovi-studenta.api';
import { PORUKA_DRUGI_UREDJAJ, TestNaNalogu } from '../data-access/testovi-studenta.models';
import { dugmeNaIzboru, stanjeNaIzboru } from '../data-access/testovi-studenta.pravila';

/**
 * Spisak otvorenih testova studenta sa stanjem i dugmetom „Počni“ na pokrenutim (strana izbora na računaru i čekaonica). Klik
 * ulazi u test na serveru (čekaonica drugog testa se tada oslobađa), pa otvara njegovu stranu; test sa ulaznim kodom samo otvara
 * stranu, gde se kod kuca. Odbijen ulaz (npr. drugi test upravo teče) piše razlog i javlja roditelju da pročita spisak.
 */
@Component({
  selector: 'app-izbor-testa',
  imports: [DatumPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="uputstvo" role="status" data-izbor-uputstvo>{{ uputstvo() }}</p>
    @if (greska(); as g) { <p class="poruka" role="alert" data-izbor-greska>{{ g }}</p> }
    <ul>
      @for (t of testovi(); track t.testId) {
        @let dugme = dugmeNaIzboru(t);
        <li [class.spreman]="dugme" [attr.data-izbor]="t.testId">
          <div class="opis">
            <strong>{{ t.naziv }}</strong>
            <span class="tiho">{{ t.predmet }} · {{ t.datum | datum }} · {{ t.trajanjeMin }} min</span>
            <span class="stanje" data-stanje>{{ stanjeNaIzboru(t) }}</span>
          </div>
          @if (dugme) {
            <button type="button" [attr.aria-label]="dugme + ': ' + t.naziv" [attr.aria-disabled]="ulazi() || null" (click)="pocni(t)" data-pocni>{{ dugme }}</button>
          }
        </li>
      }
    </ul>
  `,
  styles: `
    .uputstvo { margin: 0 0 12px; font-weight: 600; }
    .poruka { margin: 0 0 12px; padding: 12px 16px; border: 1px solid var(--danger); border-radius: var(--radius-sm); background: var(--danger-soft); }
    ul { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
    li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 16px;
      border: 1px solid var(--line); border-radius: var(--radius-sm); }
    .spreman { border: 2px solid var(--primary); }
    .opis { display: grid; gap: 2px; min-width: 0; overflow-wrap: anywhere; }
    .tiho { color: var(--ink-2); font-size: 14px; }
    .stanje { font-size: 14px; font-weight: 600; }
    button { min-height: 48px; padding: 0 20px; border: 1px solid var(--primary); border-radius: 8px; background: var(--primary);
      color: var(--primary-ink); font: inherit; font-weight: 600; cursor: pointer; }
    button:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    button[aria-disabled] { opacity: .6; }
  `,
})
export class IzborTesta {
  readonly testovi = input.required<readonly TestNaNalogu[]>();
  readonly odbijen = output<void>();

  private readonly api = inject(TestoviStudentaApi);
  private readonly router = inject(Router);
  private zahtev?: Subscription;

  protected readonly ulazi = signal(false);
  protected readonly greska = signal<string | null>(null);
  protected readonly dugmeNaIzboru = dugmeNaIzboru;
  protected readonly stanjeNaIzboru = stanjeNaIzboru;
  protected readonly uputstvo = computed(() => {
    const spremni = this.testovi().filter(t => dugmeNaIzboru(t)).map(t => t.naziv);
    return spremni.length ? `Možeš da počneš: ${spremni.join(', ')}.` : 'Sačekaj da nastavnik pokrene test.';
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.zahtev?.unsubscribe());
  }

  protected pocni(t: TestNaNalogu): void {
    if (this.ulazi()) return;
    if (t.trebaKod) {
      this.otvori(t.testId);
      return;
    }
    this.ulazi.set(true);
    this.greska.set(null);
    this.zahtev = this.api.udji(t.testId, { kod: null, preuzmi: false }).subscribe({
      next: () => this.otvori(t.testId),
      error: (e: unknown) => {
        this.ulazi.set(false);
        if (razlogServera(e) === PORUKA_DRUGI_UREDJAJ) {
          this.otvori(t.testId); // strana testa nudi „Nastavi na ovom računaru“
          return;
        }
        this.greska.set(porukaGreske(e));
        this.odbijen.emit();
      },
    });
  }

  private otvori(testId: number): void {
    void this.router.navigateByUrl(`/student/test/${testId}`, { replaceUrl: true });
  }
}
