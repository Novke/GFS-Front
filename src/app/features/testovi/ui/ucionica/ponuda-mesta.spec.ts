import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import type { UcionicaInfo } from '../../../../core/api/ucionice.models';
import type { StudentKonzole } from '../../data-access/online.models';
import { mestoInfo, stKonzole, ucionicaInfo } from '../ucionica-uzivo/ucionica-uzivo.testing';
import { PonudaMesta, StudentPonude, UcionicaPonuda } from './ponuda-mesta';
import { sacuvajTablu } from './ucionica.model';

/* Ponuda „Gde sedi?“ i „Premesti…“ (spec 8.2, 8.5): traka u mreži (`UcionicaPonuda`) i pop-up u prikazu Tabela (`PonudaMesta`). */

const ana: StudentPonude = { studentId: 7, ime: 'Ana', prezime: 'Kiš', indeks: 'GD1' };

@Component({
  imports: [UcionicaPonuda],
  template: `<app-ucionica-ponuda [student]="student()" [jos]="jos()" [rezim]="rezim()" (kasnije)="kasnije.push($event)"
                                  (odustani)="odustalo = odustalo + 1" />`,
})
class HostTrake {
  readonly student = signal<StudentPonude | null>(ana);
  readonly jos = signal(0);
  readonly rezim = signal<'gde-sedi' | 'premesti'>('gde-sedi');
  readonly kasnije: number[] = [];
  odustalo = 0;
}

describe('UcionicaPonuda', () => {
  function napravi() {
    const f = TestBed.createComponent(HostTrake);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    return { f, el, host: f.componentInstance, q: <T extends Element = HTMLElement>(s: string) => el.querySelector<T>(s) };
  }

  it('„gde-sedi“ (kao danas): tekst u role="status", „još N“ i „Kasnije“, bez „Odustani“', () => {
    const { f, q, host } = napravi();
    host.jos.set(2);
    f.detectChanges();
    expect(q('[role="status"]')!.textContent).toBe('Ušao: Kiš Ana (GD1). Gde sedi? Klikni slobodno mesto.');
    expect(q('[data-ponuda-jos]')!.textContent).toContain('još 2');
    expect(q('[data-ponuda-odustani]')).toBeNull();
    q('[data-ponuda-kasnije]')!.click();
    expect(host.kasnije).toEqual([7]);
  });

  it('„premesti“: „Premesti Ana Kiš: klikni slobodno mesto.“ i „Odustani“ umesto „Kasnije“, bez brojača', () => {
    const { f, q, host } = napravi();
    host.rezim.set('premesti');
    host.jos.set(3);
    f.detectChanges();
    expect(q('[role="status"]')!.textContent).toBe('Premesti Ana Kiš: klikni slobodno mesto.');
    expect(q('[data-ponuda-kasnije]')).toBeNull();
    expect(q('[data-ponuda-jos]')).toBeNull();
    const odustani = q<HTMLButtonElement>('[data-ponuda-odustani]')!;
    expect(odustani.textContent!.trim()).toBe('Odustani');
    odustani.click();
    expect(host.odustalo).toBe(1);
    expect(host.kasnije).toEqual([]);
  });

  it('bez studenta: prazan status (postoji, da čitač ekrana javi sledećeg), bez dugmadi', () => {
    const { f, q, host } = napravi();
    host.student.set(null);
    f.detectChanges();
    expect(q('[role="status"]')!.textContent).toBe('');
    expect(q('button')).toBeNull();
  });
});

@Component({
  imports: [PonudaMesta],
  template: `<app-ponuda-mesta [student]="student()" [studenti]="studenti()" [ucionica]="ucionica()" [jos]="1"
                               (smesti)="smesteno.push($event)" (kasnije)="kasnije.push($event)" />`,
})
class HostPopUpa {
  readonly student = signal<StudentPonude | null>(ana);
  readonly studenti = signal<StudentKonzole[]>([]);
  readonly ucionica = signal<UcionicaInfo | null>(ucionicaInfo(1, 2, 2));
  readonly smesteno: { studentId: number; red: number; kolona: number }[] = [];
  readonly kasnije: number[] = [];
}

describe('PonudaMesta (prikaz Tabela)', () => {
  beforeEach(() => localStorage.clear());

  function napravi(studenti: StudentKonzole[]) {
    const f = TestBed.createComponent(HostPopUpa);
    f.componentInstance.studenti.set(studenti);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    return { f, el, host: f.componentInstance };
  }

  it('mreža izabrane učionice sa mestima sa servera: zauzeta (i u drugoj učionici se ne broje) se ne nude, klik javlja mesto', () => {
    const t = '2026-12-09T10:00:00';
    const { el, host } = napravi([
      stKonzole(1, { mesto: mestoInfo(1, 1, 1, t) }),
      stKonzole(2, { mesto: mestoInfo(2, 1, 2, t) }),
      stKonzole(7, { ime: 'Ana', prezime: 'Kiš', indeks: 'GD1' }),
    ]);
    const kutija = el.querySelector('[data-ponuda-kutija]')!;
    expect(kutija.textContent).toContain('Ušao: Kiš Ana (GD1). Gde sedi?');
    const slobodna = [...kutija.querySelectorAll('[data-ponuda-mesto]')].map(b => b.getAttribute('data-ponuda-mesto'));
    expect(slobodna.sort()).toEqual(['1-2', '2-1', '2-2']);
    expect(kutija.querySelector('[data-ponuda-mesto="1-2"]')!.getAttribute('aria-label')).toBe('Klupa 1 · 2: postavi Ana Kiš');
    kutija.querySelector<HTMLButtonElement>('[data-ponuda-mesto="2-1"]')!.click();
    expect(host.smesteno).toEqual([{ studentId: 7, red: 2, kolona: 1 }]);
  });

  it('strana table je ona iz izabrane učionice (pregledač, po učionici)', () => {
    sacuvajTablu(1, 'dole');
    const { el } = napravi([]);
    expect(el.querySelector('.okvir')!.classList.contains('o-dole')).toBe(true);
  });

  it('bez učitane učionice nema mreže (samo status)', () => {
    const f = TestBed.createComponent(HostPopUpa);
    f.componentInstance.ucionica.set(null);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('[data-ponuda-kutija]')).toBeNull();
  });
});
