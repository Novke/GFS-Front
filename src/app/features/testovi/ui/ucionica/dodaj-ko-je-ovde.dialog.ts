import { ChangeDetectionStrategy, Component, Signal, computed, inject, isSignal, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA, MatDialog, MatDialogActions, MatDialogConfig, MatDialogContent, MatDialogRef, MatDialogState, MatDialogTitle,
} from '@angular/material/dialog';
import { MatFormField, MatLabel, MatPrefix } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { Observable, take } from 'rxjs';

import { NotificationStore } from '../../../../core/state/notification.store';
import type { PostavljenoMesto } from '../../data-access/online.models';
import { KandidatiZaMesto, StudentUcionice, ciljniRed, stanjeIndeksa } from '../ucionica-uzivo/ucionica-uzivo.model';
import { indeksCeka, jeUsao, kljucMesta } from './ucionica.model';

/*
 * „Klupa 2 · 3: ko je ovde?“ (spec 8.6): tap na prazno mesto obe mreže otvara spisak ušlih studenata koji ne sede u ovoj učionici
 * (prvo bez mesta, pa iz druge učionice), sa pretragom bez dijakritika i razmaka. Tap na red smešta studenta jednim pozivom i, kad
 * ciljni test to traži, potvrđuje indeks; „Bez potvrde“ samo smešta. Poziv pravi strana (`postavi`), dijalog ništa ne menja unapred.
 */

/** Ulaz strane (mreže). */
export interface DodajKoJeOvdePodaci {
  /** „Klupa 2 · 3“ */
  naziv: string;
  ucionicaId: number;
  red: number;
  kolona: number;
  /** `kandidatiZaMesto` za ovo mesto; signal drži spisak živim (student koji uđe dok je dijalog otvoren pojavi se na spisku) */
  kandidati: KandidatiZaMesto | Signal<KandidatiZaMesto>;
  /** bar jedan student je ušao u praćene testove (prazan spisak: „Svi ušli…“ ili „Još niko nije ušao u test.“) */
  nekoJeUsao: boolean | Signal<boolean>;
  /** tap na red šalje `potvrdi: true` (obično `trebaPotvrdaPriSmestanju`) */
  potvrdaPotrebna: (s: StudentUcionice) => boolean;
  /**
   * `PUT …/mesto` na ciljni primerak studenta; strana zamenjuje konzolu odgovorom. Grešku poziva (409 i ostalo) prikazuje globalni
   * interceptor, pa strana ne šalje `tiho`; dijalog tada ostaje otvoren.
   */
  postavi: (s: StudentUcionice, potvrdi: boolean) => Observable<PostavljenoMesto>;
}

/** Do ove širine dijalog je donji list (telefon), kao raširena kartica (konstanta je i tamo; ovaj fajl ne uvozi lenji dijalog). */
const DONJI_LIST = '(max-width: 600px)';

/**
 * Tap na red potvrđuje indeks (spec 8.6): ciljni primerak (spec 8.3) je na testu koji traži potvrdu, indeks nije potvrđen i smena je
 * otvorena. Isto pravilo za obe mreže (Učionica jednog testa daje `spojiPoStudentu` nad jednim testom).
 */
export function trebaPotvrdaPriSmestanju(s: Pick<StudentUcionice, 'redovi'>): boolean {
  const r = ciljniRed(s);
  return !!r && r.potvrdaIdentiteta && indeksCeka(r.s) && !r.smenaZatvorena;
}

/** Tekst za pretragu: mala slova, bez dijakritika (`đ` → `dj`) i bez razmaka („Kiš Ana“ → „kisana“, „GD 1“ → „gd1“). */
export function zaPretragu(t: string): string {
  return t.toLocaleLowerCase('sr').replace(/đ/gu, 'dj').normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/gu, '');
}

/** Student odgovara upitu kad upit (posle `zaPretragu`) stoji u „prezime ime indeks“, „ime prezime indeks“ ili u samom indeksu. */
export function odgovaraPretrazi(s: Pick<StudentUcionice, 'ime' | 'prezime' | 'indeks'>, upit: string): boolean {
  const q = zaPretragu(upit);
  if (!q) return true;
  return [s.prezime + s.ime + s.indeks, s.ime + s.prezime + s.indeks, s.indeks].some(h => zaPretragu(h).includes(q));
}

interface RedSpiska {
  st: StudentUcionice;
  deo: 'bez-mesta' | 'druga-ucionica';
  /** naziv učionice u kojoj sada sedi (drugi deo spiska) */
  ucionica: string | null;
  /** oznake testova u koje je ušao („Teorija, Zadaci“) */
  testovi: string;
  /** tap potvrđuje indeks: desno je „Bez potvrde“ */
  potvrdi: boolean;
  /** ne potvrđuje, a indeks je već potvrđen: „indeks ✓“ */
  potvrdjen: boolean;
  imeRecenica: string;
}

const vrednost = <T>(x: T | Signal<T>): T => (isSignal(x) ? x() : x);

@Component({
  selector: 'app-dodaj-ko-je-ovde',
  imports: [MatButton, MatDialogActions, MatDialogContent, MatDialogTitle, MatFormField, MatIcon, MatInput, MatLabel, MatPrefix],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ p.naziv }}: ko je ovde?</h2>
    <mat-dialog-content class="sadrzaj" [attr.data-ko-je-ovde]="kljuc">
      <mat-form-field appearance="outline" class="polje" subscriptSizing="dynamic">
        <mat-label>Traži</mat-label>
        <mat-icon matPrefix svgIcon="search" aria-hidden="true" />
        <input matInput type="search" placeholder="Ime, prezime ili indeks" autocomplete="off" [value]="upit()"
               (input)="upit.set($any($event.target).value)" data-trazi />
      </mat-form-field>
      @if (prazno(); as poruka) {
        <p class="prazno" role="status" data-prazno>{{ poruka }}</p>
      } @else {
        <ul class="spisak" data-spisak>
          @for (r of redovi(); track r.st.studentId) {
            <li [attr.data-kandidat]="r.st.studentId" [attr.data-deo]="r.deo">
              <button type="button" class="red-ko" [disabled]="salje()" (click)="izaberi(r.st, r.potvrdi)" data-izaberi>
                <span class="ime-reda"><strong>{{ r.st.prezime }} {{ r.st.ime }}</strong> · <span class="indeks">{{ r.st.indeks }}</span></span>
                <span class="testovi-reda">{{ r.testovi }}@if (r.ucionica) { <span data-sada-u>(sada u „{{ r.ucionica }}“)</span>}</span>
              </button>
              @if (r.potvrdi) {
                <button matButton type="button" class="bez-potvrde" [disabled]="salje()" [attr.aria-label]="'Bez potvrde: ' + r.imeRecenica"
                        (click)="izaberi(r.st, false)" data-bez-potvrde>Bez potvrde</button>
              } @else if (r.potvrdjen) {
                <span class="potvrdjen" data-potvrdjen>indeks ✓</span>
              }
            </li>
          }
        </ul>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton type="button" (click)="zatvori()" data-zatvori>Zatvori</button>
    </mat-dialog-actions>
  `,
  styles: `
    .polje { width: 100%; margin-top: 4px; }
    .spisak { margin: 8px 0 0; padding: 0; list-style: none; }
    .spisak li { display: flex; align-items: center; gap: 8px; border-top: 1px solid var(--line); }
    .spisak li:first-child { border-top: 0; }
    .red-ko { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; justify-content: center; min-height: 48px; padding: 6px 8px;
      border: 0; border-radius: var(--radius-sm); background: none; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
    .red-ko:hover:not(:disabled) { background: color-mix(in srgb, var(--primary) 8%, transparent); }
    .red-ko:disabled { cursor: progress; }
    .ime-reda { font-size: 16px; line-height: 1.3; overflow-wrap: anywhere; }
    .ime-reda strong { font-weight: 600; }
    .indeks { font-family: var(--font-mono); color: var(--ink-2); }
    .testovi-reda { color: var(--ink-2); font-size: 14px; }
    .bez-potvrde { flex: none; min-height: 44px; }
    .potvrdjen { flex: none; padding-right: 8px; color: var(--ok); font-family: var(--font-mono); font-size: 13px; }
    .prazno { margin: 12px 0 4px; color: var(--ink-2); }
    ::ng-deep .gfs-donji-list .mat-mdc-dialog-surface { border-radius: 16px 16px 0 0; }
  `,
})
export class DodajKoJeOvdeDialog {
  protected readonly p = inject<DodajKoJeOvdePodaci>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<DodajKoJeOvdeDialog, PostavljenoMesto>>(MatDialogRef);
  private readonly obavestenja = inject(NotificationStore);

  protected readonly kljuc = kljucMesta(this.p.red, this.p.kolona);
  readonly upit = signal('');
  /** poziv je u toku: dugmad su onemogućena, drugi tap ne šalje ništa */
  readonly salje = signal(false);

  private readonly svi = computed((): RedSpiska[] => {
    const k = vrednost(this.p.kandidati);
    return [
      ...k.bezMesta.map(st => this.red(st, 'bez-mesta', null)),
      ...k.drugaUcionica.map(x => this.red(x.student, 'druga-ucionica', x.ucionica)),
    ];
  });

  readonly redovi = computed(() => {
    const upit = this.upit();
    return this.svi().filter(r => odgovaraPretrazi(r.st, upit));
  });

  readonly prazno = computed((): string | null => {
    if (!this.svi().length) return vrednost(this.p.nekoJeUsao) ? 'Svi ušli studenti već sede u ovoj učionici.' : 'Još niko nije ušao u test.';
    return this.redovi().length ? null : `Niko sa spiska ne odgovara pretrazi „${this.upit().trim()}“.`;
  });

  /**
   * Smešta studenta (jedan poziv). Posle uspeha zatvara dijalog sa odgovorom i javlja „Ana Kiš: Klupa 2 · 3[, indeks potvrđen].“; kad je
   * mesto upisano, a potvrda nije uspela, javlja grešku kroz red grešaka. Greška poziva ostavlja dijalog otvoren (poruku daje interceptor).
   * Odgovor koji stigne posle zatvaranja (Esc) i dalje javlja ishod, ali ne zatvara ponovo.
   *
   * Tap pravi tačno jedan poziv (spec 8.6): posle odgovora `salje` ostaje `true`, jer se dijalog još zatvara (izlazna animacija), a spisak
   * se posle zamene konzole već pomerio, pa bi dupli tap smestio drugog studenta na isto mesto. Dijalog koji se zatvara (ili je zatvoren)
   * ne šalje ništa. Dugmad se opet otvaraju samo posle greške, ili kad se poziv završi bez odgovora.
   */
  izaberi(st: StudentUcionice, potvrdi: boolean): void {
    if (this.salje() || this.ref.getState() !== MatDialogState.OPEN) return;
    this.salje.set(true);
    const ime = `${st.ime} ${st.prezime}`;
    let odgovoreno = false;
    this.p.postavi(st, potvrdi).pipe(take(1)).subscribe({
      next: odg => {
        odgovoreno = true;
        if (this.ref.getState() === MatDialogState.OPEN) this.ref.close(odg);
        const greska = odg.potvrda?.greska;
        if (greska) this.obavestenja.greska(`Mesto je sačuvano; indeks nije potvrđen: ${greska}`);
        else this.obavestenja.uspeh(potvrdi ? `${ime}: ${this.p.naziv}, indeks potvrđen.` : `${ime}: ${this.p.naziv}.`);
      },
      error: () => this.salje.set(false),
      complete: () => {
        if (!odgovoreno) this.salje.set(false);
      },
    });
  }

  zatvori(): void {
    this.ref.close();
  }

  private red(st: StudentUcionice, deo: RedSpiska['deo'], ucionica: string | null): RedSpiska {
    const potvrdi = this.p.potvrdaPotrebna(st);
    return {
      st, deo, ucionica, potvrdi, potvrdjen: !potvrdi && stanjeIndeksa(st) === 'potvrdjen', imeRecenica: `${st.ime} ${st.prezime}`,
      testovi: st.redovi.filter(r => jeUsao(r.s)).map(r => r.kratak).join(', '),
    };
  }
}

/** Podešavanje `MatDialog`-a: običan dijalog, a na ≤ 600 px donji list (pun po širini, prilepljen za dno, kao raširena kartica). */
export function konfiguracijaKoJeOvde(p: DodajKoJeOvdePodaci, donjiList: boolean): MatDialogConfig<DodajKoJeOvdePodaci> {
  const zajedno: MatDialogConfig<DodajKoJeOvdePodaci> = { data: p, autoFocus: 'input[data-trazi]', restoreFocus: true };
  if (donjiList) return { ...zajedno, width: '100vw', maxWidth: '100vw', maxHeight: '85vh', position: { bottom: '0' }, panelClass: 'gfs-donji-list' };
  return { ...zajedno, width: 'min(480px, 100vw - 32px)', maxWidth: 'calc(100vw - 32px)', maxHeight: '80vh' };
}

/**
 * Otvara „ko je ovde?“ za prazno mesto. Fokus je u polju „Traži“; posle zatvaranja bez izbora vraća se na prazno mesto. Posle smeštanja
 * prazno mesto nestaje (mreža crta karticu), pa fokus ide na `.kartica` tog mesta (odmah, ili posle sledećeg crtanja mreže).
 */
export function otvoriDodajKoJeOvde(dialog: MatDialog, podaci: DodajKoJeOvdePodaci): MatDialogRef<DodajKoJeOvdeDialog, PostavljenoMesto> {
  const donjiList = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(DONJI_LIST).matches;
  const ref = dialog.open<DodajKoJeOvdeDialog, DodajKoJeOvdePodaci, PostavljenoMesto>(DodajKoJeOvdeDialog, konfiguracijaKoJeOvde(podaci, donjiList));
  const kljuc = kljucMesta(podaci.red, podaci.kolona);
  ref.afterClosed().subscribe(rezultat => {
    if (!rezultat) return;
    const naKarticu = () => {
      const k = document.querySelector<HTMLElement>(`[data-mesto="${kljuc}"] .kartica`);
      k?.focus();
      return !!k;
    };
    if (!naKarticu()) setTimeout(naKarticu);
  });
  return ref;
}
