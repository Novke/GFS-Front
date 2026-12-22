import { danIDatum, hhmm } from '../../../../shared/util/termin';
import type { IspitStudenta, UlazIspita } from './ispiti-studenta.models';

/** Koliko često strana testa na računaru pita `ispiti/ulaz` dok student čeka (spec zakazivanja ispita, odeljak 6). */
export const ULAZ_MS = 5_000;

/** `ponedeljak 22. 12.` ili „Datum uskoro”. */
export function datumIspita(datum: string | null): string {
  return datum ? danIDatum(datum) : 'Datum uskoro';
}

/** `Tvoja smena 10:10 · učionica 12`; bez objavljene smene `null`. */
export function tekstSmene(i: Pick<IspitStudenta, 'smena' | 'mesto'>): string | null {
  if (!i.smena) return null;
  return `Tvoja smena ${hhmm(i.smena)}${i.mesto ? ` · ${i.mesto}` : ''}`;
}

/** `Prijava do subota 20. 12. u 20:00`. */
export function tekstRoka(rok: string | null): string | null {
  if (!rok) return null;
  const vreme = hhmm(rok.slice(11, 16));
  return `Prijava do ${danIDatum(rok.slice(0, 10))}${vreme ? ` u ${vreme}` : ''}`;
}

/** Nazivi testova koje student polaže (po redu ispita). */
export function mojiTestovi(i: Pick<IspitStudenta, 'testovi' | 'mojiTestovi'>): string {
  return i.testovi.filter(t => i.mojiTestovi.includes(t.id)).map(t => t.naziv).join(', ');
}

/** Ispit u kalendaru „Naredni časovi”: najavljen, neotkazan, sa datumom. */
export function uKalendaru(i: Pick<IspitStudenta, 'datum' | 'otkazan'>): boolean {
  return !!i.datum && !i.otkazan;
}

/** Red ispita u kalendaru: `1. kolokvijum · 10:10 · učionica 12` / `1. kolokvijum · smena se objavljuje uskoro`. */
export function opisUKalendaru(i: Pick<IspitStudenta, 'naziv' | 'smena' | 'mesto' | 'naSpisku'>): string {
  if (i.smena) return `${i.naziv} · ${hhmm(i.smena)}${i.mesto ? ` · ${i.mesto}` : ''}`;
  return i.naSpisku ? `${i.naziv} · smena se objavljuje uskoro` : `${i.naziv} · prijava je otvorena`;
}

/** Tekst ekrana čekanja na računaru (spec zakazivanja ispita, odeljak 6). */
export function tekstUlaza(u: UlazIspita): { naslov: string; tekst: string } {
  const mesto = u.mesto ? ` (${u.mesto})` : '';
  const sada = hhmm(u.trenutnaSmena);
  switch (u.stanje) {
    case 'NIJE_NA_SPISKU':
      return { naslov: `Nisi na spisku za ${u.naziv}.`, tekst: `Sada je smena ${sada}. Nastavnik je obavešten; sačekaj.` };
    case 'ODBIJEN':
      return {
        naslov: 'Nastavnik te nije pustio u ovu smenu.',
        tekst: u.mojaSmena ? `Dođi u svoju smenu u ${hhmm(u.mojaSmena)}${mesto}.` : 'Javi se nastavniku.',
      };
    default: {
      const moja = u.mojaSmena ? hhmm(u.mojaSmena) : null;
      const prosla = !!moja && moja < sada;
      return {
        naslov: moja ? `Tvoja smena ${prosla ? 'je bila' : 'je'} u ${moja}${mesto}.` : `Nemaš smenu za ${u.naziv}.`,
        tekst: `Sada je smena ${sada}. Nastavnik je obavešten; sačekaj.`,
      };
    }
  }
}
