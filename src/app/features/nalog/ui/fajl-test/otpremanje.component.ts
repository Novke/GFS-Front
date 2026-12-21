import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

import { velicinaFajla } from '../../../../shared/util/fajlovi';
import { OtpremljenFajl, VrstaPredatog } from '../../data-access/fajl-test/fajl-test.models';
import { vremeIzIso } from '../../data-access/testovi-studenta.pravila';

/** Mesto za biranje ili prevlačenje jednog fajla, sa stanjem poslednjeg primljenog (spec 7.2). Bez HTTP-a. */
@Component({
  selector: 'app-otpremanje',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="zona" [class.nad]="nad()" (dragover)="prevlaci($event, true)" (dragleave)="nad.set(false)" (drop)="spusti($event)"
         [attr.data-zona]="vrsta()">
      <label class="dugme" [class.glavno]="glavno()" [class.iskljuceno]="iskljuceno()">
        {{ salje() ? 'Šaljem… ' + napredak() + ' %' : primljen() ? 'Otpremi noviji ' + ime() : 'Izaberi ' + ime() }}
        <input type="file" [accept]="vrsta() === 'PDF' ? '.pdf,application/pdf' : '.docx'" [disabled]="iskljuceno()"
               [attr.aria-label]="vrsta() === 'PDF' ? 'Otpremi PDF' : 'Otpremi Word fajl'" [attr.data-fajl]="vrsta()"
               (change)="izabran($event)" />
      </label>
      <span class="tiho">ili ga prevuci ovde</span>
      @if (salje()) {
        <progress max="100" [value]="napredak()" aria-label="Slanje fajla"></progress>
      }
    </div>
    <div role="status" aria-live="polite">
      @if (primljen(); as f) {
        <p class="primljen" [attr.data-primljen]="vrsta()">
          <strong>✓ {{ f.naziv }}</strong> · {{ velicina(f.velicina) }}<br />
          @if (f.izmenjenKodStudenta) { sačuvan {{ vreme(f.izmenjenKodStudenta) }} · }primljen {{ vreme(f.otpremljen) }}
        </p>
      }
      @if (upozorenje(); as u) { <p class="baner paznja" data-upozorenje-fajla>{{ u }}</p> }
    </div>
    @if (greska(); as g) {
      <div class="baner greska" role="alert" data-greska-fajla>
        <p>{{ g }}</p>
        @if (primljen()) { <p>I dalje važi prethodno primljen fajl.</p> }
        @if (mozePonovo()) { <button type="button" class="dugme" (click)="ponovi.emit()" data-posalji-ponovo>Pošalji ponovo</button> }
      </div>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 8px; }
    p { margin: 0; overflow-wrap: anywhere; }
    .zona { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 12px; border: 2px dashed var(--line);
      border-radius: var(--radius-sm); transition: border-color .15s ease; }
    .zona.nad { border-color: var(--primary); }
    .dugme { position: relative; display: inline-flex; align-items: center; min-height: 44px; padding: 0 14px; border: 1px solid var(--primary);
      border-radius: 8px; background: var(--surface); color: var(--primary); font: inherit; font-weight: 600; cursor: pointer; }
    .dugme.glavno { background: var(--primary); color: var(--primary-ink); }
    .dugme.iskljuceno { opacity: .6; cursor: default; }
    .dugme:has(input:focus-visible), button.dugme:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    input { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: inherit; font-size: 0; }
    progress { width: 100%; accent-color: var(--primary); }
    .tiho { color: var(--ink-2); font-size: 14px; }
    .primljen { padding: 8px 12px; border: 1px solid var(--line); border-left: 4px solid var(--ok); border-radius: var(--radius-sm); }
    .baner { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 10px 12px; border: 1px solid var(--line);
      border-left: 4px solid var(--warn); border-radius: var(--radius-sm); }
    .paznja { margin-top: 8px; }
    .greska { border-color: var(--danger); }
  `,
})
export class Otpremanje {
  readonly vrsta = input.required<VrstaPredatog>();
  readonly primljen = input.required<OtpremljenFajl | null>();
  readonly salje = input(false);
  readonly napredak = input(0);
  readonly iskljuceno = input(false);
  readonly glavno = input(false);
  readonly greska = input<string | null>(null);
  readonly upozorenje = input<string | null>(null);
  readonly mozePonovo = input(false);
  readonly izbor = output<File>();
  readonly ponovi = output<void>();

  protected readonly nad = signal(false);
  protected readonly velicina = velicinaFajla;
  protected readonly vreme = (iso: string) => vremeIzIso(iso, false);

  protected ime(): string {
    return this.vrsta() === 'PDF' ? 'PDF' : 'fajl';
  }

  protected izabran(e: Event): void {
    const polje = e.target as HTMLInputElement;
    const f = polje.files?.[0];
    if (f) this.izbor.emit(f);
    // isti fajl mora moći da se izabere ponovo (sačuvan u Wordu pod istim imenom)
    polje.value = '';
  }

  protected prevlaci(e: DragEvent, nad: boolean): void {
    e.preventDefault();
    this.nad.set(nad && !this.iskljuceno());
  }

  protected spusti(e: DragEvent): void {
    e.preventDefault();
    this.nad.set(false);
    const f = e.dataTransfer?.files?.[0];
    if (f && !this.iskljuceno()) this.izbor.emit(f);
  }
}
