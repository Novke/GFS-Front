import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import {
  MAT_DIALOG_DATA, MatDialog, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogRef, MatDialogTitle,
} from '@angular/material/dialog';
import { Observable, Subscription } from 'rxjs';

import { poeniTekst } from '../../../../shared/ui/fajl-test/fajl-nalaz';
import { formatDatum } from '../../../../shared/util/datum.pipe';
import { FajlTestApi } from '../../data-access/fajl-test/fajl-test.api';
import { FajlOnlineTesta, PreocenaFajlTesta } from '../../data-access/fajl-test/fajl-test.models';
import { imePrezime, razlogGreske, tekstPreocene, zadatakNoviji } from '../../data-access/fajl-test/fajl-test.pravila';
import { vremeIzIso } from '../../data-access/online.pravila';

export interface OceniPonovoCfg { testId: number; fajl: FajlOnlineTesta; }

/** „Oceni ponovo“ (spec 8.4): prvo proba sa brojkama i spiskom, pa tek onda upis. */
@Component({
  selector: 'app-oceni-ponovo-dialog',
  imports: [MatButton, MatCheckbox, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Oceni ponovo</h2>
    <mat-dialog-content>
      <p>Svi predati fajlovi se pregledaju ponovo. Ručni poeni, napomene i žalbe ostaju.</p>
      @if (noviji) {
        <mat-checkbox [checked]="preuzmi()" [disabled]="upisuje()" (change)="preuzmi.set($event.checked); proba()" data-preuzmi-pravila>
          Preuzmi pravila iz zadatka (menjan {{ izmenjen }})
        </mat-checkbox>
      }
      @if (greska(); as g) { <p class="greska" role="alert" data-preocena-greska>{{ g }}</p> }
      @if (rezultat(); as r) {
        <p class="zbir" role="status" data-preocena-zbir>{{ tekst(r) }}</p>
        @if (r.promene.length) {
          <ul tabindex="0" aria-label="Promene">
            @for (p of r.promene; track p.primerakId + ':' + p.rb) {
              <li>{{ ime(p.student) }}, zahtev {{ p.rb }}: {{ poeni(p.stariPoeni) }} → {{ poeni(p.noviPoeni) }}</li>
            }
          </ul>
        }
      } @else if (!greska()) { <p role="status">Računam šta se menja…</p> }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton type="button" [mat-dialog-close]="false" [disabled]="upisuje()">Odustani</button>
      @if (greska() && !rezultat()) { <button matButton="outlined" type="button" (click)="proba()">Pokušaj ponovo</button> }
      <button matButton="filled" type="button" [disabled]="!smeUpis()" (click)="upisi()" data-upisi-preocenu>{{ upisuje() ? 'Upisujem…' : 'Upiši' }}</button>
    </mat-dialog-actions>
  `,
  styles: `
    p { margin: 0 0 10px; }
    .zbir { margin-top: 10px; color: var(--ink); font-weight: 700; }
    .greska { padding: 8px 12px; border: 1px solid var(--danger); border-radius: var(--radius-sm); color: var(--ink); }
    ul { max-height: 40dvh; margin: 0; padding: 0 0 0 18px; overflow: auto; }
  `,
})
export class OceniPonovoDialog {
  protected readonly cfg = inject<OceniPonovoCfg>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<OceniPonovoDialog, boolean>>(MatDialogRef);
  private readonly api = inject(FajlTestApi);
  protected readonly noviji = zadatakNoviji(this.cfg.fajl);
  protected readonly izmenjen = `${formatDatum(this.cfg.fajl.zadatakIzmenjen)} ${vremeIzIso(this.cfg.fajl.zadatakIzmenjen)}`;
  protected readonly preuzmi = signal(false);
  protected readonly rezultat = signal<PreocenaFajlTesta | null>(null);
  protected readonly greska = signal<string | null>(null);
  protected readonly upisuje = signal(false);
  protected readonly tekst = tekstPreocene;
  protected readonly poeni = poeniTekst;
  protected readonly ime = imePrezime;
  private zahtev?: Subscription;

  constructor() {
    this.proba();
    inject(DestroyRef).onDestroy(() => { if (!this.upisuje()) this.zahtev?.unsubscribe(); });
  }

  static otvori(dialog: MatDialog, data: OceniPonovoCfg): Observable<boolean | undefined> {
    return dialog.open<OceniPonovoDialog, OceniPonovoCfg, boolean>(OceniPonovoDialog, { data, width: '560px', maxWidth: '95vw' }).afterClosed();
  }

  /** Nova pravila se upisuju i kad poeni ostaju isti. */
  protected smeUpis(): boolean {
    const r = this.rezultat();
    return !!r && !this.upisuje() && (r.zahteva > 0 || this.preuzmi());
  }

  protected proba(): void {
    this.zahtev?.unsubscribe();
    this.rezultat.set(null);
    this.greska.set(null);
    this.zahtev = this.api.oceniPonovo(this.cfg.testId, { proba: true, preuzmiIzZadatka: this.preuzmi() }, { tiho: true }).subscribe({
      next: r => this.rezultat.set(r),
      error: (e: unknown) => this.greska.set(razlogGreske(e)),
    });
  }

  protected upisi(): void {
    this.upisuje.set(true);
    this.ref.disableClose = true;
    this.greska.set(null);
    this.zahtev = this.api.oceniPonovo(this.cfg.testId, { proba: false, preuzmiIzZadatka: this.preuzmi() }, { tiho: true }).subscribe({
      next: () => this.ref.close(true),
      error: (e: unknown) => {
        this.upisuje.set(false);
        this.ref.disableClose = false;
        this.greska.set(razlogGreske(e));
      },
    });
  }
}
