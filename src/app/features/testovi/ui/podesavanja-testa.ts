import { ChangeDetectionStrategy, Component, DOCUMENT, inject, input, output } from '@angular/core';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatRadioButton, MatRadioGroup } from '@angular/material/radio';

import { PodesavanjaTesta } from '../data-access/online.models';

/** Podrazumevane vrednosti online testa i šablona (spec 24.2-24.4). */
export const PODRAZUMEVANA_PODESAVANJA: PodesavanjaTesta = {
  samoRacunar: true, potvrdaIdentiteta: true, prikazPoena: 'ODMAH', prikazNetacnih: true,
};

/**
 * Grupe „Šta student vidi“ (poeni odmah po predaji ili tek kad objavim; vidi šta mu je netačno, bez tačnih odgovora) i „Ko sme da
 * radi test“ (samo na računaru; potvrda identiteta) iz spec 24.2-24.4. Isti prikaz u dijalogu „Započni novi test“, u šablonu (bez
 * „samo na računaru“) i na strani testa (menja se odmah, i posle testa). Samo prikaz: svaka promena ide roditelju kao delimična izmena.
 */
@Component({
  selector: 'app-podesavanja-testa',
  imports: [MatCheckbox, MatRadioButton, MatRadioGroup],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let v = vrednost();
    <div class="grupe">
      <fieldset class="grupa" data-sta-student-vidi>
        <legend>Šta student vidi</legend>
        <mat-radio-group class="izbor" [value]="v.prikazPoena" [disabled]="zakljucano()" aria-label="Poeni"
                         (change)="promena.emit({ prikazPoena: $any($event.value) })" data-prikaz-poena>
          <span class="labela">Poeni:</span>
          <mat-radio-button value="ODMAH" data-prikaz-odmah>odmah po predaji</mat-radio-button>
          <mat-radio-button value="NA_OBJAVI" data-prikaz-na-objavi>tek kad objavim</mat-radio-button>
        </mat-radio-group>
        <mat-checkbox [checked]="v.prikazNetacnih" [disabled]="zakljucano()" (change)="promena.emit({ prikazNetacnih: $event.checked })"
                      data-prikaz-netacnih>Vidi šta mu je netačno (bez tačnih odgovora)</mat-checkbox>
      </fieldset>
      <fieldset class="grupa" data-ko-sme>
        <legend>Ko sme da radi test</legend>
        @if (saSamoRacunar()) {
          <mat-checkbox [checked]="v.samoRacunar" [disabled]="zakljucano()" (change)="promena.emit({ samoRacunar: $event.checked })"
                        data-samo-racunar>Samo na računaru (prijava na {{ adresaTesta }})</mat-checkbox>
        }
        <mat-checkbox [checked]="v.potvrdaIdentiteta" [disabled]="zakljucano()" (change)="promena.emit({ potvrdaIdentiteta: $event.checked })"
                      data-potvrda-identiteta>Potvrda identiteta: proveravam indeks</mat-checkbox>
      </fieldset>
    </div>
  `,
  styles: `
    :host { display: block; }
    .grupe { display: flex; flex-wrap: wrap; gap: 12px 24px; }
    .grupa { display: flex; flex-direction: column; gap: 4px; min-width: 0; margin: 0; padding: 8px 12px 10px; border: 1px solid var(--line);
      border-radius: var(--radius); }
    legend { padding: 0 4px; font-weight: 600; }
    .izbor { display: flex; flex-wrap: wrap; align-items: center; gap: 0 8px; }
    .labela { color: var(--ink-2); }
  `,
})
export class PodesavanjaTestaComponent {
  readonly vrednost = input.required<PodesavanjaTesta>();
  /** šablon nema „samo na računaru“ (uvek uključeno za nov test) */
  readonly saSamoRacunar = input(true);
  readonly zakljucano = input(false);
  readonly promena = output<Partial<PodesavanjaTesta>>();

  /** Adresa prijave računara bez šeme (T21: `/test`, `/r` je stari alias), iz `<base href>`: stejdžing piše `gfs.dev.trif.rs/test`. */
  protected readonly adresaTesta = new URL('test', inject(DOCUMENT).baseURI).href.replace(/^https?:\/\//u, '');
}

