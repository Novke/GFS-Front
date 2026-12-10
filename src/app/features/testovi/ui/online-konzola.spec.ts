import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatIconRegistry } from '@angular/material/icon';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { errorInterceptor } from '../../../core/api/error.interceptor';
import type { UcionicaInfo } from '../../../core/api/ucionice.models';
import { NotificationStore, Poruka } from '../../../core/state/notification.store';
import { KonzolaTesta, MestoInfo, StudentKonzole } from '../data-access/online.models';
import { PRAG_IZLASKA_S } from '../data-access/online.pravila';
import { MeraTeksta } from './kartica-mesta/mera-teksta';
import { dugoIzlazio, OnlineKonzola } from './online-konzola';
import { mestoInfo, ucionicaInfo } from './ucionica-uzivo/ucionica-uzivo.testing';
import { Ucionica, UcionicaRadnja } from './ucionica/ucionica';
import { UcioniceStanje } from './ucionica/ucionice-stanje';

function student(id: number, izmena: Partial<StudentKonzole> = {}): StudentKonzole {
  return {
    primerakId: id, studentId: id, ime: `Ime${id}`, prezime: `Prezime${id}`, indeks: `GD${id}`, grupaTesta: 'A', stanje: 'RADI', popunjeno: 0,
    ukupnoPolja: 2, rokMs: null, produzenjeMin: 0, predato: null, racunar: false, promenaUredjaja: 0, napustanja: 0, napustanjaSekundi: 0,
    drugaMreza: false, prepisivao: false, poeni: null, identitetPotvrdjen: null, mesto: null, nacinPredaje: null, ...izmena,
  };
}

function konzola(studenti: StudentKonzole[]): KonzolaTesta {
  return {
    testId: 5, stanje: 'U_TOKU', serverVremeMs: Date.now(), maxPoena: 10, usli: studenti.length, predalo: 0, ukupno: studenti.length, studenti,
    potvrdaIdentiteta: true, cekajuPotvrdu: studenti.length,
    smena: { id: 5, ulazniKod: null, ulazOtvoren: null, pokrenuta: null, rokMs: null, zatvorena: null },
  } as KonzolaTesta;
}

const DAN = '2026-12-09T';
const sedi = (red: number, kolona: number, ucionicaId = 1): MestoInfo => mestoInfo(ucionicaId, red, kolona, `${DAN}10:12:00`);
const jeKonzola = (url: string) => url.endsWith('test/5/online/konzola');
const jeSpisakUcionica = (url: string) => url.endsWith('ucionice');

describe('dugoIzlazio', () => {
  it(`prag je ${PRAG_IZLASKA_S} s ukupno van testa`, () => {
    expect(PRAG_IZLASKA_S).toBe(10);
    expect(dugoIzlazio(student(1, { napustanja: 3, napustanjaSekundi: 9 }))).toBe(false);
    expect(dugoIzlazio(student(1, { napustanja: 1, napustanjaSekundi: 10 }))).toBe(true);
  });
});

/**
 * Konzola sa pravim `UcioniceStanje` (strana ga daje u `providers`): pri otvaranju idu `GET konzola` i `GET ucionice`. `globalnaGreska`
 * uključuje `errorInterceptor` (snackbar sa porukom servera, kao u aplikaciji).
 */
function postavi(globalnaGreska = false): void {
  TestBed.configureTestingModule({
    providers: [
      globalnaGreska ? provideHttpClient(withInterceptors([errorInterceptor])) : provideHttpClient(), provideHttpClientTesting(),
      provideRouter([]),
      { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      { provide: MeraTeksta, useValue: { verzija: signal(0), mera: (t: string, tezina: number) => t.length * (tezina === 400 ? 0.55 : 0.6) } },
    ],
  });
  vi.spyOn(TestBed.inject(MatIconRegistry), 'getNamedSvgIcon')
    .mockReturnValue(of(document.createElementNS('http://www.w3.org/2000/svg', 'svg')));
}

/** otvara konzolu testa 5 i pušta prvu konzolu i spisak učionica */
async function otvori(studenti: StudentKonzole[], ucionice: UcionicaInfo[] = [ucionicaInfo(1, 2, 2)]) {
  const http = TestBed.inject(HttpTestingController);
  const f = TestBed.createComponent(OnlineKonzola);
  f.componentRef.setInput('testId', 5);
  f.componentRef.setInput('stanjeTesta', 'U_TOKU');
  // kao strana testa (`online-test.ts`): pun naziv „{tip} · {predmet} · {grupa}“ i tip posebno
  f.componentRef.setInput('naziv', '1. kolokvijum – teorija · Uvod u primenu računara · GD-2025');
  f.componentRef.setInput('tipTesta', '1. kolokvijum – teorija');
  f.detectChanges();
  await Promise.resolve();
  http.expectOne(r => jeSpisakUcionica(r.url)).flush(ucionice);
  http.expectOne(r => jeKonzola(r.url)).flush(konzola(studenti));
  f.detectChanges();
  return { f, http, el: f.nativeElement as HTMLElement };
}

/** sledeće osvežavanje konzole (povratak na karticu) */
function osvezi(f: ComponentFixture<OnlineKonzola>, http: HttpTestingController, studenti: StudentKonzole[]): void {
  document.dispatchEvent(new Event('visibilitychange'));
  http.expectOne(r => jeKonzola(r.url)).flush(konzola(studenti));
  f.detectChanges();
}

const slobodna = (kutija: Element) => [...kutija.querySelectorAll('[data-ponuda-mesto]')].map(b => b.getAttribute('data-ponuda-mesto')).sort();

function poruke(): Poruka[] {
  const sve: Poruka[] = [];
  TestBed.inject(NotificationStore).poruke$.subscribe(p => sve.push(p));
  return sve;
}

describe('OnlineKonzola: izlasci', () => {
  // prikaz Tabela (izbor prikaza i učionice su u localStorage, koji drugi specovi u istom radniku mogu da ostave)
  beforeEach(() => {
    localStorage.clear();
    postavi();
  });
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    vi.restoreAllMocks();
  });

  it('red narandžast od praga, oznaka istaknuta; „Izlazili: N“ broji sve koji su izlazili i filtrira', async () => {
    const { f, el } = await otvori([
      student(1),
      student(2, { napustanja: 1, napustanjaSekundi: 4 }),
      student(3, { napustanja: 2, napustanjaSekundi: 12 }),
    ]);
    const red = (id: number) => el.querySelector(`[data-primerak="${id}"]`)!;
    expect(red(3).classList).toContain('izlazio');
    expect(red(3).querySelector('[data-napustanja]')?.classList).toContain('jako');
    expect(red(3).querySelector('[data-napustanja]')?.textContent?.trim()).toBe('⚠ izašao 2× (12 s)');
    expect(red(2).classList).not.toContain('izlazio');
    expect(red(2).querySelector('[data-napustanja]')?.textContent?.trim()).toBe('izašao 1× (4 s)');
    const dugme = el.querySelector<HTMLButtonElement>('[data-izlazili]')!;
    expect(dugme.textContent?.trim()).toBe('Izlazili: 2');
    dugme.click();
    f.detectChanges();
    expect([...el.querySelectorAll('[data-primerak]')].map(r => r.getAttribute('data-primerak'))).toEqual(['2', '3']);
    expect(dugme.getAttribute('aria-pressed')).toBe('true');
    // „Čekaju potvrdu“ preuzima filter; drugi klik skida
    el.querySelector<HTMLButtonElement>('[data-cekaju-potvrdu]')!.click();
    f.detectChanges();
    expect(dugme.getAttribute('aria-pressed')).toBe('false');
    expect(el.querySelectorAll('[data-primerak]')).toHaveLength(3);
    el.querySelector<HTMLButtonElement>('[data-cekaju-potvrdu]')!.click();
    f.detectChanges();
    expect(el.querySelectorAll('[data-primerak]')).toHaveLength(3);
  });

  it('niko nije izlazio: „Izlazili: 0“, filter kaže da niko nije izlazio', async () => {
    const { f, el } = await otvori([student(1)]);
    el.querySelector<HTMLButtonElement>('[data-izlazili]')!.click();
    f.detectChanges();
    expect(el.textContent).toContain('Niko nije izlazio sa testa.');
    expect(el.querySelector('.izlazio')).toBeNull();
  });
});

describe('OnlineKonzola: ponuda „Gde sedi?“ u prikazu Tabela (mesta sa servera)', () => {
  beforeEach(() => {
    localStorage.clear();
    postavi();
  });
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('ko je ušao pre otvaranja ne iskače; ko uđe između dva osvežavanja dobija pop-up; klik šalje PUT, a mrežu menja tek odgovor', async () => {
    const { f, http, el } = await otvori([student(1, { mesto: sedi(1, 1) }), student(2, { stanje: 'NIJE_USAO' })]);
    expect(el.querySelector('[data-ponuda-kutija]')).toBeNull();

    // sledeće osvežavanje: ušli su 2 i 3, oba bez mesta
    osvezi(f, http, [student(1, { mesto: sedi(1, 1) }), student(2), student(3, { stanje: 'CEKA' })]);
    const kutija = el.querySelector('[data-ponuda-kutija]')!;
    expect(kutija.textContent).toContain('Ušao: Prezime2 Ime2 (GD2). Gde sedi?');
    expect(kutija.querySelector('[data-ponuda-jos]')!.textContent).toContain('još 1');
    // glavna 2 × 2, mesto 1 · 1 je zauzeto (redosled na ekranu prati stranu table, pa se poredi skup)
    expect(slobodna(kutija)).toEqual(['1-2', '2-1', '2-2']);
    expect(el.querySelector('[role="status"]')!.textContent).toContain('Ušao: Prezime2 Ime2');

    kutija.querySelector<HTMLButtonElement>('[data-ponuda-mesto="1-2"]')!.click();
    f.detectChanges();
    const put = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('test/5/online/primerci/2/mesto'));
    expect(put.request.body).toEqual({ ucionicaId: 1, red: 1, kolona: 2, potvrdi: false });
    // bez lokalne promene: dok server ne odgovori, ponuda je i dalje za studenta 2
    expect(el.querySelector('[data-ponuda-kutija]')!.textContent).toContain('Prezime2 Ime2');
    put.flush({ konzola: konzola([student(1, { mesto: sedi(1, 1) }), student(2, { mesto: sedi(1, 2) }), student(3, { stanje: 'CEKA' })]), potvrda: null });
    f.detectChanges();

    // sledeći u redu: 3 (zauzeta su 1 · 1 i 1 · 2 po odgovoru); „Kasnije“ ga skida bez novog iskakanja
    const druga = el.querySelector('[data-ponuda-kutija]')!;
    expect(druga.textContent).toContain('Prezime3 Ime3');
    expect(slobodna(druga)).toEqual(['2-1', '2-2']);
    el.querySelector<HTMLButtonElement>('[data-ponuda-kasnije]')!.click();
    f.detectChanges();
    expect(el.querySelector('[data-ponuda-kutija]')).toBeNull();
    osvezi(f, http, [student(1, { mesto: sedi(1, 1) }), student(2, { mesto: sedi(1, 2) }), student(3)]);
    expect(el.querySelector('[data-ponuda-kutija]')).toBeNull();
  });

  it('nema slobodnog mesta: nema ponude; kad učionica poraste, ponuda se javlja; „Otvori Učionicu“ prebacuje prikaz', async () => {
    const { f, http, el } = await otvori([student(1, { mesto: sedi(1, 1) })], [ucionicaInfo(1, 1, 1)]);
    osvezi(f, http, [student(1, { mesto: sedi(1, 1) }), student(2)]);
    expect(el.querySelector('[data-ponuda-kutija]')).toBeNull();

    // drugi nastavnik je povećao učionicu: novi spisak, ponuda se računa nad njom
    f.debugElement.injector.get(UcioniceStanje).ucitaj(true);
    http.expectOne(r => jeSpisakUcionica(r.url)).flush([ucionicaInfo(1, 1, 2)]);
    f.detectChanges();
    const kutija = el.querySelector('[data-ponuda-kutija]')!;
    expect(kutija.textContent).toContain('Prezime2 Ime2');
    expect(kutija.querySelectorAll('[data-ponuda-mesto]')).toHaveLength(1);

    el.querySelector<HTMLButtonElement>('[data-ponuda-ucionica]')!.click();
    f.detectChanges();
    expect(el.querySelector('app-ucionica')).toBeTruthy();
    expect(localStorage.getItem('gfs.konzola-prikaz.v1')).toBe('ucionica');
    expect([...el.querySelectorAll('[data-nerasp]')].map(e => e.getAttribute('data-nerasp'))).toEqual(['2']);
    expect(el.querySelectorAll('button[data-mesto]')).toHaveLength(1);
  });
});

describe('OnlineKonzola: radnje prikaza „Učionica“ (mesto, potvrda)', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('gfs.konzola-prikaz.v1', 'ucionica');
  });
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  const pocetni = () => [student(1, { mesto: sedi(1, 1) }), student(2)];
  const ucionica = (f: ComponentFixture<OnlineKonzola>) => f.debugElement.query(By.directive(Ucionica)).componentInstance as Ucionica;
  const posalji = (f: ComponentFixture<OnlineKonzola>, r: UcionicaRadnja) => {
    ucionica(f).radnja.emit(r);
    f.detectChanges();
  };

  it('smesti uz potvrdu: PUT sa potvrdi, odgovor zamenjuje konzolu; potvrda.greska → snackbar greške', async () => {
    postavi();
    const sve = poruke();
    const { f, http, el } = await otvori(pocetni());
    posalji(f, { vrsta: 'smesti', studentId: 2, red: 2, kolona: 2, potvrdi: true });
    const put = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('test/5/online/primerci/2/mesto'));
    expect(put.request.body).toEqual({ ucionicaId: 1, red: 2, kolona: 2, potvrdi: true });
    put.flush({ konzola: konzola([student(1, { mesto: sedi(1, 1) }), student(2, { mesto: sedi(2, 2) })]), potvrda: { greska: 'Primerak je poništen.' } });
    f.detectChanges();
    expect(el.querySelector('[data-mesto="2-2"]')!.getAttribute('data-student')).toBe('2');
    expect(sve).toEqual([{ tip: 'greska', tekst: 'Mesto je sačuvano; indeks nije potvrđen: Primerak je poništen.', akcija: undefined }]);
  });

  it('posle409NemaLokalnePromene: snackbar sa porukom servera, mreža ostaje kakvu je dala poslednja konzola; nov pokušaj je dozvoljen', async () => {
    postavi(true);
    const sve = poruke();
    const { f, http, el } = await otvori(pocetni());
    const pre = ucionica(f).konzola();
    posalji(f, { vrsta: 'smesti', studentId: 2, red: 1, kolona: 2, potvrdi: false });
    // dupli klik dok zahtev traje ne šalje drugi
    posalji(f, { vrsta: 'smesti', studentId: 2, red: 1, kolona: 2, potvrdi: false });
    http.expectOne(r => r.method === 'PUT' && r.url.endsWith('test/5/online/primerci/2/mesto'))
      .flush({ reason: 'Mesto se upravo menja; pokušaj ponovo.' }, { status: 409, statusText: 'Conflict' });
    f.detectChanges();
    expect(sve).toEqual([{ tip: 'greska', tekst: 'Mesto se upravo menja; pokušaj ponovo.', akcija: undefined }]);
    expect(ucionica(f).konzola()).toBe(pre);
    expect(el.querySelector('button[data-mesto="1-2"]')).toBeTruthy();
    expect([...el.querySelectorAll('[data-nerasp]')].map(e => e.getAttribute('data-nerasp'))).toEqual(['2']);

    posalji(f, { vrsta: 'smesti', studentId: 2, red: 1, kolona: 2, potvrdi: false });
    http.expectOne(r => r.method === 'PUT' && r.url.endsWith('test/5/online/primerci/2/mesto'))
      .flush({ konzola: konzola([student(1, { mesto: sedi(1, 1) }), student(2, { mesto: sedi(1, 2) })]), potvrda: null });
    f.detectChanges();
    expect(el.querySelector('[data-mesto="1-2"]')!.getAttribute('data-student')).toBe('2');
  });

  it('smeštanje prekida osvežavanje koje leti (njegov odgovor bi bio stariji)', async () => {
    postavi();
    const { f, http } = await otvori(pocetni());
    document.dispatchEvent(new Event('visibilitychange'));
    const osvezavanje = http.expectOne(r => jeKonzola(r.url));
    posalji(f, { vrsta: 'smesti', studentId: 2, red: 2, kolona: 1, potvrdi: false });
    expect(osvezavanje.cancelled).toBe(true);
    http.expectOne(r => r.method === 'PUT').flush({ konzola: konzola(pocetni()), potvrda: null });
  });

  it('dok PUT ili DELETE …/mesto traje, osvežavanje se ne šalje (ni posle greške ne ostaje blokirano)', async () => {
    postavi();
    const { f, http } = await otvori(pocetni());
    const jePut = (r: { method: string; url: string }) => r.method === 'PUT' && r.url.endsWith('test/5/online/primerci/2/mesto');
    posalji(f, { vrsta: 'smesti', studentId: 2, red: 2, kolona: 1, potvrdi: false });
    const put = http.expectOne(jePut);
    document.dispatchEvent(new Event('visibilitychange'));
    http.expectNone(r => jeKonzola(r.url));
    const posle = [student(1, { mesto: sedi(1, 1) }), student(2, { mesto: sedi(2, 1) })];
    put.flush({ konzola: konzola(posle), potvrda: null });
    f.detectChanges();
    osvezi(f, http, posle);

    posalji(f, { vrsta: 'ukloni-mesto', studentId: 2 });
    const del = http.expectOne(r => r.method === 'DELETE' && r.url.endsWith('test/5/online/primerci/2/mesto'));
    document.dispatchEvent(new Event('visibilitychange'));
    http.expectNone(r => jeKonzola(r.url));
    del.flush({ reason: 'Mesto se upravo menja; pokušaj ponovo.' }, { status: 409, statusText: 'Conflict' });
    f.detectChanges();
    osvezi(f, http, posle);

    // dijalog „ko je ovde?“ ide kroz istu funkciju (`postavi`)
    const odgovor = ucionica(f).postavi()(2, 1, 2, true).subscribe();
    const put2 = http.expectOne(jePut);
    document.dispatchEvent(new Event('visibilitychange'));
    http.expectNone(r => jeKonzola(r.url));
    put2.flush({ konzola: konzola(posle), potvrda: null });
    odgovor.unsubscribe();
    osvezi(f, http, posle);
  });

  it('ukloni-mesto: DELETE …/mesto, odgovor je konzola', async () => {
    postavi();
    const { f, http, el } = await otvori(pocetni());
    posalji(f, { vrsta: 'ukloni-mesto', studentId: 1 });
    const del = http.expectOne(r => r.method === 'DELETE' && r.url.endsWith('test/5/online/primerci/1/mesto'));
    del.flush(konzola([student(1), student(2)]));
    f.detectChanges();
    expect(el.querySelector('div[data-mesto]')).toBeNull();
    expect([...el.querySelectorAll('[data-nerasp]')].map(e => e.getAttribute('data-nerasp'))).toEqual(['1', '2']);
  });

  it('„Potvrdi indeks“ sa kartice: postojeći identitet na tom testu i poruka „Indeks potvrđen: Ime Prezime (Teorija).“', async () => {
    postavi();
    const sve = poruke();
    const { f, http } = await otvori(pocetni());
    posalji(f, { vrsta: 'potvrdi', student: student(1, { mesto: sedi(1, 1) }) });
    const post = http.expectOne(r => r.method === 'POST' && r.url.endsWith('test/5/online/primerci/1/identitet'));
    expect(post.request.body).toEqual({ potvrdjen: true, napomena: null });
    post.flush(konzola([student(1, { mesto: sedi(1, 1), identitetPotvrdjen: `${DAN}10:15:00` }), student(2)]));
    f.detectChanges();
    expect(sve.map(p => [p.tip, p.tekst])).toEqual([['uspeh', 'Indeks potvrđen: Ime1 Prezime1 (Teorija).']]);
    // ista oznaka i u mreži: Učionica dobija tip testa
    expect(ucionica(f).tipTesta()).toBe('1. kolokvijum – teorija');
    expect(ucionica(f).konzola().studenti[0].identitetPotvrdjen).toBe(`${DAN}10:15:00`);
  });
});
