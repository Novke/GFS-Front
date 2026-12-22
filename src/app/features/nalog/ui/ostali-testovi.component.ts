import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';

import { TestoviStudentaApi } from '../data-access/testovi-studenta.api';
import { TestNaNalogu } from '../data-access/testovi-studenta.models';
import { CEKAONICA_MS, imaDrugihTestova } from '../data-access/testovi-studenta.pravila';
import { IzborTesta } from './izbor-testa.component';

/**
 * Ostali otvoreni testovi ispod čekaonice na računaru: student u čekaonici jednog testa vidi i druge i prelazi na pokrenut. Pita
 * spisak na {@link CEKAONICA_MS}. Drugi test koji studentu već teče (npr. nastavnik ga je vratio u rad) otvara sam. Bez drugih
 * nepredatih testova ne crta ništa.
 */
@Component({
  selector: 'app-ostali-testovi',
  imports: [IzborTesta],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (ostali().length) {
      <section aria-labelledby="ostali-testovi" data-ostali-testovi>
        <h2 id="ostali-testovi">Ostali testovi</h2>
        <p>Možeš da počneš i drugi test. Ovaj te onda čeka: vreme ti kreće tek kad u njega ponovo uđeš.</p>
        <app-izbor-testa [testovi]="ostali()" (odbijen)="upit()" />
      </section>
    }
  `,
  styles: `
    section { max-width: 560px; padding: 20px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); }
    h2 { margin: 0 0 8px; font-size: 20px; }
    p { margin: 0 0 12px; }
  `,
})
export class OstaliTestovi {
  /** Test čija je čekaonica na ekranu. */
  readonly trenutni = input.required<number>();

  private readonly api = inject(TestoviStudentaApi);
  private readonly router = inject(Router);
  private readonly dokument = inject(DOCUMENT);
  private zahtev?: Subscription;
  protected readonly ostali = signal<TestNaNalogu[]>([]);

  constructor() {
    const tajmer = setInterval(() => {
      if (this.dokument.visibilityState !== 'hidden') this.upit();
    }, CEKAONICA_MS);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(tajmer);
      this.zahtev?.unsubscribe();
    });
    this.upit();
  }

  protected upit(): void {
    if (this.zahtev && !this.zahtev.closed) return;
    this.zahtev = this.api.testovi().subscribe({
      next: l => {
        const trenutni = this.trenutni();
        const lista = l ?? [];
        const tece = lista.find(t => t.testId !== trenutni && t.faza === 'U_TOKU');
        if (tece && !lista.some(t => t.testId === trenutni && t.faza === 'U_TOKU')) {
          void this.router.navigateByUrl(`/student/test/${tece.testId}`, { replaceUrl: true });
          return;
        }
        this.ostali.set(imaDrugihTestova(lista, trenutni) ? lista.filter(t => t.testId !== trenutni) : []);
      },
      error: () => undefined, // istekla sesija i prekid veze: strana testa ih vidi na svom čitanju stanja
    });
  }
}
