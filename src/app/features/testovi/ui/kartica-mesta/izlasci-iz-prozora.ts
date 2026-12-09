import type { DogadjajTesta } from '../../data-access/online.models';

/*
 * Niz izlazaka iz prozora za raširenu karticu (spec 8.5): od događaja primerka (`GET …/primerci/{pid}/detalji`) svih studentovih testova
 * na kartici pravi jedan niz, najnoviji prvi. Čista funkcija bez Angular-a; tekstove reda („napolju 0:42 (sada)”) pravi kartica.
 */

/** Kako se izlazak završio: vratio se, prešao na drugi uređaj, test je završen, kraj nije zabeležen ili je SADA napolju. */
export type KrajIzlaska = 'vratio' | 'drugi-uredjaj' | 'test-zavrsen' | 'nije-zabelezen' | 'sada';

/** Jedan izlazak (jedan `NAPUSTIO`). */
export interface Izlazak {
  /** vreme izlaska (`NAPUSTIO`), epoch ms iz `LocalDateTime` servera čitanog kao lokalno vreme pregledača */
  vremeMs: number;
  testId: number;
  /** puna oznaka testa („Teorija 10:10“) */
  oznaka: string;
  /** `null` kad kraj nije zabeležen */
  trajanjeMs: number | null;
  kraj: KrajIzlaska;
  /** indeks `NAPUSTIO` u nizu servera tog testa (isto vreme: veći indeks je noviji) */
  redosled: number;
}

/** Test na kartici: događaji njegovog primerka (redom servera: po vremenu, pa po id-u) i da li student sada radi i jeste li napolju. */
export interface TestZaIzlaske {
  testId: number;
  oznaka: string;
  dogadjaji: readonly DogadjajTesta[];
  /** primerak je u stanju `RADI` */
  radi: boolean;
  /** iz konzole: student je SADA van tog testa */
  napoljuOdMs: number | null;
}

/** Znaci koji završavaju izlazak; ostali (`PRODUZENJE`, `VRACEN`, `IDENTITET_*`, `RACUNAR_OD_NASTAVNIKA`) ga ne završavaju i ne ulaze u niz. */
const KRAJ_PO_ZNAKU: ReadonlyMap<string, Exclude<KrajIzlaska, 'sada'>> = new Map([
  ['VRATIO', 'vratio'],
  ['USAO', 'drugi-uredjaj'],
  ['PREUZEO', 'drugi-uredjaj'],
  ['PREDAO', 'test-zavrsen'],
  ['ISTEK', 'test-zavrsen'],
  ['PONISTEN', 'test-zavrsen'],
  ['NAPUSTIO', 'nije-zabelezen'],
]);

/** Trajanje u detalju `VRATIO` (ms, ceo nenegativan broj, kako ga šalje student); inače `null`. */
function trajanjeIzDetalja(detalj: string | null): number | null {
  return detalj !== null && /^\d{1,15}$/u.test(detalj) ? Number(detalj) : null;
}

/** Izlasci jednog testa, redom servera. */
function izlasciTesta(t: TestZaIzlaske, sadaMs: number): Izlazak[] {
  const izlasci: Izlazak[] = [];
  const d = t.dogadjaji;
  for (let i = 0; i < d.length; i++) {
    if (d[i].vrsta !== 'NAPUSTIO') continue;
    const vremeMs = Date.parse(d[i].vreme);
    const izlazak = { vremeMs, testId: t.testId, oznaka: t.oznaka, redosled: i };
    let j = i + 1;
    while (j < d.length && !KRAJ_PO_ZNAKU.has(d[j].vrsta)) j++;
    const kraj = j < d.length ? KRAJ_PO_ZNAKU.get(d[j].vrsta) : undefined;
    if (kraj) {
      const razlika = Math.max(0, Date.parse(d[j].vreme) - vremeMs);
      const trajanjeMs = kraj === 'nije-zabelezen' ? null : kraj === 'vratio' ? (trajanjeIzDetalja(d[j].detalj) ?? razlika) : razlika;
      izlasci.push({ ...izlazak, kraj, trajanjeMs });
    } else if (t.radi && t.napoljuOdMs != null) {
      izlasci.push({ ...izlazak, kraj: 'sada', trajanjeMs: Math.max(0, sadaMs - vremeMs) });
    } else {
      izlasci.push({ ...izlazak, kraj: 'nije-zabelezen', trajanjeMs: null });
    }
  }
  return izlasci;
}

/**
 * Svi izlasci iz prozora studentovih testova, najnoviji prvi (spec 8.5). Isto vreme u istom testu: noviji je veći indeks u nizu servera;
 * isto vreme u dva testa: redom testova u ulazu. Trajanje „sada” teče sa `sadaMs` (vreme servera).
 */
export function izlasciIzProzora(testovi: readonly TestZaIzlaske[], sadaMs: number): Izlazak[] {
  const redTesta = new Map(testovi.map((t, i) => [t.testId, i]));
  return testovi
    .flatMap(t => izlasciTesta(t, sadaMs))
    .sort((a, b) =>
      b.vremeMs - a.vremeMs
      || (a.testId === b.testId ? b.redosled - a.redosled : (redTesta.get(a.testId) ?? 0) - (redTesta.get(b.testId) ?? 0)));
}
