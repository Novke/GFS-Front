import { ChangeDetectionStrategy, Component, computed, DOCUMENT, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialog, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogRef, MatDialogTitle } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatRadioButton, MatRadioGroup } from '@angular/material/radio';
import { Observable } from 'rxjs';

import { GrupaStudentStat } from '../../../core/api/grupe.models';
import { kopirajTekst } from '../../../shared/util/kopiraj';
import { brojStudenataTekst } from '../../../shared/util/mnozina';
import {
  FormatIzvoza,
  GRUPE_POLJA,
  imeFajlaIzvoza,
  IzborIzvoza,
  MIME_IZVOZA,
  POLJA_IZVOZA,
  PRECICE_POLJA,
  RazdvajacCsv,
  sacuvajIzbor,
  sadrzajFajla,
  sredjenaPolja,
  ucitajIzbor,
  zapisiIzvoz,
} from '../data-access/izvoz-studenata';

export interface IzvozStudenataCfg {
  /** Naziv grupe (ide u ime fajla, kolonu "Grupa" i atribut XML-a). */
  grupa: string;
  /** Redovi kako ih tab prikazuje (pretraga i sort već primenjeni). */
  redovi: readonly GrupaStudentStat[];
  /** Ukupan broj studenata grupe (za napomenu kad pretraga sužava spisak). */
  ukupno: number;
}

/** Šta je urađeno, za poruku taba: `kopirano` / `sacuvano` sa formatom i brojem studenata. */
export interface IshodIzvoza {
  nacin: 'kopirano' | 'sacuvano';
  format: FormatIzvoza;
  broj: number;
}

const OPIS_FORMATA: Record<FormatIzvoza, { naziv: string; opis: string }> = {
  csv: { naziv: 'CSV', opis: 'Excel, Google tabele' },
  json: { naziv: 'JSON', opis: 'programi i skripte' },
  xml: { naziv: 'XML', opis: 'drugi sistemi' },
};

const OPIS_RAZDVAJACA: readonly { vrednost: RazdvajacCsv; naziv: string }[] = [
  { vrednost: ';', naziv: 'Tačka-zarez (Excel na srpskom)' },
  { vrednost: ',', naziv: 'Zarez' },
  { vrednost: '\t', naziv: 'Tab (lepljenje u tabelu)' },
];

const REDOVA_U_PREGLEDU = 3;

/**
 * "Izvezi studente" (tab Studenti grupe): format (CSV, JSON, XML), polja i, za CSV, razdvajač; pregled prva tri reda;
 * "Kopiraj u clipboard" ili "Sačuvaj fajl". Poslednji izbor pamti pregledač (`gfs.izvoz-studenata.v1`). Ništa ne ide na
 * server: izvoze se redovi koje tab već prikazuje. Zatvara se sa `IshodIzvoza`, a kad kopiranje ne uspe ostaje otvoren
 * sa porukom (pregled se tada može označiti i kopirati ručno).
 */
@Component({
  selector: 'app-izvoz-studenata-dialog',
  imports: [MatButton, MatCheckbox, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle, MatIcon, MatRadioButton, MatRadioGroup],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Izvezi studente · {{ cfg.grupa }}</h2>
    <mat-dialog-content>
      <p class="uvod" data-uvod>{{ uvod() }}</p>

      <section class="odeljak" aria-labelledby="iz-format">
        <h3 id="iz-format">Format</h3>
        <mat-radio-group class="formati" aria-labelledby="iz-format" [value]="izbor().format" (change)="postavi({ format: $event.value })">
          @for (f of formati; track f) {
            <mat-radio-button [value]="f" [attr.data-format]="f">
              <span class="naziv">{{ opisFormata[f].naziv }}</span> <span class="sitno">{{ opisFormata[f].opis }}</span>
            </mat-radio-button>
          }
        </mat-radio-group>
        @if (izbor().format === 'csv') {
          <div class="razdvajac">
            <span id="iz-razdvajac" class="sitno">Razdvajač kolona</span>
            <mat-radio-group aria-labelledby="iz-razdvajac" [value]="izbor().razdvajac" (change)="postavi({ razdvajac: $event.value })">
              @for (r of razdvajaci; track r.vrednost) {
                <mat-radio-button [value]="r.vrednost" [attr.data-razdvajac]="r.naziv">{{ r.naziv }}</mat-radio-button>
              }
            </mat-radio-group>
          </div>
        }
      </section>

      <section class="odeljak" aria-labelledby="iz-polja">
        <h3 id="iz-polja">Polja</h3>
        <div class="precice" role="group" aria-label="Brz izbor polja">
          @for (p of precice; track p.naziv) {
            <button matButton type="button" (click)="izaberiPolja(p.polja)" [attr.data-precica]="p.naziv">{{ p.naziv }}</button>
          }
          <button matButton type="button" (click)="izaberiPolja(sviKljucevi)" data-precica="Sve">Sve</button>
        </div>
        <div class="polja">
          @for (g of grupePolja; track g) {
            <fieldset>
              <legend>{{ g }}</legend>
              @for (p of poljaGrupe(g); track p.kljuc) {
                <mat-checkbox [checked]="izabrana().has(p.kljuc)" (change)="prebaci(p.kljuc, $event.checked)" [attr.data-polje]="p.kljuc">
                  {{ p.oznaka }}
                </mat-checkbox>
              }
            </fieldset>
          }
        </div>
      </section>

      <section class="odeljak" aria-labelledby="iz-pregled">
        <h3 id="iz-pregled">Pregled{{ cfg.redovi.length > brojUPregledu ? ' (prva ' + brojUPregledu + ' reda)' : '' }}</h3>
        @if (pregled(); as p) {
          <pre tabindex="0" aria-labelledby="iz-pregled" data-pregled>{{ p }}</pre>
        } @else {
          <p class="nema" data-bez-polja>Izaberi bar jedno polje.</p>
        }
      </section>

      @if (greska(); as g) {
        <p class="greska" role="alert" data-greska>{{ g }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton type="button" class="odustani" [mat-dialog-close]="undefined" data-odustani>Odustani</button>
      <button matButton="outlined" type="button" [disabled]="!moze()" (click)="kopiraj()" data-kopiraj>
        <mat-icon svgIcon="content_copy" aria-hidden="true" />Kopiraj u clipboard
      </button>
      <button matButton="filled" type="button" [disabled]="!moze()" (click)="sacuvaj()" data-sacuvaj>
        <mat-icon svgIcon="download" aria-hidden="true" />Sačuvaj fajl
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .uvod { margin: 0 0 12px; color: var(--ink-2); }
    .odeljak { margin-bottom: 16px; }
    h3 { margin: 0 0 6px; font-size: 13px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: var(--muted); }
    .formati { display: flex; flex-wrap: wrap; gap: 4px 16px; }
    .naziv { font-weight: 600; }
    .sitno { font-size: 12.5px; color: var(--muted); }
    .razdvajac { display: flex; flex-wrap: wrap; align-items: center; gap: 0 12px; margin-top: 4px; }
    .razdvajac mat-radio-group { display: flex; flex-wrap: wrap; }
    .precice { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 4px; }
    .polja { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 4px 16px; }
    fieldset { border: 0; margin: 0; padding: 0; display: flex; flex-direction: column; }
    legend { padding: 0; font-size: 12.5px; color: var(--muted); }
    pre {
      margin: 0; max-height: 200px; overflow: auto; padding: 10px 12px; border-radius: 8px; background: var(--surface-2); color: var(--ink);
      font: 12.5px/1.45 'IBM Plex Mono', ui-monospace, monospace; white-space: pre; tab-size: 12;
    }
    .nema { margin: 0; color: var(--muted); }
    .greska { margin: 8px 0 0; color: var(--danger); }
    .odustani { margin-right: auto; }
  `,
})
export class IzvozStudenataDialog {
  protected readonly cfg = inject<IzvozStudenataCfg>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<IzvozStudenataDialog, IshodIzvoza>>(MatDialogRef);
  private readonly dokument = inject(DOCUMENT);

  protected readonly formati = ['csv', 'json', 'xml'] as const;
  protected readonly opisFormata = OPIS_FORMATA;
  protected readonly razdvajaci = OPIS_RAZDVAJACA;
  protected readonly precice = PRECICE_POLJA;
  protected readonly grupePolja = GRUPE_POLJA;
  protected readonly sviKljucevi = POLJA_IZVOZA.map(p => p.kljuc);
  protected readonly brojUPregledu = REDOVA_U_PREGLEDU;

  protected readonly izbor = signal<IzborIzvoza>(ucitajIzbor());
  protected readonly izabrana = computed(() => new Set(this.izbor().polja));
  protected readonly greska = signal<string | null>(null);
  protected readonly moze = computed(() => this.izbor().polja.length > 0 && this.cfg.redovi.length > 0);

  protected readonly pregled = computed(() => zapisiIzvoz(this.cfg.redovi.slice(0, REDOVA_U_PREGLEDU), this.izbor(), this.cfg.grupa));
  protected readonly uvod = computed(() => {
    const n = this.cfg.redovi.length;
    if (n === 0) return 'Nema studenata za izvoz.';
    const koliko = brojStudenataTekst(n);
    return n < this.cfg.ukupno
      ? `Izvozi se ${koliko} od ${this.cfg.ukupno}: samo oni koje pretraga prikazuje, redom kao u tabeli.`
      : `Izvozi se ${koliko}, redom kao u tabeli.`;
  });

  static otvori(dialog: MatDialog, cfg: IzvozStudenataCfg): Observable<IshodIzvoza | undefined> {
    return dialog.open<IzvozStudenataDialog, IzvozStudenataCfg, IshodIzvoza>(IzvozStudenataDialog, { data: cfg, width: '44rem', maxWidth: '96vw' }).afterClosed();
  }

  protected poljaGrupe(g: string) {
    return POLJA_IZVOZA.filter(p => p.grupa === g);
  }

  protected postavi(izmena: Partial<IzborIzvoza>): void {
    this.greska.set(null);
    this.izbor.update(i => ({ ...i, ...izmena }));
    sacuvajIzbor(this.izbor());
  }

  protected prebaci(kljuc: string, ukljuceno: boolean): void {
    const polja = this.izbor().polja.filter(k => k !== kljuc);
    this.postavi({ polja: sredjenaPolja(ukljuceno ? [...polja, kljuc] : polja) });
  }

  protected izaberiPolja(polja: readonly string[]): void {
    this.postavi({ polja: sredjenaPolja(polja) });
  }

  private tekst(): string {
    return zapisiIzvoz(this.cfg.redovi, this.izbor(), this.cfg.grupa);
  }

  protected kopiraj(): void {
    if (!this.moze()) return;
    const format = this.izbor().format;
    void kopirajTekst(this.tekst(), this.dokument).then(ok => {
      if (ok) {
        this.ref.close({ nacin: 'kopirano', format, broj: this.cfg.redovi.length });
      } else {
        this.greska.set('Kopiranje nije uspelo: pregledač ne dozvoljava pristup clipboardu. Sačuvaj fajl umesto toga.');
      }
    });
  }

  protected sacuvaj(): void {
    if (!this.moze()) return;
    const { format } = this.izbor();
    const prozor = this.dokument.defaultView;
    const url = prozor?.URL?.createObjectURL?.(new Blob([sadrzajFajla(this.tekst(), format)], { type: MIME_IZVOZA[format] }));
    if (!url) {
      this.greska.set('Pregledač ne može da sačuva fajl. Kopiraj u clipboard umesto toga.');
      return;
    }
    const a = this.dokument.createElement('a');
    a.href = url;
    a.download = imeFajlaIzvoza(this.cfg.grupa, format);
    a.style.display = 'none';
    this.dokument.body.appendChild(a);
    a.click();
    a.remove();
    // Opoziv posle klika: pregledač je preuzimanje već započeo.
    prozor?.setTimeout(() => prozor.URL.revokeObjectURL(url), 0);
    this.ref.close({ nacin: 'sacuvano', format, broj: this.cfg.redovi.length });
  }
}
