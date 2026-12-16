import { describe, expect, it, vi } from 'vitest';

import {
  AKTIVNOST_MS, aktivnaSekunda, NOVA_POSETA_MS, noviIdPosete, novaPoseta, PRAGOVI_POSMATRACA, prekidTikova, PREKID_TIKOVA_MS,
  SLAJD_VIDJEN_MS, slajdNaEkranu, slajdVidjen,
} from './pracenje-posete.pravila';

const SADA = Date.UTC(2026, 11, 10, 10, 0, 0);
const S = 1_000;

describe('aktivnaSekunda (spec podataka o učenju 4.2: vidljivo i znak u poslednjih 120 s)', () => {
  it('granica je 120 000 ms', () => {
    expect(AKTIVNOST_MS).toBe(120_000);
  });

  it('vidljivo i znak pre 119 s: aktivna', () => {
    expect(aktivnaSekunda({ vidljivo: true, poslednjiZnakMs: SADA - 119 * S }, SADA)).toBe(true);
  });

  it('vidljivo i znak pre tačno 120 s: još aktivna', () => {
    expect(aktivnaSekunda({ vidljivo: true, poslednjiZnakMs: SADA - 120 * S }, SADA)).toBe(true);
  });

  it('vidljivo i znak pre 121 s: nije aktivna (tab ostavljen otvoren)', () => {
    expect(aktivnaSekunda({ vidljivo: true, poslednjiZnakMs: SADA - 121 * S }, SADA)).toBe(false);
  });

  it('skriveno: nije aktivna ni sa svežim znakom', () => {
    expect(aktivnaSekunda({ vidljivo: false, poslednjiZnakMs: SADA }, SADA)).toBe(false);
  });

  it('HTML materijal: neprekidan fokus u okviru nije znak (znak je samo ulazak fokusa, kao svaki drugi poslednjiZnakMs)', () => {
    // @ts-expect-error fokusUOkviru više nije ulaz: spec 4.2 broji trenutak ulaska fokusa, ne trajanje
    expect(aktivnaSekunda({ vidljivo: true, poslednjiZnakMs: SADA - 10 * 60 * S, fokusUOkviru: true }, SADA)).toBe(false);
  });

  it('telefon zaključan preko noći: nijedna sekunda noći nije aktivna', () => {
    const zakljucan = SADA - 9 * 3600 * S;
    for (let t = zakljucan; t <= SADA; t += 3600 * S) {
      expect(aktivnaSekunda({ vidljivo: false, poslednjiZnakMs: zakljucan }, t)).toBe(false);
    }
  });
});

describe('novaPoseta (skriveno duže od 30 min)', () => {
  it('granica je 1 800 000 ms', () => {
    expect(NOVA_POSETA_MS).toBe(1_800_000);
  });

  it('nije skrivena: ista poseta', () => {
    expect(novaPoseta(null, SADA)).toBe(false);
  });

  it('skriveno tačno 30 min: ista poseta', () => {
    expect(novaPoseta(SADA - 30 * 60 * S, SADA)).toBe(false);
  });

  it('skriveno 30 min + 1 ms: nova poseta', () => {
    expect(novaPoseta(SADA - 30 * 60 * S - 1, SADA)).toBe(true);
  });

  it('telefon zaključan preko noći: ujutru nova poseta', () => {
    expect(novaPoseta(SADA - 9 * 3600 * S, SADA)).toBe(true);
  });
});

describe('slajdVidjen (bar 2 s neprekidno)', () => {
  it('granica je 2 000 ms', () => {
    expect(SLAJD_VIDJEN_MS).toBe(2_000);
  });

  it('nije na ekranu: nije viđen', () => {
    expect(slajdVidjen(null, SADA)).toBe(false);
  });

  it('1 999 ms: nije viđen', () => {
    expect(slajdVidjen(SADA - 1_999, SADA)).toBe(false);
  });

  it('2 000 ms: viđen', () => {
    expect(slajdVidjen(SADA - 2_000, SADA)).toBe(true);
  });
});

describe('prekidTikova (sistem je spavao bez visibilitychange)', () => {
  it('granica je 30 s', () => {
    expect(PREKID_TIKOVA_MS).toBe(30_000);
  });

  it('redovan tik (1 s) i tik zakasneo 30 s: nije prekid', () => {
    expect(prekidTikova(SADA - S, SADA)).toBe(false);
    expect(prekidTikova(SADA - 30 * S, SADA)).toBe(false);
  });

  it('30 s + 1 ms bez tika: prekid', () => {
    expect(prekidTikova(SADA - 30 * S - 1, SADA)).toBe(true);
  });

  it('laptop zatvoren preko noći: prekid', () => {
    expect(prekidTikova(SADA - 9 * 3600 * S, SADA)).toBe(true);
  });
});

describe('noviIdPosete', () => {
  it('22 znaka [A-Za-z0-9_-], što server prima ([A-Za-z0-9_-]{8,40})', () => {
    for (let i = 0; i < 50; i++) {
      expect(noviIdPosete()).toMatch(/^[A-Za-z0-9_-]{22}$/);
    }
  });

  it('iz crypto.getRandomValues; svaki poziv nov id', () => {
    const spy = vi.spyOn(crypto, 'getRandomValues');
    try {
      const a = noviIdPosete();
      const b = noviIdPosete();
      expect(spy).toHaveBeenCalledTimes(2);
      expect(a).not.toBe(b);
    } finally {
      spy.mockRestore();
    }
  });

  it('svaki bajt daje jedan znak (64 znaka abecede, bez pristrasnosti)', () => {
    const spy = vi.spyOn(crypto, 'getRandomValues').mockImplementation(<T extends ArrayBufferView | null>(niz: T): T => {
      const bajtovi = niz as unknown as Uint8Array;
      bajtovi.forEach((_, i) => { bajtovi[i] = i === 0 ? 0 : i === 1 ? 63 : i === 2 ? 64 : 255; });
      return niz;
    });
    try {
      const id = noviIdPosete();
      expect(id[0]).toBe(id[2]);
      expect(id[1]).toBe(id[3]);
      expect(id[0]).not.toBe(id[1]);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('slajdNaEkranu (bar 50 % slajda ili bar 50 % ekrana)', () => {
  it('pola slajda je na ekranu: da (i kad pokriva malo ekrana)', () => {
    expect(slajdNaEkranu(0.5, 50, 1_000)).toBe(true);
  });

  it('manje od pola slajda i manje od pola ekrana: ne', () => {
    expect(slajdNaEkranu(0.49, 300, 1_000)).toBe(false);
  });

  it('visok slajd: 20 % slajda pokriva 75 % ekrana: da', () => {
    expect(slajdNaEkranu(0.2, 600, 800)).toBe(true);
  });

  it('visok slajd pokriva tačno pola ekrana: da; piksel manje: ne', () => {
    expect(slajdNaEkranu(0.1, 400, 800)).toBe(true);
    expect(slajdNaEkranu(0.1, 399, 800)).toBe(false);
  });

  it('ekran bez visine (0 ili nepoznata): odlučuje samo deo slajda', () => {
    expect(slajdNaEkranu(0.4, 0, 0)).toBe(false);
    expect(slajdNaEkranu(0.5, 0, 0)).toBe(true);
    expect(slajdNaEkranu(0.4, 300, Number.NaN)).toBe(false);
  });
});

describe('PRAGOVI_POSMATRACA', () => {
  it('od 0 do 1 na svakih 1 %, rastući, sa tačno 0,5 (posmatrač javlja i prelaz pokrivenosti ekrana kod visokog slajda)', () => {
    expect(PRAGOVI_POSMATRACA.length).toBe(101);
    expect(PRAGOVI_POSMATRACA[0]).toBe(0);
    expect(PRAGOVI_POSMATRACA.at(-1)).toBe(1);
    expect(PRAGOVI_POSMATRACA).toContain(0.5);
    expect(PRAGOVI_POSMATRACA.every((p, i) => i === 0 || p > PRAGOVI_POSMATRACA[i - 1])).toBe(true);
  });
});
