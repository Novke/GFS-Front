import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { StudentKonzole } from '../../data-access/online.models';
import { Ucionica, UcionicaPrekidac, UcionicaRadnja } from './ucionica';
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
    <app-ucionica [testId]="7" [studenti]="studenti()" stanjeTesta="U_TOKU" [potvrdaIdentiteta]="true" [vreme]="vreme" (radnja)="radnje.push($event)" />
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

  it('tabla je ispod mreže, red 1 je poslednji, mesta su numerisana', () => {
    const { el, q } = napravi();
    const mesta = [...el.querySelectorAll('[data-mesto]')].map(m => m.getAttribute('data-mesto'));
    expect(mesta).toHaveLength(15);
    expect(mesta[0]).toBe('5-1');
    expect(mesta.at(-1)).toBe('1-3');
    const mreza = q('.mreza')!, tabla = q('[data-tabla]')!;
    expect(mreza.compareDocumentPosition(tabla) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(q('[data-mesto="1-2"]')!.getAttribute('aria-label')).toContain('Klupa 1 · 2');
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
    localStorage.setItem(rasporedKljuc(7), JSON.stringify({ redovi: 5, kolone: 3, mesta: { '1-1': 2, '1-2': 3 } }));
    const { el, q } = napravi();
    expect(el.querySelectorAll('[data-nerasp]')).toHaveLength(1);
    expect(q('[data-mesto="1-1"]')!.hasAttribute('data-napolju')).toBe(true);
    expect(q('[data-mesto="1-2"]')!.hasAttribute('data-napolju')).toBe(false);
    expect(q('[data-mesto="1-1"]')!.textContent).toContain('izašao 2× (12 s)');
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
