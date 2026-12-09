import type { NacinPredaje } from '../../data-access/online.models';
import { formatPoena, vremeIzIso } from '../../data-access/online.pravila';
import type { RedTesta } from '../ucionica-uzivo/ucionica-uzivo.model';

/*
 * Tekstovi kompaktne kartice mesta (spec 8.4): šta piše u redu testa na svakom nivou širine N0-N3, pun tekst za `title` i čitač
 * ekrana, slova testova („T“, „T1“). Čiste funkcije bez Angular-a; raspored (koji nivo staje) računa `izgledKartice`.
 */

/** Nivo širine: N0 pun tekst, N1 bez popunjenosti i poena, N2 slovo umesto oznake, N3 ikonica umesto stanja. */
export type Nivo = 0 | 1 | 2 | 3;
/** Korak po visini S0-S6 (spec 8.4). */
export type Korak = 0 | 1 | 2 | 3 | 4 | 5 | 6;
/** Ikonice stanja na nivou N3 (sve postoje u `core/layout/icons.ts`). */
export type IkonicaStanja = 'check_circle' | 'timer' | 'stop_circle' | 'pause' | 'remove' | 'cancel';

/** Red testa na jednom nivou: oznaka, znaci (izlasci, prepisivao), stanje ili ikonica. */
export interface TekstReda {
  oznaka: string;
  znaci: string[];
  /** student je SADA van tog testa: znaci su crveni i jaki (i mere se u težini 700) */
  jak: boolean;
  /** `''` kad je umesto stanja ikonica (N3) */
  stanje: string;
  ikonica: IkonicaStanja | null;
}

/** Jedan test na kartici: tekst za svaki nivo i pun tekst za `title` i vizuelno skriven tekst. */
export interface RedKartice {
  testId: number;
  primerakId: number;
  radi: boolean;
  /** N0..N3 */
  nivoi: readonly [TekstReda, TekstReda, TekstReda, TekstReda];
  /** `znaci` je paralelan sa `znaci` svakog nivoa (isti broj, isti redosled) */
  pun: { oznaka: string; znaci: string[]; stanje: string };
}

/** Sve što kartica crta (bez rasporeda); pravi ga model prikaza (`karticaPodaci`). */
export interface KarticaPodaci {
  studentId: number;
  /** „Kiš Ana“ (spisak, kartica) */
  ime: string;
  /** „Ana Kiš“ (rečenice, `aria-label`) */
  imeRecenica: string;
  /** „GD123“ */
  indeks: string;
  /** „grupa A“ | „grupe A/B“ | `''` */
  grupa: string;
  /** „Klupa 2 · 3“ */
  klupa: string;
  /** „2 · 3“ */
  klupaKratko: string;
  /** „+N“ (ostali studenti na istom mestu); 0 = nema */
  jos: number;
  identitet: 'potvrdjen' | 'ceka' | 'nista';
  /** „10:14“, najranija potvrda; samo uz `potvrdjen` */
  potvrdjenU: string | null;
  /** crvena kartica: SADA van bar jednog testa */
  van: boolean;
  /** narandžasta kartica: ukupno van bar `PRAG_IZLASKA_S` */
  dugoNapolju: boolean;
  redovi: RedKartice[];
}

/** Stanje se meri sa ciframa u nulama: tabularne cifre su iste širine, pa sat koji otkucava ne menja raspored i pogađa keš mere. */
export function cifreUNule(t: string): string {
  return t.replace(/[0-9]/gu, '0');
}

/**
 * Slovo testa za uske kartice: prvo slovo kratkog naziva, veliko (Teorija „T“, Zadaci „Z“, Word „W“, Excel „E“). Više testova sa istim
 * slovom dobija broj po početku smene (`pocetak`, ISO; isto vreme: manji id testa; test bez početka je poslednji): „T1“, „T2“.
 */
export function slovaTestova(testovi: readonly { testId: number; kratak: string; pocetak: string | null }[]): Map<number, string> {
  const poSlovu = new Map<string, { testId: number; pocetak: string | null }[]>();
  for (const t of testovi) {
    const s = prvoSlovo(t.kratak);
    const lista = poSlovu.get(s) ?? [];
    lista.push(t);
    poSlovu.set(s, lista);
  }
  const ishod = new Map<number, string>();
  for (const t of testovi) {
    const s = prvoSlovo(t.kratak);
    const lista = poSlovu.get(s) ?? [];
    if (lista.length === 1) {
      ishod.set(t.testId, s);
      continue;
    }
    const redom = [...lista].sort(poPocetku);
    ishod.set(t.testId, `${s}${redom.findIndex(x => x.testId === t.testId) + 1}`);
  }
  return ishod;
}

function prvoSlovo(kratak: string): string {
  const m = /\p{L}/u.exec(kratak) ?? /\S/u.exec(kratak);
  return m ? m[0].toLocaleUpperCase('sr') : '?';
}

function poPocetku(a: { testId: number; pocetak: string | null }, b: { testId: number; pocetak: string | null }): number {
  if (a.pocetak !== b.pocetak) {
    if (a.pocetak === null) return 1;
    if (b.pocetak === null) return -1;
    return a.pocetak < b.pocetak ? -1 : 1;
  }
  return a.testId - b.testId;
}

/** „1 put“, „12 puta“, „21 put“, „11 puta“. */
function puta(n: number): string {
  return n % 10 === 1 && n % 100 !== 11 ? `${n} put` : `${n} puta`;
}

const PREDAJA: Record<NacinPredaje, { glagol: string; ikonica: IkonicaStanja }> = {
  STUDENT: { glagol: 'predao', ikonica: 'check_circle' },
  ISTEK: { glagol: 'isteklo', ikonica: 'timer' },
  NASTAVNIK: { glagol: 'zatvoren', ikonica: 'stop_circle' },
};

/** Stanje reda: pun tekst (N0), kratko (N1, N2, i N3 kad nema ikonice), ikonica N3 i pun tekst za čitač. */
function stanjeReda(r: RedTesta, vreme: string): { n0: string; kratko: string; ikonica: IkonicaStanja | null; zaCitac: string } {
  const s = r.s;
  const popunjeno = `${s.popunjeno}/${s.ukupnoPolja}`;
  switch (s.stanje) {
    case 'NIJE_USAO': return { n0: 'nije ušao', kratko: 'nije ušao', ikonica: 'remove', zaCitac: 'nije ušao' };
    case 'CEKA': return { n0: 'čeka početak', kratko: 'čeka', ikonica: 'pause', zaCitac: 'čeka početak' };
    case 'PONISTEN': return { n0: 'poništen', kratko: 'poništen', ikonica: 'cancel', zaCitac: 'poništen' };
    case 'RADI': {
      const n0 = vreme ? `${popunjeno} · ${vreme}` : popunjeno;
      return { n0, kratko: vreme || popunjeno, ikonica: null, zaCitac: n0 };
    }
    case 'PREDAO': {
      // bez `nacinPredaje` (starija konzola) ne zna se kako je predat, pa piše „predao“
      const { glagol, ikonica } = PREDAJA[s.nacinPredaje ?? 'STUDENT'];
      const kada = vremeIzIso(s.predato);
      const rezultat = s.poeni != null ? `${formatPoena(s.poeni)}/${formatPoena(r.maxPoena)}` : popunjeno;
      const kratko = kada ? `${glagol} ${kada}` : glagol;
      return { n0: `${kratko} · ${rezultat}`, kratko, ikonica, zaCitac: `${kada ? `${glagol} u ${kada}` : glagol} · ${rezultat}` };
    }
  }
}

/**
 * Tekstovi jednog reda testa na kartici, za sve nivoe (spec 8.4).
 * - `oznaka`: „Teorija 10:10“ (N0, N1); `slovo`: „T1“ (N2, N3);
 * - `napoljuTekst`: koliko je student SADA van tog testa („0:42“, po satu servera tog testa), `null` dok nije napolju;
 * - `vreme`: preostalo vreme primerka koji radi („23:10“, po satu servera); kod ostalih stanja se ne koristi.
 */
export function redKartice(r: RedTesta, oznaka: string, slovo: string, napoljuTekst: string | null, vreme: string): RedKartice {
  const s = r.s;
  const napolju = napoljuTekst !== null;
  const n = s.napustanja;
  const izlazak = (nivo: Nivo): string | null => {
    if (napolju) return [`● napolju ${napoljuTekst} · ${n}×`, `● ${napoljuTekst} · ${n}×`, `● ${napoljuTekst}`, `${n}×`][nivo];
    if (n > 0) return [`izašao ${n}× (${s.napustanjaSekundi} s)`, `izašao ${n}×`, `${n}×`, `${n}×`][nivo];
    return null;
  };
  const st = stanjeReda(r, vreme);
  const nivo = (i: Nivo): TekstReda => {
    const znaci: string[] = [];
    const z = izlazak(i);
    if (z !== null) znaci.push(z);
    if (s.prepisivao) znaci.push(i === 0 ? 'prepisivao' : 'P');
    const ikonica = i === 3 ? st.ikonica : null;
    return { oznaka: i <= 1 ? oznaka : slovo, znaci, jak: napolju, stanje: i === 0 ? st.n0 : ikonica ? '' : st.kratko, ikonica };
  };

  const punZnaci: string[] = [];
  const izasao = `izašao ${puta(n)}, ${s.napustanjaSekundi} s`;
  if (napolju) punZnaci.push(`napolju ${napoljuTekst}, ${izasao}`);
  else if (n > 0) punZnaci.push(izasao);
  if (s.prepisivao) punZnaci.push('prepisivao');

  return {
    testId: r.testId, primerakId: s.primerakId, radi: s.stanje === 'RADI',
    nivoi: [nivo(0), nivo(1), nivo(2), nivo(3)],
    pun: { oznaka, znaci: punZnaci, stanje: st.zaCitac },
  };
}
