import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { Observable, Subscription } from 'rxjs';

import { NotificationStore } from '../../../../core/state/notification.store';
import { poeniTekst, zbirPoena, ZahtevNalaza } from '../../../../shared/ui/fajl-test/fajl-nalaz';
import { FajlRada, RadStudenta } from '../../../../shared/ui/fajl-test/rad-studenta';
import { ZahteviIzvestaj } from '../../../../shared/ui/fajl-test/zahtevi-izvestaj';
import { ErrorPanel, SkeletonRows } from '../../../../shared/ui/list-states';
import { formatDatum } from '../../../../shared/util/datum.pipe';
import { sacuvajNaDisk } from '../../../../shared/util/preuzimanje';
import { FajlTestApi } from '../../data-access/fajl-test/fajl-test.api';
import { OdgovorNaZalbuCmd, PredatiFajl, PrimerakFajlTesta, RucnaOcenaCmd, ZahtevPrimerka } from '../../data-access/fajl-test/fajl-test.models';
import { NacrtOcene, imePrezime, oznakePecata, razlogGreske } from '../../data-access/fajl-test/fajl-test.pravila';
import { vremeIzIso } from '../../data-access/online.pravila';
import { OcenaZahteva } from './ocena-zahteva';
import { RadnjeFajla } from './radnje-fajla';

/** Rad jednog studenta (spec 8.4): levo dokument i sve verzije, desno zahtevi sa nalazom, ručnim poenima i žalbama. */
@Component({
  selector: 'app-rad-u-pregledu',
  imports: [ErrorPanel, MatButton, OcenaZahteva, RadStudenta, SkeletonRows, ZahteviIzvestaj],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (greska(); as g) {
      <app-error-panel naslov="Rad nije učitan." [poruka]="g" (ponovo)="ucitaj()" />
    } @else if (primerak(); as p) {
      <header class="glava">
        <h2 tabindex="-1" data-rad-ime>{{ ime(p.student) }} <span class="tiho">{{ p.student.indeks }}/{{ p.student.godina }}</span></h2>
        <strong class="zbir" data-rad-zbir>{{ p.stanje === 'PREDAO' ? poeni(zbir()) : '—' }} / {{ poeni(max()) }}</strong>
        @for (o of pecat(); track o) { <span class="znak" data-pecat>⚠ {{ o }}</span> }
        @if (p.pecatTudji.length) { <span class="znak">veza sa fajlom: {{ tudji() }}</span> }
      </header>
      @if (greskaRadnje(); as g) { <p class="greska" role="alert" data-rad-radnja-greska>{{ g }}</p> }
      <div class="dvoje">
        <div class="levo">
          <app-rad-studenta [fajlovi]="vazeci()" [ucitaj]="citac" />
          <details class="verzije" data-verzije>
            <summary>Sve verzije ({{ p.fajlovi.length }})</summary>
            <ul>
              @for (f of p.fajlovi; track f.id) {
                <li>
                  <span>{{ f.naziv }} · {{ vreme(f.otpremljen) }}@if (f.izmenjenKodStudenta) { · sačuvan {{ vreme(f.izmenjenKodStudenta) }} }@if (f.otpremio === 'NASTAVNIK') { · otpremio nastavnik }@if (f.vazeci) { · <strong>važeći</strong> }</span>
                  <button matButton type="button" (click)="preuzmi(f)" [attr.aria-label]="'Preuzmi ' + f.naziv + ' od ' + vreme(f.otpremljen)">Preuzmi</button>
                </li>
              }
            </ul>
          </details>
          @if (p.metapodaci; as m) {
            <p class="tiho" data-metapodaci>Iz fajla: autor {{ m.autor || '—' }} · poslednji izmenio {{ m.poslednjiIzmenio || '—' }} · napravljen {{ kad(m.napravljen) }}
              · izmenjen {{ kad(m.izmenjen) }} · uređivan {{ m.minutaUredjivanja ?? '—' }} min · revizija {{ m.revizija ?? '—' }}</p>
          }
          <div><button matButton="outlined" type="button" (click)="otpremi(p)" data-otpremi-umesto>Otpremi umesto studenta</button></div>
        </div>
        <div class="desno">
          @if (p.stanje === 'PREDAO') {
            <app-zahtevi-izvestaj [zahtevi]="p.zahtevi" [kljuc]="p.primerakId" [otvori]="prvaZalba()" [oznake]="oznake()" [dodatak]="ocena" />
          } @else {
            <p data-nije-predat>Rad nije predat. Zahtevi se pregledaju pri predaji.</p>
          }
        </div>
      </div>
      <ng-template #ocena let-z>
        <app-ocena-zahteva [zahtev]="saOcenom(z)" [nacrt]="nacrti()[kljuc(z.rb)] ?? null" [radi]="radi()"
                           (promena)="zapamti(z.rb, $event)" (sacuvaj)="oceni(z.rb, $event)" (odgovori)="odgovori(z.rb, $event)" />
      </ng-template>
    } @else {
      <app-skeleton-rows [redovi]="6" />
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 12px; }
    .glava { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; }
    h2 { margin: 0; font-size: 20px; }
    h2:focus { outline: none; }
    .zbir { font-family: var(--font-mono); font-size: 18px; }
    .tiho { color: var(--ink-2); font-size: 14px; font-weight: 400; }
    .znak { padding: 1px 8px; border: 1px solid var(--danger); border-radius: 999px; color: var(--danger); font-size: 13px; font-weight: 700; }
    .greska { margin: 0; padding: 10px 12px; border: 1px solid var(--danger); border-radius: var(--radius-sm); }
    .dvoje { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 16px; align-items: start; }
    .levo { display: flex; flex-direction: column; gap: 10px; }
    app-rad-studenta { height: 75dvh; }
    p { margin: 0; overflow-wrap: anywhere; }
    summary { min-height: 32px; cursor: pointer; }
    ul { margin: 0; padding: 0; list-style: none; }
    li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; font-size: 14px; }
    @media (max-width: 959.98px) { .dvoje { grid-template-columns: minmax(0, 1fr); } app-rad-studenta { height: 60dvh; } }
  `,
})
export class RadUPregledu {
  readonly testId = input.required<number>();
  readonly primerakId = input.required<number>();
  /** Nesačuvani unosi svih primeraka, po `<primerak>:<zahtev>`. */
  readonly nacrti = model<Record<string, NacrtOcene>>({});
  /** Promenjeni poeni, žalba ili fajl: tabela se čita ponovo. */
  readonly izmenjen = output<void>();

  private readonly api = inject(FajlTestApi);
  private readonly dokument = inject(DOCUMENT);
  private readonly poruke = inject(NotificationStore);
  private readonly radnje = inject(RadnjeFajla);
  protected readonly primerak = signal<PrimerakFajlTesta | null>(null);
  protected readonly greska = signal<string | null>(null);
  protected readonly greskaRadnje = signal<string | null>(null);
  protected readonly radi = signal(false);
  protected readonly poeni = poeniTekst;
  protected readonly ime = imePrezime;
  protected readonly vreme = vremeIzIso;
  protected readonly vazeci = computed(() => (this.primerak()?.fajlovi ?? []).filter(f => f.vazeci), {
    equal: (a, b) => a.length === b.length && a.every((f, i) => f.id === b[i].id),
  });
  protected readonly zbir = computed(() => zbirPoena(this.primerak()?.zahtevi ?? []));
  protected readonly max = computed(() => (this.primerak()?.zahtevi ?? []).reduce((s, z) => s + z.maxPoena, 0));
  protected readonly pecat = computed(() => oznakePecata({ pecat: this.primerak()?.pecat ?? null, pokusajTudjeg: false }));
  protected readonly tudji = computed(() => (this.primerak()?.pecatTudji ?? []).map(imePrezime).join(', '));
  /** Samo pri otvaranju rada; rešena žalba ne sme da prebaci otvoren zahtev. */
  protected readonly prvaZalba = signal<number | null>(null);
  protected readonly oznake = computed(() => {
    const o: Record<number, string> = {};
    for (const z of this.primerak()?.zahtevi ?? []) {
      const d = [z.zalba?.stanje === 'PODNETA' ? 'žalba' : null, z.rucniPoeni !== null ? 'ručno' : null].filter(Boolean);
      if (d.length) o[z.rb] = d.join(' · ');
    }
    return o;
  });
  protected readonly citac = (f: FajlRada) => this.api.fajl(this.testId(), this.primerakId(), f.id, f.naziv);
  private zahtev?: Subscription;

  constructor() {
    effect(onCleanup => {
      this.testId();
      this.primerakId();
      untracked(() => this.ucitaj());
      onCleanup(() => this.zahtev?.unsubscribe());
    });
  }

  protected ucitaj(): void {
    this.primerak.set(null);
    this.greska.set(null);
    this.greskaRadnje.set(null);
    this.zahtev = this.api.primerak(this.testId(), this.primerakId(), { tiho: true }).subscribe({
      next: p => {
        this.prvaZalba.set(p.zahtevi.find(z => z.zalba?.stanje === 'PODNETA')?.rb ?? null);
        this.primerak.set(p);
      },
      error: (e: unknown) => this.greska.set(razlogGreske(e)),
    });
  }

  protected kljuc(rb: number): string { return `${this.primerakId()}:${rb}`; }
  protected kad(iso: string | null): string { return iso ? `${formatDatum(iso)} ${vremeIzIso(iso)}` : '—'; }

  /** Šablon izveštaja daje zajednički oblik; ovde su to uvek zahtevi primerka. */
  protected saOcenom(z: ZahtevNalaza): ZahtevPrimerka { return z as ZahtevPrimerka; }

  protected zapamti(rb: number, n: NacrtOcene | null): void {
    const { [this.kljuc(rb)]: _staro, ...ostalo } = this.nacrti();
    void _staro;
    this.nacrti.set(n ? { ...ostalo, [this.kljuc(rb)]: n } : ostalo);
  }

  protected oceni(rb: number, cmd: RucnaOcenaCmd): void {
    this.uradi(rb, this.api.oceni(this.testId(), this.primerakId(), rb, cmd, { tiho: true }), 'Ocena je sačuvana.');
  }

  protected odgovori(rb: number, cmd: OdgovorNaZalbuCmd): void {
    const id = this.primerak()?.zahtevi.find(z => z.rb === rb)?.zalba?.id;
    if (id === undefined) return;
    this.uradi(rb, this.api.odgovoriNaZalbu(this.testId(), id, cmd, { tiho: true }), cmd.ishod === 'USVOJENA' ? 'Žalba je usvojena.' : 'Žalba je odbijena.');
  }

  protected otpremi(p: PrimerakFajlTesta): void {
    this.radnje.otpremiUmesto(this.testId(), { primerakId: p.primerakId, ime: p.student.ime, prezime: p.student.prezime }, p.stanje === 'PREDAO')
      .subscribe(n => this.primi(n));
  }

  protected preuzmi(f: PredatiFajl): void {
    this.api.fajl(this.testId(), this.primerakId(), f.id, f.naziv).subscribe({
      next: s => sacuvajNaDisk(this.dokument, { blob: s.blob, naziv: f.naziv }),
      error: () => this.greskaRadnje.set('Fajl nije preuzet. Pokušaj ponovo.'),
    });
  }

  private uradi(rb: number, o: Observable<PrimerakFajlTesta>, poruka: string): void {
    this.radi.set(true);
    this.greskaRadnje.set(null);
    const kljuc = this.kljuc(rb);
    o.subscribe({
      next: p => {
        this.radi.set(false);
        const { [kljuc]: _sacuvano, ...ostalo } = this.nacrti();
        void _sacuvano;
        this.nacrti.set(ostalo);
        this.poruke.uspeh(poruka);
        this.primi(p);
      },
      error: (e: unknown) => { this.radi.set(false); this.greskaRadnje.set(razlogGreske(e)); },
    });
  }

  /** Odgovor za studenta sa kog se u međuvremenu otišlo menja samo tabelu. */
  private primi(p: PrimerakFajlTesta): void {
    if (p.primerakId === this.primerakId()) this.primerak.set(p);
    this.izmenjen.emit();
  }
}
