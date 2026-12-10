import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { MatIconRegistry } from '@angular/material/icon';
import { provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { UcionicaCmd, UcionicaInfo } from '../../../../core/api/ucionice.models';
import { KonzolaTesta, PostavljenoMesto } from '../../data-access/online.models';
import { MeraTeksta } from '../kartica-mesta/mera-teksta';
import { NASLOV_KARTICE_ID } from '../kartica-mesta/rasirena-kartica.dialog';
import { UcioniceStanje } from '../ucionica/ucionice-stanje';
import { MrezaUzivo, RadnjaUzivo } from './mreza-uzivo';
import { StudentUcionice, spojiPoStudentu, zbirTesta } from './ucionica-uzivo.model';
import { konzolaTesta, mestoInfo, stKonzole, ucionicaInfo } from './ucionica-uzivo.testing';

/* Mreža Učionice uživo (spec 8.3-8.6, 11.2): mesta sa servera, kartica po mestu, raširena kartica, „ko je ovde?“, traka punog ekrana. */

const DAN = '2026-12-09T';
const TESTOVI = [{ testId: 1, kratak: 'Zadaci' }, { testId: 2, kratak: 'Teorija' }];

/**
 * Dva praćena testa. Glavna učionica 2 × 3: na Klupi 2 · 3 sede Ime1 (novije) i Ime3 (starije, sukob); Ime2 je ušao bez mesta, Ime4 sedi u
 * „Učionici 2“. Ime1 je ušao u oba testa i čeka potvrdu na oba.
 */
function konzole(o: { zavrsenPrvi?: boolean } = {}): Map<number, KonzolaTesta> {
  return new Map([
    [1, konzolaTesta(1, [
      stKonzole(1, { mesto: mestoInfo(1, 2, 3, `${DAN}10:12:00`), napustanja: 1, napustanjaSekundi: 6 }),
      stKonzole(2),
      stKonzole(3, { mesto: mestoInfo(1, 2, 3, `${DAN}10:05:00`) }),
      stKonzole(4, { mesto: mestoInfo(2, 1, 1, `${DAN}10:13:00`) }),
    ], { cekajuPotvrdu: 4, stanje: o.zavrsenPrvi ? 'ZAVRSEN' : 'U_TOKU' })],
    [2, konzolaTesta(2, [
      stKonzole(1, { primerakId: 11, stanje: 'PREDAO', poeni: 18, mesto: mestoInfo(1, 2, 3, `${DAN}10:12:00`) }),
      stKonzole(2, { primerakId: 21, stanje: 'NIJE_USAO', racunar: false }),
    ], { cekajuPotvrdu: 1 })],
  ]);
}

/** `UcioniceStanje` bez HTTP-a: glavna 2 × 3 i „Učionica 2“ 2 × 2. */
function stanjeStub() {
  const lista = signal<UcionicaInfo[]>([ucionicaInfo(1, 2, 3), ucionicaInfo(2, 2, 2)]);
  const izbor = signal<number | null>(1);
  return {
    lista, izbor,
    ucionice: lista.asReadonly(),
    izabrana: computed(() => lista().find(u => u.id === izbor()) ?? null),
    ponudaVelicine: signal<{ redovi: number; kolone: number } | null>(null),
    greska: signal(false),
    izaberi: vi.fn((id: number) => izbor.set(id)),
    izmeni: vi.fn((id: number, cmd: UcionicaCmd): Observable<UcionicaInfo> => of({ ...lista().find(u => u.id === id)!, ...cmd })),
    napravi: vi.fn(),
    ucitaj: vi.fn(),
    sveza: vi.fn((id: number): Observable<UcionicaInfo | null> => of(lista().find(u => u.id === id) ?? null)),
    zatvoriPonudu: vi.fn(),
  };
}

@Component({
  imports: [MrezaUzivo],
  template: `
    <app-mreza-uzivo [studenti]="studenti()" [zbirovi]="zbirovi()" [oznake]="oznake" [slova]="slova" [sada]="sada" [spremno]="true" osnova="1,2"
                     [postavi]="postavi" (radnja)="radnje.push($event)" />
  `,
})
class Host {
  readonly k = signal(konzole());
  readonly studenti = computed(() => spojiPoStudentu(TESTOVI, this.k()));
  readonly zbirovi = computed(() => TESTOVI.filter(t => this.k().has(t.testId)).map(t => zbirTesta(t.testId, t.kratak, this.k().get(t.testId)!)));
  readonly oznake = new Map([[1, 'Zadaci'], [2, 'Teorija']]);
  readonly slova = new Map([[1, 'Z'], [2, 'T']]);
  readonly sada = (): number => Date.now();
  readonly postavi = vi.fn<(st: StudentUcionice, red: number, kolona: number, potvrdi: boolean) => Observable<PostavljenoMesto>>(() =>
    of({ konzola: this.k().get(1)!, potvrda: null }));
  readonly radnje: RadnjaUzivo[] = [];

  student(id: number): StudentUcionice {
    return this.studenti().find(s => s.studentId === id)!;
  }
}

const tekst = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/gu, ' ').trim();

/** Kompajliran stil komponente bez Angular-ovih `[_ngcontent-…]`. */
const stil = () => (MrezaUzivo as unknown as { ɵcmp: { styles: string[] } }).ɵcmp.styles.join('\n').replace(/\[_ng(?:content|host)-[^\]]*\]/gu, '');

/** Stil bez blokova `@media (max-width: Npx) { … }` i sami blokovi. */
function medijskiBlokovi(css: string): { blokovi: { px: number; telo: string }[]; ostatak: string } {
  const blokovi: { px: number; telo: string }[] = [];
  let ostatak = css;
  for (let m = /@media\s*\(max-width:\s*(\d+)px\)\s*\{/u.exec(ostatak); m; m = /@media\s*\(max-width:\s*(\d+)px\)\s*\{/u.exec(ostatak)) {
    let i = m.index + m[0].length;
    for (let dubina = 1; i < ostatak.length && dubina > 0; i++) dubina += ostatak[i] === '{' ? 1 : ostatak[i] === '}' ? -1 : 0;
    blokovi.push({ px: Number(m[1]), telo: ostatak.slice(m.index + m[0].length, i - 1) });
    ostatak = ostatak.slice(0, m.index) + ostatak.slice(i);
  }
  return { blokovi, ostatak };
}

/** Deklaracije pravila kome je jedan od selektora tačno `selektor`. */
const deklaracije = (css: string, selektor: string) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)]
  .filter(m => m[1].split(',').some(x => x.replace(/\s+/gu, ' ').trim() === selektor)).map(m => m[2]).join(';');

describe('MrezaUzivo', () => {
  let stanje: ReturnType<typeof stanjeStub>;

  beforeEach(() => {
    localStorage.clear();
    stanje = stanjeStub();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: UcioniceStanje, useValue: stanje },
        { provide: MeraTeksta, useValue: { verzija: signal(0), mera: (t: string, tezina: number) => t.length * (tezina === 400 ? 0.55 : 0.6) } },
      ],
    });
    vi.spyOn(TestBed.inject(MatIconRegistry), 'getNamedSvgIcon')
      .mockReturnValue(of(document.createElementNS('http://www.w3.org/2000/svg', 'svg')));
  });

  afterEach(() => {
    TestBed.inject(MatDialog).closeAll();
    vi.restoreAllMocks();
    document.querySelectorAll('app-mreza-uzivo').forEach(e => e.remove());
  });

  function napravi(): { f: ComponentFixture<Host>; host: Host; q: <T extends Element = HTMLElement>(s: string) => T | null } {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    return { f, host: f.componentInstance, q: <T extends Element = HTMLElement>(s: string) => el.querySelector<T>(s) };
  }

  /** pušta detalje primeraka koje raširena kartica traži (jedan zahtev po bloku testa) */
  function pustiDetalje(f: ComponentFixture<Host>): void {
    TestBed.inject(HttpTestingController).match(r => r.url.includes('/detalji')).forEach(r => r.flush({
      primerakId: 10, usao: `${DAN}10:12:04`, predato: null, nacinPredaje: null, uredjaj: null, dogadjaji: [],
    }));
    f.detectChanges();
  }

  /** otvara raširenu karticu mesta (klik, Enter ili Space na `.kartica`) i čeka naslov */
  async function otvoriKarticu(f: ComponentFixture<Host>, kljuc: string, kako: 'klik' | 'Enter' | ' ' = 'Enter'): Promise<void> {
    const k = document.querySelector<HTMLElement>(`[data-mesto="${kljuc}"] .kartica`)!;
    if (kako === 'klik') k.click();
    else k.dispatchEvent(new KeyboardEvent('keydown', { key: kako, bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(document.getElementById(NASLOV_KARTICE_ID)).toBeTruthy());
    f.detectChanges();
    pustiDetalje(f);
  }

  async function zatvoriSve(): Promise<void> {
    TestBed.inject(MatDialog).closeAll();
    await vi.waitFor(() => expect(TestBed.inject(MatDialog).openDialogs).toHaveLength(0));
  }

  it('mreža crta app-kartica-mesta po zauzetom mestu (prikazan je novije postavljen, „+1“); prazno mesto je dugme „ko je ovde?“', () => {
    const { q } = napravi();
    expect(document.querySelectorAll('[data-mesto]')).toHaveLength(6);
    expect(document.querySelectorAll('app-kartica-mesta')).toHaveLength(1);
    const celija = q('[data-mesto="2-3"]')!;
    expect(celija.tagName).toBe('DIV');
    expect(celija.getAttribute('data-student')).toBe('1');
    const kartica = celija.querySelector('app-kartica-mesta .kartica')!;
    expect(kartica.getAttribute('role')).toBe('button');
    expect(kartica.getAttribute('aria-label')).toBe('Klupa 2 · 3: Ime1 Prez1, indeks nije potvrđen. Otvori detalje');
    expect(tekst(celija.querySelector('.jos'))).toBe('+1');
    const prazno = q('[data-mesto="1-1"]')!;
    expect(prazno.tagName).toBe('BUTTON');
    expect(prazno.getAttribute('aria-label')).toBe('Klupa 1 · 1: slobodno mesto. Ko je ovde?');
  });

  it('prvo učitavanje spiska nije uspelo: umesto „Učitavanje…“ tekst i „Pokušaj ponovo“ (novo učitavanje odmah); spisak vraća mrežu', () => {
    const lista = stanje.lista();
    stanje.lista.set([]);
    stanje.greska.set(true);
    const { f, q } = napravi();
    expect(q('[data-ucitavanje-ucionica]')).toBeNull();
    expect(q('[data-mesto]')).toBeNull();
    expect(tekst(q('[data-greska-ucionica]'))).toBe('Spisak učionica nije stigao; pokušavam ponovo. Pokušaj ponovo');
    q<HTMLButtonElement>('[data-ucionice-ponovo]')!.click();
    expect(stanje.ucitaj).toHaveBeenCalledExactlyOnceWith(true);

    stanje.lista.set(lista);
    stanje.greska.set(false);
    f.detectChanges();
    expect(q('[data-greska-ucionica]')).toBeNull();
    expect(q('[data-mesto]')).toBeTruthy();
  });

  it('meni kartice (mAkcije) i „Isprazni raspored“ ne postoje', () => {
    const { q } = napravi();
    expect(q('[data-isprazni]')).toBeNull();
    // kartica nema meni radnji: klik otvara raširenu karticu (izbor učionice ima svoj meni, ali van mreže)
    expect(q('.mreza [aria-haspopup], .mreza .mat-mdc-menu-trigger, [data-mesto][aria-haspopup]')).toBeNull();
    expect([...document.querySelectorAll('button')].map(b => tekst(b))).not.toContain('Isprazni raspored');
  });

  it('visina ćelije u običnom prikazu je 6.5rem + 1.9rem × nMax (dva praćena testa)', () => {
    const { q, f, host } = napravi();
    expect(q<HTMLElement>('.mreza')!.style.getPropertyValue('--visina-mesta')).toBe(`${6.5 + 1.9 * 2}rem`);
    host.k.set(new Map([[1, konzole().get(1)!]]));
    f.detectChanges();
    expect(q<HTMLElement>('.mreza')!.style.getPropertyValue('--visina-mesta')).toBe(`${6.5 + 1.9}rem`);
  });

  it('klik, Enter i Space na kartici otvaraju raširenu karticu prikazanog studenta; kod sukoba je drugi u „Na ovom mestu je i“', async () => {
    const { f } = napravi();
    for (const kako of ['klik', 'Enter', ' '] as const) {
      await otvoriKarticu(f, '2-3', kako);
      expect(tekst(document.getElementById(NASLOV_KARTICE_ID))).toContain('Ime1 Prez1');
      expect(TestBed.inject(MatDialog).openDialogs).toHaveLength(1);
      const dijalog = document.querySelector('mat-dialog-container')!;
      expect(tekst(dijalog)).toContain('Glavna učionica');
      // blok po praćenom testu, oznake sa strane
      expect([...dijalog.querySelectorAll('[data-blok-testa] h3')].map(h => tekst(h))).toEqual(['Zadaci', 'Teorija']);
      expect(tekst(dijalog.querySelector('[data-ostali]'))).toContain('Na ovom mestu je i');
      expect([...dijalog.querySelectorAll('[data-na-mestu]')].map(b => b.getAttribute('data-na-mestu'))).toEqual(['3']);
      // više testova: broj testova na kojima se potvrđuje
      expect(tekst(dijalog.querySelector('[data-radnja="potvrdi"]'))).toBe('Potvrdi indeks (na 2 testa)');
      await zatvoriSve();
    }
  });

  it('raširena kartica: potvrdi (svi testovi), radnje testa sa redom i ukloni-mesto idu strani', async () => {
    const { f, host } = napravi();
    await otvoriKarticu(f, '2-3');
    document.querySelector<HTMLElement>('[data-radnja="potvrdi"]')!.click();
    document.querySelector<HTMLElement>('[data-blok-testa="1"] [data-akcija="prepisivao"]')!.click();
    document.querySelector<HTMLElement>('[data-blok-testa="2"] [data-akcija="pogledaj"]')!.click();
    document.querySelector<HTMLElement>('[data-radnja="ukloni-mesto"]')!.click();
    const s = host.student(1);
    expect(host.radnje).toEqual([
      { vrsta: 'potvrdi-sve', student: s },
      { vrsta: 'prepisivao', student: s, red: s.redovi[0], vrednost: true },
      { vrsta: 'pogledaj', student: s, red: s.redovi[1] },
      { vrsta: 'ukloni-mesto', student: s },
    ]);
  });

  it('„Premesti…“ kroz ponudu: slobodno mesto je cilj, klik šalje smesti sa studentom; posle nove konzole režim se završava', async () => {
    const { f, q, host } = napravi();
    await otvoriKarticu(f, '2-3');
    document.querySelector<HTMLElement>('[data-radnja="premesti"]')!.click();
    f.detectChanges();
    expect(tekst(q('[data-ponuda] [role="status"]'))).toBe('Premesti Ime1 Prez1: klikni slobodno mesto.');
    const cilj = q('[data-mesto="1-1"]')!;
    expect(cilj.getAttribute('aria-label')).toBe('Klupa 1 · 1: slobodno mesto. Premesti Ime1 Prez1 ovde');
    cilj.click();
    expect(host.radnje).toEqual([{ vrsta: 'smesti', student: host.student(1), red: 1, kolona: 1, potvrdi: false }]);
    const k = konzole();
    for (const t of [1, 2]) {
      const st = k.get(t)!.studenti.find(s => s.studentId === 1)!;
      st.mesto = mestoInfo(1, 1, 1, `${DAN}10:30:00`);
    }
    host.k.set(k);
    f.detectChanges();
    f.detectChanges();
    expect(tekst(q('[data-ponuda] [role="status"]'))).toBe('');
    expect(document.querySelector('[data-cilj]')).toBeNull();
    expect(q('[data-mesto="1-1"]')!.getAttribute('data-student')).toBe('1');
  });

  it('prazno mesto otvara „Klupa 1 · 2: ko je ovde?“ sa kandidatima (bez mesta, pa iz druge učionice); izbor zove postavi', async () => {
    const { f, q, host } = napravi();
    q('[data-mesto="1-2"]')!.click();
    f.detectChanges();
    await vi.waitFor(() => expect(tekst(document.querySelector('h2[mat-dialog-title]'))).toBe('Klupa 1 · 2: ko je ovde?'));
    expect([...document.querySelectorAll('[data-kandidat]')].map(e => e.getAttribute('data-kandidat'))).toEqual(['2', '4']);
    document.querySelector<HTMLElement>('[data-kandidat="2"] [data-izaberi]')!.click();
    expect(host.postavi).toHaveBeenCalledWith(host.student(2), 1, 2, true);
    expect(host.radnje).toEqual([]);
  });

  it('prevlačenje: na mesto smesti, na traku ukloni-mesto; na svoje mesto i student bez mesta na traku: ništa', () => {
    const { q, host } = napravi();
    const vuci = (od: Element, na: Element) => {
      od.dispatchEvent(new Event('dragstart', { bubbles: true }));
      na.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    };
    vuci(q('[data-nerasp="2"]')!, q('[data-mesto="1-1"]')!);
    vuci(q('[data-mesto="2-3"] .kartica')!, q('[data-nerasporedjeni]')!);
    vuci(q('[data-mesto="2-3"] .kartica')!, q('[data-mesto="2-3"]')!);
    vuci(q('[data-nerasp="2"]')!, q('[data-nerasporedjeni]')!);
    expect(host.radnje).toEqual([
      { vrsta: 'smesti', student: host.student(2), red: 1, kolona: 1, potvrdi: false },
      { vrsta: 'ukloni-mesto', student: host.student(1) },
    ]);
  });

  it('traka „Nisu raspoređeni“: samo ušli bez mesta; ko sedi u drugoj učionici je ispod trake sa „Prikaži“', () => {
    const { f, q } = napravi();
    expect([...document.querySelectorAll('[data-nerasp]')].map(e => e.getAttribute('data-nerasp'))).toEqual(['2']);
    const druga = q('[data-druga-ucionica="2"]')!;
    expect(tekst(druga)).toBe('U učionici „Učionica 2“: 1 Prikaži');
    druga.querySelector<HTMLElement>('[data-prikazi-ucionicu]')!.click();
    f.detectChanges();
    expect(stanje.izaberi).toHaveBeenCalledWith(2);
    expect(q('[data-mesto="1-1"]')!.getAttribute('data-student')).toBe('4');
  });

  it('pun ekran: dugme „Potvrdi indeks“ na kartici šalje potvrdi-sve, ne otvara karticu; fokus ostaje na kartici', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, top: 0, left: 0, right: 300, bottom: 200, width: 300, height: 200, toJSON: () => ({}),
    } as DOMRect);
    const { f, q, host } = napravi();
    q('[data-prosiri]')!.click();
    f.detectChanges();
    await new Promise(r => setTimeout(r, 0));
    f.detectChanges();
    const celija = document.querySelector('[data-mesto="2-3"]')!;
    const dugme = celija.querySelector<HTMLElement>('button.potvrdi-indeks')!;
    expect(dugme).toBeTruthy();
    dugme.focus();
    dugme.click();
    await new Promise(r => setTimeout(r, 0));
    expect(TestBed.inject(MatDialog).openDialogs).toHaveLength(0);
    expect(host.radnje).toEqual([{ vrsta: 'potvrdi-sve', student: host.student(1) }]);
    expect(document.activeElement).toBe(celija.querySelector('.kartica'));
    document.querySelector<HTMLElement>('[data-zatvori]')!.click();
    f.detectChanges();
  });

  it('trakaJedanRedNa1280: naslov, zbirovi kao jedan element (title, „…“; u toku prvi, završeni na kraju), izbor učionice, Rotiraj, Zatvori', () => {
    const { f, q, host } = napravi();
    host.k.set(konzole({ zavrsenPrvi: true }));
    q<HTMLElement>('[data-prosiri]')!.click();
    f.detectChanges();
    const traka = document.querySelector('[data-traka]')!;
    expect(tekst(traka.querySelector('.naslov'))).toBe('Učionica uživo');
    const zbir = traka.querySelectorAll('.zbirovi');
    expect(zbir).toHaveLength(1);
    expect(tekst(zbir[0])).toBe('Teorija: ušlo 1 · predalo 1 od 2 · čeka potvrdu 1; Zadaci: završen');
    expect(zbir[0].getAttribute('title')).toBe(tekst(zbir[0]));
    expect(traka.querySelector('app-izbor-ucionice')).toBeTruthy();
    expect(traka.querySelector('[data-rotiraj]')).toBeTruthy();
    expect(traka.querySelector('[data-zatvori]')).toBeTruthy();
    expect(document.querySelector('[data-redovi]')).toBeNull();
    // jedan red od 1280 px naviše: zbirovi se skraćuju sa „…“, dugmad se ne skupljaju; uže se prelama
    const { blokovi, ostatak } = medijskiBlokovi(stil());
    expect(deklaracije(ostatak, '.traka')).toMatch(/flex-wrap:\s*nowrap/u);
    expect(deklaracije(ostatak, '.traka > *')).toMatch(/flex-shrink:\s*0/u);
    const z = deklaracije(ostatak, '.traka .zbirovi');
    for (const d of [/white-space:\s*nowrap/u, /overflow:\s*hidden/u, /text-overflow:\s*ellipsis/u, /min-width:\s*0/u]) expect(z).toMatch(d);
    const uska = blokovi.filter(b => /flex-wrap:\s*wrap/u.test(deklaracije(b.telo, '.traka')));
    expect(uska).toHaveLength(1);
    expect(uska[0].px).toBeLessThan(1280);
    document.querySelector<HTMLElement>('[data-zatvori]')!.click();
    f.detectChanges();
    expect(document.querySelector('[data-pun]')).toBeNull();
  });

  it('„Gde sedi?“: ko uđe posle prvog osvežavanja je „novo“; tap na prazno mesto šalje smesti (ništa se ne menja pre konzole)', () => {
    const { f, q, host } = napravi();
    expect(q('[data-novo]')).toBeNull();
    const k = konzole();
    k.get(1)!.studenti.push(stKonzole(5, { ime: 'Ceca', prezime: 'Cvetić', stanje: 'CEKA' }));
    host.k.set(k);
    f.detectChanges();
    expect(q('[data-novo]')!.getAttribute('data-nerasp')).toBe('5');
    const cilj = q('[data-mesto="1-1"]')!;
    expect(cilj.hasAttribute('data-cilj')).toBe(true);
    cilj.click();
    f.detectChanges();
    expect(host.radnje).toEqual([{ vrsta: 'smesti', student: host.student(5), red: 1, kolona: 1, potvrdi: false }]);
    // mreža se menja tek sa konzolom: student je i dalje u ponudi
    expect(q('[data-novo]')!.getAttribute('data-nerasp')).toBe('5');
    expect(q('[data-mesto="1-1"]')!.hasAttribute('data-student')).toBe(false);
  });
});
