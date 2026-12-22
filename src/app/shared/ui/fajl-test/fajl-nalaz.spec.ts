import { prviZaOtvaranje, tonStavke, tonZahteva, zbirPoena } from './fajl-nalaz';

const z = (poeni: number | null, rucniPoeni: number | null = null, maxPoena = 10) => ({ poeni, rucniPoeni, maxPoena });

describe('fajl-nalaz', () => {
  it('ručni poeni pobeđuju automatske, i kad su nula', () => {
    expect(tonZahteva(z(10, 0))).toBe('nula');
    expect(tonZahteva(z(null, 10))).toBe('pun');
    expect(tonZahteva(z(null))).toBe('ceka');
    expect(tonZahteva(z(4))).toBe('deo');
    expect(zbirPoena([z(7.5), z(10, 0), z(null), z(null, 2.25)])).toBe(9.75);
  });

  it('stavka i prvi zahtev za otvaranje', () => {
    expect([0, 0.5, 1].map(tonStavke)).toEqual(['nula', 'deo', 'pun']);
    const zahtev = (rb: number, poeni: number) => ({ rb, naziv: '', opis: null, maxPoena: 10, stanje: 'OCENJENO' as const, udeo: null, poeni, stavke: [] });
    expect(prviZaOtvaranje([zahtev(1, 10), zahtev(2, 3)])).toBe(2);
    expect(prviZaOtvaranje([zahtev(1, 10)])).toBeNull();
  });
});
