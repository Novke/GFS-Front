import { describe, expect, it } from 'vitest';

import {
  PORUKA_OBLIK_SIFRE, REZERVISANE_SIFRE, adresaZaStudente, greskaSifre, kanonskaSifra, predlogSifre, uAdresu,
} from './sifra-predmeta';

describe('kanonskaSifra', () => {
  it('seče razmake i diže u velika slova', () => {
    expect(kanonskaSifra(' uupr ')).toBe('UUPR');
    expect(kanonskaSifra('Uupr')).toBe('UUPR');
    expect(kanonskaSifra(null)).toBe('');
  });
});

describe('greskaSifre', () => {
  it.each(['UUPR', 'uupr', 'M2', 'A1B2C3', 'X9'])('pušta %s', v => {
    expect(greskaSifre(v)).toBeNull();
  });

  it.each(['A', '1234', 'ABCDEFG', 'ČAS', 'UU PR', 'U-P', '12'])('odbija oblik %s', v => {
    expect(greskaSifre(v)).toBe(PORUKA_OBLIK_SIFRE);
  });

  it('prazno je obavezno', () => {
    expect(greskaSifre('  ')).toBe('Šifra je obavezna.');
  });

  it.each([...REZERVISANE_SIFRE])('rezervisana %s (bez obzira na veličinu slova)', v => {
    expect(greskaSifre(v.toLowerCase())).toBe(`Šifra ${v} je rezervisana.`);
  });

  it('rezervisane su tačno one iz ugovora (i TEST)', () => {
    expect([...REZERVISANE_SIFRE].sort()).toEqual(['CAS', 'JA', 'MOODLE', 'NALOG', 'ODJAVA', 'POMOC', 'TEST', 'UPIS', 'UZIVO']);
  });
});

describe('predlogSifre', () => {
  it.each([
    ['Uvod u primenu računara', 'UUPR'],
    ['Čelične i drvene konstrukcije', 'CIDK'],
    ['Đački šah', 'DS'],
    ['Matematika 2', 'M2'],
    ['Programiranje u građevinarstvu', 'PUG'],
    ['Jedan dva tri četiri pet šest sedam', 'JDTCPS'],
    ['Geodezija - osnove (praktikum)', 'GOP'],
    ['Fizika', 'FIZI'],
    ['  ', ''],
    ['', ''],
  ])('%s -> %s', (naziv, sifra) => {
    expect(predlogSifre(naziv)).toBe(sifra);
  });

  it('null daje prazno', () => {
    expect(predlogSifre(null)).toBe('');
  });
});

describe('uAdresu', () => {
  it('šifra malim slovima, bez šifre broj', () => {
    expect(uAdresu('UUPR', 1)).toBe('uupr');
    expect(uAdresu(null, 7)).toBe('7');
    expect(uAdresu('', 7)).toBe('7');
    expect(uAdresu(undefined, 12)).toBe('12');
  });
});

describe('adresaZaStudente', () => {
  it('host i base href, bez šeme, šifra malim slovima ili broj', () => {
    expect(adresaZaStudente('https://gfs.trif.rs/', 'UUPR', 1)).toBe('gfs.trif.rs/student/uupr');
    expect(adresaZaStudente('https://gfs.trif.rs/', null, 1)).toBe('gfs.trif.rs/student/1');
    expect(adresaZaStudente('http://novica-dev/gfs/', 'M2', 3)).toBe('novica-dev/gfs/student/m2');
  });
});
