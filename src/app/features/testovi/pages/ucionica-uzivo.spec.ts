import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { TestListItem } from '../../../core/api/testovi.models';
import { NotificationStore } from '../../../core/state/notification.store';
import { KonzolaTesta } from '../data-access/online.models';
import { konzolaTesta, stKonzole } from '../ui/ucionica-uzivo/ucionica-uzivo.testing';
import { RASPORED_KLJUC, danasIso } from '../ui/ucionica-uzivo/ucionica-uzivo.model';
import { UcionicaUzivoStrana } from './ucionica-uzivo';
import { BEZ_ZAHTEVA_ULAZA } from '../../../core/api/zahtevi-ulaza.testing';

function stavka(id: number, naziv: string, o: Partial<TestListItem> = {}): TestListItem {
  return {
    id, datum: danasIso(), tipTesta: { id, naziv } as TestListItem['tipTesta'], maxPoena: 20, pragProlaza: null, pregledan: false,
    predmet: { id: 1, naziv: 'Uvod' } as TestListItem['predmet'], grupa: { id: 1, naziv: 'GD-2026' } as TestListItem['grupa'], brojPolaganja: 2,
    prosek: null, procenatProlaznosti: null, nacin: 'ONLINE', stanjeOnline: 'U_TOKU', ...o,
  };
}

const strana = (content: TestListItem[]) => ({ content, page: { size: 100, number: 0, totalElements: content.length, totalPages: 1 } });

describe('Učionica uživo (strana)', () => {
  beforeEach(() => {
    localStorage.clear();
    // Ana (1) sedi na prvom mestu, Bora (2) nema mesto
    localStorage.setItem(RASPORED_KLJUC, JSON.stringify({ redovi: 5, kolone: 3, tabla: 'levo', mesta: { '1-1': 1 } }));
  });
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    document.querySelectorAll('.cdk-overlay-container').forEach(e => e.remove());
  });

  async function napravi(konzole: KonzolaTesta[]) {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), BEZ_ZAHTEVA_ULAZA] });
    const http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(UcionicaUzivoStrana);
    f.detectChanges();
    const spisak = http.expectOne(r => r.url.endsWith('test/pretraga'));
    expect(spisak.request.params.get('pregledan')).toBe('false');
    expect(spisak.request.params.get('size')).toBe('100');
    spisak.flush(strana([
      stavka(1, '1. kolokvijum – zadaci'), stavka(2, '1. kolokvijum – teorija'), stavka(3, 'Domaći test', { nacin: 'PAPIR', stanjeOnline: null }),
      stavka(4, '2. kolokvijum – zadaci', { stanjeOnline: 'PRIPREMA' }), stavka(5, 'Probni kolokvijum', { stanjeOnline: 'ZAVRSEN' }),
    ]));
    f.detectChanges();
    await new Promise(r => setTimeout(r));
    for (const k of konzole) http.expectOne(r => r.url.endsWith(`test/${k.testId}/online/konzola`)).flush(k);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    return { f, el, http };
  }

  const dveKonzole = () => [
    konzolaTesta(1, [stKonzole(1, { popunjeno: 7, ukupnoPolja: 13, napustanja: 1, napustanjaSekundi: 6 }), stKonzole(2)], { cekajuPotvrdu: 2 }),
    konzolaTesta(2, [stKonzole(1, { stanje: 'PREDAO', poeni: 18, napustanja: 1, napustanjaSekundi: 6 }), stKonzole(2, { stanje: 'NIJE_USAO' })], { cekajuPotvrdu: 1 }),
  ];

  it('prati testove u toku, nudi današnji u pripremi; jedna kartica po studentu sa redom po testu, narandžasta preko oba testa', async () => {
    const { el, f } = await napravi(dveKonzole());
    const trake = [...el.querySelectorAll('[data-traka-testa]')].map(t => t.getAttribute('data-traka-testa'));
    expect(trake).toEqual(['1', '2', '4']);
    expect(el.querySelector('[data-traka-testa="4"] [data-otvori-ulaz]')).toBeTruthy();
    // završen test se ne nudi dok ga nastavnik ne otvori dugmetom
    const dugme = el.querySelector<HTMLButtonElement>('[data-prikazi-zavrsene]')!;
    expect(dugme.textContent).toContain('Prikaži završene (1)');
    dugme.click();
    f.detectChanges();
    expect([...el.querySelectorAll('[data-traka-testa]')].map(t => t.getAttribute('data-traka-testa'))).toEqual(['1', '2', '4', '5']);
    expect(dugme.textContent).toContain('Sakrij završene');
    dugme.click();
    f.detectChanges();
    expect(el.querySelector('[data-traka-testa="5"]')).toBeNull();
    expect(el.querySelector('[data-traka-testa="1"] [data-brojaci]')!.textContent).toContain('Čekaju potvrdu: 2');

    const ana = el.querySelector('[data-mesto="1-1"]')!;
    expect(ana.getAttribute('data-student')).toBe('1');
    const redovi = [...ana.querySelectorAll('[data-red-testa]')];
    expect(redovi.map(r => r.querySelector('.kratak')!.textContent)).toEqual(['Zadaci', 'Teorija']);
    expect(redovi[0].textContent).toContain('7/13');
    expect(redovi[0].classList).toContain('radi');
    expect(redovi[1].textContent).toContain('predao');
    expect(redovi[1].textContent).toContain('18/20');
    expect(ana.hasAttribute('data-napolju')).toBe(true);
    expect(ana.querySelector('[data-ukupno-napolju]')!.textContent).toContain('12 s');
    expect(ana.querySelector('[data-indeks]')!.getAttribute('data-indeks')).toBe('ceka');
    // Bora je ušao u jedan test i nema mesto: u traci „Nisu raspoređeni“
    expect([...el.querySelectorAll('[data-nerasp]')].map(x => x.getAttribute('data-nerasp'))).toEqual(['2']);
  });

  it('„Potvrdi indeks“ potvrđuje na oba testa, redom; delimična greška imenuje test koji nije uspeo', async () => {
    const { f, el, http } = await napravi(dveKonzole());
    const greska = vi.spyOn(TestBed.inject(NotificationStore), 'greska');
    (el.querySelector('[data-mesto="1-1"]') as HTMLElement).click();
    f.detectChanges();
    await f.whenStable();
    const potvrdi = document.querySelector<HTMLElement>('[data-akcija-potvrdi-sve]')!;
    expect(potvrdi.textContent).toContain('na 2 testa');
    // radnje su grupisane po testu
    expect([...document.querySelectorAll('[data-grupa-testa]')].map(g => g.getAttribute('aria-label'))).toEqual(['Zadaci', 'Teorija']);
    potvrdi.click();
    f.detectChanges();
    const prvi: TestRequest = http.expectOne(r => r.url.endsWith('test/1/online/primerci/10/identitet'));
    expect(prvi.request.body).toEqual({ potvrdjen: true, napomena: null });
    // drugi tek posle prvog (server zaključava povezane primerke)
    http.expectNone(r => r.url.endsWith('test/2/online/primerci/10/identitet'));
    prvi.flush(dveKonzole()[0]);
    http.expectOne(r => r.url.endsWith('test/2/online/primerci/10/identitet'))
      .flush({ reason: 'Evidentiranje je završeno.' }, { status: 409, statusText: 'Conflict' });
    expect(greska).toHaveBeenCalledWith('Indeks nije potvrđen na testu Teorija: Evidentiranje je završeno. Potvrđen je na: Zadaci.');
  });

  it('isključen test se ne prati: nestaje iz kartice, izbor se pamti', async () => {
    const { f, el, http } = await napravi(dveKonzole());
    const prati = el.querySelector<HTMLInputElement>('[data-traka-testa="2"] [data-prati] input')!;
    prati.click();
    f.detectChanges();
    await new Promise(r => setTimeout(r));
    // praćen ostaje samo test 1 (njegova konzola se odmah osvežava); test 2 se više ne čita
    http.match(r => r.url.endsWith('test/1/online/konzola')).forEach(r => r.flush(dveKonzole()[0]));
    http.expectNone(r => r.url.endsWith('test/2/online/konzola'));
    f.detectChanges();
    const ana = el.querySelector('[data-mesto="1-1"]')!;
    expect([...ana.querySelectorAll('[data-red-testa]')].map(r => r.getAttribute('data-red-testa'))).toEqual(['1']);
    expect(JSON.parse(localStorage.getItem('gfs.ucionica-uzivo.testovi.v1')!)).toEqual({ 2: false });
  });

  it('„Gde sedi?“: ko je već ušao ne iskače; ko uđe između osvežavanja je „novo“, jedan klik na mesto ga postavlja', async () => {
    const { f, el, http } = await napravi(dveKonzole());
    expect(el.querySelector('[data-novo]')).toBeNull();
    expect(el.querySelector('[data-cilj]')).toBeNull();

    // sledeće osvežavanje: Ceca (3) je ušla u test 1
    document.dispatchEvent(new Event('visibilitychange'));
    const [k1, k2] = dveKonzole();
    k1.studenti.push(stKonzole(3, { ime: 'Ceca', prezime: 'Cvetić', indeks: 'GD3', stanje: 'CEKA' }));
    http.expectOne(r => r.url.endsWith('test/1/online/konzola')).flush(k1);
    http.expectOne(r => r.url.endsWith('test/2/online/konzola')).flush(k2);
    http.expectOne(r => r.url.endsWith('test/pretraga')).flush(strana([stavka(1, '1. kolokvijum – zadaci'), stavka(2, '1. kolokvijum – teorija')]));
    f.detectChanges();
    // nov spisak odmah osvežava konzole praćenih testova (isti podaci)
    await new Promise(r => setTimeout(r));
    http.match(r => r.url.endsWith('/online/konzola')).forEach(r => r.flush(r.request.url.endsWith('test/1/online/konzola') ? k1 : k2));
    f.detectChanges();
    expect(el.querySelector('[data-novo]')!.getAttribute('data-nerasp')).toBe('3');
    expect(el.querySelector('[data-ponuda] [role="status"]')!.textContent).toContain('Ušao: Cvetić Ceca (GD3). Gde sedi?');
    const ciljevi = el.querySelectorAll<HTMLButtonElement>('[data-cilj]');
    expect(ciljevi.length).toBe(14);
    el.querySelector<HTMLButtonElement>('[data-cilj][data-mesto="2-1"]')!.click();
    f.detectChanges();
    expect(el.querySelector('[data-mesto="2-1"]')!.getAttribute('data-student')).toBe('3');
    expect(el.querySelector('[data-novo]')).toBeNull();
    expect(el.querySelector('[data-cilj]')).toBeNull();
    expect(JSON.parse(localStorage.getItem(RASPORED_KLJUC)!).mesta).toEqual({ '1-1': 1, '2-1': 3 });
  });
});
