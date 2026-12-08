import { describe, expect, it } from 'vitest';

import { StudentKonzole } from '../../data-access/online.models';
import { imaSlobodnihMesta, jeUsao, prazanRaspored, usliBezMesta } from './ucionica.model';
import { PracenjeUlazaka } from './ulasci';

const st = (studentId: number, stanje: StudentKonzole['stanje']) => ({ studentId, stanje }) as StudentKonzole;

describe('učionica: samo ušli bez mesta', () => {
  it('ušao je CEKA, RADI ili PREDAO; NIJE_USAO i PONISTEN nisu', () => {
    expect(['CEKA', 'RADI', 'PREDAO'].every(s => jeUsao({ stanje: s as StudentKonzole['stanje'] }))).toBe(true);
    expect(jeUsao({ stanje: 'NIJE_USAO' })).toBe(false);
    expect(jeUsao({ stanje: 'PONISTEN' })).toBe(false);
  });

  it('traka nudi samo ušle bez mesta (redom spiska)', () => {
    const r = { ...prazanRaspored(), mesta: { '1-1': 2 } };
    const studenti = [st(1, 'NIJE_USAO'), st(2, 'RADI'), st(3, 'CEKA'), st(4, 'PREDAO'), st(5, 'PONISTEN')];
    expect(usliBezMesta(studenti, r).map(s => s.studentId)).toEqual([3, 4]);
  });

  it('slobodno mesto: ima ga dok mreža nije puna; mesto studenta kog nema na spisku je slobodno', () => {
    const pun = { ...prazanRaspored(), redovi: 1, kolone: 2, mesta: { '1-1': 1, '1-2': 2 } };
    expect(imaSlobodnihMesta(pun, [st(1, 'RADI'), st(2, 'RADI')])).toBe(false);
    expect(imaSlobodnihMesta(pun, [st(1, 'RADI')])).toBe(true);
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
