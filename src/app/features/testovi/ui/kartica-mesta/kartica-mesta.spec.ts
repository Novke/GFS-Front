import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import type { StudentKonzole } from '../../data-access/online.models';
import { RedTesta, spojiPoStudentu } from '../ucionica-uzivo/ucionica-uzivo.model';
import { konzolaTesta, stKonzole } from '../ucionica-uzivo/ucionica-uzivo.testing';
import { IzgledKartice, Mera, izgledKartice, tekstCipaIdentiteta } from './izgled-kartice';
import { KarticaMesta } from './kartica-mesta';
import { MeraTeksta } from './mera-teksta';
import { KarticaPodaci, RedKartice, redKartice } from './tekstovi-kartice';

/*
 * Kompaktna kartica mesta (spec 8.4, 8.6): glava gore, testovi dole; raspored daje `izgledKartice` sa lažnim merilom (canvas-a u
 * jsdom-u nema), pa test poredi markup sa istim izgledom.
 */

/** Jednostavno merilo: svaki znak 0,55 em u težini 400, 0,6 em u 600 i 700. */
const prosta: Mera = (t, tezina) => t.length * (tezina === 400 ? 0.55 : 0.6);

function redTesta(testId: number, o: Partial<StudentKonzole>): RedTesta {
  const k = konzolaTesta(testId, [stKonzole(1, { primerakId: testId * 10, popunjeno: 7, ukupnoPolja: 13, ...o })], { maxPoena: 20 });
  return spojiPoStudentu([{ testId, kratak: 'Teorija' }], new Map([[testId, k]]))[0].redovi[0];
}

const IZLASCI: Partial<StudentKonzole> = { napustanja: 12, napustanjaSekundi: 125, prepisivao: true };

function radi(testId = 1, napolju: string | null = null): RedKartice {
  return redKartice(redTesta(testId, { stanje: 'RADI', ...IZLASCI, napoljuOdMs: napolju ? 1 : null }), 'Teorija 10:10', 'T1', napolju, '23:10');
}

function predao(testId = 2): RedKartice {
  return redKartice(
    redTesta(testId, { stanje: 'PREDAO', nacinPredaje: 'STUDENT', predato: '2026-12-09T11:42:00', poeni: 18.5, ...IZLASCI }),
    'Teorija 11:40', 'T2', null, '',
  );
}

function kartica(redovi: RedKartice[], o: Partial<KarticaPodaci> = {}): KarticaPodaci {
  return {
    studentId: 1, ime: 'Kiš Ana', imeRecenica: 'Ana Kiš', indeks: 'GD123', grupa: 'grupa A', klupa: 'Klupa 2 · 3', klupaKratko: '2 · 3',
    jos: 0, identitet: 'nista', potvrdjenU: null, van: false, dugoNapolju: false, redovi, ...o,
  };
}

interface Velicina { visina: number; sirina: number; nMax?: number; pun?: boolean; prevlaciva?: boolean }

describe('KarticaMesta', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [{ provide: MeraTeksta, useValue: { verzija: signal(0), mera: prosta } }] });
  });

  function napravi(podaci: KarticaPodaci, v: Velicina) {
    const f: ComponentFixture<KarticaMesta> = TestBed.createComponent(KarticaMesta);
    const nMax = v.nMax ?? podaci.redovi.length;
    const pun = v.pun ?? false;
    f.componentRef.setInput('podaci', podaci);
    f.componentRef.setInput('visina', v.visina);
    f.componentRef.setInput('sirina', v.sirina);
    f.componentRef.setInput('nMax', nMax);
    f.componentRef.setInput('pun', pun);
    f.componentRef.setInput('prevlaciva', v.prevlaciva ?? false);
    f.detectChanges();
    const host = f.nativeElement as HTMLElement;
    const k = host.querySelector<HTMLElement>('.kartica')!;
    const z: IzgledKartice = izgledKartice(v.visina, v.sirina, podaci, nMax, pun, prosta);
    const otvori: number[] = [];
    const potvrdi: number[] = [];
    f.componentInstance.otvori.subscribe(() => otvori.push(1));
    f.componentInstance.potvrdi.subscribe(() => potvrdi.push(1));
    const tekst = (sel: string) => host.querySelector(sel)?.textContent?.replace(/\s+/gu, ' ').trim() ?? null;
    return { f, host, k, z, otvori, potvrdi, tekst };
  }

  describe('glava', () => {
    it('ugao: klupa, „+N“, identitet potvrđen sa vremenom; ime i „indeks · grupa“', () => {
      const { host, k, z, tekst } = napravi(kartica([radi()], { jos: 2, identitet: 'potvrdjen', potvrdjenU: '10:14' }), { visina: 200, sirina: 460 });
      expect([z.korak, z.ugao, z.sporedno]).toEqual([0, 1, true]);
      expect(z.nivo).toBeLessThanOrEqual(1);
      const ugao = k.querySelector('.ugao')!;
      expect(ugao.querySelector('.klupa')!.textContent!.trim()).toBe('Klupa 2 · 3');
      expect(ugao.querySelector('.klupa')!.hasAttribute('data-sporedno')).toBe(true);
      expect(ugao.querySelector('.jos')!.textContent!.trim()).toBe('+2');
      expect(tekst('.ugao .identitet')).toBe('✓ 10:14');
      expect(ugao.querySelector('.identitet [data-sporedno]')!.textContent!.trim()).toBe('10:14');
      expect(tekst('strong.ime')).toBe('Kiš Ana');
      expect(host.querySelector('strong.ime')!.hasAttribute('data-ime')).toBe(true);
      expect(tekst('span.indeks-red')).toBe('GD123 · grupa A');
    });

    it('oblik 2: potvrđen bez vremena; oblik 3: „2 · 3“ umesto „Klupa 2 · 3“; oblik 5: bez klupe', () => {
      const p = kartica([radi()], { identitet: 'potvrdjen', potvrdjenU: '10:14' });
      // oblik 1 = 119,85 px, 2 = 83,55, 3 = 47,25, 5 = 11,8 (unutrašnja širina = Š − 18)
      const dva = napravi(p, { visina: 300, sirina: 110 });
      expect(dva.z.ugao).toBe(2);
      expect(dva.tekst('.ugao .identitet')).toBe('✓');
      expect(dva.tekst('.ugao .klupa')).toBe('Klupa 2 · 3');
      const tri = napravi(p, { visina: 300, sirina: 90 });
      expect(tri.z.ugao).toBe(3);
      expect(tri.tekst('.ugao .klupa')).toBe('2 · 3');
      const pet = napravi(p, { visina: 300, sirina: 40 });
      expect(pet.z.ugao).toBe(5);
      expect(pet.k.querySelector('.ugao .klupa')).toBeNull();
      expect(pet.tekst('.ugao .identitet')).toBe('✓');
    });

    it('identitet čeka (bez dugmeta): amber „nije potvrđen“, a u kratkom obliku „!“ sa punim tekstom za čitač i u title', () => {
      const p = kartica([radi()], { identitet: 'ceka' });
      const dug = napravi(p, { visina: 300, sirina: 300 });
      expect(dug.z.ugao).toBeLessThanOrEqual(3);
      expect(dug.k.querySelector('.ugao .identitet.ceka')!.textContent!.trim()).toBe('nije potvrđen');
      const kratak = napravi(p, { visina: 300, sirina: 100 });
      expect(kratak.z.ugao).toBe(4);
      const id = kratak.k.querySelector<HTMLElement>('.ugao .identitet.ceka')!;
      expect(id.title).toBe('indeks nije potvrđen');
      expect(id.querySelector('[aria-hidden="true"]')!.textContent!.trim()).toBe('!');
      expect(id.querySelector('.sr-only')!.textContent!.trim()).toBe('indeks nije potvrđen');
    });

    it('identitet „ništa“ (nijedan test ne traži potvrdu): u uglu nema identiteta', () => {
      const { k } = napravi(kartica([radi()]), { visina: 300, sirina: 300 });
      expect(k.querySelector('.ugao')).not.toBeNull();
      expect(k.querySelector('.identitet')).toBeNull();
    });

    it('na N2 i dalje red indeksa piše samo slovo grupe: „GD123 · A“; „grupe A/B“ → „A/B“', () => {
      const { z, tekst } = napravi(kartica([radi()], { grupa: 'grupe A/B' }), { visina: 300, sirina: 140 });
      expect(z.nivo).toBeGreaterThanOrEqual(2);
      expect(tekst('span.indeks-red')).toBe('GD123 · A/B');
      const bezGrupe = napravi(kartica([radi()], { grupa: '' }), { visina: 300, sirina: 460 });
      expect(bezGrupe.tekst('span.indeks-red')).toBe('GD123');
    });
  });

  describe('raspored iz izgleda', () => {
    it('klase k{S} i n{N} na kartici su korak i nivo iz izgledKartice', () => {
      const p = kartica([radi(1, '0:42'), predao(2), predao(3), predao(4)], { jos: 2, identitet: 'ceka', van: true });
      const koraci = new Set<number>();
      for (const [visina, sirina] of [[400, 600], [191, 622], [116, 463], [95, 173], [71, 303], [59, 109], [55, 113]]) {
        const { k, z } = napravi(p, { visina, sirina, pun: true });
        koraci.add(z.korak);
        expect(k.classList.contains(`k${z.korak}`)).toBe(true);
        expect(k.classList.contains(`n${z.nivo}`)).toBe(true);
        expect([...k.classList].filter(c => /^[kn]\d$/u.test(c))).toHaveLength(2);
      }
      expect(koraci.size).toBeGreaterThanOrEqual(3);
    });

    it('host nosi klasu mesto-sadrzaj i CSS promenljive izgleda', () => {
      const { host, z } = napravi(kartica([radi()], { identitet: 'ceka' }), { visina: 200, sirina: 300, pun: true });
      expect(host.classList.contains('mesto-sadrzaj')).toBe(true);
      const v = (ime: string) => host.style.getPropertyValue(ime);
      expect(v('--osnova')).toBe(`${z.b}px`);
      expect(v('--ime')).toBe(`${z.ime}px`);
      expect(v('--prim')).toBe(`${z.prim}px`);
      expect(v('--spor')).toBe(`${z.spor}px`);
      expect(v('--ugao')).toBe(`${z.ugaoH}px`);
      expect(v('--dugme-w')).toBe(`${z.dugmeW}px`);
      expect(v('--pady-b')).toBe(`${z.padYDugme}px`);
      expect(v('--padx-b')).toBe(`${z.padXDugme}px`);
    });

    it('nema zbirnog reda „ukupno napolju“', () => {
      const { host } = napravi(kartica([radi(1, '0:42'), predao(2)], { van: true, dugoNapolju: true }), { visina: 300, sirina: 400 });
      expect(host.querySelector('[data-ukupno-napolju]')).toBeNull();
      expect(host.textContent).not.toContain('ukupno napolju');
    });

    it('red testa: oznaka, znaci, stanje; plava ivica (.radi) samo na redu na kome radi', () => {
      const { k, z } = napravi(kartica([radi(), predao()]), { visina: 300, sirina: 600 });
      expect(z.nivo).toBe(0);
      const redovi = [...k.querySelectorAll<HTMLElement>('.testovi > .red-testa[data-red]')];
      expect(redovi).toHaveLength(2);
      expect(redovi.map(r => r.classList.contains('radi'))).toEqual([true, false]);
      expect(redovi[0].querySelector('.oznaka-testa')!.textContent!.trim()).toBe('Teorija 10:10');
      expect([...redovi[0].querySelectorAll('.znaci > .znak')].map(e => e.textContent!.trim())).toEqual(['izašao 12× (125 s)', 'prepisivao']);
      expect(redovi[0].querySelector('.stanje')!.textContent!.trim()).toBe('7/13 · 23:10');
      expect(redovi[0].querySelector('.stanje')!.hasAttribute('data-stanje')).toBe(true);
      expect(redovi[1].querySelector('.stanje')!.textContent!.trim()).toBe('predao 11:42 · 18,5/20');
    });

    it('napolju: znaci reda su jaki (.znak.jak)', () => {
      const { k } = napravi(kartica([radi(1, '0:42')], { van: true }), { visina: 300, sirina: 600 });
      const znaci = [...k.querySelectorAll('.red-testa .znak')];
      expect(znaci.map(e => e.textContent!.trim())).toEqual(['● napolju 0:42 · 12×', 'prepisivao']);
      expect(znaci.every(e => e.classList.contains('jak'))).toBe(true);
    });

    it('skraćeno (slovo, znaci, ikonica) ima pun tekst u title i kao vizuelno skriven tekst; ikonica je aria-hidden i široka kao merilo', () => {
      const { k, z } = napravi(kartica([predao()]), { visina: 300, sirina: 90 });
      expect(z.nivo).toBe(3);
      const red = k.querySelector<HTMLElement>('.red-testa[data-red]')!;
      const oznaka = red.querySelector<HTMLElement>('.oznaka-testa')!;
      expect(oznaka.title).toBe('Teorija 11:40');
      expect(oznaka.querySelector('[aria-hidden="true"]')!.textContent!.trim()).toBe('T2');
      expect(oznaka.querySelector('.sr-only')!.textContent!.trim()).toBe('Teorija 11:40');
      const znaci = [...red.querySelectorAll<HTMLElement>('.znak')];
      expect(znaci.map(e => e.title)).toEqual(['izašao 12 puta, 125 s', 'prepisivao']);
      expect(znaci.map(e => e.querySelector('.sr-only')!.textContent!.trim())).toEqual(['izašao 12 puta, 125 s', 'prepisivao']);
      const stanje = red.querySelector<HTMLElement>('.stanje')!;
      expect(stanje.title).toBe('predao u 11:42 · 18,5/20');
      expect(stanje.querySelector('.sr-only')!.textContent!.trim()).toBe('predao u 11:42 · 18,5/20');
      const ikonica = stanje.querySelector<HTMLElement>('mat-icon')!;
      expect(ikonica.getAttribute('data-mat-icon-name')).toBe('check_circle');
      expect(ikonica.getAttribute('aria-hidden')).toBe('true');
      expect(ikonica.style.width).toBe(`${prosta('✓ ', 400)}em`);
    });

    it('pun tekst bez skraćenja nema ni title ni skriven tekst', () => {
      const { k } = napravi(kartica([radi()]), { visina: 300, sirina: 600 });
      const red = k.querySelector<HTMLElement>('.red-testa[data-red]')!;
      expect(red.querySelector('.oznaka-testa')!.hasAttribute('title')).toBe(false);
      expect(red.querySelector('.stanje')!.hasAttribute('title')).toBe(false);
      expect(red.querySelector('.sr-only')).toBeNull();
    });

    it('S3: nema ugla; „+N“ i identitet („!“) na kraju reda indeksa, klupa se ne vidi', () => {
      const p = kartica([radi(), predao()], { jos: 2, identitet: 'ceka' });
      const { k, z } = napravi(p, { visina: 80, sirina: 300 });
      expect(z.korak).toBe(3);
      expect(k.querySelector('.ugao')).toBeNull();
      const red = k.querySelector('span.indeks-red')!;
      expect(red.querySelector('.jos')!.textContent!.trim()).toBe('+2');
      expect(red.querySelector('.identitet')!.textContent).toContain('!');
      expect(k.textContent).not.toContain('Klupa');
    });

    it('S3: skraćuje se samo tekst indeksa; „+N“ i identitet su braća tog teksta, a „!“ je tekst bez čipa (kao u prototipu)', () => {
      // red indeksa `izgledKartice` ne meri: da su „+N“ i „!“ deo teksta koji se skraćuje, „…“ bi ih pojeo (59 × 109, n = 1)
      const ceka = napravi(kartica([radi(), predao()], { jos: 2, identitet: 'ceka' }), { visina: 80, sirina: 300 });
      expect(ceka.z.korak).toBe(3);
      const red = ceka.k.querySelector<HTMLElement>('span.indeks-red')!;
      const tekst = red.querySelector<HTMLElement>(':scope > .indeks-tekst')!;
      expect(tekst.textContent!.trim()).toBe(ceka.z.nivo >= 2 ? 'GD123 · A' : 'GD123 · grupa A');
      expect(tekst.children).toHaveLength(0);
      const jos = red.querySelector<HTMLElement>(':scope > .jos')!;
      const id = red.querySelector<HTMLElement>(':scope > .identitet.ceka')!;
      expect([jos.textContent!.trim(), id.title]).toEqual(['+2', 'indeks nije potvrđen']);
      expect(id.querySelector('[aria-hidden="true"]')!.textContent).toBe('!');
      expect(id.querySelector('.sr-only')!.textContent).toBe('indeks nije potvrđen');
      expect(id.querySelector('.uzvik')).toBeNull();
      const potvrdjen = napravi(kartica([radi(), predao()], { jos: 2, identitet: 'potvrdjen' }), { visina: 80, sirina: 300 });
      expect(potvrdjen.z.korak).toBe(3);
      expect(potvrdjen.k.querySelector('.indeks-red > .identitet.potvrdjen')!.textContent!.trim()).toBe('✓');
      expect(potvrdjen.k.querySelector('.indeks-tekst')!.textContent).not.toContain('✓');
    });

    it('S5: nema reda indeksa, „+N“ i identitet su prvi čip; S6: „+k“ broji skrivene testove', () => {
      const p = kartica([radi(1), predao(2), predao(3), predao(4)], { jos: 2, identitet: 'ceka' });
      const s6 = napravi(p, { visina: 55, sirina: 113, pun: true });
      expect(s6.z.korak).toBe(6);
      expect(s6.z.vidljivih).toBeLessThan(4);
      expect(s6.k.querySelector('.indeks-red')).toBeNull();
      const cipovi = [...s6.k.querySelectorAll<HTMLElement>('.testovi > .red-testa')];
      expect(cipovi[0].textContent!.trim()).toBe(tekstCipaIdentiteta(p));
      expect(s6.k.querySelectorAll('.red-testa[data-red]')).toHaveLength(s6.z.vidljivih);
      expect(cipovi.at(-1)!.textContent!.trim()).toBe(`+${4 - s6.z.vidljivih}`);
      // čip nema znakove izlazaka
      expect(s6.k.querySelector('.znak')).toBeNull();
    });
  });

  describe('data-t (U6: e2e provera kartice traži svaki vidljiv tekst)', () => {
    const p4 = kartica([radi(1, '0:42'), predao(2), predao(3), predao(4)], { jos: 2, identitet: 'ceka', van: true });
    const slucajevi: [string, KarticaPodaci, Velicina][] = [
      ['S0, ugao 1, potvrđen sa vremenom', kartica([radi(1, '0:42'), predao()], { jos: 2, identitet: 'potvrdjen', potvrdjenU: '10:14' }),
        { visina: 200, sirina: 460 }],
      ['ugao „nije potvrđen“', kartica([radi()], { identitet: 'ceka' }), { visina: 300, sirina: 300 }],
      ['ugao „!“', kartica([radi()], { identitet: 'ceka' }), { visina: 300, sirina: 100 }],
      ['S3', kartica([radi(), predao()], { jos: 2, identitet: 'ceka' }), { visina: 80, sirina: 300 }],
      ...[[400, 600], [191, 622], [116, 463], [95, 173], [71, 303], [59, 109], [55, 113], [44, 300]].map(
        ([visina, sirina]): [string, KarticaPodaci, Velicina] => [`pun ekran ${visina} × ${sirina}`, p4, { visina, sirina, pun: true }]),
    ];

    it.each(slucajevi)('%s: svaki vidljiv tekst je u elementu sa data-t', (_, podaci, v) => {
      const { k } = napravi(podaci, v);
      const setac = document.createTreeWalker(k, NodeFilter.SHOW_TEXT);
      let tekstova = 0;
      for (let n = setac.nextNode(); n; n = setac.nextNode()) {
        const el = n.parentElement!;
        if (!/\S/u.test(n.textContent ?? '') || el.closest('.sr-only')) continue;
        tekstova++;
        expect(el.closest('[data-t]'), `„${n.textContent!.trim()}“ u <${el.tagName.toLowerCase()} class="${el.className}">`).not.toBeNull();
      }
      expect(tekstova).toBeGreaterThan(0);
      for (const sel of ['.klupa', '.jos', '.identitet', 'strong.ime', 'span.indeks-red', '.red-testa']) {
        for (const e of k.querySelectorAll(sel)) expect(e.hasAttribute('data-t'), sel).toBe(true);
      }
    });

    it('slučajevi pokrivaju korake S0, S1 i S3-S6 (S2 ima markup kao S1)', () => {
      const koraci = new Set(slucajevi.map(([, podaci, v]) => napravi(podaci, v).z.korak));
      expect([...koraci].sort((a, b) => a - b)).toEqual([0, 1, 3, 4, 5, 6]);
    });
  });

  describe('boje', () => {
    it('crvena (van) dok je student SADA van; narandžasta (dugo) samo kad nije i van', () => {
      expect(napravi(kartica([radi(1, '0:42')], { van: true, dugoNapolju: true }), { visina: 300, sirina: 400 }).k.className)
        .toMatch(/\bvan\b(?!.*\bdugo\b)/u);
      const dugo = napravi(kartica([radi()], { dugoNapolju: true }), { visina: 300, sirina: 400 }).k;
      expect(dugo.classList.contains('dugo')).toBe(true);
      expect(dugo.classList.contains('van')).toBe(false);
      const obicna = napravi(kartica([radi()]), { visina: 300, sirina: 400 }).k;
      expect(obicna.classList.contains('dugo') || obicna.classList.contains('van')).toBe(false);
    });
  });

  describe('uloge i tastatura (spec 8.6)', () => {
    it('kartica je div sa role=button, tabindex 0 i aria-label „Klupa 2 · 3: Ana Kiš[, indeks nije potvrđen][, sada van testa]. Otvori detalje“', () => {
      const pun = napravi(kartica([radi(1, '0:42')], { identitet: 'ceka', van: true }), { visina: 300, sirina: 400 }).k;
      expect(pun.tagName).toBe('DIV');
      expect(pun.getAttribute('role')).toBe('button');
      expect(pun.getAttribute('tabindex')).toBe('0');
      expect(pun.getAttribute('aria-label')).toBe('Klupa 2 · 3: Ana Kiš, indeks nije potvrđen, sada van testa. Otvori detalje');
      const prosto = napravi(kartica([radi()], { identitet: 'potvrdjen', potvrdjenU: '10:14' }), { visina: 300, sirina: 400 }).k;
      expect(prosto.getAttribute('aria-label')).toBe('Klupa 2 · 3: Ana Kiš. Otvori detalje');
    });

    it('klik, Enter i Space otvaraju (Enter i Space uz preventDefault)', () => {
      const { k, otvori, potvrdi } = napravi(kartica([radi()]), { visina: 300, sirina: 400 });
      k.click();
      expect(otvori).toHaveLength(1);
      for (const key of ['Enter', ' ']) {
        const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
        k.dispatchEvent(e);
        expect(e.defaultPrevented).toBe(true);
      }
      expect(otvori).toHaveLength(3);
      expect(potvrdi).toHaveLength(0);
    });

    it('dugme „Potvrdi indeks“: pun ekran, ćelija ≥ 150 px, čeka potvrdu; brat kartice (nije u njoj); klik emituje samo potvrdi', () => {
      const p = kartica([radi()], { identitet: 'ceka' });
      const { host, k, z, otvori, potvrdi } = napravi(p, { visina: 200, sirina: 400, pun: true });
      expect(z.dugme).toBe(true);
      const dugme = host.querySelector<HTMLButtonElement>('button.potvrdi-indeks')!;
      expect(dugme).not.toBeNull();
      expect(dugme.type).toBe('button');
      expect(dugme.parentElement).toBe(k.parentElement);
      expect(k.contains(dugme)).toBe(false);
      expect(dugme.textContent!.trim()).toBe('Potvrdi indeks');
      expect(dugme.getAttribute('aria-label')).toBe('Potvrdi indeks: Ana Kiš');
      // u uglu je rezerva širine dugmeta, a ne oznaka „nije potvrđen“
      expect(k.querySelector('.ugao .rezerva')).not.toBeNull();
      expect(k.querySelector('.identitet')).toBeNull();
      const klik = new MouseEvent('click', { bubbles: true, cancelable: true });
      const doHosta: Event[] = [];
      host.addEventListener('click', e => doHosta.push(e));
      dugme.dispatchEvent(klik);
      expect(potvrdi).toHaveLength(1);
      expect(otvori).toHaveLength(0);
      expect(doHosta).toHaveLength(0);
    });

    it('dugme je „Potvrdi“ na oblicima 4-5; nema ga u običnom prikazu ni ispod 150 px', () => {
      const p = kartica([radi()], { identitet: 'ceka', jos: 3 });
      // b = 10, unutrašnja širina 102 px: „+3“ i „Potvrdi indeks“ (116 px) ne staju, „Potvrdi“ (74 px) staje
      const usko = napravi(p, { visina: 300, sirina: 120, pun: true });
      expect([usko.z.dugme, usko.z.ugao >= 4]).toEqual([true, true]);
      expect(usko.host.querySelector('button.potvrdi-indeks')!.textContent!.trim()).toBe('Potvrdi');
      expect(napravi(p, { visina: 300, sirina: 400 }).host.querySelector('button.potvrdi-indeks')).toBeNull();
      expect(napravi(p, { visina: 140, sirina: 400, pun: true }).host.querySelector('button.potvrdi-indeks')).toBeNull();
    });

    it('prevlačenje: draggable na kartici samo kad je prevlaciva', () => {
      expect(napravi(kartica([radi()]), { visina: 300, sirina: 400, prevlaciva: true }).k.getAttribute('draggable')).toBe('true');
      expect(napravi(kartica([radi()]), { visina: 300, sirina: 400 }).k.hasAttribute('draggable')).toBe(false);
    });
  });
});
