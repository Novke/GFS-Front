import { describe, expect, it } from 'vitest';

import {
  formatPoena, formatSata, greskaStavke, maxPoenaStavki, podrazumevaniTab, prikazUnetog, rucniPoeniIzTeksta, satTesta, svgUrl,
  tabIzUpita, vremeProjektora, zvezdice,
} from './online.pravila';

describe('online.pravila', () => {
  it('sat: minuti i sekunde, sati kad treba, nikad ispod nule', () => {
    expect(formatSata(31 * 60_000 + 12_000)).toBe('31:12');
    expect(formatSata(3_909_000)).toBe('1:05:09');
    expect(formatSata(-5_000)).toBe('0:00');
    expect(formatSata(500)).toBe('0:01');
  });

  it('sat testa: U_TOKU po satu servera, pre početka trajanje, posle kraja 0:00', () => {
    expect(satTesta('U_TOKU', 100_000, 10_000, 30_000, 45)).toBe('1:00');
    expect(satTesta('PRIPREMA', null, 0, 0, 45)).toBe('45:00');
    expect(satTesta('ULAZ', null, 0, 0, null)).toBe('—');
    expect(satTesta('ZAVRSEN', 100, 0, 0, 45)).toBe('0:00');
  });

  it('projektor: individualno vreme, u toku trajanje i najkasniji kraj umesto zajedničkog sata', () => {
    expect(vremeProjektora('PRIPREMA', 45, null)).toEqual({ naslov: 'Test još nije otvoren', sat: '45:00', napomena: null, kraj: null });
    const ulaz = vremeProjektora('ULAZ', 10, null);
    expect(ulaz.sat).toBe('10:00');
    expect(ulaz.napomena).toContain('od svog ulaska');
    const kraj = new Date(2026, 11, 9, 10, 52, 30).getTime();
    const uToku = vremeProjektora('U_TOKU', 45, kraj);
    expect(uToku.naslov).toBe('Vreme za rad');
    expect(uToku.sat).toBe('45 min');
    expect(uToku.napomena).toContain('od ulaska');
    expect(uToku.kraj).toBe('Poslednji završava u 10:52');
    expect(vremeProjektora('U_TOKU', 45, null).kraj).toBeNull();
    expect(vremeProjektora('ZAVRSEN', 45, kraj)).toEqual({ naslov: 'Test je završen', sat: '0:00', napomena: null, kraj: null });
  });

  it('poeni: dve decimale sa zarezom, crta bez vrednosti', () => {
    expect(formatPoena(12.345)).toBe('12,35');
    expect(formatPoena(3)).toBe('3');
    expect(formatPoena(null)).toBe('—');
  });

  it('ručni poeni: prazno je null (briše), neispravno undefined, iznad maksimuma undefined', () => {
    expect(rucniPoeniIzTeksta('  ', 10)).toBeNull();
    expect(rucniPoeniIzTeksta('2,5', 10)).toBe(2.5);
    expect(rucniPoeniIzTeksta('11', 10)).toBeUndefined();
    expect(rucniPoeniIzTeksta('-1', 10)).toBeUndefined();
    expect(rucniPoeniIzTeksta('1.234', 10)).toBeUndefined();
  });

  it('stavka šablona: zbir poena i provere iz ugovora', () => {
    expect(maxPoenaStavki([{ poeni: 5, broj: 2 }, { poeni: 10, broj: 1 }])).toBe(20);
    const dobra = { naziv: 'Konverzije', poeni: 5, broj: 2, izvori: [1] };
    expect(greskaStavke(dobra)).toBeNull();
    expect(greskaStavke({ ...dobra, naziv: ' ' })).toBe('Unesi naziv stavke.');
    expect(greskaStavke({ ...dobra, poeni: 0 })).toContain('Poeni');
    expect(greskaStavke({ ...dobra, broj: 21 })).toContain('Broj zadataka');
    expect(greskaStavke({ ...dobra, izvori: [] })).toContain('izvora');
  });

  it('uneto: opcije po id-u, broj i tekst kako jesu', () => {
    const opcije = [{ id: 1, tekst: 'Prva' }, { id: 2, tekst: 'Druga' }];
    expect(prikazUnetog([2, 1], opcije)).toBe('Prva, Druga');
    expect(prikazUnetog(2, opcije)).toBe('Druga');
    expect(prikazUnetog('101,5', null)).toBe('101,5');
    expect(prikazUnetog(null, null)).toBe('');
  });

  it('tabovi: podrazumevani po stanju i samo poznati iz upita', () => {
    expect(podrazumevaniTab('PRIPREMA')).toBe('priprema');
    expect(podrazumevaniTab('ULAZ')).toBe('uzivo');
    expect(podrazumevaniTab('U_TOKU')).toBe('uzivo');
    expect(podrazumevaniTab('ZAVRSEN')).toBe('studenti');
    expect(podrazumevaniTab('ZAVRSEN', true)).toBe('pregled');
    expect(tabIzUpita('zadaci')).toBe('zadaci');
    expect(tabIzUpita('x')).toBeNull();
  });

  it('slika iz banke ide kroz javni medij; nivo kao zvezdice', () => {
    expect(svgUrl('a b')).toBe('api/public/mediji/a%20b');
    expect(zvezdice(2)).toBe('★★☆');
  });
});
