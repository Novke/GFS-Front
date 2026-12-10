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
import { KonzolaTesta, PostavljenoMesto, StudentKonzole } from '../../data-access/online.models';
import { MeraTeksta } from '../kartica-mesta/mera-teksta';
import { NASLOV_KARTICE_ID } from '../kartica-mesta/rasirena-kartica.dialog';
import { konzolaTesta, mestoInfo, stKonzole, ucionicaInfo } from '../ucionica-uzivo/ucionica-uzivo.testing';
import { Ucionica, UcionicaPrekidac, UcionicaRadnja, escZatvaraRezim } from './ucionica';
import { PrikazKonzole, ucitajTablu } from './ucionica.model';
import { UcioniceStanje } from './ucionice-stanje';
import { PracenjeUlazaka } from './ulasci';

/* Učionica jednog testa (spec 8.2-8.6, 11.2): mesta sa servera, kartica, raširena kartica, „ko je ovde?“, „Gde sedi?“, „Premesti…“. */

const DAN = '2026-12-09T';
/** student 1 sedi na Klupi 2 · 3 glavne učionice (2 × 3), student 4 u učionici 2 */
function pocetni(): StudentKonzole[] {
  return [
    stKonzole(1, { mesto: mestoInfo(1, 2, 3, `${DAN}10:12:00`) }),
    stKonzole(2),
    stKonzole(3, { stanje: 'NIJE_USAO', racunar: false }),
    stKonzole(4, { mesto: mestoInfo(2, 1, 1, `${DAN}10:13:00`) }),
  ];
}

const konzola = (studenti: StudentKonzole[], o: Partial<KonzolaTesta> = {}) => konzolaTesta(7, studenti, o);

/** `UcioniceStanje` bez HTTP-a: glavna 2 × 3 i „Učionica 2“ 2 × 2. */
function stanjeStub() {
  const lista = signal<UcionicaInfo[]>([ucionicaInfo(1, 2, 3), ucionicaInfo(2, 2, 2)]);
  const izbor = signal<number | null>(1);
  return {
    lista, izbor,
    ucionice: lista.asReadonly(),
    izabrana: computed(() => lista().find(u => u.id === izbor()) ?? null),
    ponudaVelicine: signal<{ redovi: number; kolone: number } | null>(null),
    izaberi: vi.fn((id: number) => izbor.set(id)),
    izmeni: vi.fn((id: number, cmd: UcionicaCmd): Observable<UcionicaInfo> => of({ ...lista().find(u => u.id === id)!, ...cmd })),
    napravi: vi.fn(),
    ucitaj: vi.fn(),
    zatvoriPonudu: vi.fn(),
  };
}

@Component({
  imports: [Ucionica, UcionicaPrekidac],
  template: `
    <app-ucionica-prekidac [prikaz]="prikaz()" (promena)="prikaz.set($event)" />
    <app-ucionica [testId]="7" [konzola]="k()" naziv="1. kolokvijum – teorija" [sadaMs]="sada" [pracenje]="pracenje" [postavi]="postavi"
                  (radnja)="radnje.push($event)" />
  `,
})
class Host {
  readonly prikaz = signal<PrikazKonzole>('tabela');
  readonly k = signal(konzola(pocetni()));
  readonly sada = Date.now();
  readonly pracenje = new PracenjeUlazaka();
  readonly postavi = vi.fn<(studentId: number, red: number, kolona: number, potvrdi: boolean) => Observable<PostavljenoMesto>>(() =>
    of({ konzola: this.k(), potvrda: null }));
  readonly radnje: UcionicaRadnja[] = [];
}

const tekst = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/gu, ' ').trim();

describe('Ucionica', () => {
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
    document.querySelectorAll('app-ucionica').forEach(e => e.remove());
  });

  function napravi(): { f: ComponentFixture<Host>; host: Host; q: <T extends Element = HTMLElement>(s: string) => T | null; d: typeof document } {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    return { f, host: f.componentInstance, q: <T extends Element = HTMLElement>(s: string) => el.querySelector<T>(s), d: document };
  }

  /** otvara raširenu karticu mesta Enter-om i čeka naslov; detalje pušta */
  async function otvoriKarticu(f: ComponentFixture<Host>, kljuc: string, taster: 'Enter' | ' ' = 'Enter'): Promise<void> {
    const k = document.querySelector<HTMLElement>(`[data-mesto="${kljuc}"] .kartica`)!;
    k.dispatchEvent(new KeyboardEvent('keydown', { key: taster, bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(document.getElementById(NASLOV_KARTICE_ID)).toBeTruthy());
    f.detectChanges();
    TestBed.inject(HttpTestingController).match(r => r.url.includes('/detalji')).forEach(r => r.flush({
      primerakId: 10, usao: `${DAN}10:12:04`, predato: null, nacinPredaje: null, uredjaj: null, dogadjaji: [],
    }));
    f.detectChanges();
  }

  it('markup (U6): zauzeto mesto je ćelija sa data-mesto i data-student i karticom; prazno je dugme „ko je ovde?“', () => {
    const { q } = napravi();
    const celija = q('[data-mesto="2-3"]')!;
    expect(celija.tagName).toBe('DIV');
    expect(celija.getAttribute('data-student')).toBe('1');
    const kartica = celija.querySelector('.kartica')!;
    expect(kartica.getAttribute('role')).toBe('button');
    expect(kartica.getAttribute('tabindex')).toBe('0');
    expect(kartica.getAttribute('aria-label')).toBe('Klupa 2 · 3: Ime1 Prez1, indeks nije potvrđen. Otvori detalje');
    expect(celija.querySelector('app-kartica-mesta')!.classList.contains('mesto-sadrzaj')).toBe(true);
    const prazno = q('[data-mesto="1-1"]')!;
    expect(prazno.tagName).toBe('BUTTON');
    expect(prazno.getAttribute('aria-label')).toBe('Klupa 1 · 1: slobodno mesto. Ko je ovde?');
    expect(document.querySelectorAll('[data-mesto]')).toHaveLength(6);
  });

  it('traka „Nisu raspoređeni“: ušli bez mesta i mesto van veličine; ko sedi u drugoj učionici nije tu (ispodTrakeDrugaUcionica)', () => {
    const { f, q, host } = napravi();
    host.k.set(konzola([...pocetni(), stKonzole(5, { mesto: mestoInfo(1, 5, 5, `${DAN}10:14:00`) })]));
    f.detectChanges();
    const nerasp = [...document.querySelectorAll('[data-nerasp]')].map(e => e.getAttribute('data-nerasp'));
    expect(nerasp).toEqual(['2', '5']);
    expect(tekst(q('#nerasp-naslov'))).toBe('Nisu raspoređeni (2)');
    const druga = q('[data-druga-ucionica="2"]')!;
    expect(tekst(druga)).toBe('U učionici „Učionica 2“: 1 Prikaži');
    druga.querySelector<HTMLElement>('[data-prikazi-ucionicu]')!.click();
    f.detectChanges();
    expect(stanje.izaberi).toHaveBeenCalledWith(2);
    expect(q('[data-mesto="1-1"]')!.getAttribute('data-student')).toBe('4');
    // u glavnoj sede student 1 i student 5 (van veličine glavne, ali u njoj)
    expect(tekst(q('[data-druga-ucionica="1"]'))).toBe('U učionici „Glavna učionica“: 2 Prikaži');
  });

  it('„Gde sedi?“ iz mesto == null: tap na prazno mesto šalje smesti; student koji dobije mesto ispada iz reda', () => {
    const { f, q, host } = napravi();
    host.pracenje.azuriraj([]);
    host.pracenje.azuriraj([2]);
    host.k.set(konzola(pocetni()));
    f.detectChanges();
    expect(q('[data-nerasp="2"]')!.hasAttribute('data-novo')).toBe(true);
    expect(tekst(q('[data-ponuda] [role="status"]'))).toContain('Klikni slobodno mesto.');
    const cilj = q('[data-mesto="1-1"]')!;
    expect(cilj.hasAttribute('data-cilj')).toBe(true);
    expect(cilj.getAttribute('aria-label')).toBe('Klupa 1 · 1: slobodno mesto. Postavi Ime2 Prez2');
    cilj.click();
    expect(host.radnje).toEqual([{ vrsta: 'smesti', studentId: 2, red: 1, kolona: 1, potvrdi: false }]);
    expect(stanje.izaberi).not.toHaveBeenCalled();

    const sada = pocetni();
    sada[1] = stKonzole(2, { mesto: mestoInfo(1, 1, 1, `${DAN}10:20:00`) });
    host.k.set(konzola(sada));
    f.detectChanges();
    expect(q('[data-nerasp="2"]')).toBeNull();
    expect(q('[data-mesto="1-1"]')!.getAttribute('data-student')).toBe('2');
    expect(document.querySelector('[data-cilj]')).toBeNull();
    expect(tekst(q('[data-ponuda] [role="status"]'))).toBe('');
  });

  it('prazno mesto bez ponude otvara „Klupa 1 · 2: ko je ovde?“; izbor zove postavi na tu klupu', async () => {
    const { f, q, host } = napravi();
    q('[data-mesto="1-2"]')!.click();
    f.detectChanges();
    await vi.waitFor(() => expect(tekst(document.querySelector('h2[mat-dialog-title]'))).toBe('Klupa 1 · 2: ko je ovde?'));
    expect([...document.querySelectorAll('[data-kandidat]')].map(e => e.getAttribute('data-kandidat'))).toEqual(['2', '4']);
    document.querySelector<HTMLElement>('[data-kandidat="2"] [data-izaberi]')!.click();
    expect(host.postavi).toHaveBeenCalledWith(2, 1, 2, true);
    // drugi klik dok je dijalog otvoren ne otvara drugi
    q('[data-mesto="1-1"]')!.click();
    expect(TestBed.inject(MatDialog).openDialogs.length).toBeLessThanOrEqual(1);
  });

  it('prevlačenje: na mesto šalje smesti, na traku ukloni-mesto; na svoje mesto i student bez mesta na traku: ništa', () => {
    const { q, host } = napravi();
    const vuci = (od: Element, na: Element) => {
      od.dispatchEvent(new Event('dragstart', { bubbles: true }));
      na.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    };
    vuci(q('[data-nerasp="2"]')!, q('[data-mesto="1-1"]')!);
    vuci(q('[data-mesto="2-3"] .kartica')!, q('[data-nerasporedjeni]')!);
    vuci(q('[data-mesto="2-3"] .kartica')!, q('[data-mesto="2-3"]')!);
    vuci(q('[data-nerasp="2"]')!, q('[data-nerasporedjeni]')!);
    vuci(q('[data-mesto="2-3"] .kartica')!, q('[data-mesto="2-1"]')!);
    expect(host.radnje).toEqual([
      { vrsta: 'smesti', studentId: 2, red: 1, kolona: 1, potvrdi: false },
      { vrsta: 'ukloni-mesto', studentId: 1 },
      { vrsta: 'smesti', studentId: 1, red: 2, kolona: 1, potvrdi: false },
    ]);
  });

  it('Enter i Space na kartici otvaraju raširenu karticu (jedan test, naziv učionice)', async () => {
    const { f } = napravi();
    await otvoriKarticu(f, '2-3', 'Enter');
    expect(tekst(document.getElementById(NASLOV_KARTICE_ID))).toContain('Ime1 Prez1');
    expect(tekst(document.querySelector('mat-dialog-container'))).toContain('Glavna učionica');
    TestBed.inject(MatDialog).closeAll();
    await vi.waitFor(() => expect(TestBed.inject(MatDialog).openDialogs).toHaveLength(0));
    await otvoriKarticu(f, '2-3', ' ');
    expect(TestBed.inject(MatDialog).openDialogs).toHaveLength(1);
  });

  it('pun ekran: dugme „Potvrdi indeks“ je brat kartice, ne otvara karticu, šalje potvrdi; fokus ostaje na kartici', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, top: 0, left: 0, right: 300, bottom: 200, width: 300, height: 200, toJSON: () => ({}),
    } as DOMRect);
    const { f, q, host } = napravi();
    q('[data-prosiri]')!.click();
    f.detectChanges();
    await new Promise(r => setTimeout(r, 0)); // PunEkran stavlja fokus na „Zatvori“ posle tika
    f.detectChanges();
    const celija = document.querySelector('[data-mesto="2-3"]')!;
    const dugme = celija.querySelector<HTMLElement>('button.potvrdi-indeks')!;
    expect(dugme).toBeTruthy();
    expect(dugme.parentElement).toBe(celija.querySelector('.kartica')!.parentElement);
    expect(dugme.getAttribute('aria-label')).toBe('Potvrdi indeks: Ime1 Prez1');
    dugme.focus();
    dugme.click();
    await new Promise(r => setTimeout(r, 0));
    expect(TestBed.inject(MatDialog).openDialogs).toHaveLength(0);
    expect(host.radnje).toEqual([{ vrsta: 'potvrdi', student: host.k().studenti[0] }]);
    expect(document.activeElement).toBe(celija.querySelector('.kartica'));
  });

  it('raširena kartica: potvrdi, test radnje i ukloni-mesto idu roditelju kao radnje Učionice', async () => {
    const { f, host } = napravi();
    await otvoriKarticu(f, '2-3');
    document.querySelector<HTMLElement>('[data-radnja="potvrdi"]')!.click();
    document.querySelector<HTMLElement>('[data-akcija="prepisivao"]')!.click();
    document.querySelector<HTMLElement>('[data-akcija="pogledaj"]')!.click();
    document.querySelector<HTMLElement>('[data-radnja="ukloni-mesto"]')!.click();
    const s = host.k().studenti[0];
    expect(host.radnje).toEqual([
      { vrsta: 'potvrdi', student: s },
      { vrsta: 'prepisivao', student: s, vrednost: true },
      { vrsta: 'pogledaj', student: s },
      { vrsta: 'ukloni-mesto', studentId: 1 },
    ]);
  });

  it('„Premesti…“: ponuda „Premesti Ime1 Prez1“, slobodna mesta kao cilj, smesti; posle nove konzole režim se završava', async () => {
    const { f, q, host } = napravi();
    await otvoriKarticu(f, '2-3');
    document.querySelector<HTMLElement>('[data-radnja="premesti"]')!.click();
    f.detectChanges();
    expect(tekst(q('[data-ponuda] [role="status"]'))).toBe('Premesti Ime1 Prez1: klikni slobodno mesto.');
    expect(q('[data-ponuda-odustani]')).toBeTruthy();
    expect(q('[data-ponuda-kasnije]')).toBeNull();
    const cilj = q('[data-mesto="1-1"]')!;
    expect(cilj.getAttribute('aria-label')).toBe('Klupa 1 · 1: slobodno mesto. Premesti Ime1 Prez1 ovde');
    expect(q('[data-mesto="2-3"]')!.hasAttribute('data-cilj')).toBe(false);
    cilj.click();
    expect(host.radnje).toEqual([{ vrsta: 'smesti', studentId: 1, red: 1, kolona: 1, potvrdi: false }]);
    const sada = pocetni();
    sada[0] = stKonzole(1, { mesto: mestoInfo(1, 1, 1, `${DAN}10:30:00`) });
    host.k.set(konzola(sada));
    f.detectChanges();
    f.detectChanges();
    expect(tekst(q('[data-ponuda] [role="status"]'))).toBe('');
    expect(document.querySelector('[data-cilj]')).toBeNull();
  });

  it('„Premesti…“: „Odustani“ vraća mrežu bez cilja', async () => {
    const { f, q } = napravi();
    await otvoriKarticu(f, '2-3');
    document.querySelector<HTMLElement>('[data-radnja="premesti"]')!.click();
    f.detectChanges();
    q('[data-ponuda-odustani]')!.click();
    f.detectChanges();
    expect(document.querySelector('[data-cilj]')).toBeNull();
    expect(q('[data-mesto="1-1"]')!.getAttribute('aria-label')).toBe('Klupa 1 · 1: slobodno mesto. Ko je ovde?');
  });

  it('podrazumevano je tabla levo; „Rotiraj“ pamti stranu table po učionici', () => {
    const { f, q } = napravi();
    expect(q('.okvir')!.classList.contains('o-levo')).toBe(true);
    expect(q('[data-mesto="1-2"]')!.style.gridRow).toContain('2');
    q<HTMLElement>('[data-rotiraj]')!.click();
    f.detectChanges();
    expect(q('.okvir')!.classList.contains('o-dole')).toBe(true);
    expect(ucitajTablu(1)).toBe('dole');
    expect(ucitajTablu(2)).toBe('levo');
    expect(q('[data-mesto="2-3"]')!.getAttribute('data-student')).toBe('1');
  });

  it('polja veličine menjaju učionicu na serveru (blur), uz napomenu da važi za sve testove', () => {
    const { q } = napravi();
    const redovi = q<HTMLInputElement>('[data-redovi]')!;
    expect(redovi.value).toBe('2');
    expect(tekst(q('[data-napomena]'))).toBe('Važi za sve testove u ovoj učionici.');
    expect(redovi.getAttribute('aria-describedby')).toBe('ucionica-napomena');
    redovi.value = '4';
    redovi.dispatchEvent(new Event('blur'));
    expect(stanje.izmeni).toHaveBeenCalledWith(1, { naziv: 'Glavna učionica', redovi: 4, kolone: 3 });
  });

  it('pun ekran: jedna traka sa zbirovima u jednom elementu (title), „Zatvori“ i Esc (ne dok je otvoren overlay)', () => {
    const { f, q, host } = napravi();
    const s = pocetni();
    s[1] = stKonzole(2, { napustanja: 2, napustanjaSekundi: 12 });
    host.k.set(konzola(s, { cekajuPotvrdu: 3 }));
    q<HTMLElement>('[data-prosiri]')!.click();
    f.detectChanges();
    const traka = document.querySelector('[data-traka]')!;
    expect(tekst(traka.querySelector('.naslov'))).toBe('1. kolokvijum – teorija');
    const zbir = traka.querySelectorAll('.zbirovi');
    expect(zbir).toHaveLength(1);
    expect(tekst(zbir[0])).toBe('Ušlo 3 · predalo 0 od 4 · Čekaju potvrdu: 3 · Izlazili: 1');
    expect(zbir[0].getAttribute('title')).toBe(tekst(zbir[0]));
    expect(traka.querySelector('app-izbor-ucionice')).toBeTruthy();
    expect(document.querySelector('[data-redovi]')).toBeNull();
    host.k.set(konzola(s, { stanje: 'ZAVRSEN' }));
    f.detectChanges();
    expect(tekst(document.querySelector('[data-zbir-ucionica]'))).toBe('Teorija: završen');

    const pane = document.createElement('div');
    pane.className = 'cdk-overlay-container';
    pane.innerHTML = '<div class="cdk-overlay-pane"></div>';
    document.body.appendChild(pane);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    f.detectChanges();
    expect(document.querySelector('[data-pun]')).toBeTruthy();
    pane.remove();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    f.detectChanges();
    expect(document.querySelector('[data-pun]')).toBeNull();
    q<HTMLElement>('[data-prosiri]')!.click();
    f.detectChanges();
    document.querySelector<HTMLElement>('[data-zatvori]')!.click();
    f.detectChanges();
    expect(document.querySelector('[data-pun]')).toBeNull();
    expect(q('[data-prosiri]')).toBeTruthy();
  });

  it('student SADA van testa: crvena kartica sa tekstom za čitač; bez mesta crven i u traci sa „Van testa 0:4x“', () => {
    const { f, q, host } = napravi();
    const s = pocetni();
    s[0] = stKonzole(1, { mesto: mestoInfo(1, 2, 3, `${DAN}10:12:00`), napoljuOdMs: host.sada - 42_000 });
    s[1] = stKonzole(2, { napoljuOdMs: host.sada - 42_000 });
    host.k.set(konzola(s));
    f.detectChanges();
    const k = q('[data-mesto="2-3"] .kartica')!;
    expect(k.classList.contains('van')).toBe(true);
    expect(k.getAttribute('aria-label')).toContain('sada van testa');
    const li = q('[data-nerasp="2"]')!;
    expect(li.classList.contains('van')).toBe(true);
    expect(li.querySelector('[data-van-sada]')!.textContent).toMatch(/Van testa 0:4\d/u);
  });

  it('dok spisak učionica nije stigao: „Učitavanje učionica…“, bez mreže', () => {
    stanje.lista.set([]);
    stanje.izbor.set(null);
    const { q } = napravi();
    expect(tekst(q('[data-ucitavanje-ucionica]'))).toBe('Učitavanje učionica…');
    expect(q('[data-mesto]')).toBeNull();
  });

  it('Esc: samo Escape, ne ako je već obrađen i ne uz otvoren overlay', () => {
    expect(escZatvaraRezim({ key: 'Escape', defaultPrevented: false }, false)).toBe(true);
    expect(escZatvaraRezim({ key: 'Escape', defaultPrevented: false }, true)).toBe(false);
    expect(escZatvaraRezim({ key: 'Escape', defaultPrevented: true }, false)).toBe(false);
    expect(escZatvaraRezim({ key: 'a', defaultPrevented: false }, false)).toBe(false);
  });

  it('prekidač javlja izbor i pamti ga u pregledaču', () => {
    const { f, q, host } = napravi();
    q<HTMLElement>('[data-prikaz-ucionica]')!.click();
    f.detectChanges();
    expect(host.prikaz()).toBe('ucionica');
    expect(localStorage.getItem('gfs.konzola-prikaz.v1')).toBe('ucionica');
    expect(q('[data-prikaz-ucionica]')!.getAttribute('aria-pressed')).toBe('true');
  });
});
