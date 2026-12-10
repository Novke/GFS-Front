import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef, MatDialogState } from '@angular/material/dialog';
import { MatIconRegistry } from '@angular/material/icon';
import { EMPTY, Observable, Subject, of, throwError } from 'rxjs';
import { Mock, afterEach, describe, expect, it, vi } from 'vitest';

import { NotificationStore } from '../../../../core/state/notification.store';
import type { KonzolaTesta, PostavljenoMesto, StudentKonzole } from '../../data-access/online.models';
import { KandidatiZaMesto, StudentUcionice, kandidatiZaMesto, spojiPoStudentu } from '../ucionica-uzivo/ucionica-uzivo.model';
import { konzolaTesta, mestoInfo, smena, stKonzole, ucionicaInfo } from '../ucionica-uzivo/ucionica-uzivo.testing';
import {
  DodajKoJeOvdeDialog, DodajKoJeOvdePodaci, odgovaraPretrazi, otvoriDodajKoJeOvde, trebaPotvrdaPriSmestanju, zaPretragu,
} from './dodaj-ko-je-ovde.dialog';

/* „Dodaj ko je ovde“ (spec 8.6, 11.2): pretraga bez dijakritika i razmaka, dva dela spiska, jedan poziv po izboru, „Bez potvrde“,
   poruke posle smeštanja, prazni spiskovi, donji list na telefonu i fokus na novu karticu. */

const DAN = '2026-12-09T';
const TESTOVI = [{ testId: 1, kratak: 'Teorija' }, { testId: 2, kratak: 'Zadaci' }];
const GLAVNA = ucionicaInfo(1, 5, 3);

interface Red { testId: number; s: StudentKonzole; k?: Partial<KonzolaTesta> }

function spoji(redovi: Red[]): StudentUcionice[] {
  const konzole = new Map<number, KonzolaTesta>();
  for (const r of redovi) {
    const k = konzole.get(r.testId);
    if (k) k.studenti.push(r.s);
    else konzole.set(r.testId, konzolaTesta(r.testId, [r.s], r.k));
  }
  return spojiPoStudentu(TESTOVI, konzole);
}

/**
 * Ana Kiš (1): Teorija i Zadaci, bez mesta, indeks nije potvrđen. Đorđe Đurić (2): Teorija, bez mesta, indeks potvrđen. Marko Nović (3):
 * Zadaci, sedi u „Nova učionica“ (id 2). Zoran Zec (4): sedi u ovoj učionici. Petar Perić (5): nije ušao.
 */
function studenti(): StudentUcionice[] {
  return spoji([
    { testId: 1, s: stKonzole(1, { ime: 'Ana', prezime: 'Kiš', indeks: 'GD1', primerakId: 11 }) },
    { testId: 2, s: stKonzole(1, { ime: 'Ana', prezime: 'Kiš', indeks: 'GD1', primerakId: 12 }) },
    { testId: 1, s: stKonzole(2, { ime: 'Đorđe', prezime: 'Đurić', indeks: 'GD2', primerakId: 21, identitetPotvrdjen: `${DAN}10:14:00` }) },
    {
      testId: 2,
      s: stKonzole(3, {
        ime: 'Marko', prezime: 'Nović', indeks: 'GD12', primerakId: 32, mesto: mestoInfo(2, 1, 1, `${DAN}10:12:00`, { ucionica: 'Nova učionica' }),
      }),
    },
    { testId: 1, s: stKonzole(4, { ime: 'Zoran', prezime: 'Zec', indeks: 'GD4', primerakId: 41, mesto: mestoInfo(1, 1, 1, `${DAN}10:12:00`) }) },
    { testId: 1, s: stKonzole(5, { ime: 'Petar', prezime: 'Perić', indeks: 'GD5', primerakId: 51, stanje: 'NIJE_USAO' }) },
  ]);
}

const SVI = studenti();
const st = (id: number) => SVI.find(s => s.studentId === id)!;
const KANDIDATI = kandidatiZaMesto(SVI, GLAVNA, []);
const PRAZNO: KandidatiZaMesto = { bezMesta: [], drugaUcionica: [] };

function odgovor(greska: string | null = null): PostavljenoMesto {
  return { konzola: konzolaTesta(1, []), potvrda: greska === null ? null : { greska } };
}

function podaci(o: Partial<DodajKoJeOvdePodaci> = {}): DodajKoJeOvdePodaci {
  return {
    naziv: 'Klupa 2 · 3', ucionicaId: 1, red: 2, kolona: 3, kandidati: KANDIDATI, nekoJeUsao: true,
    potvrdaPotrebna: trebaPotvrdaPriSmestanju, postavi: vi.fn(() => of(odgovor())), ...o,
  };
}

type Postavi = (s: StudentUcionice, potvrdi: boolean) => Observable<PostavljenoMesto>;

const tekst = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/gu, ' ').trim();

/** Deklaracije pravila iz stila komponente kome je jedan od selektora tačno `selektor` (bez Angular-ovih `[_ngcontent-…]`). */
function pravilo(selektor: string): string {
  const stil = (DodajKoJeOvdeDialog as unknown as { ɵcmp: { styles: string[] } }).ɵcmp.styles.join('\n');
  return [...stil.matchAll(/([^{}]+)\{([^{}]*)\}/gu)]
    .filter(m => m[1].split(',').some(s => s.replace(/\[_ng(?:content|host)-[^\]]*\]/gu, '').replace(/\s+/gu, ' ').trim() === selektor))
    .map(m => m[2]).join(';');
}

function provajderi(dodatno: unknown[] = []): void {
  TestBed.configureTestingModule({ providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }, ...dodatno] });
  vi.spyOn(TestBed.inject(MatIconRegistry), 'getNamedSvgIcon')
    .mockReturnValue(of(document.createElementNS('http://www.w3.org/2000/svg', 'svg')));
}

interface Postavka {
  fixture: ComponentFixture<DodajKoJeOvdeDialog>;
  el: HTMLElement;
  ref: { close: Mock<(rezultat?: unknown) => void>; getState: () => MatDialogState };
  uspeh: ReturnType<typeof vi.spyOn>;
  greska: ReturnType<typeof vi.spyOn>;
}

/** Dijalog bez MatDialog-a (lažni `MatDialogRef`). */
async function napravi(p: DodajKoJeOvdePodaci): Promise<Postavka> {
  let stanje = MatDialogState.OPEN;
  const ref: Postavka['ref'] = { close: vi.fn<(rezultat?: unknown) => void>(() => { stanje = MatDialogState.CLOSING; }), getState: () => stanje };
  provajderi([{ provide: MAT_DIALOG_DATA, useValue: p }, { provide: MatDialogRef, useValue: ref }]);
  const obavestenja = TestBed.inject(NotificationStore);
  const uspeh = vi.spyOn(obavestenja, 'uspeh');
  const greska = vi.spyOn(obavestenja, 'greska');
  const fixture = TestBed.createComponent(DodajKoJeOvdeDialog);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement, ref, uspeh, greska };
}

async function trazi(p: Postavka, upit: string): Promise<void> {
  const polje = p.el.querySelector<HTMLInputElement>('input[data-trazi]')!;
  polje.value = upit;
  polje.dispatchEvent(new Event('input'));
  await p.fixture.whenStable();
}

const redovi = (p: Postavka) => [...p.el.querySelectorAll<HTMLElement>('li[data-kandidat]')];
const ids = (p: Postavka) => redovi(p).map(r => Number(r.dataset['kandidat']));
const red = (p: Postavka, id: number) => p.el.querySelector<HTMLElement>(`li[data-kandidat="${id}"]`)!;

describe('pretraga (spec 8.6)', () => {
  it('bez velikih slova, dijakritika i razmaka; đ je dj', () => {
    expect(zaPretragu('Kiš Ana')).toBe('kisana');
    expect(zaPretragu(' GD 1 ')).toBe('gd1');
    expect(zaPretragu('Đorđe Đurić')).toBe('djordjedjuric');
    expect(zaPretragu('Čačak Žika Ćosić')).toBe('cacakzikacosic');
  });

  it('poklapa „prezime ime indeks“, „ime prezime indeks“ i sam indeks; prazan upit poklapa sve', () => {
    const ana = st(1);
    for (const upit of ['kis', 'KIŠ', 'kis ana', 'ana kis', 'ana kiš gd1', 'gd 1', 'GD1', 'ana', '']) {
      expect(odgovaraPretrazi(ana, upit), upit).toBe(true);
    }
    for (const upit of ['ana gd1 kis', 'marko', 'gd2']) expect(odgovaraPretrazi(ana, upit), upit).toBe(false);
    expect(odgovaraPretrazi(st(2), 'djordje')).toBe(true);
    expect(odgovaraPretrazi(st(2), 'dorde')).toBe(false);
  });
});

describe('trebaPotvrdaPriSmestanju (ciljni primerak, spec 8.3 i 8.6)', () => {
  it('ciljni test traži potvrdu, indeks nije potvrđen i smena je otvorena', () => {
    expect(trebaPotvrdaPriSmestanju(st(1))).toBe(true);
    expect(trebaPotvrdaPriSmestanju(st(2))).toBe(false);
  });

  it('zatvorena smena ili test bez potvrde: bez potvrde', () => {
    const zatvorena = spoji([{ testId: 1, s: stKonzole(1), k: { smena: smena(1, `${DAN}10:10:00`, `${DAN}11:40:00`) } }])[0];
    const bezPotvrde = spoji([{ testId: 1, s: stKonzole(1), k: { potvrdaIdentiteta: false } }])[0];
    expect(trebaPotvrdaPriSmestanju(zatvorena)).toBe(false);
    expect(trebaPotvrdaPriSmestanju(bezPotvrde)).toBe(false);
  });

  it('gleda ciljni primerak: otvorena smena koja čeka potvrdu ide ispred zatvorene', () => {
    const s = spoji([
      { testId: 1, s: stKonzole(1, { primerakId: 11 }), k: { smena: smena(1, `${DAN}10:10:00`, `${DAN}11:40:00`) } },
      { testId: 2, s: stKonzole(1, { primerakId: 12 }) },
    ])[0];
    expect(trebaPotvrdaPriSmestanju(s)).toBe(true);
  });
});

describe('DodajKoJeOvdeDialog', () => {
  afterEach(() => vi.restoreAllMocks());

  it('naslov „{naziv}: ko je ovde?“, polje „Traži“ sa placeholder-om i dno „Zatvori“', async () => {
    const p = await napravi(podaci());
    expect(tekst(p.el.querySelector('h2'))).toBe('Klupa 2 · 3: ko je ovde?');
    expect(tekst(p.el.querySelector('mat-label'))).toBe('Traži');
    expect(p.el.querySelector('input[data-trazi]')!.getAttribute('placeholder')).toBe('Ime, prezime ili indeks');
    expect(tekst(p.el.querySelector('[data-zatvori]'))).toBe('Zatvori');
  });

  it('dva dela: prvo bez mesta, pa iz druge učionice sa „(sada u „Nova učionica“)“; ko sedi ovde i ko nije ušao nisu na spisku', async () => {
    const p = await napravi(podaci());
    expect(ids(p)).toEqual([2, 1, 3]);
    expect(red(p, 1).dataset['deo']).toBe('bez-mesta');
    expect(red(p, 3).dataset['deo']).toBe('druga-ucionica');
    expect(tekst(red(p, 3).querySelector('[data-sada-u]'))).toBe('(sada u „Nova učionica“)');
    expect(red(p, 1).querySelector('[data-sada-u]')).toBeNull();
  });

  it('red: „Kiš Ana · GD1“, ispod oznake testova u koje je ušao; red visok bar 48 px', async () => {
    const p = await napravi(podaci());
    const dugme = red(p, 1).querySelector<HTMLButtonElement>('button[data-izaberi]')!;
    expect(tekst(dugme.querySelector('.ime-reda'))).toBe('Kiš Ana · GD1');
    expect(tekst(dugme.querySelector('strong'))).toBe('Kiš Ana');
    expect(tekst(dugme.querySelector('.testovi-reda'))).toBe('Teorija, Zadaci');
    expect(tekst(red(p, 2).querySelector('.testovi-reda'))).toBe('Teorija');
    expect(pravilo('.red-ko')).toMatch(/min-height:\s*48px/u);
    expect(pravilo('.bez-potvrde')).toMatch(/min-height:\s*44px/u);
  });

  it('„kis“ nalazi „Kiš“, „gd 1“ nalazi „GD1“, „djordje“ nalazi „Đorđe“, i deo iz druge učionice se pretražuje', async () => {
    const p = await napravi(podaci());
    await trazi(p, 'kis');
    expect(ids(p)).toEqual([1]);
    await trazi(p, 'gd 1');
    expect(ids(p)).toEqual([1, 3]);
    await trazi(p, 'djordje');
    expect(ids(p)).toEqual([2]);
    await trazi(p, 'novic');
    expect(ids(p)).toEqual([3]);
  });

  it('bez pogotka: „Niko sa spiska ne odgovara pretrazi „{upit}“.“', async () => {
    const p = await napravi(podaci());
    await trazi(p, '  xyz ');
    expect(redovi(p)).toEqual([]);
    expect(tekst(p.el.querySelector('[data-prazno]'))).toBe('Niko sa spiska ne odgovara pretrazi „xyz“.');
  });

  it('prazan spisak: „Svi ušli studenti već sede u ovoj učionici.“, a kad niko nije ušao „Još niko nije ušao u test.“', async () => {
    let p = await napravi(podaci({ kandidati: PRAZNO }));
    expect(tekst(p.el.querySelector('[data-prazno]'))).toBe('Svi ušli studenti već sede u ovoj učionici.');
    await trazi(p, 'kis');
    expect(tekst(p.el.querySelector('[data-prazno]'))).toBe('Svi ušli studenti već sede u ovoj učionici.');
    TestBed.resetTestingModule();
    p = await napravi(podaci({ kandidati: PRAZNO, nekoJeUsao: false }));
    expect(tekst(p.el.querySelector('[data-prazno]'))).toBe('Još niko nije ušao u test.');
  });

  it('spisak je živ kad je dat signal: student koji uđe dok je dijalog otvoren pojavi se na spisku', async () => {
    const kandidati: WritableSignal<KandidatiZaMesto> = signal(PRAZNO);
    const usao = signal(false);
    const p = await napravi(podaci({ kandidati, nekoJeUsao: usao }));
    expect(tekst(p.el.querySelector('[data-prazno]'))).toBe('Još niko nije ušao u test.');
    kandidati.set(KANDIDATI);
    usao.set(true);
    await p.fixture.whenStable();
    expect(ids(p)).toEqual([2, 1, 3]);
  });

  it('„Bez potvrde“ samo uz red koji bi potvrdio; potvrđen indeks: „indeks ✓“', async () => {
    const p = await napravi(podaci());
    const bez = red(p, 1).querySelector<HTMLButtonElement>('button[data-bez-potvrde]')!;
    expect(tekst(bez)).toBe('Bez potvrde');
    expect(bez.getAttribute('aria-label')).toBe('Bez potvrde: Ana Kiš');
    expect(red(p, 1).querySelector('[data-potvrdjen]')).toBeNull();
    expect(red(p, 2).querySelector('button[data-bez-potvrde]')).toBeNull();
    expect(tekst(red(p, 2).querySelector('[data-potvrdjen]'))).toBe('indeks ✓');
    // Marko: test traži potvrdu, nije potvrđen, smena otvorena
    expect(red(p, 3).querySelector('button[data-bez-potvrde]')).not.toBeNull();
  });

  it('bez potrebe za potvrdom i bez potvrđenog indeksa: ni dugme ni „indeks ✓“', async () => {
    const p = await napravi(podaci({ potvrdaPotrebna: () => false }));
    expect(red(p, 1).querySelector('button[data-bez-potvrde]')).toBeNull();
    expect(red(p, 1).querySelector('[data-potvrdjen]')).toBeNull();
  });

  it('tap na red: jedan postavi(s, true), dijalog se zatvara sa odgovorom i kaže „Ana Kiš: Klupa 2 · 3, indeks potvrđen.“', async () => {
    const odg = odgovor();
    const postavi = vi.fn<Postavi>(() => of(odg));
    const p = await napravi(podaci({ postavi }));
    red(p, 1).querySelector<HTMLButtonElement>('button[data-izaberi]')!.click();
    await p.fixture.whenStable();
    expect(postavi).toHaveBeenCalledTimes(1);
    expect(postavi.mock.calls[0][0].studentId).toBe(1);
    expect(postavi.mock.calls[0][1]).toBe(true);
    expect(p.ref.close).toHaveBeenCalledTimes(1);
    expect(p.ref.close.mock.calls[0][0]).toBe(odg);
    expect(p.uspeh).toHaveBeenCalledWith('Ana Kiš: Klupa 2 · 3, indeks potvrđen.');
    expect(p.greska).not.toHaveBeenCalled();
  });

  it('„Bez potvrde“: postavi(s, false) i „Ana Kiš: Klupa 2 · 3.“', async () => {
    const postavi = vi.fn<Postavi>(() => of(odgovor()));
    const p = await napravi(podaci({ postavi }));
    red(p, 1).querySelector<HTMLButtonElement>('button[data-bez-potvrde]')!.click();
    await p.fixture.whenStable();
    expect(postavi).toHaveBeenCalledTimes(1);
    expect(postavi.mock.calls[0][1]).toBe(false);
    expect(p.uspeh).toHaveBeenCalledWith('Ana Kiš: Klupa 2 · 3.');
  });

  it('tap na red koji ne bi potvrdio (indeks ✓): postavi(s, false) i poruka bez potvrde', async () => {
    const postavi = vi.fn<Postavi>(() => of(odgovor()));
    const p = await napravi(podaci({ postavi }));
    red(p, 2).querySelector<HTMLButtonElement>('button[data-izaberi]')!.click();
    await p.fixture.whenStable();
    expect(postavi.mock.calls[0][1]).toBe(false);
    expect(p.uspeh).toHaveBeenCalledWith('Đorđe Đurić: Klupa 2 · 3.');
  });

  it('potvrda.greska: dijalog se zatvara, a kroz red grešaka ide „Mesto je sačuvano; indeks nije potvrđen: {poruka}“', async () => {
    const p = await napravi(podaci({ postavi: () => of(odgovor('Student još nije ušao u test.')) }));
    red(p, 1).querySelector<HTMLButtonElement>('button[data-izaberi]')!.click();
    await p.fixture.whenStable();
    expect(p.ref.close).toHaveBeenCalledTimes(1);
    expect(p.greska).toHaveBeenCalledWith('Mesto je sačuvano; indeks nije potvrđen: Student još nije ušao u test.');
    expect(p.uspeh).not.toHaveBeenCalled();
  });

  it('dok poziv traje dugmad su onemogućena i drugi tap ne šalje ništa', async () => {
    const tok = new Subject<PostavljenoMesto>();
    const postavi = vi.fn<Postavi>(() => tok);
    const p = await napravi(podaci({ postavi }));
    red(p, 1).querySelector<HTMLButtonElement>('button[data-izaberi]')!.click();
    await p.fixture.whenStable();
    const dugmad = [...p.el.querySelectorAll<HTMLButtonElement>('li button')];
    expect(dugmad.length).toBeGreaterThan(0);
    expect(dugmad.every(b => b.disabled)).toBe(true);
    p.fixture.componentInstance.izaberi(st(3), false);
    expect(postavi).toHaveBeenCalledTimes(1);
    tok.next(odgovor());
    tok.complete();
    await p.fixture.whenStable();
    expect(p.ref.close).toHaveBeenCalledTimes(1);
  });

  it('posle odgovora dugmad ostaju onemogućena dok se dijalog zatvara, a drugi tap (dupli tap) ne šalje drugi poziv', async () => {
    const postavi = vi.fn<Postavi>(() => of(odgovor()));
    const p = await napravi(podaci({ postavi }));
    red(p, 1).querySelector<HTMLButtonElement>('button[data-izaberi]')!.click();
    await p.fixture.whenStable();
    expect(postavi).toHaveBeenCalledTimes(1);
    expect(p.fixture.componentInstance.salje()).toBe(true);
    expect([...p.el.querySelectorAll<HTMLButtonElement>('li button')].every(b => b.disabled)).toBe(true);
    p.fixture.componentInstance.izaberi(st(3), false);
    expect(postavi).toHaveBeenCalledTimes(1);
    expect(p.ref.close).toHaveBeenCalledTimes(1);
  });

  it('dijalog koji se zatvara (Esc) ne šalje ništa ni kad poziv nije u toku', async () => {
    const postavi = vi.fn<Postavi>(() => of(odgovor()));
    const p = await napravi(podaci({ postavi }));
    p.ref.close();
    p.fixture.componentInstance.izaberi(st(1), true);
    expect(postavi).not.toHaveBeenCalled();
    expect(p.uspeh).not.toHaveBeenCalled();
  });

  it('poziv se završi bez odgovora: dijalog ostaje otvoren i dugmad opet rade', async () => {
    const postavi = vi.fn<Postavi>(() => EMPTY);
    const p = await napravi(podaci({ postavi }));
    red(p, 1).querySelector<HTMLButtonElement>('button[data-izaberi]')!.click();
    await p.fixture.whenStable();
    expect(p.ref.close).not.toHaveBeenCalled();
    expect([...p.el.querySelectorAll<HTMLButtonElement>('li button')].some(b => b.disabled)).toBe(false);
  });

  it('greška poziva (npr. 409): dijalog ostaje otvoren, dugmad opet rade, dijalog ne piše svoju poruku (to radi interceptor)', async () => {
    const postavi = vi.fn<Postavi>(() => throwError(() => new Error('409')));
    const p = await napravi(podaci({ postavi }));
    red(p, 1).querySelector<HTMLButtonElement>('button[data-izaberi]')!.click();
    await p.fixture.whenStable();
    expect(p.ref.close).not.toHaveBeenCalled();
    expect(p.uspeh).not.toHaveBeenCalled();
    expect(p.greska).not.toHaveBeenCalled();
    expect([...p.el.querySelectorAll<HTMLButtonElement>('li button')].some(b => b.disabled)).toBe(false);
  });

  it('odgovor stigne pošto je dijalog već zatvoren (Esc): ne zatvara ponovo, poruka i dalje ide', async () => {
    const tok = new Subject<PostavljenoMesto>();
    const p = await napravi(podaci({ postavi: () => tok }));
    red(p, 1).querySelector<HTMLButtonElement>('button[data-izaberi]')!.click();
    await p.fixture.whenStable();
    p.ref.close();
    p.ref.close.mockClear();
    tok.next(odgovor());
    tok.complete();
    expect(p.ref.close).not.toHaveBeenCalled();
    expect(p.uspeh).toHaveBeenCalledWith('Ana Kiš: Klupa 2 · 3, indeks potvrđen.');
  });
});

describe('otvoriDodajKoJeOvde (MatDialog)', () => {
  const medija = (pogodi: (q: string) => boolean) =>
    ((q: string) => ({ matches: pogodi(q), media: q, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as never;

  function mreza(): HTMLButtonElement {
    const m = document.createElement('div');
    m.setAttribute('data-test-mreza', '');
    m.innerHTML = '<button type="button" class="mesto prazno" data-mesto="2-3">Klupa 2 · 3</button>';
    document.body.appendChild(m);
    return m.querySelector<HTMLButtonElement>('button')!;
  }

  afterEach(() => {
    TestBed.inject(MatDialog).closeAll();
    document.querySelectorAll('[data-test-mreza]').forEach(m => m.remove());
    delete (window as { matchMedia?: unknown }).matchMedia;
    vi.restoreAllMocks();
  });

  it('veći ekran: običan dijalog sa aria-labelledby na naslov i fokusom u polju „Traži“', async () => {
    provajderi();
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open');
    const okidac = mreza();
    okidac.focus();
    otvoriDodajKoJeOvde(TestBed.inject(MatDialog), podaci());
    TestBed.tick();
    expect(open.mock.calls[0][1]).toMatchObject({ width: 'min(480px, 100vw - 32px)', maxHeight: '80vh' });
    expect(open.mock.calls[0][1]?.position).toBeUndefined();
    const kontejner = document.querySelector('.cdk-overlay-container [role="dialog"]')!;
    await vi.waitFor(() => expect(tekst(document.getElementById(kontejner.getAttribute('aria-labelledby') ?? ''))).toBe('Klupa 2 · 3: ko je ovde?'));
    expect(document.getElementById(kontejner.getAttribute('aria-labelledby')!)!.tagName).toBe('H2');
    await vi.waitFor(() => expect(document.activeElement).toBe(document.querySelector('.cdk-overlay-container input[data-trazi]')));
  });

  it('≤ 600 px: pun po širini i prilepljen za dno (donji list)', () => {
    provajderi();
    window.matchMedia = medija(q => q === '(max-width: 600px)');
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open');
    otvoriDodajKoJeOvde(TestBed.inject(MatDialog), podaci());
    TestBed.tick();
    expect(open.mock.calls[0][1]).toMatchObject({ width: '100vw', maxWidth: '100vw', maxHeight: '85vh', position: { bottom: '0' }, panelClass: 'gfs-donji-list' });
    expect(document.querySelector('.cdk-overlay-pane')!.classList.contains('gfs-donji-list')).toBe(true);
  });

  it('posle smeštanja fokus ide na .kartica tog mesta (prazno mesto je nestalo)', async () => {
    provajderi();
    const okidac = mreza();
    okidac.focus();
    const ref = otvoriDodajKoJeOvde(TestBed.inject(MatDialog), podaci({
      postavi: () => {
        // strana zameni konzolu: mreža na tom mestu crta karticu umesto praznog mesta
        okidac.outerHTML = '<div class="mesto" data-mesto="2-3"><div class="kartica" role="button" tabindex="0">Kiš Ana</div></div>';
        return of(odgovor());
      },
    }));
    TestBed.tick();
    await vi.waitFor(() => expect(document.querySelector('.cdk-overlay-container input[data-trazi]')).not.toBeNull());
    document.querySelector<HTMLButtonElement>('.cdk-overlay-container li[data-kandidat="1"] button[data-izaberi]')!.click();
    const zatvoren = vi.fn();
    ref.afterClosed().subscribe(zatvoren);
    await vi.waitFor(() => expect(zatvoren).toHaveBeenCalled());
    await vi.waitFor(() => expect(document.activeElement).toBe(document.querySelector('[data-mesto="2-3"] .kartica')));
  });

  it('„Zatvori“ bez izbora: fokus se vraća na prazno mesto', async () => {
    provajderi();
    const okidac = mreza();
    okidac.focus();
    const ref = otvoriDodajKoJeOvde(TestBed.inject(MatDialog), podaci());
    TestBed.tick();
    const zatvoren = vi.fn();
    ref.afterClosed().subscribe(zatvoren);
    await vi.waitFor(() => expect(document.querySelector('.cdk-overlay-container [data-zatvori]')).not.toBeNull());
    document.querySelector<HTMLButtonElement>('.cdk-overlay-container [data-zatvori]')!.click();
    await vi.waitFor(() => expect(zatvoren).toHaveBeenCalled());
    expect(zatvoren.mock.calls[0][0]).toBeUndefined();
    await vi.waitFor(() => expect(document.activeElement).toBe(okidac));
  });
});
