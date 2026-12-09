import { describe, expect, it } from 'vitest';

import type { StudentKonzole } from '../../data-access/online.models';
import { RedTesta, spojiPoStudentu } from '../ucionica-uzivo/ucionica-uzivo.model';
import { konzolaTesta, stKonzole } from '../ucionica-uzivo/ucionica-uzivo.testing';
import { IzgledKartice, MERA_IKONICE, Mera, izgledKartice, tekstCipaIdentiteta } from './izgled-kartice';
import { MERE_PLEX } from './izgled-kartice.mere.testing';
import { KarticaPodaci, Nivo, RedKartice, redKartice } from './tekstovi-kartice';

/*
 * Raspored kartice mesta (spec 8.4, plan Dodatak B). Dva lažna merila umesto canvas-a: jednostavno (broj znakova × stalna širina)
 * za pravila, i izmerena tabela širina najgore kartice (`MERE_PLEX`) za referentnu tabelu iz spec 8.4.
 */

/** Jednostavno merilo: svaki znak 0,55 em u težini 400, 0,6 em u 600 i 700 (cifra je znak kao svaki drugi, kao „0“). */
const prosta: Mera = (t, tezina) => t.length * (tezina === 400 ? 0.55 : 0.6);

/** Merilo koje beleži svaki traženi par `težina|tekst`. */
function beleziMerenja(osnova: Mera): { mera: Mera; trazeno: string[] } {
  const trazeno: string[] = [];
  return { trazeno, mera: (t, tezina) => (trazeno.push(`${tezina}|${t}`), osnova(t, tezina)) };
}

/** Red testa kakav pravi Učionica uživo (test sa 20 poena, 7 od 13 polja). */
function redTesta(testId: number, o: Partial<StudentKonzole>): RedTesta {
  const k = konzolaTesta(testId, [stKonzole(1, { primerakId: testId * 10, popunjeno: 7, ukupnoPolja: 13, ...o })], { maxPoena: 20 });
  return spojiPoStudentu([{ testId, kratak: 'Teorija' }], new Map([[testId, k]]))[0].redovi[0];
}

const IZLASCI: Partial<StudentKonzole> = { napustanja: 12, napustanjaSekundi: 125, prepisivao: true };

/** Red koji radi: „Teorija 10:10“, „7/13 · 23:10“, „izašao 12× (125 s)“, „prepisivao“; napolju kad je dato vreme. */
function radi(testId = 1, napolju: string | null = null, slovo = 'T1'): RedKartice {
  return redKartice(redTesta(testId, { stanje: 'RADI', ...IZLASCI, napoljuOdMs: napolju ? 1 : null }), 'Teorija 10:10', slovo, napolju, '23:10');
}

/** Predat red: „Teorija 11:40“, „predao 11:42 · 18,5/20“, sa izlascima i „prepisivao“. */
function predao(testId = 2): RedKartice {
  return redKartice(
    redTesta(testId, { stanje: 'PREDAO', nacinPredaje: 'STUDENT', predato: '2026-12-09T11:42:00', poeni: 18.5, ...IZLASCI }),
    'Teorija 11:40', 'T2', null, '',
  );
}

function kartica(redovi: RedKartice[], o: Partial<KarticaPodaci> = {}): KarticaPodaci {
  return {
    studentId: 1, ime: 'Kiš Ana', imeRecenica: 'Ana Kiš', indeks: 'GD123', grupa: 'grupa A', klupa: 'Klupa 2 · 3', klupaKratko: '2 · 3',
    jos: 0, identitet: 'nista', potvrdjenU: null, van: false, dugoNapolju: false, redovi, ...o,
  };
}

/** Običan prikaz (stalne veličine: b 13, primarni 12, sporedni 11, margine 4/8). */
const obican = (V: number, S: number, k: KarticaPodaci, mera: Mera = prosta): IzgledKartice =>
  izgledKartice(V, S, k, k.redovi.length, false, mera);

describe('Kartica mesta: osnova i veličine', () => {
  it('pun ekran: b = clamp(10, min(V / (6,22 + 1,3325·nMax), Š / 14,3), 34)', () => {
    const k = kartica([radi()]);
    expect(izgledKartice(335, 360, k, 1, true, prosta).b).toBeCloseTo(360 / 14.3, 6);
    expect(izgledKartice(191, 622, k, 2, true, prosta).b).toBeCloseTo(191 / (6.22 + 2 * 1.3325), 6);
    expect(izgledKartice(1000, 1000, k, 1, true, prosta).b).toBe(34);
    expect(izgledKartice(40, 60, k, 1, true, prosta).b).toBe(10);
  });

  it('ista osnova za sve kartice mreže: računa se sa nMax, ne sa brojem redova kartice', () => {
    const jedan = izgledKartice(191, 622, kartica([radi()]), 4, true, prosta);
    const cetiri = izgledKartice(191, 622, kartica([radi(1), predao(2), predao(3), predao(4)]), 4, true, prosta);
    expect(jedan.b).toBeCloseTo(191 / (6.22 + 4 * 1.3325), 6);
    expect(cetiri.b).toBe(jedan.b);
  });

  it('veličine iz osnove (b = 20): ime 1,25b, primarni 0,85b, sporedni 0,72b, margine i razmaci', () => {
    const z = izgledKartice(1000, 20 * 14.3, kartica([radi()]), 1, true, prosta);
    expect(z.b).toBeCloseTo(20, 6);
    expect([z.ime, z.prim, z.spor, z.padY, z.padX, z.gG, z.gT, z.gR].map(x => +x.toFixed(6))).toEqual([25, 17, 14.4, 6, 9, 2, 5, 2]);
  });

  it('najmanje veličine (b = 10): ime 12,5, primarni 10, margine 3/8, razmaci 1, 2,5, 1', () => {
    const z = izgledKartice(40, 60, kartica([radi()]), 1, true, prosta);
    expect([z.ime, z.prim, z.spor, z.padY, z.padX, z.gG, z.gT, z.gR].map(x => +x.toFixed(6))).toEqual([12.5, 10, 7.2, 3, 8, 1, 2.5, 1]);
  });

  it('običan prikaz: stalne veličine, ime 15, primarni 12, sporedni 11, margine 4 i 8', () => {
    const z = obican(152, 200, kartica([radi()], { identitet: 'ceka' }));
    expect([z.b, z.ime, z.prim, z.spor, z.padY, z.padX]).toEqual([13, 15, 12, 11, 4, 8]);
    expect([z.gG, z.gT, z.gR].map(x => +x.toFixed(6))).toEqual([1.3, 3.25, 1.3]);
    expect(z.sporedno).toBe(true);
    expect(z.dugme).toBe(false);
  });

  it('položaj dugmeta: margina + 1 px ivice, a kartica van testa + 3 px', () => {
    const z = obican(152, 200, kartica([radi()]));
    expect([z.padYDugme, z.padXDugme]).toEqual([5, 9]);
    const van = obican(152, 200, kartica([radi(1, '0:42')], { van: true }));
    expect([van.padYDugme, van.padXDugme]).toEqual([7, 11]);
  });
});

describe('Kartica mesta: nivo širine N0-N3', () => {
  // Običan prikaz, red koji radi (r = 12): N0 = 32,6 r + 3 = 394,2; N1 = 19,4 r + 3 = 235,8; N2 = N3 = 8,95 r + 3 = 110,4 px.
  // Unutrašnja širina = Š − 2·8 − 2 (ivica 1 px).
  it.each<[number, Nivo]>([[420, 0], [300, 1], [200, 2], [120, 3]])('širina %i → N%i: prvi nivo na kome red staje', (S, nivo) => {
    expect(obican(300, S, kartica([radi()])).nivo).toBe(nivo);
  });

  it('svi redovi moraju da stanu: širi red kartice spušta nivo za celu karticu', () => {
    // predat red na N1: „Teorija 11:40“ + „predao 00:00“ = 23,25 r + 3 = 282 > 272
    expect(obican(300, 290, kartica([radi()])).nivo).toBe(1);
    expect(obican(300, 290, kartica([radi(1), predao(2)])).nivo).toBe(2);
  });

  it('kad ni N3 ne staje, nivo je N3 i stanje se i dalje meri celo (nikad se ne skraćuje)', () => {
    const { mera, trazeno } = beleziMerenja(prosta);
    expect(obican(300, 100, kartica([radi()]), mera).nivo).toBe(3);
    expect(trazeno).toContain('400|00:00');
  });

  it('na N3 se ikonica stanja meri kao „✓ “, nikad kao prazan tekst', () => {
    const { mera, trazeno } = beleziMerenja(prosta);
    expect(obican(300, 60, kartica([predao()]), mera).nivo).toBe(3);
    expect(trazeno).toContain(`400|${MERA_IKONICE}`);
    expect(trazeno).not.toContain('400|');
  });

  it('stanje se meri sa ciframa u nulama; znaci reda napolju u težini 700, ostali u 400', () => {
    const { mera, trazeno } = beleziMerenja(prosta);
    expect(obican(300, 600, kartica([radi(1, '0:42'), predao(2)], { van: true }), mera).nivo).toBe(0);
    expect(trazeno).toEqual(expect.arrayContaining(['600|Teorija 10:10', '400|0/00 · 00:00', '700|● napolju 0:42 · 12×', '700|prepisivao',
      '600|Teorija 11:40', '400|predao 00:00 · 00,0/00', '400|izašao 12× (125 s)', '400|prepisivao']));
    expect(trazeno).not.toContain('400|7/13 · 23:10');
    expect(trazeno).not.toContain('400|predao 11:42 · 18,5/20');
  });
});

describe('Kartica mesta: oblik ugla 1-5', () => {
  // Običan prikaz, „+2“ (14,4 px), sporedni 11 px, razmak 0,4b = 5,2 px. „Klupa 2 · 3“ = 66,55 px, „2 · 3“ = 30,25 px;
  // „nije potvrđen“ = 100,8 px, „!“ = 20,4 px. Oblik 1 i 2: 197,35; 3: 161,05; 4: 80,65; 5: 45,2 px.
  const ceka = kartica([radi()], { jos: 2, identitet: 'ceka' });

  it.each([[220, 1], [200, 3], [150, 4], [80, 5], [50, 5]])('čeka potvrdu, širina %i → oblik %i (prvi koji staje, inače 5)', (S, ugao) => {
    expect(obican(300, S, ceka).ugao).toBe(ugao);
  });

  it('potvrđen: oblik 1 sa vremenom potvrde, oblik 2 bez njega', () => {
    // „✓“ = 6,6 px, „ 00:00“ sporednim = 36,3 px: oblik 1 = 139,45, oblik 2 = 103,15 px
    const potvrdjen = kartica([radi()], { jos: 2, identitet: 'potvrdjen', potvrdjenU: '10:14' });
    expect(obican(300, 170, potvrdjen).ugao).toBe(1);
    expect(obican(300, 140, potvrdjen).ugao).toBe(2);
    const { mera, trazeno } = beleziMerenja(prosta);
    obican(300, 170, potvrdjen, mera);
    expect(trazeno).toContain('400| 00:00');
  });

  it('nijedan test ne traži potvrdu: identitet ne zauzima mesto', () => {
    // „Klupa 2 · 3“ + „+2“ = 96,55 px
    expect(obican(300, 120, kartica([radi()], { jos: 2 })).ugao).toBe(1);
    expect(obican(300, 110, kartica([radi()], { jos: 2 })).ugao).toBe(3);
  });

  it('dugme „Potvrdi indeks“ na oblicima 1-3, „Potvrdi“ na 4 i 5; širina dugmeta iz istog teksta', () => {
    const k = kartica([radi()], { jos: 2, identitet: 'ceka' });
    const sirok = izgledKartice(200, 400, k, 1, true, prosta);
    expect(sirok.dugme).toBe(true);
    expect(sirok.ugao).toBeLessThanOrEqual(3);
    expect(sirok.dugmeW).toBeCloseTo((14 * 0.6 + 1.2) * sirok.prim, 6);
    const uzak = izgledKartice(200, 130, k, 1, true, prosta);
    expect(uzak.ugao).toBeGreaterThanOrEqual(4);
    expect(uzak.dugmeW).toBeCloseTo((7 * 0.6 + 1.2) * uzak.prim, 6);
  });
});

describe('Kartica mesta: korak po visini S0-S6', () => {
  // Običan prikaz, dva reda koja rade, Š = 300 (unutra 282), indeks čeka potvrdu, bez „+N“. Visine sadržaja: S0 104,35; S1 87,85;
  // S2 80,35; S3 64,05; S4 51,25 (čipovi 59,6 + 3 + 59,6 u jednom redu); S5 35,55. Unutrašnja visina = V − 2·4 − 2.
  const dva = kartica([radi(1), radi(2, null, 'T2')], { identitet: 'ceka' });

  it.each([[120, 0], [100, 1], [93, 2], [80, 3], [65, 4], [50, 5], [40, 6]])('visina %i → S%i: prvi korak koji staje, inače S6', (V, korak) => {
    expect(obican(V, 300, dva).korak).toBe(korak);
  });

  it('od S4 redovi su čipovi, pa je nivo N3 bez obzira na širinu', () => {
    expect(obican(80, 300, dva)).toMatchObject({ korak: 3, nivo: 1 });
    expect(obican(65, 300, dva)).toMatchObject({ korak: 4, nivo: 3 });
  });

  it('pre S6 vidljivi su svi testovi', () => {
    expect(obican(50, 300, dva).vidljivih).toBe(2);
  });

  it('S6: „+k“ broji tačno skrivene testove, a čip identiteta ostaje i kad se nijedan test ne vidi', () => {
    // čipovi: identitet „!“ 16,4, test 59,6, „+1“ i „+2“ 23,6 px; jedna linija
    expect(obican(40, 130, dva)).toMatchObject({ korak: 6, vidljivih: 1 });
    expect(obican(40, 100, dva)).toMatchObject({ korak: 6, vidljivih: 0 });
    expect(obican(40, 110, dva)).toMatchObject({ korak: 6, vidljivih: 0 });
  });

  it('S6: kad ni bez testova čip identiteta i „+k“ ne staju u dozvoljene linije, vidljivih je 0, nikad negativno', () => {
    // unutra 60 − 16 − 2 = 42 px; „!“ 16,4 + 3 + „+2“ 23,6 = 43 px su dve linije, a dozvoljena je jedna
    expect(obican(40, 60, dva)).toMatchObject({ korak: 6, vidljivih: 0 });
  });

  it('S6 bez identiteta i bez „+N“: nema čipa identiteta, pa staje jedan test više', () => {
    expect(obican(40, 110, kartica(dva.redovi))).toMatchObject({ korak: 6, vidljivih: 1 });
  });
});

describe('Kartica mesta: tekst čipa identiteta (S5-S6)', () => {
  it.each<[number, KarticaPodaci['identitet'], string | null]>([
    [2, 'ceka', '+2 !'],
    [0, 'ceka', '!'],
    [0, 'potvrdjen', '✓'],
    [2, 'potvrdjen', '+2 ✓'],
    [2, 'nista', '+2'],
    [0, 'nista', null],
  ])('jos %i, identitet %s → %s (identitet „ništa“ ne crta „✓“, spec 8.4)', (jos, identitet, tekst) => {
    expect(tekstCipaIdentiteta({ jos, identitet })).toBe(tekst);
  });
});

describe('Kartica mesta: dugme „Potvrdi indeks“ i sporedni tekst', () => {
  const ceka = kartica([radi()], { identitet: 'ceka' });

  it('samo u punom ekranu, na ćeliji od bar 150 px, kad indeks čeka potvrdu', () => {
    expect(izgledKartice(200, 400, ceka, 1, true, prosta).dugme).toBe(true);
    expect(izgledKartice(150, 400, ceka, 1, true, prosta).dugme).toBe(true);
    expect(izgledKartice(149, 400, ceka, 1, true, prosta).dugme).toBe(false);
    expect(izgledKartice(200, 400, ceka, 1, false, prosta).dugme).toBe(false);
    expect(izgledKartice(200, 400, kartica([radi()], { identitet: 'potvrdjen', potvrdjenU: '10:14' }), 1, true, prosta).dugme).toBe(false);
    expect(izgledKartice(200, 400, kartica([radi()]), 1, true, prosta).dugme).toBe(false);
  });

  it('dugme samo na S0-S2: kartica koja ne staje bez zbijanja nema dugme', () => {
    const cetiri = kartica([radi(1), predao(2), predao(3), predao(4)], { identitet: 'ceka' });
    const z = izgledKartice(150, 400, cetiri, 1, true, prosta);
    expect(z.korak).toBeGreaterThan(2);
    expect(z.dugme).toBe(false);
    expect(izgledKartice(150, 400, kartica([radi()], { identitet: 'ceka' }), 1, true, prosta).korak).toBeLessThanOrEqual(2);
  });

  it('sporedni tekst se ne prikazuje ispod 9 px (b < 12,5) i tada se klupa i vreme potvrde ni ne mere', () => {
    const k = kartica([radi()], { identitet: 'potvrdjen', potvrdjenU: '10:14' });
    const { mera, trazeno } = beleziMerenja(prosta);
    const sitno = izgledKartice(1000, 12.4 * 14.3, k, 1, true, mera);
    expect(sitno.spor).toBeLessThan(9);
    expect(sitno.sporedno).toBe(false);
    expect(trazeno.filter(t => ['400|Klupa 2 · 3', '400|2 · 3', '400| 00:00'].includes(t))).toEqual([]);
    expect(izgledKartice(1000, 12.6 * 14.3, k, 1, true, prosta).sporedno).toBe(true);
  });
});

/*
 * Referentna tabela (spec 8.4): najgora kartica, izmerena jednom u Chromium-u sa „IBM Plex Sans“ (`MERE_PLEX`). Ćelija je
 * „b S N“ (b na jednu decimalu) i „+k“ kad se k testova ne vidi.
 */
describe('Kartica mesta: referentna tabela', () => {
  const NAJGORI: readonly RedKartice[] = [
    radi(1, '0:42', 'T1'),
    predao(2),
    redKartice(redTesta(3, { stanje: 'PREDAO', nacinPredaje: 'ISTEK', predato: '2026-12-09T11:45:00', poeni: 12, ...IZLASCI }),
      'Zadaci 10:10', 'Z1', null, ''),
    redKartice(redTesta(4, { stanje: 'PREDAO', nacinPredaje: 'NASTAVNIK', predato: '2026-12-09T11:50:00', poeni: 12, ...IZLASCI }),
      'Zadaci 11:40', 'Z2', null, ''),
  ];
  const najgora = (n: number): KarticaPodaci => kartica(NAJGORI.slice(0, n), {
    ime: 'Radovanović-Stojković Aleksandra', imeRecenica: 'Aleksandra Radovanović-Stojković', klupa: 'Klupa 10 · 10', klupaKratko: '10 · 10',
    jos: 2, identitet: 'ceka', van: true, dugoNapolju: true,
  });

  /** Merilo iz `MERE_PLEX`; baca kad par nije izmeren (tabela širina se tada meri ponovo, zajedno sa referentnom tabelom). */
  function plex(): { mera: Mera; trazeno: Set<string> } {
    const trazeno = new Set<string>();
    const mera: Mera = (t, tezina) => {
      const kljuc = `${tezina}|${t}`;
      trazeno.add(kljuc);
      const v = MERE_PLEX[kljuc];
      if (v === undefined) throw new Error(`Nema mere za „${kljuc}“ u MERE_PLEX`);
      return v;
    };
    return { mera, trazeno };
  }

  const celija = (z: IzgledKartice, n: number): string =>
    `${z.b.toFixed(1)} S${z.korak} N${z.nivo}${z.vidljivih < n ? ` +${n - z.vidljivih}` : ''}`;

  // [ekran, mreža, tabla, V, Š, n = 1..4]
  const PUN: readonly [string, number, number, readonly [string, string, string, string]][] = [
    ['1920 × 1080, 5 × 3, levo', 335, 360, ['25.2 S0 N2', '25.2 S0 N2', '25.2 S0 N2', '25.2 S0 N2']],
    ['1920 × 1080, 5 × 3, dole', 191, 622, ['25.3 S1 N1', '21.5 S1 N1', '18.7 S1 N0', '16.5 S1 N0']],
    ['1920 × 1080, 8 × 4, levo', 249, 220, ['15.4 S0 N2', '15.4 S0 N2', '15.4 S0 N2', '15.4 S0 N2']],
    ['1920 × 1080, 8 × 4, dole', 116, 463, ['15.4 S0 N0', '13.1 S1 N0', '11.4 S1 N0', '10.0 S1 N0']],
    ['1920 × 1080, 10 × 10, levo', 95, 173, ['12.1 S0 N2', '10.7 S1 N2', '10.0 S2 N2', '10.0 S3 N2']],
    ['1920 × 1080, 10 × 10, dole', 91, 177, ['12.0 S1 N2', '10.2 S1 N2', '10.0 S3 N2', '10.0 S3 N2']],
    ['1280 × 720, 5 × 3, levo', 215, 232, ['16.2 S0 N2', '16.2 S0 N2', '16.2 S0 N2', '16.2 S0 N2']],
    ['1280 × 720, 5 × 3, dole', 119, 409, ['15.8 S0 N1', '13.4 S1 N0', '11.6 S1 N0', '10.3 S1 N0']],
    ['1280 × 720, 8 × 4, levo', 159, 140, ['10.0 S0 N2', '10.0 S0 N3', '10.0 S0 N3', '10.0 S0 N3']],
    ['1280 × 720, 8 × 4, dole', 71, 303, ['10.0 S1 N1', '10.0 S3 N1', '10.0 S4 N3', '10.0 S4 N3']],
    ['1280 × 720, 10 × 10, levo', 59, 109, ['10.0 S3 N3', '10.0 S5 N3', '10.0 S6 N3', '10.0 S6 N3 +2']],
    ['1280 × 720, 10 × 10, dole', 55, 113, ['10.0 S3 N3', '10.0 S6 N3 +2', '10.0 S6 N3 +3', '10.0 S6 N3 +4']],
  ];

  // Običan prikaz (prototip `rez-obican.txt`): Učionica uživo 104 + 30,4·n, Učionica jednog testa 152, najmanja visina 80 + 20·n;
  // uvek S0, b 13. [Š, nivo za n = 1..4]
  const OBICAN_NIVOI: readonly [number, readonly [Nivo, Nivo, Nivo, Nivo]][] = [
    [140, [3, 3, 3, 3]], [160, [2, 3, 3, 3]], [200, [2, 2, 2, 2]], [260, [1, 2, 2, 2]],
  ];
  const OBICAN = OBICAN_NIVOI.flatMap(([S, nivoi]) => [1, 2, 3, 4].flatMap(n => [
    { opis: 'Učionica uživo', V: +(104 + 30.4 * n).toFixed(1), S, n, nivo: nivoi[n - 1] },
    ...(n === 1 ? [{ opis: 'Učionica jednog testa', V: 152, S, n, nivo: nivoi[0] }] : []),
    { opis: 'najmanja visina', V: 80 + 20 * n, S, n, nivo: nivoi[n - 1] },
  ]));

  it('najgora kartica je ona iz spec 8.4', () => {
    expect(NAJGORI.map(r => r.nivoi[0].stanje)).toEqual(['7/13 · 23:10', 'predao 11:42 · 18,5/20', 'isteklo 11:45 · 12/20', 'zatvoren 11:50 · 12/20']);
    expect(NAJGORI.map(r => r.nivoi[3].oznaka)).toEqual(['T1', 'T2', 'Z1', 'Z2']);
    expect(NAJGORI[0].nivoi.map(t => t.znaci)).toEqual([['● napolju 0:42 · 12×', 'prepisivao'], ['● 0:42 · 12×', 'P'], ['● 0:42', 'P'], ['12×', 'P']]);
    expect(NAJGORI[1].nivoi[0].znaci).toEqual(['izašao 12× (125 s)', 'prepisivao']);
  });

  describe.each(PUN)('pun ekran %s (%i × %i)', (_opis, V, S, ocekivano) => {
    it.each([1, 2, 3, 4])('n = %i', n => {
      expect(celija(izgledKartice(V, S, najgora(n), n, true, plex().mera), n)).toBe(ocekivano[n - 1]);
    });
  });

  it.each(OBICAN)('običan prikaz, $opis: $V × $S, n = $n → S0, b 13, N$nivo', ({ V, S, n, nivo }) => {
    const z = izgledKartice(V, S, najgora(n), n, false, plex().mera);
    expect(celija(z, n)).toBe(`13.0 S0 N${nivo}`);
    expect([z.ime, z.prim, z.spor, z.sporedno]).toEqual([15, 12, 11, true]);
  });

  it('MERE_PLEX ima tačno parove koje tabela traži (bez viška)', () => {
    const { mera, trazeno } = plex();
    for (const [, V, S] of PUN) for (const n of [1, 2, 3, 4]) izgledKartice(V, S, najgora(n), n, true, mera);
    for (const { V, S, n } of OBICAN) izgledKartice(V, S, najgora(n), n, false, mera);
    expect(Object.keys(MERE_PLEX).filter(k => !trazeno.has(k))).toEqual([]);
  });
});
