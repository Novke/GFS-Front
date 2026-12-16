import { describe, expect, it } from 'vitest';

import { adresaPogotka, racunarTokenIzQr, TEKSTOVI_SKENERA, tokenIzQr, tokenZaRezim } from './skener.pravila';

const BASE = 'https://gfs.trif.rs/';

describe('tokenIzQr', () => {
  it.each([
    ['https://gfs.trif.rs/student/cas/17.AbCdEfGhIjKlMnOpQrStUv', '17.AbCdEfGhIjKlMnOpQrStUv'],
    ['  https://gfs.trif.rs/student/cas/17.abc_-x?utm=1#x  ', '17.abc_-x'],
    ['https://gfs.trif.rs/student/cas/17.a%2Db', '17.a-b'],
  ])('naš QR: %s', (tekst, token) => {
    expect(tokenIzQr(tekst, BASE)).toBe(token);
  });

  it.each([
    'https://gfs.dev.trif.rs/student/cas/17.abc',
    'http://gfs.trif.rs/student/cas/17.abc',
    'https://evil.example/student/cas/17.abc',
    'https://gfs.trif.rs/student/cas',
    'https://gfs.trif.rs/student/cas/',
    'https://gfs.trif.rs/student/cas/17.abc/x',
    'https://gfs.trif.rs/upis/abcdef',
    'https://gfs.trif.rs/uzivo/AB12',
    'https://gfs.trif.rs/student/cas/17.a%2Fb',
    'https://gfs.trif.rs/student/cas/%E0%A4%A',
    'student/cas/17.abc',
    'tekst sa table',
    '',
  ])('nije naš: %s', tekst => {
    expect(tokenIzQr(tekst, BASE)).toBeNull();
  });

  it('poštuje base href', () => {
    expect(tokenIzQr('https://x.rs/gfs/student/cas/5.ab', 'https://x.rs/gfs/')).toBe('5.ab');
    expect(tokenIzQr('https://x.rs/student/cas/5.ab', 'https://x.rs/gfs/')).toBeNull();
  });
});

describe('racunarTokenIzQr (QR prijave računara sa /r)', () => {
  it.each([
    ['https://gfs.trif.rs/student/racunar/RacunarToken0123456789abcdefghij', 'RacunarToken0123456789abcdefghij'],
    ['  https://gfs.trif.rs/student/racunar/ab_-x.y~z?utm=1#x  ', 'ab_-x.y~z'],
    ['https://gfs.trif.rs/student/racunar/a%2Db', 'a-b'],
  ])('QR sa računara: %s', (tekst, token) => {
    expect(racunarTokenIzQr(tekst, BASE)).toBe(token);
  });

  it.each([
    'https://gfs.dev.trif.rs/student/racunar/abc',
    'http://gfs.trif.rs/student/racunar/abc',
    'https://evil.example/student/racunar/abc',
    'https://gfs.trif.rs/student/racunar',
    'https://gfs.trif.rs/student/racunar/',
    'https://gfs.trif.rs/student/racunar/abc/odobri',
    'https://gfs.trif.rs/student/racunarX/abc',
    'https://gfs.trif.rs/r',
    'https://gfs.trif.rs/student/racunar/a%2Fb',
    'https://gfs.trif.rs/student/racunar/a%20b',
    'https://gfs.trif.rs/student/racunar/%E0%A4%A',
    `https://gfs.trif.rs/student/racunar/${'a'.repeat(201)}`,
    'student/racunar/abc',
    '',
  ])('nije QR sa računara: %s', tekst => {
    expect(racunarTokenIzQr(tekst, BASE)).toBeNull();
  });

  it('QR čekiranja nije QR sa računara, i obrnuto', () => {
    expect(racunarTokenIzQr('https://gfs.trif.rs/student/cas/17.abc', BASE)).toBeNull();
    expect(tokenIzQr('https://gfs.trif.rs/student/racunar/abc', BASE)).toBeNull();
    expect(tokenZaRezim('racunar', 'https://gfs.trif.rs/student/cas/17.abc', BASE)).toBeNull();
    expect(tokenZaRezim('cas', 'https://gfs.trif.rs/student/racunar/abc', BASE)).toBeNull();
    expect(tokenZaRezim('racunar', 'https://gfs.trif.rs/student/racunar/abc', BASE)).toBe('abc');
    expect(tokenZaRezim('cas', 'https://gfs.trif.rs/student/cas/17.abc', BASE)).toBe('17.abc');
  });

  it('poštuje base href', () => {
    expect(racunarTokenIzQr('https://x.rs/gfs/student/racunar/ab', 'https://x.rs/gfs/')).toBe('ab');
    expect(racunarTokenIzQr('https://x.rs/student/racunar/ab', 'https://x.rs/gfs/')).toBeNull();
  });
});

describe('adresaPogotka i tekstovi režima', () => {
  it('pogodak vodi na čekiranje ili na odobrenje računara', () => {
    expect(adresaPogotka('cas', '17.abc')).toBe('/student/cas/17.abc');
    expect(adresaPogotka('racunar', 'abc')).toBe('/student/racunar/abc');
  });

  it('tab Čas zadržava stare tekstove; računar ima svoje dugme i poruku', () => {
    expect(TEKSTOVI_SKENERA.cas.dugme).toBe('Skeniraj QR sa table');
    expect(TEKSTOVI_SKENERA.cas.nijeNas).toBe('Ovo nije QR za čekiranje.');
    expect(TEKSTOVI_SKENERA.racunar.dugme).toBe('Skeniraj QR sa računara');
    expect(TEKSTOVI_SKENERA.racunar.nijeNas).toBe('Ovo nije QR sa računara.');
  });
});

/** Stari QR-ovi i ekrani pre adrese `/student` (2026-12): prefiks `nalog/...` prolazi isto, pogodak ide pod `/student`. */
describe('stari prefiks nalog', () => {
  const BASE = 'https://gfs.trif.rs/';

  it('čekiranje i računar sa starim prefiksom', () => {
    expect(tokenIzQr('https://gfs.trif.rs/nalog/cas/17.abc', BASE)).toBe('17.abc');
    expect(racunarTokenIzQr('https://gfs.trif.rs/nalog/racunar/abc', BASE)).toBe('abc');
    expect(tokenZaRezim('cas', 'https://x.rs/gfs/nalog/cas/5.ab', 'https://x.rs/gfs/')).toBe('5.ab');
  });

  it('i dalje samo tačno ta putanja, isti origin', () => {
    expect(tokenIzQr('https://gfs.trif.rs/nalogx/cas/17.abc', BASE)).toBeNull();
    expect(tokenIzQr('https://evil.example/nalog/cas/17.abc', BASE)).toBeNull();
    expect(tokenIzQr('https://gfs.trif.rs/nalog/racunar/abc', BASE)).toBeNull();
    expect(tokenIzQr('https://gfs.trif.rs/studenti/cas/17.abc', BASE)).toBeNull();
  });
});
