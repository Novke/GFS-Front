import { describe, expect, it } from 'vitest';

import { adresaPogotka, racunarTokenIzQr, TEKSTOVI_SKENERA, tokenIzQr, tokenZaRezim } from './skener.pravila';

const BASE = 'https://gfs.trif.rs/';

describe('tokenIzQr', () => {
  it.each([
    ['https://gfs.trif.rs/nalog/cas/17.AbCdEfGhIjKlMnOpQrStUv', '17.AbCdEfGhIjKlMnOpQrStUv'],
    ['  https://gfs.trif.rs/nalog/cas/17.abc_-x?utm=1#x  ', '17.abc_-x'],
    ['https://gfs.trif.rs/nalog/cas/17.a%2Db', '17.a-b'],
  ])('naš QR: %s', (tekst, token) => {
    expect(tokenIzQr(tekst, BASE)).toBe(token);
  });

  it.each([
    'https://gfs.dev.trif.rs/nalog/cas/17.abc',
    'http://gfs.trif.rs/nalog/cas/17.abc',
    'https://evil.example/nalog/cas/17.abc',
    'https://gfs.trif.rs/nalog/cas',
    'https://gfs.trif.rs/nalog/cas/',
    'https://gfs.trif.rs/nalog/cas/17.abc/x',
    'https://gfs.trif.rs/upis/abcdef',
    'https://gfs.trif.rs/uzivo/AB12',
    'https://gfs.trif.rs/nalog/cas/17.a%2Fb',
    'https://gfs.trif.rs/nalog/cas/%E0%A4%A',
    'nalog/cas/17.abc',
    'tekst sa table',
    '',
  ])('nije naš: %s', tekst => {
    expect(tokenIzQr(tekst, BASE)).toBeNull();
  });

  it('poštuje base href', () => {
    expect(tokenIzQr('https://x.rs/gfs/nalog/cas/5.ab', 'https://x.rs/gfs/')).toBe('5.ab');
    expect(tokenIzQr('https://x.rs/nalog/cas/5.ab', 'https://x.rs/gfs/')).toBeNull();
  });
});

describe('racunarTokenIzQr (QR prijave računara sa /test)', () => {
  it.each([
    ['https://gfs.trif.rs/nalog/racunar/RacunarToken0123456789abcdefghij', 'RacunarToken0123456789abcdefghij'],
    ['  https://gfs.trif.rs/nalog/racunar/ab_-x.y~z?utm=1#x  ', 'ab_-x.y~z'],
    ['https://gfs.trif.rs/nalog/racunar/a%2Db', 'a-b'],
  ])('QR sa računara: %s', (tekst, token) => {
    expect(racunarTokenIzQr(tekst, BASE)).toBe(token);
  });

  it.each([
    'https://gfs.dev.trif.rs/nalog/racunar/abc',
    'http://gfs.trif.rs/nalog/racunar/abc',
    'https://evil.example/nalog/racunar/abc',
    'https://gfs.trif.rs/nalog/racunar',
    'https://gfs.trif.rs/nalog/racunar/',
    'https://gfs.trif.rs/nalog/racunar/abc/odobri',
    'https://gfs.trif.rs/nalog/racunarX/abc',
    'https://gfs.trif.rs/r',
    // adresa strane prijave računara (T21: `/test`, stari alias `/r`) nije QR sa računara
    'https://gfs.trif.rs/test',
    'https://gfs.trif.rs/test?x=1',
    'https://gfs.trif.rs/nalog/racunar/a%2Fb',
    'https://gfs.trif.rs/nalog/racunar/a%20b',
    'https://gfs.trif.rs/nalog/racunar/%E0%A4%A',
    `https://gfs.trif.rs/nalog/racunar/${'a'.repeat(201)}`,
    'nalog/racunar/abc',
    '',
  ])('nije QR sa računara: %s', tekst => {
    expect(racunarTokenIzQr(tekst, BASE)).toBeNull();
  });

  it('QR čekiranja nije QR sa računara, i obrnuto', () => {
    expect(racunarTokenIzQr('https://gfs.trif.rs/nalog/cas/17.abc', BASE)).toBeNull();
    expect(tokenIzQr('https://gfs.trif.rs/nalog/racunar/abc', BASE)).toBeNull();
    expect(tokenZaRezim('racunar', 'https://gfs.trif.rs/nalog/cas/17.abc', BASE)).toBeNull();
    expect(tokenZaRezim('cas', 'https://gfs.trif.rs/nalog/racunar/abc', BASE)).toBeNull();
    expect(tokenZaRezim('racunar', 'https://gfs.trif.rs/nalog/racunar/abc', BASE)).toBe('abc');
    expect(tokenZaRezim('cas', 'https://gfs.trif.rs/nalog/cas/17.abc', BASE)).toBe('17.abc');
  });

  it('poštuje base href', () => {
    expect(racunarTokenIzQr('https://x.rs/gfs/nalog/racunar/ab', 'https://x.rs/gfs/')).toBe('ab');
    expect(racunarTokenIzQr('https://x.rs/nalog/racunar/ab', 'https://x.rs/gfs/')).toBeNull();
  });
});

describe('adresaPogotka i tekstovi režima', () => {
  it('pogodak vodi na čekiranje ili na odobrenje računara', () => {
    expect(adresaPogotka('cas', '17.abc')).toBe('/nalog/cas/17.abc');
    expect(adresaPogotka('racunar', 'abc')).toBe('/nalog/racunar/abc');
  });

  it('tab Čas zadržava stare tekstove; računar ima svoje dugme i poruku', () => {
    expect(TEKSTOVI_SKENERA.cas.dugme).toBe('Skeniraj QR sa table');
    expect(TEKSTOVI_SKENERA.cas.nijeNas).toBe('Ovo nije QR za čekiranje.');
    expect(TEKSTOVI_SKENERA.racunar.dugme).toBe('Skeniraj QR sa računara');
    expect(TEKSTOVI_SKENERA.racunar.nijeNas).toBe('Ovo nije QR sa računara.');
  });
});
