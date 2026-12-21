import { velicinaFajla } from '../../../../shared/util/fajlovi';
import { vremeIzIso } from '../testovi-studenta.pravila';
import { FajlPolaganja, OtpremljenFajl, VrstaPredatog, ZalbaStudenta } from './fajl-test.models';

/* Čista pravila testa sa fajlom (spec 7.2 i 7.3). */

export const PORUKA_MENJAO_SE = 'Fajl se menjao tokom slanja. Sačuvaj u Wordu (Ctrl + S) i pokušaj ponovo.';
export const PORUKA_PREKID = 'Slanje je prekinuto i fajl nije primljen. Proveri internet, pa klikni „Pošalji ponovo“.';
export const PORUKA_STARIJI = 'Ovaj fajl je stariji od prethodnog. Da li si sačuvao izmene u Wordu?';
export const PORUKA_ISTI = 'Ovo je isti fajl kao prethodni. Ako si u međuvremenu radio, sačuvaj u Wordu (Ctrl + S) i otpremi ponovo.';
export const PORUKA_PONOVO_PREUZET = 'Ako si već radio u prethodnom fajlu, nastavi u njemu.';
export const PORUKA_KRAJ_BLIZU = 'Sačuvaj i otpremi fajl. Važi poslednji otpremljen.';
export const KRAJ_BLIZU_MS = 5 * 60_000;
/** Slanje bez ijednog znaka života ovoliko dugo je prekid. */
export const SLANJE_ISTICE_MS = 45_000;

export const MIN_ZALBA = 10;
export const MAX_ZALBA = 1000;

/** Razlog zbog kog se fajl ni ne šalje, ili `null`. */
export function greskaIzbora(f: Pick<File, 'name' | 'size'>, vrsta: VrstaPredatog, maxVelicina: number): string | null {
  const ime = f.name.toLowerCase();
  if (vrsta === 'PDF' && !ime.endsWith('.pdf')) return 'Ovo nije PDF. U Wordu izaberi File → Save As → PDF.';
  if (vrsta === 'DOCX') {
    if (ime.startsWith('~$')) return 'Ovo je privremeni Wordov fajl. Izaberi svoj dokument, bez „~$“ na početku imena.';
    if (ime.endsWith('.doc')) return 'Ovo je stari format (.doc). U Wordu izaberi File → Save As → Word Document (.docx).';
    if (!ime.endsWith('.docx')) return 'Izaberi Word dokument (.docx).';
  }
  if (f.size === 0) return 'Fajl je prazan. Sačuvaj ga u Wordu (Ctrl + S) i pokušaj ponovo.';
  if (maxVelicina > 0 && f.size > maxVelicina) return `Fajl je veći od ${velicinaFajla(maxVelicina).replace(',0', '')}.`;
  return null;
}

/** Upozorenje posle otpremanja: fajl stariji od prethodnog ili potpuno isti. Vremena servera su na sekundu, pa tolerancija od 1 s. */
export function upozorenjeStarosti(pre: OtpremljenFajl | null, izmenjen: number, velicina: number): string | null {
  const prethodno = pre?.izmenjenKodStudenta ? new Date(pre.izmenjenKodStudenta).getTime() : NaN;
  if (!pre || Number.isNaN(prethodno)) return null;
  if (izmenjen < prethodno - 1000) return PORUKA_STARIJI;
  return Math.abs(izmenjen - prethodno) <= 1000 && pre.velicina === velicina ? PORUKA_ISTI : null;
}

/**
 * Stanje fajla posle čitanja sa servera: odgovor koji je server sastavio pre upravo primljenog otpremanja ne sme da vrati stariji fajl na
 * ekran.
 */
export function novijiFajl(imamo: FajlPolaganja | null | undefined, stiglo: FajlPolaganja | null | undefined): FajlPolaganja | null {
  if (!stiglo || !imamo) return stiglo ?? null;
  const noviji = (a: OtpremljenFajl | null, b: OtpremljenFajl | null) => (a && (!b || a.otpremljen > b.otpremljen) ? a : b);
  return { ...stiglo, preuzet: stiglo.preuzet ?? imamo.preuzet, docx: noviji(imamo.docx, stiglo.docx), pdf: noviji(imamo.pdf, stiglo.pdf) };
}

export function tekstPredaje(f: Pick<FajlPolaganja, 'docx' | 'pdf' | 'traziPdf'>): string {
  const osnovno = `Predaješ fajl ${f.docx?.naziv ?? ''} (primljen ${vremeIzIso(f.docx?.otpremljen, false)}). Posle predaje nema izmena.`;
  return f.traziPdf && !f.pdf ? `${osnovno} Nisi otpremio PDF.` : osnovno;
}

export function porukaBezVezeFajl(): { naslov: string; tekst: string } {
  return {
    naslov: 'Server ne odgovara.',
    tekst: 'Radi dalje u Wordu i čuvaj sa Ctrl + S. Fajl otpremi kad ova poruka nestane. Ne zatvaraj stranicu. '
      + 'Sat stoji; zastoj servera duži od minuta ti se ne računa u vreme.',
  };
}

/** `21. 12. u 11:02` */
export function danIVreme(iso: string | null): string {
  const m = /^\d{4}-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(iso ?? '');
  return m ? `${Number(m[2])}. ${Number(m[1])}. u ${m[3]}` : '';
}

/** Usvojena žalba: koliko je dodato (`null` kad server ne zna poene pre). */
export function razlikaZalbe(z: Pick<ZalbaStudenta, 'poeniPre' | 'poeniPosle'>): number | null {
  return z.poeniPosle === null ? null : Math.round((z.poeniPosle - (z.poeniPre ?? 0)) * 100) / 100;
}

export function kljucKvacica(testId: number, indeks: string): string {
  return `gfs-test-kvacice-${testId}-${indeks}`;
}

export function obrisiKvacice(testId: number, indeks: string): void {
  try {
    localStorage.removeItem(kljucKvacica(testId, indeks));
  } catch {
    // bez skladišta nema ni kvačica
  }
}

const PREFIKS_NACRTA = 'gfs-test-zalba-';

export function kljucNacrta(testId: number, rb: number): string {
  return `${PREFIKS_NACRTA}${testId}-${rb}`;
}

/** Odjava na računaru u učionici: nacrt žalbe ne ostaje sledećem studentu u istom tabu. */
export function obrisiNacrteZalbi(): void {
  try {
    Object.keys(sessionStorage).filter(k => k.startsWith(PREFIKS_NACRTA)).forEach(k => sessionStorage.removeItem(k));
  } catch {
    // bez skladišta nema ni nacrta
  }
}
