import { hhmm, danIDatum } from '../../../shared/util/termin';
import type {
  IspitDetails, IspitSmena, IspitStudent, IzvorNaSpisku, SacuvajIspitCmd, SpisakIspita, StanjeIspita, StanjeTestaIspita,
} from './ispiti.models';

/** Naziv stanja ispita na spisku i u zaglavlju. */
export const NAZIV_STANJA_ISPITA: Record<StanjeIspita, string> = {
  NACRT: 'nacrt',
  NAJAVLJEN: 'najavljen',
  RASPORED_OBJAVLJEN: 'raspored objavljen',
  TESTOVI_PRIPREMLJENI: 'testovi pripremljeni',
  ODRZAN: 'održan',
  OTKAZAN: 'otkazan',
};

/** Ton čipa stanja (`app-status-chip`): boja nosi stanje kroz okvir. */
export const TON_STANJA_ISPITA: Record<StanjeIspita, 'neutral' | 'info' | 'warn' | 'ok' | 'danger'> = {
  NACRT: 'neutral',
  NAJAVLJEN: 'info',
  RASPORED_OBJAVLJEN: 'info',
  TESTOVI_PRIPREMLJENI: 'ok',
  ODRZAN: 'neutral',
  OTKAZAN: 'danger',
};

export const NAZIV_STANJA_TESTA: Record<StanjeTestaIspita, string> = {
  PRIPREMA: 'u pripremi',
  ULAZ: 'ulaz otvoren',
  U_TOKU: 'u toku',
  ZAVRSEN: 'završen',
};

export const NAZIV_IZVORA: Record<IzvorNaSpisku, string> = {
  SPISAK: 'sa spiska grupe',
  PRIJAVA: 'prijavio se',
  NASTAVNIK: 'dodao nastavnik',
};

export type KarticaIspita = 'podaci' | 'studenti' | 'testovi' | 'dan';

export const KARTICE_ISPITA: readonly { id: KarticaIspita; naziv: string }[] = [
  { id: 'podaci', naziv: 'Podaci' },
  { id: 'studenti', naziv: 'Studenti i smene' },
  { id: 'testovi', naziv: 'Testovi' },
  { id: 'dan', naziv: 'Dan ispita' },
];

/** Kartica iz `?k=`; nepoznata vrednost = podrazumevana po stanju ispita. */
export function karticaIzUpita(k: string | null | undefined, ispit: Pick<IspitDetails, 'stanje' | 'datum'> | null, danas: string): KarticaIspita {
  if (KARTICE_ISPITA.some(x => x.id === k)) return k as KarticaIspita;
  if (!ispit) return 'podaci';
  switch (ispit.stanje) {
    case 'NAJAVLJEN':
    case 'RASPORED_OBJAVLJEN':
      return 'studenti';
    case 'TESTOVI_PRIPREMLJENI':
      return ispit.datum === danas ? 'dan' : 'testovi';
    default:
      return 'podaci';
  }
}

/** `ponedeljak 22. 12.` ili „Datum uskoro”. */
export function opisDatuma(datum: string | null): string {
  return datum ? danIDatum(datum) : 'Datum uskoro';
}

/** `Smena 1 · 10:10` (+ ` · učionica 12` kad smena ima svoje mesto). */
export function opisSmene(s: Pick<IspitSmena, 'rb' | 'pocetak' | 'mesto'>): string {
  const mesto = s.mesto?.trim() ? ` · ${s.mesto.trim()}` : '';
  return `Smena ${s.rb} · ${hhmm(s.pocetak)}${mesto}`;
}

/** Studenti po smeni (ključ id smene, `null` = bez smene), po prezimenu i imenu. */
export function studentiPoSmeni(spisak: Pick<SpisakIspita, 'studenti'>): Map<number | null, IspitStudent[]> {
  const mapa = new Map<number | null, IspitStudent[]>();
  const redom = [...spisak.studenti].sort((a, b) =>
    a.prezime.localeCompare(b.prezime, 'sr') || a.ime.localeCompare(b.ime, 'sr') || a.studentId - b.studentId);
  for (const s of redom) mapa.set(s.smenaId, [...(mapa.get(s.smenaId) ?? []), s]);
  return mapa;
}

/** Broj studenata po testu ispita (koliko ih polaže svaki test). */
export function brojPoTestu(spisak: Pick<SpisakIspita, 'studenti'>): Map<number, number> {
  const m = new Map<number, number>();
  for (const s of spisak.studenti) for (const t of s.testIds) m.set(t, (m.get(t) ?? 0) + 1);
  return m;
}

/** Rasporediti se može dok raspored nije objavljen i postoji bar jedna smena i jedan student. */
export function mozeRasporediti(spisak: Pick<SpisakIspita, 'rasporedObjavljen' | 'studenti' | 'smene'>): boolean {
  return !spisak.rasporedObjavljen && spisak.smene.length > 0 && spisak.studenti.length > 0;
}

/** Zašto se raspored još ne objavljuje (isto kao server), ili `null`. */
export function razlogBezObjave(ispit: Pick<IspitDetails, 'datum' | 'najavljen' | 'otkazan'>, spisak: Pick<SpisakIspita, 'studenti'>): string | null {
  if (ispit.otkazan) return 'Ispit je otkazan.';
  if (!ispit.najavljen) return 'Prvo najavi ispit.';
  if (!ispit.datum) return 'Ispit nema datum.';
  const bez = spisak.studenti.filter(s => s.smenaId === null).length;
  if (bez > 0) return `${bez} ${bez === 1 ? 'student nema' : 'studenata nema'} smenu.`;
  if (spisak.studenti.length === 0) return 'Spisak je prazan.';
  return null;
}

/** Poruka posle obaveštavanja: `Mejl je poslat: 23.` / `... Nije poslato: 2, javi im drugim putem.` / `Mejl nije slat.` */
export function porukaObavestavanja(r: { obavesteno: number | null; neposlato: number | null }, poslato: boolean): { tekst: string; greska: boolean } {
  if (!poslato || r.obavesteno === null) return { tekst: 'Mejl studentima nije slat; zvono i telefon jesu.', greska: false };
  const neposlato = r.neposlato ?? 0;
  if (neposlato > 0) {
    return { tekst: `Mejl je poslat: ${r.obavesteno}. Nije poslato: ${neposlato}; javi im drugim putem.`, greska: true };
  }
  return { tekst: `Mejl je poslat: ${r.obavesteno}.`, greska: false };
}

/** Vrednosti forme (tekst, `HH:mm`, `yyyy-MM-dd`), bez `Date` objekata; `null` za prazno. */
export interface VrednostiIspita {
  predmetId: number | null;
  grupaId: number | null;
  naziv: string;
  datum: string;
  mesto: string;
  napomena: string;
  prijava: boolean;
  rokDatum: string;
  rokVreme: string;
  testovi: { id: number | null; tipTestaId: number | null; sablonId: number | null; trajanjeMin: number | null }[];
  smene: { id: number | null; pocetak: string; kapacitet: number | null; mesto: string }[];
}

const prazno = (v: string) => (v.trim() ? v.trim() : null);

/** Forma -> zahtev (`SacuvajIspitCmd`); forma je proverila obavezna polja. */
export function cmdIspita(v: VrednostiIspita): SacuvajIspitCmd {
  return {
    predmetId: v.predmetId ?? 0,
    grupaId: v.grupaId ?? 0,
    naziv: v.naziv.trim(),
    datum: prazno(v.datum),
    mesto: prazno(v.mesto),
    napomena: prazno(v.napomena),
    prijava: v.prijava,
    rokPrijave: v.prijava && v.rokDatum ? `${v.rokDatum}T${v.rokVreme || '23:59'}` : null,
    testovi: v.testovi.map(t => ({ id: t.id, tipTestaId: t.tipTestaId ?? 0, sablonId: t.sablonId, trajanjeMin: t.trajanjeMin })),
    smene: v.smene.map(s => ({ id: s.id, pocetak: s.pocetak, kapacitet: s.kapacitet, mesto: prazno(s.mesto) })),
  };
}

/** Sačuvan ispit -> vrednosti forme. */
export function vrednostiIzIspita(d: IspitDetails): VrednostiIspita {
  const rok = d.rokPrijave ?? '';
  return {
    predmetId: d.predmet.id,
    grupaId: d.grupa.id,
    naziv: d.naziv,
    datum: d.datum ?? '',
    mesto: d.mesto ?? '',
    napomena: d.napomena ?? '',
    prijava: d.prijava,
    rokDatum: rok.slice(0, 10),
    rokVreme: hhmm(rok.slice(11)),
    testovi: [...d.testovi].sort((a, b) => a.rb - b.rb)
      .map(t => ({ id: t.id, tipTestaId: t.tipTesta.id, sablonId: t.sablon?.id ?? null, trajanjeMin: t.trajanjeMin })),
    smene: [...d.smene].sort((a, b) => a.rb - b.rb)
      .map(s => ({ id: s.id, pocetak: hhmm(s.pocetak), kapacitet: s.kapacitet, mesto: s.mesto ?? '' })),
  };
}

/** Vremena smena moraju biti različita (isto kao server); vraća prvo ponovljeno vreme ili `null`. */
export function ponovljenoVreme(smene: readonly { pocetak: string }[]): string | null {
  const vidjeno = new Set<string>();
  for (const s of smene) {
    if (!s.pocetak) continue;
    if (vidjeno.has(s.pocetak)) return s.pocetak;
    vidjeno.add(s.pocetak);
  }
  return null;
}

/** Posle prve pripreme testova testovi i smene se ne menjaju (osim kapaciteta i mesta smene). */
export function zakljucanoPosleTestova(d: Pick<IspitDetails, 'napravljeniTestovi'> | null): boolean {
  return (d?.napravljeniTestovi.length ?? 0) > 0;
}

/**
 * Kome server javlja izmenu ispita (isto pravilo kao `IspitService.izmeni`): posle najave promena datuma ili mesta ide svima sa
 * spiska, a posle objave rasporeda promena vremena ili mesta postojeće smene njenim studentima; `null` = nikome.
 */
export function uticajIzmene(i: IspitDetails, cmd: SacuvajIspitCmd): 'SVI' | 'SMENA' | null {
  if (!i.najavljen || i.otkazan) return null;
  if (cmd.datum !== i.datum || cmd.mesto !== i.mesto) return 'SVI';
  if (!i.rasporedObjavljen) return null;
  return cmd.smene.some(s => {
    const stara = i.smene.find(x => x.id === s.id);
    return !!stara && stara.brojStudenata > 0 && (hhmm(stara.pocetak) !== s.pocetak || (stara.mesto ?? null) !== s.mesto);
  }) ? 'SMENA' : null;
}
