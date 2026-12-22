import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';

import { poeniTekst } from '../../../../shared/ui/fajl-test/fajl-nalaz';
import { FajlTestStudentaApi } from '../../data-access/fajl-test/fajl-test.api';
import { ZahtevRezultata } from '../../data-access/fajl-test/fajl-test.models';
import { danIVreme, kljucNacrta, MAX_ZALBA, MIN_ZALBA, razlikaZalbe } from '../../data-access/fajl-test/fajl-test.pravila';
import { porukaGreske } from '../../data-access/nalog.pravila';
import { RezultatTestaStudenta } from '../../data-access/testovi-studenta.models';

/** Žalba na jedan zahtev (spec 7.3): jedna po zahtevu, bez izmene posle slanja; nacrt preživi osvežavanje strane. */
@Component({
  selector: 'app-zalba',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let z = zahtev();
    @if (z.napomena) { <p class="okvir" data-napomena><strong>Napomena nastavnika:</strong> {{ z.napomena }}</p> }
    @if (z.zalba; as za) {
      <div class="okvir" [class.ok]="za.stanje === 'USVOJENA'" [class.ne]="za.stanje === 'ODBIJENA'" role="status" [attr.data-zalba]="za.stanje">
        <p><strong>{{ stanje() }}</strong></p>
        <p class="tiho">„{{ za.tekst }}“</p>
        @if (za.odgovor) { <p><strong>Odgovor nastavnika:</strong> {{ za.odgovor }}</p> }
      </div>
    } @else if (z.mozeZalba) {
      @if (!otvoreno()) {
        <button type="button" class="dugme" (click)="otvoreno.set(true)" data-zalba-otvori>Žalba</button>
      } @else {
        <form class="forma" (submit)="$event.preventDefault(); posalji()">
          <label [for]="id()">Zašto misliš da treba više poena za ovaj zahtev?</label>
          <textarea [id]="id()" rows="4" [attr.maxlength]="max" [value]="tekst()" (input)="unesi($any($event.target).value)"
                    [attr.aria-describedby]="id() + '-o'" data-zalba-tekst></textarea>
          <p class="tiho" [id]="id() + '-o'">Jedna žalba po zahtevu; posle slanja ne može da se menja. {{ duzina() }} / {{ max }}@if (duzina() < min) { , najmanje {{ min }} znakova}</p>
          @if (greska(); as g) { <p class="okvir ne" role="alert" data-zalba-greska>{{ g }}</p> }
          <div class="dugmad">
            <button type="submit" class="dugme glavno" [disabled]="duzina() < min || salje()" data-zalba-posalji>Pošalji žalbu</button>
            <button type="button" class="dugme" [disabled]="salje()" (click)="otvoreno.set(false)">Zatvori</button>
          </div>
        </form>
      }
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 10px; }
    p { margin: 0; overflow-wrap: anywhere; }
    .okvir { display: flex; flex-direction: column; gap: 4px; padding: 8px 12px; border: 1px solid var(--line); border-left: 4px solid var(--primary);
      border-radius: var(--radius-sm); white-space: pre-line; }
    p.okvir { display: block; }
    .ok { border-left-color: var(--ok); }
    .ne { border-left-color: var(--danger); }
    .tiho { color: var(--ink-2); font-size: 14px; }
    .forma { display: flex; flex-direction: column; gap: 8px; animation: pojavi .2s ease; }
    label { font-weight: 600; }
    textarea { box-sizing: border-box; width: 100%; padding: 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface);
      color: var(--ink); font: inherit; resize: vertical; }
    .dugmad { display: flex; flex-wrap: wrap; gap: 8px; }
    .dugme { align-self: flex-start; min-height: 44px; padding: 0 14px; border: 1px solid var(--primary); border-radius: 8px;
      background: var(--surface); color: var(--primary); font: inherit; font-weight: 600; cursor: pointer; }
    .glavno { background: var(--primary); color: var(--primary-ink); }
    .dugme:disabled { opacity: .6; cursor: default; }
    .dugme:focus-visible, textarea:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    @keyframes pojavi { from { opacity: 0; transform: translateY(-4px); } }
    @media (prefers-reduced-motion: reduce) { .forma { animation: none; } }
  `,
})
export class Zalba {
  readonly testId = input.required<number>();
  readonly zahtev = input.required<ZahtevRezultata>();
  readonly poslata = output<RezultatTestaStudenta>();

  protected readonly min = MIN_ZALBA;
  protected readonly max = MAX_ZALBA;
  private readonly api = inject(FajlTestStudentaApi);
  private readonly pretplate = new Subscription();
  protected readonly tekst = signal('');
  protected readonly otvoreno = signal(false);
  protected readonly salje = signal(false);
  protected readonly greska = signal<string | null>(null);
  protected readonly duzina = computed(() => this.tekst().trim().length);
  private readonly rb = computed(() => this.zahtev().rb);
  protected readonly id = computed(() => `zalba-${this.rb()}`);
  protected readonly stanje = computed(() => {
    const z = this.zahtev().zalba;
    if (!z) return '';
    if (z.stanje === 'PODNETA') return `Žalba poslata ${danIVreme(z.podneta)}`;
    if (z.stanje === 'ODBIJENA') return 'Odbijena';
    const r = razlikaZalbe(z);
    return r === null ? 'Usvojena' : `Usvojena: ${r >= 0 ? '+' : ''}${poeniTekst(r)} p`;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.pretplate.unsubscribe());
    effect(() => {
      const k = kljucNacrta(this.testId(), this.rb());
      untracked(() => {
        const nacrt = citaj(k);
        this.tekst.set(nacrt);
        this.otvoreno.set(nacrt !== '');
        this.greska.set(null);
      });
    });
  }

  protected unesi(v: string): void {
    this.tekst.set(v);
    try {
      const k = kljucNacrta(this.testId(), this.rb());
      if (v) sessionStorage.setItem(k, v);
      else sessionStorage.removeItem(k);
    } catch {
      // bez skladišta nacrt živi dok je strana otvorena
    }
  }

  protected posalji(): void {
    if (this.salje() || this.duzina() < MIN_ZALBA) return;
    this.salje.set(true);
    this.greska.set(null);
    this.pretplate.add(this.api.zalba(this.testId(), this.rb(), this.tekst().trim()).subscribe({
      next: r => {
        this.salje.set(false);
        this.unesi('');
        this.poslata.emit(r);
      },
      error: (e: unknown) => {
        this.salje.set(false);
        this.greska.set(porukaGreske(e));
      },
    }));
  }
}

function citaj(k: string): string {
  try {
    return sessionStorage.getItem(k) ?? '';
  } catch {
    return '';
  }
}
