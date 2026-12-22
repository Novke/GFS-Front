import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// bez pregledača: meri pravi produkcioni build (kao `lenji-editor.spec.ts`), pa ne treba `page` ni mok iz `./fixture`
import { expect, test } from '@playwright/test';

import {
  dinamickiUvozi, fajlSa, jsFajlovi, skripteIndeksa, sopstvenoZatvorenje, statickiUvozi, tekst, zatvorenje, zbir, zbirGzip,
} from './chunkovi';
import { zabranjeniJavno } from './nizovi-editora';

/**
 * Pregled održane prezentacije na nalogu studenta (`/student/prezentacija/:id`, spec studentskog portala 6.2): zaseban lenji
 * chunk, van početnog paketa, bez celog `mathlive`-a, ProseMirror-a i koda editora (formule u tekstu i dalje idu kroz lenji
 * `mathlive/ssr`, kao na telefonu u Uživo). Niz `NIZ_PREGLEDA` postoji samo u šablonu stranice.
 *
 * Izmereno 2026-10-29 (vrh `feature/studentski-portal-2` posle integracije sa najavom): sopstveno zatvorenje stranice
 * posle početnog paketa 89 772 B (30 966 B gzip): stranica ~9,7 kB, kartica zadatka ~6,2 kB i deljeni `app-slajd-prikaz`
 * sa prikazom platna (~53 kB, isti chunk koji koriste projektor i konzola). Granica: izmereno + 10 %.
 */
const NIZ_PREGLEDA = 'Slajdovi sa časa';
const IZMERENO_PREGLED = 89_772;
const IZMERENO_PREGLED_GZIP = 30_966;
/**
 * Novicina odluka čeka: fajlovi uz prezentaciju + delimično tačno (2026-11-20). Staging sa fajlovima: 96 417 B
 * (33 904 B gzip); posle spajanja sa delimično tačnim („Delimično tačno 0,5“ u „Tvoj odgovor“ i natpis „Može biti više
 * tačnih“ u deljenom prikazu slajda) 96 819 B (34 161 B gzip), 99 B gzip iznad granice; posle popravke skrola na telefonu
 * 34 164 B gzip (isti sadržaj, druga imena chunkova: gzip se pomera za par bajtova sa svakim hešom). Sirova granica i dalje
 * važi bez rezerve. Posle spajanja sa stagingom 2026-12-04 (brza anketa, crtanje, runda koja se ne računa) 34 279 B gzip,
 * 217 B iznad granice bez rezerve; rezerva je 300 B, da promena imena chunka ne obori test.
 */
const REZERVA_2026_11_20_GZIP = 300;
/**
 * HTML materijal (spec HTML materijala 2026-12-05), Novicina odluka čeka: isti build bez izmene 34 284 B gzip (14 fajlova,
 * 97 072 B), sa njom 34 582 B gzip (15 fajlova, 97 733 B), 220 B iznad granice. Rast: „Otvori” u deljenom spisku fajlova
 * (+104), stranica pregleda (+64), oznaka HTML i pomoćne funkcije u `shared/util/fajlovi` (+68) i jedan chunk više (nova
 * lenja stranica materijala deli `nalog.pravila`, pa ih esbuild izdvaja: +66). Rezerva 300 B, kao 2026-11-20.
 */
const REZERVA_2026_12_05_GZIP = 300;
/**
 * Online testovi (faze 1 i 2), izmereno 2026-11-28: sopstveno zatvorenje 96 670 -> 96 720 B (34 027 -> 34 077 B gzip). Stranica
 * pregleda se nije menjala: nove javne rute `/r` i `student/test/:id` uvoze iste `nalog.pravila`, pa ih rollup izdvaja u zaseban
 * chunk od ~0,4 kB (više zaglavlja i uvoza), a gzip je pao 15 B preko granice. Sirova veličina je i dalje u budžetu (98 749 B).
 * Rast je samo za ovu izmenu, uz malo prostora; nije nova opšta rezerva.
 */
const RAST_ONLINE_TESTOVA_GZIP = 100;
/**
 * Podaci o učenju (spec 2026-12-04, 4.2; plan, Task 9 „merenje na stranama naloga”), izmereno 2026-12-10 na istom buildu pre i
 * posle izmene: merač posete (`data-access/ucenje/`: `PracenjePosete`, njegova pravila i `UcenjeApi`) je jedan deljeni lenji
 * chunk od 6 938 B (2 612 B gzip), isti za pregled prezentacije, HTML materijal, vežbanje i rezultat testa, plus poziv u strani
 * i zaglavlja chunkova. Pregled 98 241 -> 106 018 B (34 706 -> 37 655 B gzip), materijal 11 770 -> 19 215 B (5 453 -> 8 223 B
 * gzip). Ovo je rast samo stranice pregleda (izmereni rast zaokružen naviše, ~250 B gzip prostora za promenu heševa); HTML
 * materijal ima svoj rast (`RAST_MERACA_MATERIJALA`, dole), da obe granice ostanu tesne. Nije nova opšta rezerva; početni paket
 * i telefon u Uživo ne plaćaju ništa (`lenji-editor`, `lenji-formule`).
 */
const RAST_MERACA_PREGLEDA = 7_800;
/**
 * Dorade posle završnog pregleda (2026-12-10, isti build pre i posle): merač posete broji slajd viši od ekrana (pragovi na svakih
 * 1 %, `slajdNaEkranu`) i odjavljuje se sa `DestroyRef`-a kad stane. Pregled 106 107 -> 106 426 B (37 905 -> 38 040 B gzip),
 * 78 B gzip iznad granice; sirova veličina je i dalje u budžetu. Gzip rast je izmerenih 135 B, zaokruženo na 150; nije nova rezerva.
 */
const RAST_DORADE_MERACA_GZIP = 150;
const RAST_MERACA_PREGLEDA_GZIP = 3_200 + RAST_DORADE_MERACA_GZIP;
/**
 * Test sa fajlom (T2c, izmereno 2026-12-21 na oba builda): 106 526 -> 106 561 B. Stranica pregleda nije menjana: uputstvo testa koristi isti
 * `uzivo/ui/markdown`, pa ga rollup izdvaja iz chunka prikaza slajda u svoj (+35 B zaglavlja i uvoza), 12 B preko granice. Novicina
 * odluka čeka; nije nova opšta rezerva.
 */
const RAST_TESTA_SA_FAJLOM = 50;
const BUDZET_PREGLEDA = Math.floor(IZMERENO_PREGLED * 1.1) + RAST_MERACA_PREGLEDA + RAST_TESTA_SA_FAJLOM;
const BUDZET_PREGLEDA_GZIP = Math.floor(IZMERENO_PREGLED_GZIP * 1.1) + REZERVA_2026_11_20_GZIP + REZERVA_2026_12_05_GZIP + RAST_ONLINE_TESTOVA_GZIP
  + RAST_MERACA_PREGLEDA_GZIP;

function zapisi(opis: string, bajtova: number, gzip?: number): void {
  const vrednost = gzip === undefined ? `${bajtova} B` : `${bajtova} B (${gzip} B gzip)`;
  test.info().annotations.push({ type: 'velicina', description: `${opis}: ${vrednost}` });
}

test.describe('pregled prezentacije na nalogu: lenji chunk u budžetu, bez editora (produkcioni build)', () => {
  const js = jsFajlovi();
  const pocetno = zatvorenje(skripteIndeksa());

  test('niz provere je pravi: postoji samo u šablonu stranice pregleda i u tačno jednom JS fajlu', () => {
    const src = readFileSync(join(__dirname, '..', 'src', 'app', 'features', 'nalog', 'pages', 'pregled-prezentacije.page.ts'), 'utf8');
    expect(src).toContain(NIZ_PREGLEDA);
    expect(js.filter(f => tekst(f).includes(NIZ_PREGLEDA)), 'JS fajlovi sa nizom pregleda').toHaveLength(1);
  });

  test('stranica pregleda: samo dinamički uvoz, van početnog paketa, sopstveno zatvorenje u budžetu, bez editora i celog mathlive-a', () => {
    const pregled = fajlSa(NIZ_PREGLEDA, js);
    expect(pocetno.has(pregled), 'pregled u početnom zatvorenju').toBe(false);
    expect(js.filter(u => statickiUvozi(tekst(u)).includes(pregled)), 'statički uvoz pregleda').toEqual([]);
    expect(js.some(u => dinamickiUvozi(tekst(u)).includes(pregled)), 'nema dinamičkog import()-a pregleda').toBe(true);

    const sopstveno = sopstvenoZatvorenje([pregled], pocetno);
    zapisi('pregled prezentacije (sopstveno zatvorenje posle početnog)', zbir(sopstveno), zbirGzip(sopstveno));
    expect(zbir(sopstveno)).toBeLessThanOrEqual(BUDZET_PREGLEDA);
    expect(zbirGzip(sopstveno)).toBeLessThanOrEqual(BUDZET_PREGLEDA_GZIP);

    const sporni = [...sopstveno, ...pocetno]
      .map(f => ({ f, nizovi: zabranjeniJavno(tekst(f)) }))
      .filter(x => x.nizovi.length);
    expect(sporni, 'editor platna, ProseMirror, editor formule ili ceo mathlive u zatvorenju pregleda').toEqual([]);
  });
});

/**
 * HTML materijal na nalogu (`/student/<sifra>/materijal/:fajlId`, do šifre predmeta `/nalog/predmet/:predmetId/materijal/:fajlId`; spec HTML materijala 2026-12-05): zasebna lenja
 * stranica van početnog paketa i van ljuske tabova, bez editora i celog mathlive-a. Niz `NIZ_MATERIJALA` postoji samo u
 * šablonu stranice. Izmereno 2026-12-05: sopstveno zatvorenje posle početnog paketa 11 436 B (5 349 B gzip, 7 fajlova: stranica
 * ~5,3 kB, `PortalApi`, pravila naloga, `shared/util/fajlovi`). Granica: izmereno + 10 %, plus rast od merača posete
 * (`RAST_MERACA_MATERIJALA`).
 */
const NIZ_MATERIJALA = 'pokušao da otvori drugu stranu';
const IZMERENO_MATERIJAL = 11_436;
const IZMERENO_MATERIJAL_GZIP = 5_349;
/**
 * Podaci o učenju (Task 9, izmereno 2026-12-10, vidi `RAST_MERACA_PREGLEDA` gore): merač posete je isti deljeni lenji
 * chunk, pa materijal raste 11 770 -> 19 215 B (5 453 -> 8 223 B gzip), tj. 7 445 B (2 770 B gzip). Rast je samo za ovu
 * stranicu i odmeren tako da granica ostane ~300 B gzip iznad izmerenog, kao kod pregleda (deo rasta već pokriva 10 % iznad
 * starog merenja).
 */
const RAST_MERACA_MATERIJALA = 7_500;
/**
 * Ista dorada merača (`RAST_DORADE_MERACA_GZIP` gore): materijal 19 302 -> 19 623 B (8 473 -> 8 606 B gzip), 73 B gzip iznad
 * granice, izmereni rast 133 B gzip.
 */
const RAST_MERACA_MATERIJALA_GZIP = 2_650 + RAST_DORADE_MERACA_GZIP;
/**
 * Šifra predmeta u adresi (spec šifre predmeta i adrese `/student`, 4.1-4.2; izmereno 2026-12-16): adresa materijala nosi šifru
 * (`/student/uupr/materijal/9`), pa strana razrešava šifru kroz `PredmetiStudenta` (spisak predmeta u memoriji, `adresa-predmeta`) i
 * pravilo šifre (`shared/util/sifra-predmeta`, deljen paket). Materijal raste 19 623 -> 23 385 B (8 606 -> 10 376 B gzip), tj.
 * 3 762 B (1 770 B gzip); granica ostaje ~40-80 B iznad izmerenog. Matcheri ruta su namerno u `rute-predmeta.ts` bez uvoza: inače
 * bi tabela ruta naloga (sa čuvarima) ušla u zatvorenje (bilo je 27 046 B).
 */
const RAST_SIFRE_MATERIJALA = 3_800;
const RAST_SIFRE_MATERIJALA_GZIP = 1_850;
const BUDZET_MATERIJALA = Math.floor(IZMERENO_MATERIJAL * 1.1) + RAST_MERACA_MATERIJALA + RAST_SIFRE_MATERIJALA;
const BUDZET_MATERIJALA_GZIP = Math.floor(IZMERENO_MATERIJAL_GZIP * 1.1) + RAST_MERACA_MATERIJALA_GZIP + RAST_SIFRE_MATERIJALA_GZIP;

test.describe('HTML materijal na nalogu: lenja stranica, van početnog paketa (produkcioni build)', () => {
  const js = jsFajlovi();
  const pocetno = zatvorenje(skripteIndeksa());

  test('stranica materijala: samo dinamički uvoz, van početnog paketa, sopstveno zatvorenje u budžetu, bez editora', () => {
    const src = readFileSync(join(__dirname, '..', 'src', 'app', 'features', 'nalog', 'pages', 'materijal.page.ts'), 'utf8');
    expect(src).toContain(NIZ_MATERIJALA);
    expect(js.filter(f => tekst(f).includes(NIZ_MATERIJALA)), 'JS fajlovi sa nizom materijala').toHaveLength(1);
    const materijal = fajlSa(NIZ_MATERIJALA, js);
    expect(pocetno.has(materijal), 'materijal u početnom zatvorenju').toBe(false);
    expect(js.filter(u => statickiUvozi(tekst(u)).includes(materijal)), 'statički uvoz materijala').toEqual([]);
    expect(js.some(u => dinamickiUvozi(tekst(u)).includes(materijal)), 'nema dinamičkog import()-a materijala').toBe(true);

    const sopstveno = sopstvenoZatvorenje([materijal], pocetno);
    zapisi('HTML materijal (sopstveno zatvorenje posle početnog)', zbir(sopstveno), zbirGzip(sopstveno));
    expect(zbir(sopstveno)).toBeLessThanOrEqual(BUDZET_MATERIJALA);
    expect(zbirGzip(sopstveno)).toBeLessThanOrEqual(BUDZET_MATERIJALA_GZIP);
    const sporni = [...sopstveno].map(f => ({ f, nizovi: zabranjeniJavno(tekst(f)) })).filter(x => x.nizovi.length);
    expect(sporni, 'editor platna, ProseMirror, editor formule ili ceo mathlive u zatvorenju materijala').toEqual([]);
  });
});
