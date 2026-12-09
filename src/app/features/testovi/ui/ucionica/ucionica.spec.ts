import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { StudentKonzole } from '../../data-access/online.models';
import { Ucionica, UcionicaPrekidac, UcionicaRadnja, escZatvaraRezim } from './ucionica';
import { PrikazKonzole, rasporedKljuc, ucitajRaspored } from './ucionica.model';

const st = (id: number, o: Partial<StudentKonzole> = {}): StudentKonzole => ({
  primerakId: id, studentId: id, ime: `Ime${id}`, prezime: `Prez${id}`, indeks: `GD${id}`, grupaTesta: 'A', stanje: 'RADI', popunjeno: 2,
  ukupnoPolja: 5, rokMs: null, produzenjeMin: 0, predato: null, racunar: false, promenaUredjaja: 0, napustanja: 0, napustanjaSekundi: 0,
  drugaMreza: false, prepisivao: false, poeni: null, identitetPotvrdjen: null, ...o,
});

@Component({
  imports: [Ucionica, UcionicaPrekidac],
  template: `
    <app-ucionica-prekidac [prikaz]="prikaz()" (promena)="prikaz.set($event)" />
    <app-ucionica [testId]="7" [studenti]="studenti()" stanjeTesta="U_TOKU" [potvrdaIdentiteta]="true" [vreme]="vreme" naziv="Kolokvijum 1" (radnja)="radnje.push($event)" />
  `,
})
class Host {
  readonly prikaz = signal<PrikazKonzole>('tabela');
  readonly studenti = signal([st(1), st(2, { napustanja: 2, napustanjaSekundi: 12 }), st(3, { napustanja: 1, napustanjaSekundi: 9 })]);
  readonly radnje: UcionicaRadnja[] = [];
  readonly vreme = () => '12:00';
}

describe('Ucionica', () => {
  beforeEach(() => localStorage.clear());

  function napravi() {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const q = <T extends Element = HTMLElement>(sel: string) => el.querySelector<T>(sel);
    return { f, el, q, host: f.componentInstance };
  }

  it('tabla dole: red 1 je poslednji, tabla ispod mreže, mesta su numerisana', () => {
    localStorage.setItem(rasporedKljuc(7), JSON.stringify({ redovi: 5, kolone: 3, tabla: 'dole', mesta: {} }));
    const { el, q } = napravi();
    const mesta = [...el.querySelectorAll('[data-mesto]')].map(m => m.getAttribute('data-mesto'));
    expect(mesta).toHaveLength(15);
    expect(mesta[0]).toBe('5-1');
    expect(mesta.at(-1)).toBe('1-3');
    const mreza = q('.mreza')!, tabla = q('[data-tabla]')!;
    expect(mreza.compareDocumentPosition(tabla) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(q('[data-mesto="1-2"]')!.getAttribute('aria-label')).toContain('Klupa 1 · 2');
  });

  it('podrazumevano je tabla levo: prva klupa je prva kolona, računari odozgo nadole', () => {
    const { q } = napravi();
    expect(q('.okvir')!.classList.contains('o-levo')).toBe(true);
    expect(q('[data-mesto="1-1"]')!.style.gridColumn).toContain('1');
    expect(q('[data-mesto="1-2"]')!.style.gridRow).toContain('2');
    expect(q('[data-mesto="5-1"]')!.style.gridColumn).toContain('5');
  });

  it('rotacija menja samo prikaz: raspored ostaje, strana se pamti', () => {
    localStorage.setItem(rasporedKljuc(7), JSON.stringify({ redovi: 5, kolone: 3, tabla: 'levo', mesta: { '2-2': 1 } }));
    const { f, el, q } = napravi();
    q('[data-rotiraj]')!.click();
    f.detectChanges();
    expect(q('.okvir')!.classList.contains('o-dole')).toBe(true);
    expect(el.querySelectorAll('[data-student="1"]')).toHaveLength(1);
    expect(q('[data-mesto="2-2"]')!.getAttribute('data-student')).toBe('1');
    expect(ucitajRaspored(7)).toMatchObject({ tabla: 'dole', mesta: { '2-2': 1 } });
  });

  it('režim preko celog ekrana: traka sa brojačima, Zatvori i Esc (ne dok je otvoren meni)', () => {
    const { f, q } = napravi();
    const d = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);
    q('[data-prosiri]')!.click();
    f.detectChanges();
    expect(d('[data-pun]')).toBeTruthy();
    expect(d('[data-traka]')!.textContent).toContain('Kolokvijum 1');
    expect(d('[data-traka]')!.textContent).toContain('Izlazili: 2');
    expect(d('[data-redovi]')).toBeNull();
    const pane = document.createElement('div');
    pane.className = 'cdk-overlay-container';
    pane.innerHTML = '<div class="cdk-overlay-pane"></div>';
    document.body.appendChild(pane);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    f.detectChanges();
    expect(d('[data-pun]')).toBeTruthy();
    pane.remove();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    f.detectChanges();
    expect(d('[data-pun]')).toBeNull();
    q('[data-prosiri]')!.click();
    f.detectChanges();
    d('[data-zatvori]')!.click();
    f.detectChanges();
    expect(d('[data-pun]')).toBeNull();
    expect(q('[data-prosiri]')).toBeTruthy(); // host je vraćen na svoje mesto
  });

  it('Esc: samo Escape, ne ako je već obrađen i ne uz otvoren overlay', () => {
    expect(escZatvaraRezim({ key: 'Escape', defaultPrevented: false }, false)).toBe(true);
    expect(escZatvaraRezim({ key: 'Escape', defaultPrevented: false }, true)).toBe(false);
    expect(escZatvaraRezim({ key: 'Escape', defaultPrevented: true }, false)).toBe(false);
    expect(escZatvaraRezim({ key: 'a', defaultPrevented: false }, false)).toBe(false);
  });

  it('svi su u traci „Nisu raspoređeni“; menjanje broja redova se pamti', () => {
    const { f, el, q } = napravi();
    expect(el.querySelectorAll('[data-nerasp]')).toHaveLength(3);
    const redovi = q<HTMLInputElement>('[data-redovi]')!;
    redovi.value = '99';
    redovi.dispatchEvent(new Event('change'));
    f.detectChanges();
    expect(el.querySelectorAll('[data-mesto]')).toHaveLength(30);
    expect(ucitajRaspored(7).redovi).toBe(10);
  });

  it('student sa mestom: kartica na mestu, narandžasta tek od praga, i sačuvan raspored po testu', () => {
    localStorage.setItem(rasporedKljuc(7), JSON.stringify({ redovi: 5, kolone: 3, tabla: 'dole', mesta: { '1-1': 2, '1-2': 3 } }));
    const { el, q } = napravi();
    expect(el.querySelectorAll('[data-nerasp]')).toHaveLength(1);
    expect(q('[data-mesto="1-1"]')!.hasAttribute('data-napolju')).toBe(true);
    expect(q('[data-mesto="1-2"]')!.hasAttribute('data-napolju')).toBe(false);
    expect(q('[data-mesto="1-1"]')!.textContent).toContain('izašao 2× (12 s)');
  });

  it('student SADA van testa: crvena kartica sa tekstom, ima prednost nad narandžastom, ostali ne', () => {
    localStorage.setItem(rasporedKljuc(7), JSON.stringify({ redovi: 5, kolone: 3, tabla: 'dole', mesta: { '1-1': 2, '1-2': 3 } }));
    const { f, q, host } = napravi();
    host.studenti.set([st(1), st(2, { napustanja: 2, napustanjaSekundi: 12, napoljuOdMs: Date.now() - 42_000 }), st(3)]);
    f.detectChanges();
    const k = q('[data-mesto="1-1"]')!;
    expect(k.hasAttribute('data-van-testa')).toBe(true);
    expect(k.classList.contains('van')).toBe(true);
    expect(k.classList.contains('napolju')).toBe(false); // crveno pre narandžastog
    expect(k.querySelector('[data-van-sada]')!.textContent).toMatch(/Van testa 0:4\d/);
    expect(k.getAttribute('aria-label')).toContain('SADA van testa');
    expect(q('[data-mesto="1-2"]')!.hasAttribute('data-van-testa')).toBe(false);
  });

  it('student SADA van testa bez mesta: crven i u traci „Nisu raspoređeni“, sa tekstom', () => {
    const { f, q, host } = napravi();
    host.studenti.set([st(1), st(2, { napoljuOdMs: Date.now() - 42_000 }), st(3)]);
    f.detectChanges();
    const li = q('[data-nerasp="2"]')!;
    expect(li.classList.contains('van')).toBe(true);
    expect(li.querySelector('[data-van-sada]')!.textContent).toMatch(/Van testa 0:4\d/);
    expect(q('[data-nerasp="3"]')!.classList.contains('van')).toBe(false);
  });

  it('prekidač javlja izbor i pamti ga u pregledaču', () => {
    const { f, q, host } = napravi();
    q('[data-prikaz-ucionica]')!.click();
    f.detectChanges();
    expect(host.prikaz()).toBe('ucionica');
    expect(localStorage.getItem('gfs.konzola-prikaz.v1')).toBe('ucionica');
    expect(q('[data-prikaz-ucionica]')!.getAttribute('aria-pressed')).toBe('true');
  });
});
