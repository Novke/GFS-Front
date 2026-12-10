import { describe, expect, it } from 'vitest';

import { StudentKonzole } from '../../data-access/online.models';
import { mestoInfo, ucionicaInfo } from '../ucionica-uzivo/ucionica-uzivo.testing';
import { imaSlobodnihMesta, jeUsao, usliBezMesta } from './ucionica.model';
import { PracenjeUlazaka } from './ulasci';

const st = (studentId: number, stanje: StudentKonzole['stanje'], mesto: StudentKonzole['mesto'] = null) =>
  ({ studentId, stanje, mesto }) as StudentKonzole;

describe('učionica: samo ušli bez mesta (mesto sa servera)', () => {
  it('ušao je CEKA, RADI ili PREDAO; NIJE_USAO i PONISTEN nisu', () => {
    expect(['CEKA', 'RADI', 'PREDAO'].every(s => jeUsao({ stanje: s as StudentKonzole['stanje'] }))).toBe(true);
    expect(jeUsao({ stanje: 'NIJE_USAO' })).toBe(false);
    expect(jeUsao({ stanje: 'PONISTEN' })).toBe(false);
  });

  it('„Gde sedi?“ i traka: ušli sa `mesto == null` iz konzole (redom spiska); mesto u drugoj učionici nije „bez mesta“', () => {
    const u = ucionicaInfo(1, 2, 3);
    const studenti = [
      st(1, 'NIJE_USAO'), st(2, 'RADI', mestoInfo(1, 1, 1, '2026-12-09T10:00:00')), st(3, 'CEKA'), st(4, 'PREDAO'), st(5, 'PONISTEN'),
      st(6, 'RADI', mestoInfo(2, 1, 1, '2026-12-09T10:00:00')),
    ];
    expect(usliBezMesta(studenti, u).map(s => s.studentId)).toEqual([3, 4]);
    // pre prvog spiska učionica (`null`) važi samo `mesto == null`
    expect(usliBezMesta(studenti, null).map(s => s.studentId)).toEqual([3, 4]);
  });

  it('mesto van veličine izabrane učionice je „bez mesta“ (drugi uređaj je smanjio učionicu)', () => {
    const studenti = [st(1, 'RADI', mestoInfo(1, 3, 1, '2026-12-09T10:00:00')), st(2, 'RADI', mestoInfo(1, 2, 3, '2026-12-09T10:00:00'))];
    expect(usliBezMesta(studenti, ucionicaInfo(1, 2, 3)).map(s => s.studentId)).toEqual([1]);
  });

  it('student koji dobije mesto (npr. računar ga je smestio) više nije „bez mesta“', () => {
    const pre = [st(1, 'RADI'), st(2, 'RADI')];
    const posle = [st(1, 'RADI', mestoInfo(1, 1, 2, '2026-12-09T10:01:00', { postavio: 'RACUNAR' })), st(2, 'RADI')];
    expect(usliBezMesta(pre, ucionicaInfo(1)).map(s => s.studentId)).toEqual([1, 2]);
    expect(usliBezMesta(posle, ucionicaInfo(1)).map(s => s.studentId)).toEqual([2]);
  });

  it('slobodno mesto: ima ga dok mesta izabrane učionice nisu sva zauzeta (mesta druge učionice i van veličine se ne broje)', () => {
    const u = ucionicaInfo(1, 1, 2);
    const t = '2026-12-09T10:00:00';
    expect(imaSlobodnihMesta(u, [st(1, 'RADI', mestoInfo(1, 1, 1, t)), st(2, 'RADI', mestoInfo(1, 1, 2, t))])).toBe(false);
    expect(imaSlobodnihMesta(u, [st(1, 'RADI', mestoInfo(1, 1, 1, t)), st(2, 'RADI', mestoInfo(2, 1, 2, t))])).toBe(true);
    expect(imaSlobodnihMesta(u, [st(1, 'RADI', mestoInfo(1, 1, 1, t)), st(2, 'RADI', mestoInfo(1, 1, 1, t))])).toBe(true);
    expect(imaSlobodnihMesta(u, [st(1, 'RADI', mestoInfo(1, 1, 1, t)), st(2, 'RADI', mestoInfo(1, 2, 2, t))])).toBe(true);
  });
});

describe('učionica: ponuda „Gde sedi?“ (PracenjeUlazaka)', () => {
  it('prvo osvežavanje je polazno stanje: ko je već ušao ne iskače', () => {
    const p = new PracenjeUlazaka();
    p.azuriraj([1, 2]);
    expect(p.red()).toEqual([]);
  });

  it('novi između dva osvežavanja idu u red, jedan po jedan, redom ulaska', () => {
    const p = new PracenjeUlazaka();
    p.azuriraj([1]);
    p.azuriraj([1, 2, 3]);
    expect(p.red()).toEqual([2, 3]);
    p.azuriraj([1, 2, 3, 4]);
    expect(p.red()).toEqual([2, 3, 4]);
    expect(p.aktivni([1, 2, 3, 4])[0]).toBe(2);
  });

  it('ko dobije mesto izlazi iz reda; prikaz ga skriva odmah, red pri sledećem osvežavanju', () => {
    const p = new PracenjeUlazaka();
    p.azuriraj([]);
    p.azuriraj([5, 6]);
    expect(p.aktivni([6])).toEqual([6]);
    p.azuriraj([6]);
    expect(p.red()).toEqual([6]);
  });

  it('„Kasnije“: izlazi iz reda i ne iskače ponovo, ni posle skidanja sa mesta', () => {
    const p = new PracenjeUlazaka();
    p.azuriraj([]);
    p.azuriraj([7, 8]);
    p.skloni(7);
    expect(p.red()).toEqual([8]);
    p.azuriraj([7, 8]);
    expect(p.red()).toEqual([8]);
    p.azuriraj([8]); // 7 dobio mesto
    p.azuriraj([7, 8]); // pa skinut sa mesta
    expect(p.red()).toEqual([8]);
  });

  it('„upoznaj“ (nov skup testova): ušli se ne nude, red ostaje, kasniji novi se nude', () => {
    const p = new PracenjeUlazaka();
    p.azuriraj([]);
    p.azuriraj([1]);
    p.upoznaj([1, 2, 3]);
    expect(p.red()).toEqual([1]);
    p.azuriraj([1, 2, 3, 4]);
    expect(p.red()).toEqual([1, 4]);
    const q = new PracenjeUlazaka();
    q.upoznaj([5]);
    q.azuriraj([5, 6]);
    expect(q.red()).toEqual([6]);
  });

  it('isti red ne pravi novu vrednost signala (bez suvišnog iscrtavanja)', () => {
    const p = new PracenjeUlazaka();
    p.azuriraj([]);
    p.azuriraj([1]);
    const pre = p.red();
    p.azuriraj([1]);
    expect(p.red()).toBe(pre);
  });
});
