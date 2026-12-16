import { UrlSegment } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { REZERVISANE_SIFRE } from '../../../shared/util/sifra-predmeta';
import { adresaPredmeta, jeSegmentPredmeta, nadjiPredmet, novaAdresa, odeljakPolozaja, polozajIzOdeljka } from './adresa-predmeta';
import { REZERVISANO_U_RUTI, materijalMatcher, predmetMatcher, vezbanjeMatcher } from './rute-predmeta';

const seg = (putanja: string): UrlSegment[] => putanja.split('/').map(p => new UrlSegment(p, {}));
const parametri = (m: ReturnType<typeof predmetMatcher>) =>
  m ? Object.fromEntries(Object.entries(m.posParams ?? {}).map(([k, v]) => [k, v.path])) : null;
// matcher ne čita grupu i rutu
const uparuj = (matcher: typeof predmetMatcher, putanja: string) => matcher(seg(putanja), null as never, null as never);

const UUPR = { id: 1, sifra: 'UUPR' };
const BEZ = { id: 7, sifra: null };

/** Adresa predmeta na nalogu studenta (spec šifre predmeta i adrese `/student`, 4.1-4.3). */
describe('adresa predmeta', () => {
  it.each([
    ['uupr', { predmet: 'uupr' }],
    ['UUPR', { predmet: 'UUPR' }],
    ['1', { predmet: '1' }],
    ['m2', { predmet: 'm2' }],
    ['uupr/ispiti', { predmet: 'uupr', odeljak: 'ispiti' }],
    ['uupr/casovi', { predmet: 'uupr', odeljak: 'casovi' }],
    ['7/ocena', { predmet: '7', odeljak: 'ocena' }],
    ['uupr/testovi', { predmet: 'uupr', odeljak: 'testovi' }],
  ])('predmetMatcher prepoznaje %s', (putanja, ocekivano) => {
    expect(parametri(uparuj(predmetMatcher, putanja))).toEqual(ocekivano);
  });

  it.each([
    'cas', 'CAS', 'ja', 'moodle', 'test', 'nalog', 'upis', 'uzivo', 'pomoc', 'odjava', // rezervisane reči
    'pocetna', 'predmeti', 'abcdefg', 'uu-pr', 'čas', '', // predugo, nedozvoljeni znaci
    'uupr/kolokvijum', 'uupr/Ispiti', 'uupr/ispiti/x', 'uupr/materijal',
  ])('predmetMatcher ne prepoznaje %s', putanja => {
    expect(uparuj(predmetMatcher, putanja)).toBeNull();
  });

  it('matcheri (bez uvoza, rute-predmeta) i jeSegmentPredmeta imaju iste rezervisane reči i isti oblik segmenta', () => {
    expect(REZERVISANO_U_RUTI).toEqual(REZERVISANE_SIFRE);
    for (const s of ['uupr', 'UUPR', '1', 'm2', 'cas', 'Ja', 'test', 'abcdefg', 'uu-pr', '']) {
      expect(uparuj(predmetMatcher, s) !== null, s).toBe(jeSegmentPredmeta(s));
    }
  });

  it('vežbanje i materijal: <predmet>/<reč>/<broj>', () => {
    expect(parametri(uparuj(vezbanjeMatcher, 'uupr/vezbanje/5'))).toEqual({ predmet: 'uupr', tipId: '5' });
    expect(parametri(uparuj(materijalMatcher, '1/materijal/9'))).toEqual({ predmet: '1', fajlId: '9' });
    for (const p of ['uupr/vezbanje/x', 'uupr/vezbanje/0', 'ja/vezbanje/5', 'uupr/vezbanje', 'uupr/materijal/5/x']) {
      expect(uparuj(vezbanjeMatcher, p)).toBeNull();
    }
    expect(uparuj(materijalMatcher, 'uupr/vezbanje/5')).toBeNull();
  });

  it('nadjiPredmet: broj je id, inače šifra bez obzira na veličinu slova', () => {
    const lista = [UUPR, BEZ, { id: 12, sifra: 'M2' }];
    expect(nadjiPredmet(lista, 'uupr')).toBe(UUPR);
    expect(nadjiPredmet(lista, 'UuPr')).toBe(UUPR);
    expect(nadjiPredmet(lista, '1')).toBe(UUPR);
    expect(nadjiPredmet(lista, 7)).toBe(BEZ);
    expect(nadjiPredmet(lista, 'm2')?.id).toBe(12);
    expect(nadjiPredmet(lista, '12')?.id).toBe(12);
    expect(nadjiPredmet(lista, 'fizi')).toBeNull();
    expect(nadjiPredmet(lista, '99')).toBeNull();
  });

  it('položaj iz odeljka i nazad', () => {
    expect(polozajIzOdeljka(null)).toEqual({ kartica: 'materijali', deo: 'casovi' });
    expect(polozajIzOdeljka('casovi')).toEqual({ kartica: 'materijali', deo: 'casovi' });
    expect(polozajIzOdeljka('vezbanje')).toEqual({ kartica: 'materijali', deo: 'vezbanje' });
    expect(polozajIzOdeljka('ocena')).toEqual({ kartica: 'ocena', deo: 'casovi' });
    expect(odeljakPolozaja('materijali', 'casovi')).toBeNull();
    expect(odeljakPolozaja('materijali', 'ispiti')).toBe('ispiti');
    expect(odeljakPolozaja('istorija', 'ispiti')).toBe('istorija');
  });

  it('kanonska adresa: šifra malim slovima, bez šifre broj', () => {
    expect(adresaPredmeta(UUPR)).toBe('/student/uupr');
    expect(adresaPredmeta(UUPR, 'ispiti')).toBe('/student/uupr/ispiti');
    expect(adresaPredmeta(BEZ, 'ocena')).toBe('/student/7/ocena');
    expect(adresaPredmeta({ id: 3 })).toBe('/student/3');
  });

  it.each([
    [{}, '/student/uupr', {}],
    [{ deo: 'ispiti' }, '/student/uupr/ispiti', {}],
    [{ deo: 'vezbanje' }, '/student/uupr/vezbanje', {}],
    [{ deo: 'casovi' }, '/student/uupr', {}],
    [{ deo: 'kolokvijum' }, '/student/uupr', {}],
    [{ k: 'materijali' }, '/student/uupr', {}],
    [{ k: 'istorija' }, '/student/uupr/istorija', {}],
    [{ k: 'ocena', deo: 'ispiti' }, '/student/uupr/ocena', {}],
    [{ k: 'testovi' }, '/student/uupr/testovi', {}],
    [{ k: 'nesto' }, '/student/uupr', {}],
    [{ tipId: '5' }, '/student/uupr/vezbanje/5', {}],
    [{ tipId: '5', nivo: '2' }, '/student/uupr/vezbanje/5', { nivo: '2' }],
    [{ tipId: '5', nivo: '9' }, '/student/uupr/vezbanje/5', {}],
    [{ fajlId: '9' }, '/student/uupr/materijal/9', {}],
    [{ fajlId: '9', deo: 'ispiti' }, '/student/uupr/materijal/9', { deo: 'ispiti' }],
    [{ fajlId: '9', deo: 'casovi' }, '/student/uupr/materijal/9', {}],
  ])('stara adresa %j -> %s %j', (stara, putanja, upit) => {
    expect(novaAdresa(UUPR, stara)).toEqual({ putanja, upit });
  });

  it('stara adresa predmeta bez šifre ostaje sa brojem', () => {
    expect(novaAdresa(BEZ, { deo: 'ispiti' })).toEqual({ putanja: '/student/7/ispiti', upit: {} });
  });
});
