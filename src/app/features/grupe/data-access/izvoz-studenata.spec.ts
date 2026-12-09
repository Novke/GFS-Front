import { afterEach, describe, expect, it } from 'vitest';

import { GrupaStudentStat } from '../../../core/api/grupe.models';
import {
  celijaCsv,
  imeFajlaIzvoza,
  IZVOZ_KLJUC,
  PODRAZUMEVAN_IZBOR,
  sacuvajIzbor,
  sadrzajFajla,
  sredjenaPolja,
  ucitajIzbor,
  xmlTekst,
  zapisiIzvoz,
} from './izvoz-studenata';

function red(izmene: Partial<GrupaStudentStat['student']> = {}, stat: Partial<GrupaStudentStat> = {}): GrupaStudentStat {
  return {
    student: {
      id: 1, ime: 'Ana', prezime: 'Petrović', godina: 2025, indeks: 'GD5', brojTelefona: '+381641234567', email: 'ana@primer.rs',
      datumRodjenja: '2006-03-14', opstina: 'Subotica', ...izmene,
    },
    prisutan: 9, predavanja: 10, domaciUradjeno: 4, domaciUkupno: 5,
    poslednjiTest: { testId: 3, tip: 'Kolokvijum 1', datum: '2026-11-20', poeni: 18, maxPoena: 25 },
    ...stat,
  };
}

const PRAZAN = red(
  { ime: null, prezime: '  ', godina: null, indeks: null, brojTelefona: null, email: null, datumRodjenja: null, opstina: null },
  { prisutan: 0, predavanja: 0, domaciUradjeno: 0, domaciUkupno: 0, poslednjiTest: null },
);
const SVA = ['ime', 'prezime', 'indeks', 'godinaUpisa', 'grupa', 'email', 'telefon', 'datumRodjenja', 'opstina', 'prisutnostProcenat', 'prisustva', 'domaci', 'poslednjiTest'];

describe('zapisiIzvoz', () => {
  it('CSV: zaglavlje, kanonski redosled kolona, CRLF, telefon kao tekst', () => {
    const t = zapisiIzvoz([red()], { format: 'csv', razdvajac: ';', polja: ['telefon', 'indeks', 'ime'] }, 'GD-2025');
    expect(t).toBe("Ime;Indeks;Telefon\r\nAna;GD5/2025;'+381641234567");
  });

  it('CSV: sva polja i prazne vrednosti', () => {
    const t = zapisiIzvoz([red(), PRAZAN], { format: 'csv', razdvajac: ',', polja: SVA }, 'GD-2025');
    const [zaglavlje, prvi, drugi] = t.split('\r\n');
    expect(zaglavlje).toBe('Ime,Prezime,Indeks,Godina upisa,Grupa,Email,Telefon,Datum rođenja,Opština,Prisutnost (%),Prisustva,Domaći,Poslednji test');
    expect(prvi).toBe("Ana,Petrović,GD5/2025,2025,GD-2025,ana@primer.rs,'+381641234567,2006-03-14,Subotica,90,9/10,4/5,\"Kolokvijum 1, 2026-11-20, 18/25\"");
    expect(drugi).toBe(',,,,GD-2025,,,,,,,,');
  });

  it('CSV tab: razdvajač je tab, zarez u vrednosti ne traži navodnike', () => {
    const t = zapisiIzvoz([red({ opstina: 'Bačka Topola, Srbija' })], { format: 'csv', razdvajac: '\t', polja: ['ime', 'opstina'] }, 'G');
    expect(t).toBe('Ime\tOpština\r\nAna\tBačka Topola, Srbija');
  });

  it('JSON: ključevi, brojevi i null', () => {
    const t = zapisiIzvoz([red(), PRAZAN], { format: 'json', razdvajac: ';', polja: ['ime', 'indeks', 'godinaUpisa', 'prisutnostProcenat'] }, 'G');
    expect(JSON.parse(t)).toEqual([
      { ime: 'Ana', indeks: 'GD5/2025', godinaUpisa: 2025, prisutnostProcenat: 90 },
      { ime: null, indeks: null, godinaUpisa: null, prisutnostProcenat: null },
    ]);
  });

  it('XML: deklaracija, atribut grupe, escape i prazan element', () => {
    const t = zapisiIzvoz([red({ ime: 'A<b>&"c\'' }), PRAZAN], { format: 'xml', razdvajac: ';', polja: ['ime', 'email'] }, 'G&1');
    expect(t).toBe([
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<studenti grupa="G&amp;1">',
      '  <student>', '    <ime>A&lt;b&gt;&amp;&quot;c&apos;</ime>', '    <email>ana@primer.rs</email>', '  </student>',
      '  <student>', '    <ime/>', '    <email/>', '  </student>',
      '</studenti>',
    ].join('\n'));
    expect(new DOMParser().parseFromString(t, 'application/xml').querySelector('parsererror')).toBeNull();
  });

  it('bez polja je prazan string; bez redova samo zaglavlje', () => {
    expect(zapisiIzvoz([red()], { ...PODRAZUMEVAN_IZBOR, polja: [] }, 'G')).toBe('');
    expect(zapisiIzvoz([], { ...PODRAZUMEVAN_IZBOR }, 'G')).toBe('Ime;Prezime;Indeks');
  });

  it('indeks koji već ima godinu ostaje kakav jeste; test bez poena ima crtu', () => {
    const r = red({ indeks: 'GD7/2024' }, { poslednjiTest: { testId: 1, tip: null, datum: null, poeni: null, maxPoena: null } });
    expect(zapisiIzvoz([r], { format: 'json', razdvajac: ';', polja: ['indeks', 'poslednjiTest'] }, 'G')).toContain('"poslednjiTest": "Test, —"');
    expect(JSON.parse(zapisiIzvoz([r], { format: 'json', razdvajac: ';', polja: ['indeks'] }, 'G'))[0].indeks).toBe('GD7/2024');
  });
});

describe('celijaCsv', () => {
  it.each([
    ['=HYPERLINK("x")', ';', `"'=HYPERLINK(""x"")"`],
    ['@SUM(A1)', ';', "'@SUM(A1)"],
    ['-5', ';', "'-5"],
    ['a;b', ';', '"a;b"'],
    ['a;b', ',', 'a;b'],
    ['red\nnovi', ',', '"red\nnovi"'],
    ['Ana', ';', 'Ana'],
  ])('%j sa %j -> %j', (v, s, ocekivano) => {
    expect(celijaCsv(v, s as ';' | ',')).toBe(ocekivano);
  });

  it('broj se ne štiti apostrofom', () => {
    expect(celijaCsv(-3, ';')).toBe('-3');
    expect(celijaCsv(null, ';')).toBe('');
  });
});

describe('ostalo', () => {
  afterEach(() => localStorage.clear());

  it('xmlTekst izbacuje kontrolne znakove', () => {
    expect(xmlTekst('a\u0001b\u000bc\td')).toBe('abc\td');
  });

  it('ime fajla bez dijakritika i čudnih znakova', () => {
    const d = new Date(2026, 11, 8);
    expect(imeFajlaIzvoza('GD-2025', 'csv', d)).toBe('studenti-GD-2025-2026-12-08.csv');
    expect(imeFajlaIzvoza('Građevinari / Đ 2', 'xml', d)).toBe('studenti-Gradjevinari-Dj-2-2026-12-08.xml');
    expect(imeFajlaIzvoza('///', 'json', d)).toBe('studenti-2026-12-08.json');
  });

  it('BOM samo za CSV', () => {
    expect(sadrzajFajla('x', 'csv')).toBe('﻿x');
    expect(sadrzajFajla('x', 'json')).toBe('x');
  });

  it('sredjenaPolja: kanonski redosled, bez nepoznatih i duplikata', () => {
    expect(sredjenaPolja(['email', 'lozinka', 'ime', 'email'])).toEqual(['ime', 'email']);
  });

  it('izbor se čuva i čita; oštećen zapis je podrazumevan', () => {
    expect(ucitajIzbor()).toEqual(PODRAZUMEVAN_IZBOR);
    sacuvajIzbor({ format: 'xml', razdvajac: '\t', polja: ['email', 'ime'] });
    expect(ucitajIzbor()).toEqual({ format: 'xml', razdvajac: '\t', polja: ['ime', 'email'] });
    localStorage.setItem(IZVOZ_KLJUC, '{"format":"pdf","razdvajac":"|","polja":["x"]}');
    expect(ucitajIzbor()).toEqual(PODRAZUMEVAN_IZBOR);
    localStorage.setItem(IZVOZ_KLJUC, 'nije json');
    expect(ucitajIzbor()).toEqual(PODRAZUMEVAN_IZBOR);
  });
});
