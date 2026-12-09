import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { KONTEKST_MERENJA, MeraTeksta } from './mera-teksta';
import { cifreUNule } from './tekstovi-kartice';

/** Lažni canvas: širina = 50 px po znaku (na fontu od 100 px to je 0,5 em), beleži font i tekst svakog merenja. */
function lazniKontekst() {
  const merenja: [string, string][] = [];
  const ctx = {
    font: '',
    measureText(t: string) {
      merenja.push([ctx.font, t]);
      return { width: t.length * 50 } as TextMetrics;
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, merenja };
}

function mera(kontekst: () => CanvasRenderingContext2D | null): MeraTeksta {
  TestBed.configureTestingModule({ providers: [{ provide: KONTEKST_MERENJA, useValue: kontekst }] });
  return TestBed.inject(MeraTeksta);
}

/** Lažni `document.fonts` sa `ready` koji test razrešava sam. */
function lazniFontovi(load?: (font: string, tekst?: string) => Promise<unknown>) {
  let razresi!: () => void;
  const ready = new Promise<void>(r => (razresi = r));
  Object.defineProperty(document, 'fonts', { configurable: true, value: { ready, ...(load ? { load } : {}) } });
  return () => razresi();
}

const makrozadatak = () => new Promise(r => setTimeout(r));

describe('Kartica mesta: merenje teksta', () => {
  afterEach(() => {
    delete (document as unknown as Record<string, unknown>)['fonts'];
  });

  it('meri „IBM Plex Sans“ na 100 px u traženoj težini i vraća širinu u em', () => {
    const { ctx, merenja } = lazniKontekst();
    const m = mera(() => ctx);
    expect(m.mera('abcd', 400)).toBe(2);
    expect(m.mera('ab', 700)).toBe(1);
    expect(merenja).toEqual([['400 100px "IBM Plex Sans"', 'abcd'], ['700 100px "IBM Plex Sans"', 'ab']]);
  });

  it('keš po (tekst, težina): isti par se ne meri ponovo, druga težina se meri', () => {
    const { ctx, merenja } = lazniKontekst();
    const m = mera(() => ctx);
    m.mera('Teorija', 600);
    m.mera('Teorija', 600);
    m.mera('Teorija', 400);
    expect(merenja.map(([f, t]) => `${f}|${t}`)).toEqual(['600 100px "IBM Plex Sans"|Teorija', '400 100px "IBM Plex Sans"|Teorija']);
  });

  it('stanje sa ciframa u nulama: sat koji otkucava pogađa isti unos keša', () => {
    const { ctx, merenja } = lazniKontekst();
    const m = mera(() => ctx);
    const a = m.mera(cifreUNule('7/13 · 23:10'), 400);
    const b = m.mera(cifreUNule('7/13 · 23:09'), 400);
    expect(a).toBe(b);
    expect(merenja.map(([, t]) => t)).toEqual(['0/00 · 00:00']);
  });

  it('bez konteksta (jsdom) širina je 0,6 em po znaku', () => {
    const m = mera(() => null);
    expect(m.mera('abcde', 700)).toBeCloseTo(3);
  });

  it('podrazumevani kontekst u jsdom-u nema canvas, pa važi zamena', () => {
    expect(TestBed.inject(MeraTeksta).mera('ab', 400)).toBeCloseTo(1.2);
  });

  it('kontekst se pravi jednom', () => {
    const { ctx } = lazniKontekst();
    const napravi = vi.fn(() => ctx);
    const m = mera(napravi);
    m.mera('a', 400);
    m.mera('b', 600);
    expect(napravi).toHaveBeenCalledTimes(1);
  });

  it('posle document.fonts.ready keš se prazni, verzija raste i isti tekst se meri ponovo', async () => {
    const razresi = lazniFontovi();
    const { ctx, merenja } = lazniKontekst();
    const m = mera(() => ctx);
    m.mera('Ana', 700);
    m.mera('Ana', 700);
    expect(m.verzija()).toBe(0);
    expect(merenja.length).toBe(1);

    razresi();
    await makrozadatak();
    expect(m.verzija()).toBe(1);
    m.mera('Ana', 700);
    expect(merenja.length).toBe(2);
  });

  it('pre čekanja na ready traži učitavanje sve tri težine fonta', async () => {
    const trazeni: string[] = [];
    const load = vi.fn((f: string) => {
      trazeni.push(f);
      return Promise.resolve([]);
    });
    const razresi = lazniFontovi(load);
    const m = mera(() => null);
    expect(trazeni).toEqual(['400 100px "IBM Plex Sans"', '600 100px "IBM Plex Sans"', '700 100px "IBM Plex Sans"']);
    razresi();
    await makrozadatak();
    expect(m.verzija()).toBe(1);
  });

  it('učitavanje traži i latin i latin-ext podskup (unicode-range): uzorak ima i ASCII slova i č, ć, đ, š, ž', () => {
    // bez drugog argumenta load() uzima " ", pa bi se učitalo samo latin lice, a „nije potvrđen“ bi se merio rezervnim fontom
    const tekstovi: (string | undefined)[] = [];
    lazniFontovi((_f, tekst) => {
      tekstovi.push(tekst);
      return Promise.resolve([]);
    });
    mera(() => null);
    expect(tekstovi.length).toBe(3);
    for (const t of tekstovi) {
      expect(t).toMatch(/[A-Za-z]/);
      for (const z of ['č', 'ć', 'đ', 'š', 'ž']) expect(t).toContain(z);
    }
  });

  it('bez document.fonts verzija ostaje 0', async () => {
    const m = mera(() => null);
    await makrozadatak();
    expect(m.verzija()).toBe(0);
  });
});
