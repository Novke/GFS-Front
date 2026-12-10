import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import type { UcionicaInfo } from '../../../../core/api/ucionice.models';
import { MestoInfo, StudentKonzole } from '../../data-access/online.models';
import { Raspored, celijeMreze, dimenzijeEkrana, rasporedIzServera, ucitajTablu } from './ucionica.model';

/** Ono što ponuda prikazuje o studentu. */
export type StudentPonude = Pick<StudentKonzole, 'studentId' | 'ime' | 'prezime' | 'indeks'>;

export const tekstPonude = (s: StudentPonude): string => `Ušao: ${s.prezime} ${s.ime} (${s.indeks}). Gde sedi?`;

/** Šta traka nudi: novog studenta bez mesta („Gde sedi?“) ili premeštanje sa raširene kartice („Premesti…“). */
export type RezimPonude = 'gde-sedi' | 'premesti';

/**
 * Traka ponude u prikazu Učionica (i u „Proširi“, i na strani Učionica uživo). `gde-sedi`: „Ušao: Kiš Ana (GD1). Gde sedi? Klikni
 * slobodno mesto.“, brojač „još N“ i „Kasnije“. `premesti`: „Premesti Ana Kiš: klikni slobodno mesto.“ i „Odustani“. Tekst je u
 * `role="status"` koji postoji i kad nema ponude, pa čitač ekrana javi novog studenta jednom, a fokus ostaje gde je bio.
 */
@Component({
  selector: 'app-ucionica-ponuda',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ponuda" [class.ima]="student()" data-ponuda>
      <span role="status">{{ tekst() }}</span>
      @if (student(); as s) {
        @if (rezim() === 'premesti') {
          <button type="button" class="dugme" (click)="odustani.emit()" data-ponuda-odustani>Odustani</button>
        } @else {
          @if (jos() > 0) { <span class="jos" data-ponuda-jos>još {{ jos() }}</span> }
          <button type="button" class="dugme" (click)="kasnije.emit(s.studentId)" data-ponuda-kasnije>Kasnije</button>
        }
      }
    </div>
  `,
  styles: `
    .ponuda { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; font-size: 13.5px; }
    .ponuda.ima { margin-bottom: 8px; padding: 6px 10px; border: 2px solid var(--primary); border-radius: var(--radius-sm);
      background: var(--primary-soft); color: var(--primary-soft-ink); }
    .jos { font-family: var(--font-mono); font-size: 12.5px; }
    .dugme { padding: 3px 12px; border: 1px solid var(--primary); border-radius: var(--radius-sm); background: var(--surface); color: var(--ink);
      font: inherit; font-size: 13px; cursor: pointer; }
  `,
})
export class UcionicaPonuda {
  readonly student = input<StudentPonude | null>(null);
  /** koliko još čeka posle ovog */
  readonly jos = input(0);
  readonly rezim = input<RezimPonude>('gde-sedi');
  readonly kasnije = output<number>();
  /** samo u režimu `premesti` */
  readonly odustani = output<void>();
  protected readonly tekst = computed(() => {
    const s = this.student();
    if (!s) return '';
    return this.rezim() === 'premesti' ? `Premesti ${s.ime} ${s.prezime}: klikni slobodno mesto.` : `${tekstPonude(s)} Klikni slobodno mesto.`;
  });
}

/** Klik na slobodno mesto u pop-upu; mesto upisuje roditelj (`PUT …/mesto`), pop-up ne menja ništa sam. */
export interface SmestiNaMesto { studentId: number; red: number; kolona: number; }

/**
 * Neblokirajući pop-up u uglu (prikaz Tabela konzole): „Ušao: Kiš Ana (GD1). Gde sedi?“ i mala mreža izabrane učionice u istoj
 * orijentaciji (strana table iz pregledača), sa slobodnim mestima na klik. Ne krade fokus (nije dijalog); tekst je `role="status"`.
 * Zauzeta mesta su mesta studenata sa servera (`mesto` iz konzole); klik samo javlja mesto (`smesti`), a mreža se menja tek kad
 * stigne nova konzola.
 */
@Component({
  selector: 'app-ponuda-mesta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- status postoji i bez ponude: čitač ekrana javi novog studenta jednom, fokus se ne pomera -->
    <span role="status" class="sr-only">{{ tekst() }}</span>
    @if (student(); as st) {
    @if (raspored(); as r) {
    <aside class="kutija" aria-labelledby="ponuda-naslov" data-ponuda-kutija>
      <p id="ponuda-naslov" class="naslov" aria-hidden="true">{{ tekst() }}</p>
      <div class="okvir" [class]="'okvir o-' + r.tabla">
        <div class="mreza" role="group" aria-label="Slobodna mesta" [style.--kolone]="ekran().kolona" [style.--redova]="ekran().redova">
          @for (c of celije(); track c.kljuc) {
            @if (c.student) {
              <span class="mesto zauzeto" [style.grid-row]="c.ekranRed" [style.grid-column]="c.ekranKolona" aria-hidden="true"></span>
            } @else {
              <button type="button" class="mesto slobodno" [style.grid-row]="c.ekranRed" [style.grid-column]="c.ekranKolona"
                      [attr.aria-label]="c.naziv + ': postavi ' + ime()" [attr.data-ponuda-mesto]="c.kljuc" (click)="postaviNa(c.red, c.kolona)">
                {{ c.red }}·{{ c.kolona }}
              </button>
            }
          }
        </div>
        <div class="tabla" aria-hidden="true">Tabla</div>
      </div>
      <div class="dugmad">
        @if (jos() > 0) { <span class="jos" data-ponuda-jos>još {{ jos() }}</span> }
        <span class="razmak"></span>
        <button type="button" class="dugme" (click)="kasnije.emit(st.studentId)" data-ponuda-kasnije>Kasnije</button>
        <button type="button" class="dugme glavno" (click)="otvoriUcionicu.emit()" data-ponuda-ucionica>Otvori Učionicu</button>
      </div>
    </aside>
    }
    }
  `,
  styles: `
    :host { position: fixed; right: 16px; bottom: 16px; z-index: 400; width: min(340px, calc(100vw - 32px)); }
    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    .kutija { display: flex; flex-direction: column; gap: 8px; padding: 12px; border: 2px solid var(--primary); border-radius: var(--radius);
      background: var(--surface); color: var(--ink); box-shadow: var(--shadow); }
    .naslov { margin: 0; font-size: 14px; font-weight: 600; }
    .okvir { display: flex; gap: 6px; max-height: 40vh; }
    .okvir.o-dole, .okvir.o-gore { flex-direction: column; }
    .okvir.o-levo .tabla, .okvir.o-gore .tabla { order: -1; }
    .okvir.o-levo .tabla, .okvir.o-desno .tabla { writing-mode: vertical-rl; }
    .mreza { flex: 1; min-width: 0; display: grid; gap: 4px; grid-template-columns: repeat(var(--kolone, 3), minmax(0, 1fr));
      grid-template-rows: repeat(var(--redova, 5), 28px); overflow: auto; }
    .mesto { min-width: 24px; border-radius: var(--radius-sm); font: inherit; font-size: 11px; }
    .zauzeto { background: var(--surface-2); border: 1px solid var(--line); }
    .slobodno { border: 2px dashed var(--primary); background: var(--primary-soft); color: var(--primary-soft-ink); font-family: var(--font-mono); cursor: pointer; }
    .tabla { padding: 4px; border-radius: var(--radius-sm); background: var(--ink); color: var(--surface); text-align: center; font-size: 11px;
      font-weight: 600; letter-spacing: .1em; text-transform: uppercase; }
    .dugmad { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .razmak { flex: 1; }
    .jos { color: var(--ink-2); font-family: var(--font-mono); font-size: 12.5px; }
    .dugme { padding: 5px 12px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--surface); color: var(--ink); font: inherit;
      font-size: 13px; cursor: pointer; }
    .dugme.glavno { border-color: var(--primary); background: var(--primary); color: var(--primary-ink); }
  `,
})
export class PonudaMesta {
  /** `null`: nema ponude (ostaje samo prazan status) */
  readonly student = input<StudentPonude | null>(null);
  /** svi studenti sa spiska, sa mestom sa servera (mesto studenta kog nema na spisku je slobodno, kao u mreži) */
  readonly studenti = input.required<readonly { studentId: number; mesto?: MestoInfo | null }[]>();
  /** izabrana učionica (`UcioniceStanje`); `null` dok spisak učionica nije učitan: tada nema mreže */
  readonly ucionica = input<UcionicaInfo | null>(null);
  readonly jos = input(0);
  readonly kasnije = output<number>();
  readonly otvoriUcionicu = output<void>();
  readonly smesti = output<SmestiNaMesto>();

  /** strana table se čita ponovo za svakog novog studenta (mogla je da se promeni u prikazu Učionica) */
  protected readonly raspored = computed<Raspored | null>(() => {
    this.student();
    const u = this.ucionica();
    return u ? rasporedIzServera(u, ucitajTablu(u.id), this.studenti()) : null;
  });
  protected readonly ekran = computed(() => {
    const r = this.raspored();
    return r ? dimenzijeEkrana(r.tabla, r.redovi, r.kolone) : { redova: 0, kolona: 0 };
  });
  protected readonly celije = computed(() => { const r = this.raspored(); return r ? celijeMreze(r, this.studenti()) : []; });
  protected readonly tekst = computed(() => { const s = this.student(); return s ? tekstPonude(s) : ''; });
  protected readonly ime = computed(() => { const s = this.student(); return s ? `${s.ime} ${s.prezime}` : ''; });

  protected postaviNa(red: number, kolona: number): void {
    const s = this.student();
    if (s) this.smesti.emit({ studentId: s.studentId, red, kolona });
  }
}
