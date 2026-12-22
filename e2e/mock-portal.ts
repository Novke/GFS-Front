import type { OtvorenoZaGrupu, StatistikaTipa } from '../src/app/features/banka/data-access/banka.models';
import type { FajloviPrezentacije, FajlKratko } from '../src/app/shared/util/fajlovi';
import type { StavkaZvona, Zvono } from '../src/app/features/nalog/data-access/obavestenja.models';
import type {
  MojZadatak, OcenaStudenta, PoljeZadatka, PredmetStudenta, PregledPrezentacije, PrezentacijaStudenta, PrisustvoStudenta,
  TemaVezbanja, ZadatakVezbanja,
} from '../src/app/features/nalog/data-access/portal.models';

/*
 * Mok naloga studenta, faze 2 i 3 (`api/public/nalog/{predmeti,prezentacije,vezbanje}*`) i nastavničkih dodataka (panel
 * „Za vežbanje“ u banci, statistika vežbanja). Izmišljeni podaci, isti u svakom testu (nova instanca po testu). Pravila kao
 * na serveru, samo koliko e2e proverava: bez kolačića studenta 401 `Potrebna je prijava.`, tuđ ili nepoznat predmet,
 * prezentacija i pokušaj 404 `Nije pronađeno.`, nivo bez zadataka 409. Tačan odgovor nikad ne ide uz izvučen zadatak, nego tek
 * uz `resenje`. Rute registruje `mock-api.ts`.
 */

interface Odgovor { status?: number; telo?: unknown }
type Get = (sablon: string, h: (z: { telo: unknown; query: URLSearchParams }, p: Record<string, string>) => Odgovor) => void;

const ok = (telo: unknown): Odgovor => ({ telo });
const greska = (status: number, reason: string): Odgovor => ({ status, telo: { reason, time: new Date().toISOString() } });
const NEMA = () => greska(404, 'Nije pronađeno.');

/** Fajlovi uz prezentaciju {@link PREZENTACIJA} (fajlovi uz prezentaciju, spec 2026-11-20): izmišljeni nazivi. */
export const FAJL_WORD = 41;
export const FAJL_EXCEL = 42;
/** HTML materijal (spec HTML materijala 2026-12-05): otvara se u nalogu („Otvori”), telo je {@link HTML_MATERIJAL}. */
export const FAJL_HTML = 43;
const FAJLOVI_PREZENTACIJE: FajlKratko[] = [
  { id: FAJL_WORD, naziv: 'Zadaci za vežbu.docx', vrsta: 'DOCX', velicina: 20_480 },
  { id: FAJL_EXCEL, naziv: 'Podaci.xlsx', vrsta: 'XLSX', velicina: 1_468_006 },
  { id: FAJL_HTML, naziv: 'Kako se radi – konverzije.html', vrsta: 'HTML', velicina: 1_536 },
];

/**
 * Priprema za ispit (spec materijala 2026-12-07): {@link PRIPREMA} još nije puštena grupi (fajlovi da, pregleda nema), ispit je
 * za dva dana (datum se računa od današnjeg, da test ne zastari); {@link PROSLI_ISPIT} je održana priprema za ispit koji je
 * prošao. Izmišljeni nazivi.
 */
export const PRIPREMA = 8;
export const PROSLI_ISPIT = 9;
export const FAJL_SKRIPTA = 44;
export const FAJL_ROKOVI = 45;
export const FAJL_STARI_ROK = 46;
const FAJLOVI_PRIPREME: FajlKratko[] = [
  { id: FAJL_SKRIPTA, naziv: 'Skripta.html', vrsta: 'HTML', velicina: 40_960 },
  { id: FAJL_ROKOVI, naziv: 'Stari rokovi.pdf', vrsta: 'PDF', velicina: 204_800 },
];
const FAJLOVI_PROSLOG: FajlKratko[] = [{ id: FAJL_STARI_ROK, naziv: 'Rešenja roka.pdf', vrsta: 'PDF', velicina: 102_400 }];
const SVI_FAJLOVI = [...FAJLOVI_PREZENTACIJE, ...FAJLOVI_PRIPREME, ...FAJLOVI_PROSLOG];

/** Lokalni dan za `dana` od danas (`2026-12-09`), kao `isoDatum` u aplikaciji. */
export function danOdDanas(dana: number): string {
  const d = new Date();
  d.setDate(d.getDate() + dana);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Izmišljen HTML materijal: korak na klik i provera peskovnika. Skripta upiše u `#provera` šta vidi iz neprozirnog porekla
 * (poreklo, kolačići, `localStorage`, stranica oko sebe), a u `data-fetch` da li je `fetch` ka API-ju prošao (CSP ga mora
 * zaustaviti pre mreže).
 */
export const HTML_MATERIJAL = `<!doctype html>
<html lang="sr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kako se radi – konverzije</title>
<style>body{margin:16px;font-family:sans-serif;color:#111;background:#fff}.korak{display:none}.korak.vidljiv{display:block}button{min-height:44px}</style>
</head>
<body>
<h1>Binarni u dekadni</h1>
<button type="button" id="dalje">Sledeći korak</button>
<p class="korak" id="k1">Korak 1: 1101 = 1·8 + 1·4 + 0·2 + 1·1 = 13</p>
<p id="provera">skripta nije radila</p>
<script>
document.getElementById('dalje').addEventListener('click', function () { document.getElementById('k1').classList.add('vidljiv'); });
var r = ['poreklo=' + self.origin];
try { r.push('kolacici=' + document.cookie); } catch (e) { r.push('kolacici=blokirani'); }
try { localStorage.setItem('gfs', '1'); r.push('skladiste=radi'); } catch (e) { r.push('skladiste=blokirano'); }
try { r.push('roditelj=' + parent.document.title); } catch (e) { r.push('roditelj=blokiran'); }
document.getElementById('provera').textContent = r.join(' ');
fetch('/api/public/nalog/ja').then(
  function () { document.body.setAttribute('data-fetch', 'prosao'); },
  function () { document.body.setAttribute('data-fetch', 'blokiran'); });
</script>
</body>
</html>
`;

/** Zaglavlja prikaza kao `Preuzimanje.prikaz` u backendu, plus `X-Frame-Options` koje nginx hosta dodaje na nivou servera. */
export const ZAGLAVLJA_PRIKAZA: Record<string, string> = {
  'Content-Type': 'text/html; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
    + "img-src data:; font-src data:; media-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'private, no-store',
  'X-Frame-Options': 'SAMEORIGIN',
};

/** Predmet sa časovima, otvorenim tipovima i neobjavljenom ocenom; drugi predmet ima objavljenu ocenu. */
export const PREDMET = 1;
/** Šifra predmeta {@link PREDMET} (spec šifre predmeta): adresa `/student/pug`. {@link PREDMET_OCENA} nema šifru (`/student/2`). */
export const SIFRA = 'PUG';
/** Kanonska adresa predmeta {@link PREDMET} na nalogu. */
export const ADRESA_PREDMETA = '/student/pug';
export const PREDMET_OCENA = 2;
export const PREZENTACIJA = 7;
/** Tip sa poljem broja (★ 1, ★★ 2, ★★★ 0); drugi je rad na papiru. */
export const TIP = 2;
export const TIP_PAPIR = 3;
/** Tačan dekadni zapis svakog zadatka tipa {@link TIP} (izmišljeno: "1101 u dekadni"). */
export const TACNO = '13';

const POLJE_BROJA: PoljeZadatka = {
  kljuc: 'a', oznaka: 'Dekadni zapis', tip: 'BROJ', odstupanje: null, odstupanjeTip: null, jedinica: null, zanemariVelicinu: null,
  zanemariRazmake: null, opcije: null,
};

function predmeti(): PredmetStudenta[] {
  return [
    { id: PREDMET, naziv: 'Programiranje u građevinarstvu', prisutan: 2, predavanja: 3, tipovaZaVezbanje: 2, ocenaObjavljena: false, sifra: SIFRA },
    { id: PREDMET_OCENA, naziv: 'Primenjena informatika', prisutan: 1, predavanja: 1, tipovaZaVezbanje: 0, ocenaObjavljena: true },
  ];
}

function prisustvo(predmet: number): PrisustvoStudenta {
  if (predmet === PREDMET_OCENA) {
    return {
      prisutan: 1, ukupno: 1, predavanja: [
        { id: 21, datum: '2026-10-07', redniBroj: 1, tema: 'Tabele', grupa: 'GD-2025', svojaGrupa: true, aktivnost: 'PRISUSTVO', cekiranU: null },
      ],
    };
  }
  return {
    prisutan: 2, ukupno: 3, predavanja: [
      { id: 3, datum: '2026-10-20', redniBroj: 3, tema: 'Razlomljeni brojevi', grupa: 'GD-2025', svojaGrupa: true, aktivnost: 'ZADATAK', cekiranU: '2026-10-20T10:03:00' },
      { id: 2, datum: '2026-10-13', redniBroj: 2, tema: 'Heksadekadni sistem', grupa: 'GD-2025', svojaGrupa: true, aktivnost: null, cekiranU: null },
      { id: 1, datum: '2026-10-06', redniBroj: 1, tema: 'Brojni sistemi', grupa: 'GD-2025', svojaGrupa: true, aktivnost: 'PRISUSTVO', cekiranU: '2026-10-06T10:01:00' },
    ],
  };
}

function vezbanje(predmet: number, ucinak: { provereno: number; tacno: number }): TemaVezbanja[] {
  if (predmet !== PREDMET) {
    return [];
  }
  return [{
    naziv: 'Konverzije brojeva', tipovi: [
      { tipId: TIP, naziv: '2 → 10', putanja: ['Konverzije brojeva'], poNivou: [1, 2, 0], ukupno: 3, papir: false, ...ucinak },
      { tipId: TIP_PAPIR, naziv: '16 → 2', putanja: ['Konverzije brojeva'], poNivou: [0, 1, 0], ukupno: 1, papir: true, provereno: 0, tacno: 0 },
    ],
  }];
}

function mojiZadaci(predmet: number): MojZadatak[] {
  if (predmet !== PREDMET) {
    return [];
  }
  return [{
    rundaId: 31, vreme: '2026-10-20T10:20:00', prezentacijaId: PREZENTACIJA, prezentacija: 'Konverzije – vežbe', slajdId: 73,
    slajd: 'Binarni u dekadni', tip: '2 → 10', svgId: 'portal-svg-cas', resenjeSvgId: 'portal-svg-cas-resenje', polja: [POLJE_BROJA],
    uneto: { a: '11' }, ishod: { a: false }, tacno: false,
    tacneVrednosti: { a: { broj: 13, prihvatljivi: null, tacna: null, tacne: null } }, tipId: TIP, vezbanjeOtvoreno: true,
  }];
}

function prezentacije(predmet: number): PrezentacijaStudenta[] {
  return predmet === PREDMET
    ? [{ id: PREZENTACIJA, naziv: 'Konverzije – vežbe', odrzana: '2026-10-20T10:00:00', slajdova: 3, vezba: 2, ispit: null, ispitDatum: null }]
    : [];
}

function fajloviPredmeta(predmet: number): FajloviPrezentacije[] {
  return predmet === PREDMET
    ? [
      {
        prezentacijaId: PREZENTACIJA, naziv: 'Konverzije – vežbe', odrzana: '2026-10-20T10:00:00', fajlovi: FAJLOVI_PREZENTACIJE,
        vezba: 2, ispit: null, ispitDatum: null,
      },
      {
        prezentacijaId: PROSLI_ISPIT, naziv: 'Priprema za junski rok', odrzana: '2026-06-01T10:00:00', fajlovi: FAJLOVI_PROSLOG,
        vezba: null, ispit: 'Junski rok', ispitDatum: '2026-06-10',
      },
      {
        prezentacijaId: PRIPREMA, naziv: 'Priprema za 1. kolokvijum', odrzana: null, fajlovi: FAJLOVI_PRIPREME,
        vezba: null, ispit: '1. kolokvijum', ispitDatum: danOdDanas(2),
      },
    ]
    : [];
}

function pregled(delimicno = false): PregledPrezentacije {
  return {
    id: PREZENTACIJA, naziv: 'Konverzije – vežbe', tema: 'NACRT', predmetId: PREDMET, fajlovi: FAJLOVI_PREZENTACIJE, slajdovi: [
      {
        id: 71, rb: 1, tip: 'INFO', naslov: 'Pozicioni brojni sistemi', sadrzaj: 'Vrednost cifre zavisi od **mesta**.', slika: null,
        pitanje: null, platno: null, zadatak: null, mojOdgovor: null, tacanPoznat: false,
      },
      {
        id: 72, rb: 2, tip: 'PITANJE', naslov: null, sadrzaj: null, slika: null, platno: null, zadatak: null,
        pitanje: {
          id: 81, tip: 'JEDAN_TACAN', tekst: 'Koja je osnova heksadekadnog sistema?', slika: null, vremeSekunde: 30,
          opcije: [{ id: 1, rb: 1, tekst: '8', tacna: false }, { id: 2, rb: 2, tekst: '16', tacna: true }],
          brojTacno: null, brojOdstupanje: null, odstupanjeTip: null, jedinica: null, tekstPrikaz: null, prihvatljiviOdgovori: null,
          skalaMinOznaka: null, skalaMaxOznaka: null,
        },
        mojOdgovor: delimicno ? { tekst: '8, 16', tacno: false, udeo: 0.5 } : { tekst: '8', tacno: false },
        tacanPoznat: true,
      },
      {
        id: 73, rb: 3, tip: 'ZADATAK', naslov: 'Binarni u dekadni', sadrzaj: null, slika: null, pitanje: null, platno: null,
        zadatak: { naziv: '2 → 10', moji: mojiZadaci(PREDMET), tipovi: [{ tipId: TIP, naziv: '2 → 10' }] }, mojOdgovor: null,
        tacanPoznat: false,
      },
    ],
  };
}

function ocena(predmet: number): OcenaStudenta {
  if (predmet !== PREDMET_OCENA) {
    return { objavljeno: false, objavljenoU: null, ocena: null };
  }
  return {
    objavljeno: true, objavljenoU: '2026-10-28T12:00:00', ocena: {
      predlogOcene: 8, ukupno: 74.5, poeniPredispitne: 34.5, poeniAktivnost: 6, poeniDomaci: 8.5,
      testovi: [{ naziv: 'Kolokvijum 1', poeni: 40 }],
    },
  };
}

/** Javni VAPID ključ (65 bajtova, nekompresovana P-256 tačka, base64url): izmišljen, browser ga ovde ne koristi. */
const JAVNI_KLJUC = 'BB' + 'A'.repeat(85);

/** Stavke zvona, od najnovije: obavezna (otkazan čas) i dve koje student može da isključi. */
const ZVONO: StavkaZvona[] = [
  { id: 3, vrsta: 'OTKAZAN_CAS', naslov: 'Čas je otkazan', tekst: 'Osnove računarstva, pet 30.10. u 10:15.', putanja: 'student',
    kreirano: '2026-10-29T17:05:00' },
  { id: 2, vrsta: 'OCENE', naslov: 'Ocene su objavljene', tekst: 'Osnove računarstva: pogledaj predlog ocene.',
    putanja: `nalog/predmet/${PREDMET}`, kreirano: '2026-10-28T12:00:00' },
  { id: 1, vrsta: 'POSLE_CASA', naslov: 'Posle časa', tekst: 'Prezentacija i tvoji zadaci su u predmetu.',
    putanja: `student/predmet/${PREDMET}`, kreirano: '2026-10-27T13:40:00' },
];

export class MockPortal {
  /** Učinak studenta na tipu {@link TIP} (prva provera svakog izvučenog zadatka). */
  readonly ucinak = { provereno: 1, tacno: 1 };
  /** Izvučeni zadaci u ovom testu (id -> tip); pokušaj van ove mape je tuđ ili nepostojeći (404). */
  readonly pokusaji = new Map<number, { tipId: number; nivo: number | null; provereno: boolean; resenje: boolean; zadatak: ZadatakVezbanja }>();
  /** Podešavanja naloga (tab Ja); PUT ih menja (ceo objekat, kao server). */
  readonly podesavanja: Record<string, boolean> = {
    mejlOtkazanCas: true, pushPodsetnik: true, pushOtkazanCas: true, pushOcene: true, pushPosleCasa: true, zvonoOcene: true,
    zvonoPosleCasa: true, pushIspiti: true,
  };
  /** Zvono studenta (spec „Aplikacija i obaveštenja“ 6.8): stavke od najnovije; `otvoreno` gasi tačku. */
  readonly zvono: Zvono = { novo: true, stavke: ZVONO };
  /** Push na ovom uređaju: server zna pretplatu samo posle `PUT push`. */
  pushPretplacen = false;
  /** Pregled prezentacije: moj odgovor na pitanje je delimično tačan (udeo 0,5, VISE_TACNIH). */
  delimicnoTacno = false;
  /** Fajlovi koje je student tražio mejlom (id-jevi, redom). */
  readonly poslatiFajlovi: number[] = [];
  /** `reason` za 429 na „Pošalji mi na mejl”; `null` = uspeh (202 sa maskom). */
  mejlGreska: string | null = null;
  /** Sažeci merača posete (`POST public/nalog/poseta`, podaci o učenju 4.2), redom; server odgovara 204. */
  readonly posete: unknown[] = [];
  /** Događaji fronta (`POST public/nalog/dogadjaj`, podaci o učenju 4.1: aplikacija, instalacija), redom; server odgovara 204. */
  readonly dogadjaji: unknown[] = [];
  /** Stanje panela „Za vežbanje“ po čvoru banke (nastavnik); bez unosa: podrazumevano za predmet čvora. */
  readonly otvoreno = new Map<number, OtvorenoZaGrupu[]>();
  private sledeci = 500;

  constructor(private readonly studentPrijavljen: () => boolean, private readonly cvorPredavanja: (id: number) => boolean) {}

  /** Zahtevani prikazi HTML materijala (`GET public/nalog/fajlovi/:id/prikaz`, id-jevi redom). */
  readonly prikazi: number[] = [];

  /**
   * Prikaz HTML materijala kao na serveru (`Preuzimanje.prikaz`): bez kolačića studenta 401, fajl van spiska ili koji nije HTML
   * 404 `Nije pronađeno.`, inače {@link HTML_MATERIJAL} sa {@link ZAGLAVLJA_PRIKAZA}. Telo nije JSON, pa ga `mock-api.ts`
   * daje posebnom rutom.
   */
  prikazFajla(id: number): { status: number; headers: Record<string, string>; body: string } {
    this.prikazi.push(id);
    const json = (status: number, reason: string) => ({
      status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason, time: new Date().toISOString() }),
    });
    if (!this.studentPrijavljen()) {
      return json(401, 'Potrebna je prijava.');
    }
    const f = SVI_FAJLOVI.find(x => x.id === id);
    if (!f || f.vrsta !== 'HTML') {
      return json(404, 'Nije pronađeno.');
    }
    return {
      status: 200,
      headers: { ...ZAGLAVLJA_PRIKAZA, 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(f.naziv)}` },
      body: HTML_MATERIJAL,
    };
  }

  /** Studentske rute (`public/nalog/...`). */
  studentskeRute(get: Get, post: Get, put: Get, del: Get): void {
    const student = (h: (z: { telo: unknown; query: URLSearchParams }, p: Record<string, string>) => Odgovor) =>
      (z: { telo: unknown; query: URLSearchParams }, p: Record<string, string>): Odgovor =>
        this.studentPrijavljen() ? h(z, p) : greska(401, 'Potrebna je prijava.');
    const predmet = (p: Record<string, string>) => {
      const id = Number(p['id']);
      return id === PREDMET || id === PREDMET_OCENA ? id : null;
    };
    const zaPredmet = (f: (id: number) => unknown) => student((_z, p) => {
      const id = predmet(p);
      return id === null ? NEMA() : ok(f(id));
    });

    get('public/nalog/predmeti', student(() => ok(predmeti())));
    get('public/nalog/predmeti/:id/prisustvo', zaPredmet(prisustvo));
    get('public/nalog/predmeti/:id/vezbanje', zaPredmet(id => vezbanje(id, this.ucinak)));
    get('public/nalog/predmeti/:id/moji-zadaci', zaPredmet(mojiZadaci));
    get('public/nalog/predmeti/:id/prezentacije', zaPredmet(prezentacije));
    get('public/nalog/predmeti/:id/ocena', zaPredmet(ocena));
    get('public/nalog/predmeti/:id/fajlovi', zaPredmet(id => fajloviPredmeta(id)));
    post('public/nalog/fajlovi/:id/mejl', student((_z, p) => {
      const id = Number(p['id']);
      if (!SVI_FAJLOVI.some(f => f.id === id)) {
        return NEMA();
      }
      if (this.mejlGreska) {
        return greska(429, this.mejlGreska);
      }
      this.poslatiFajlovi.push(id);
      return { status: 202, telo: { poslatoNa: 'n•••@gmail.com' } };
    }));
    get('public/nalog/prezentacije/:id', student((_z, p) => (Number(p['id']) === PREZENTACIJA ? ok(pregled(this.delimicnoTacno)) : NEMA())));

    get('public/nalog/podesavanja', student(() => ok({ ...this.podesavanja })));
    put('public/nalog/podesavanja', student(z => {
      const telo = (z.telo ?? {}) as Record<string, unknown>;
      if (typeof telo['mejlOtkazanCas'] !== 'boolean') {
        return greska(400, 'Izaberi da li želiš mejl.');
      }
      for (const k of Object.keys(this.podesavanja)) {
        if (typeof telo[k] === 'boolean') {
          this.podesavanja[k] = telo[k];
        }
      }
      return ok({ ...this.podesavanja });
    }));

    // zvono i push (spec „Aplikacija i obaveštenja“ 6.5 i 6.8)
    get('public/nalog/obavestenja', student(() => ok({ novo: this.zvono.novo, stavke: this.zvono.stavke })));
    post('public/nalog/obavestenja/otvoreno', student(() => {
      this.zvono.novo = false;
      return { status: 204 };
    }));
    get('public/nalog/push', student(() => ok({ javniKljuc: JAVNI_KLJUC, pretplacen: this.pushPretplacen })));
    put('public/nalog/push', student(() => {
      this.pushPretplacen = true;
      return { status: 204 };
    }));
    del('public/nalog/push', student(() => {
      this.pushPretplacen = false;
      return { status: 204 };
    }));
    post('public/nalog/push/proba', student(() => (this.pushPretplacen ? { status: 204 } : greska(409, 'Push nije uključen na ovom uređaju.'))));

    // podaci o učenju (spec 4.2): merač posete strana naloga; server samo beleži
    post('public/nalog/poseta', student(z => {
      this.posete.push(z.telo);
      return { status: 204 };
    }));
    // podaci o učenju (spec 4.1): aplikacija i dodir na obaveštenje (front javlja samo ove tri vrste); server samo beleži
    post('public/nalog/dogadjaj', student(z => {
      this.dogadjaji.push(z.telo);
      return { status: 204 };
    }));

    post('public/nalog/vezbanje', student(z => {
      const telo = z.telo as { tipId?: unknown; nivo?: unknown; novi?: unknown } | null;
      const tip = vezbanje(PREDMET, this.ucinak)[0].tipovi.find(t => t.tipId === telo?.tipId);
      if (!tip) {
        return NEMA();
      }
      const nivo = typeof telo?.nivo === 'number' ? telo.nivo : null;
      if (nivo !== null && tip.poNivou[nivo - 1] === 0) {
        return greska(409, 'Za ovaj nivo nema zadataka.');
      }
      // kao server: bez "Novi zadatak" vraća poslednji netaknut zadatak istog tipa i nivoa
      const netaknut = telo?.novi === true ? undefined : [...this.pokusaji.values()].reverse()
        .find(x => x.tipId === tip.tipId && x.nivo === nivo && !x.provereno && !x.resenje);
      if (netaknut) {
        return ok(netaknut.zadatak);
      }
      const pokusajId = this.sledeci++;
      const zadatak: ZadatakVezbanja = {
        pokusajId, tipId: tip.tipId, tip: tip.naziv, tema: 'Konverzije brojeva', nivo: nivo ?? 1, svgId: `portal-svg-${pokusajId}`,
        polja: tip.papir ? [] : [POLJE_BROJA],
      };
      this.pokusaji.set(pokusajId, { tipId: tip.tipId, nivo, provereno: false, resenje: false, zadatak });
      return ok(zadatak);
    }));
    post('public/nalog/vezbanje/:id/provera', student((z, p) => {
      const pokusaj = this.pokusaji.get(Number(p['id']));
      if (!pokusaj) {
        return NEMA();
      }
      const uneto = String((z.telo as { polja?: Record<string, unknown> } | null)?.polja?.['a'] ?? '').replace(/\s/g, '');
      const tacno = uneto === TACNO;
      if (!pokusaj.provereno && !pokusaj.resenje) {
        pokusaj.provereno = true;
        this.ucinak.provereno++;
        if (tacno) {
          this.ucinak.tacno++;
        }
      }
      return ok({ tacno, ishod: { a: tacno } });
    }));
    post('public/nalog/vezbanje/:id/resenje', student((_z, p) => {
      const pokusaj = this.pokusaji.get(Number(p['id']));
      if (pokusaj) {
        pokusaj.resenje = true;
      }
      return pokusaj
        ? ok({ resenjeSvgId: `portal-svg-${p['id']}-resenje`, tacneVrednosti: { a: { broj: Number(TACNO), prihvatljivi: null, tacna: null, tacne: null } } })
        : NEMA();
    }));
  }

  /** Nastavničke rute (iza sesije nastavnika; mok ih proverava pre ovih rukovalaca). */
  nastavnickeRute(get: Get, put: Get, del: Get): void {
    const stanje = (id: number): OtvorenoZaGrupu[] => {
      if (!this.otvoreno.has(id)) {
        this.otvoreno.set(id, [
          { grupaId: 1, naziv: 'GD-2025', godinaUpisa: 2025, stanje: 'OTVORENO', izvor: 'CAS', prviPut: '2026-10-20T11:30:00', tema: null, otvorenihListova: 1, listova: 1 },
          { grupaId: 2, naziv: 'AR-2025', godinaUpisa: 2025, stanje: 'ZATVORENO', izvor: null, prviPut: null, tema: null, otvorenihListova: 0, listova: 1 },
        ]);
      }
      return this.otvoreno.get(id)!;
    };
    const cvor = (p: Record<string, string>) => {
      const id = Number(p['id']);
      return this.cvorPredavanja(id) ? id : null;
    };
    const promeni = (otvori: boolean) => (_z: unknown, p: Record<string, string>): Odgovor => {
      const id = cvor(p);
      const red = id === null ? undefined : stanje(id).find(g => g.grupaId === Number(p['g']));
      if (id === null || !red) {
        return greska(404, id === null ? 'Tip nije u banci za predavanja.' : 'Grupa ne postoji.');
      }
      Object.assign(red, otvori
        ? { stanje: 'OTVORENO', izvor: red.izvor ?? 'RUCNO', prviPut: red.prviPut ?? '2026-10-29T09:00:00', otvorenihListova: red.listova }
        : { stanje: 'ZATVORENO', izvor: null, prviPut: null, otvorenihListova: 0 });
      return ok(stanje(id));
    };
    get('banka/grupe/:id/otvoreno', (_z, p) => {
      const id = cvor(p);
      return id === null ? greska(404, 'Tip nije u banci za predavanja.') : ok(stanje(id));
    });
    put('banka/grupe/:id/otvoreno/:g', promeni(true));
    del('banka/grupe/:id/otvoreno/:g', promeni(false));
    get('predmeti/:id/vezbanje/statistika', (_z, p) => {
      const redovi: StatistikaTipa[] = Number(p['id']) === PREDMET
        ? [
          { tipId: TIP, naziv: '2 → 10', putanja: ['Konverzije brojeva'], studenata: 14, pokusaja: 52, provereno: 40, prvaTacno: 29, resenjeBezTacne: 6 },
          { tipId: TIP_PAPIR, naziv: '16 → 2', putanja: ['Konverzije brojeva'], studenata: 3, pokusaja: 4, provereno: 0, prvaTacno: 0, resenjeBezTacne: 2 },
        ]
        : [];
      return ok(redovi);
    });
  }
}
