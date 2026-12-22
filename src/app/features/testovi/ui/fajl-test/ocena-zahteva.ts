import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';

import { poeniTekst, vazeciPoeni } from '../../../../shared/ui/fajl-test/fajl-nalaz';
import { OdgovorNaZalbuCmd, RucnaOcenaCmd, ZahtevPrimerka } from '../../data-access/fajl-test/fajl-test.models';
import { NacrtOcene, greskaUsvajanja, nacrtIz, rucniPoeni } from '../../data-access/fajl-test/fajl-test.pravila';

let brojac = 0;

/** Ručni poeni, napomena i žalba jednog zahteva (spec 8.4). Čuva se dugmetom; nacrt drži roditelj da se ne izgubi prelaskom na drugog studenta. */
@Component({
  selector: 'app-ocena-zahteva',
  imports: [MatButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let z = zahtev();
    @if (z.zalba; as a) {
      <section class="zalba" [class.otvorena]="a.stanje === 'PODNETA'" data-zalba>
        <h4>Žalba{{ a.stanje === 'USVOJENA' ? ': usvojena' : a.stanje === 'ODBIJENA' ? ': odbijena' : '' }}</h4>
        <p class="tekst">{{ a.tekst }}</p>
        @if (a.stanje === 'PODNETA') {
          <label [for]="id + '-odgovor'">Odgovor studentu</label>
          <textarea [id]="id + '-odgovor'" rows="2" maxlength="1000" [value]="odgovor()" (input)="odgovor.set($any($event.target).value)" data-zalba-odgovor></textarea>
          <label [for]="id + '-novi'">Novi poeni (sada {{ poeni(vazeci()) }})</label>
          <input [id]="id + '-novi'" inputmode="decimal" autocomplete="off" [value]="novi()" (input)="novi.set($any($event.target).value)" data-zalba-poeni />
          @if (greskaZalbe(); as g) { <p class="greska" role="alert" data-zalba-greska>{{ g }}</p> }
          <div class="dugmad">
            <button matButton="filled" type="button" [disabled]="radi()" (click)="resi('USVOJENA')" data-usvoji>Usvoji</button>
            <button matButton="outlined" type="button" [disabled]="radi()" (click)="resi('ODBIJENA')" data-odbij>Odbij</button>
          </div>
        } @else {
          @if (a.odgovor) { <p class="tekst">Odgovor: {{ a.odgovor }}</p> }
          @if (a.stanje === 'USVOJENA') { <p>Poeni: {{ poeni(a.poeniPre) }} → {{ poeni(a.poeniPosle) }}</p> }
        }
      </section>
    }
    <p class="auto">Automatski: <strong data-automatski>{{ poeni(z.poeni) }}</strong> / {{ poeni(z.maxPoena) }}</p>
    <div class="red">
      <div class="polje mali">
        <label [for]="id + '-p'">Ručni poeni</label>
        <input [id]="id + '-p'" inputmode="decimal" autocomplete="off" placeholder="automatski" [value]="vrednost().poeni"
               [attr.aria-invalid]="neispravno()" [attr.aria-describedby]="neispravno() ? id + '-g' : null"
               (input)="menjaj({ poeni: $any($event.target).value })" data-rucni-poeni />
      </div>
      <div class="polje">
        <label [for]="id + '-n'">Napomena (vidi je student)</label>
        <input [id]="id + '-n'" maxlength="1000" autocomplete="off" [value]="vrednost().napomena" (input)="menjaj({ napomena: $any($event.target).value })" data-napomena />
      </div>
      <button matButton="outlined" type="button" [disabled]="radi() || !dirnuto() || neispravno()" (click)="posalji()" data-sacuvaj-ocenu>Sačuvaj</button>
    </div>
    @if (neispravno()) { <p class="greska" [id]="id + '-g'">Od 0 do {{ poeni(z.maxPoena) }}, u koracima od 0,25.</p> }
    @else if (dirnuto()) { <p class="tiho" data-nesacuvano>Nije sačuvano.</p> }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 8px; padding-top: 10px; border-top: 1px solid var(--line); }
    p, h4 { margin: 0; }
    h4 { font-size: 14px; }
    label { color: var(--ink-2); font-size: 13px; }
    input, textarea { box-sizing: border-box; width: 100%; min-height: 40px; padding: 6px 10px; border: 1px solid var(--line); border-radius: 6px;
      background: var(--surface); color: var(--ink); font: inherit; }
    input[aria-invalid='true'] { border-color: var(--danger); }
    input:focus-visible, textarea:focus-visible { outline: 3px solid var(--focus); outline-offset: 1px; }
    .zalba { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border: 1px solid var(--line); border-radius: var(--radius-sm); }
    .zalba.otvorena { border: 2px solid var(--warn); }
    .tekst { white-space: pre-wrap; overflow-wrap: anywhere; }
    .red { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 8px; }
    .polje { flex: 1 1 180px; display: flex; flex-direction: column; gap: 2px; }
    .mali { flex: 0 0 120px; }
    .dugmad { display: flex; gap: 8px; }
    .greska { color: var(--danger); font-size: 14px; }
    .tiho, .auto { color: var(--ink-2); font-size: 14px; }
  `,
})
export class OcenaZahteva {
  readonly zahtev = input.required<ZahtevPrimerka>();
  readonly nacrt = input<NacrtOcene | null>(null);
  readonly radi = input(false);
  /** `null` = nema nesačuvanog. */
  readonly promena = output<NacrtOcene | null>();
  readonly sacuvaj = output<RucnaOcenaCmd>();
  readonly odgovori = output<OdgovorNaZalbuCmd>();

  protected readonly id = `ocena-${++brojac}`;
  protected readonly odgovor = signal('');
  protected readonly novi = signal('');
  protected readonly greskaZalbe = signal<string | null>(null);
  protected readonly poeni = poeniTekst;
  protected readonly vazeci = computed(() => vazeciPoeni(this.zahtev()));
  protected readonly vrednost = computed(() => this.nacrt() ?? nacrtIz(this.zahtev()));
  protected readonly dirnuto = computed(() => this.nacrt() !== null);
  private readonly broj = computed(() => rucniPoeni(this.vrednost().poeni, this.zahtev().maxPoena));
  protected readonly neispravno = computed(() => this.broj() === undefined);

  protected menjaj(p: Partial<NacrtOcene>): void {
    const n = { ...this.vrednost(), ...p };
    const s = nacrtIz(this.zahtev());
    this.promena.emit(n.poeni.trim() === s.poeni && n.napomena.trim() === s.napomena ? null : n);
  }

  protected posalji(): void {
    const b = this.broj();
    if (b !== undefined) this.sacuvaj.emit({ rucniPoeni: b, napomena: this.vrednost().napomena.trim() || null });
  }

  protected resi(ishod: 'USVOJENA' | 'ODBIJENA'): void {
    const odgovor = this.odgovor().trim() || null;
    const g = ishod === 'USVOJENA' ? greskaUsvajanja(this.zahtev(), this.novi()) : odgovor ? null : 'Napiši odgovor studentu.';
    this.greskaZalbe.set(g);
    if (g) return;
    this.odgovori.emit(ishod === 'USVOJENA'
      ? { ishod, odgovor, poeni: rucniPoeni(this.novi(), this.zahtev().maxPoena)! } : { ishod, odgovor });
  }
}
