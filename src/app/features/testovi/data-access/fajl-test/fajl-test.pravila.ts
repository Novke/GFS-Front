import { HttpErrorResponse } from '@angular/common/http';

import { PORUKA_SISTEM, toApiError } from '../../../../core/api/api-error';
import { poeniTekst, vazeciPoeni } from '../../../../shared/ui/fajl-test/fajl-nalaz';
import { sRecju } from '../../../../shared/util/mnozina';
import type { StudentKonzole, StudentKratko } from '../online.models';
import { vremeIzIso } from '../online.pravila';
import type {
  CelijaPregleda, DeoZahteva, FajlOnlineTesta, FajlStudentaKonzole, PregledFajlTesta, PreocenaFajlTesta, StudentPregleda, VezaFajla, ZahtevPrimerka,
  ZahtevZadatka,
} from './fajl-test.models';

/* Čista pravila testa sa fajlom, nastavnik (spec 8). */

export function razlogGreske(e: unknown): string {
  return e instanceof HttpErrorResponse ? toApiError(e).reason : PORUKA_SISTEM;
}

export function imePrezime(s: Pick<StudentKratko, 'ime' | 'prezime'>): string {
  return `${s.prezime} ${s.ime}`;
}

/** „preuzeo 10:03 · otpremio 10:41 (×3)“ */
export function tokFajla(f: Pick<FajlStudentaKonzole, 'preuzet' | 'otpremljeno' | 'brojOtpremanja'>): string {
  const delovi = [
    f.preuzet ? `preuzeo ${vremeIzIso(f.preuzet)}` : null,
    f.otpremljeno ? `otpremio ${vremeIzIso(f.otpremljeno)}${f.brojOtpremanja > 1 ? ` (×${f.brojOtpremanja})` : ''}` : null,
  ].filter(Boolean);
  return delovi.join(' · ') || 'nije preuzeo';
}

export interface OznakaFajla { tekst: string; /** Obaveštenje, ne upozorenje. */ neutralna?: boolean; }

/**
 * Oznake fajla; uredan fajl (`SVOJ`) nema nijednu. Vlasnik fajla koji je otpremio neko drugi dobija neutralnu oznaku: on nije prekršilac.
 * `MESANO` je preciznije od „otpremio tuđ fajl“ (fajl je možda otpremio nastavnik), pa ga zamenjuje. Uz rad studenta (`veze`) stoji i ko je drugi.
 */
export function oznakeFajla(f: Pick<FajlStudentaKonzole, 'pecat' | 'otpremioTudji' | 'njegovFajlKodDrugog'>, veze: readonly VezaFajla[] = []): OznakaFajla[] {
  const sa = (tekst: string, smer: VezaFajla['smer']) => {
    const imena = veze.filter(v => v.smer === smer).map(imePrezime).join(', ');
    return imena ? `${tekst}: ${imena}` : tekst;
  };
  const o: OznakaFajla[] = [];
  if (f.pecat === 'MESANO') o.push({ tekst: sa('tuđi pečat u fajlu', 'OTPREMIO_NJEGOV') });
  else if (f.otpremioTudji) o.push({ tekst: sa('otpremio tuđ fajl', 'OTPREMIO_NJEGOV') });
  if (f.pecat === 'BEZ_PECATA') o.push({ tekst: 'bez pečata' });
  if (f.njegovFajlKodDrugog) o.push({ tekst: sa('njegov fajl kod drugog', 'ON_OTPREMIO_MOJ'), neutralna: true });
  return o;
}

export function jeTestSaFajlom(studenti: readonly StudentKonzole[]): boolean {
  return studenti.some(s => !!s.fajl);
}

/** Oznake reda u pregledu: pečat, greška provere, bez fajla. */
export function oznakeReda(s: StudentPregleda): OznakaFajla[] {
  return [
    ...oznakeFajla(s),
    ...(s.zahtevi.some(z => z.stanje === 'GRESKA_PROVERE' && z.rucniPoeni === null) ? [{ tekst: 'greška provere' }] : []),
    ...(s.stanje === 'PREDAO' && !s.imaFajl ? [{ tekst: 'bez fajla' }] : []),
  ];
}

export interface FilterPregleda { zalbe: boolean; oznake: boolean; }

export function filtrirani(p: PregledFajlTesta, f: FilterPregleda): StudentPregleda[] {
  return p.studenti
    .filter(s => (!f.zalbe || s.zalbeOtvorene > 0) && (!f.oznake || oznakeReda(s).length > 0))
    .sort((a, b) => a.student.prezime.localeCompare(b.student.prezime, 'sr') || a.student.ime.localeCompare(b.student.ime, 'sr'));
}

/** Pregledan je tek predat rad; pre toga zahtevi nemaju šta da pokažu. */
export function imaPregled(s: StudentPregleda): boolean {
  return s.stanje === 'PREDAO' && s.zahtevi.length > 0;
}

/** Sledeći primerak sa nerešenom žalbom posle datog, ukrug. */
export function sledecaZalba(red: readonly StudentPregleda[], posle: number | null): number | null {
  const i = red.findIndex(s => s.primerakId === posle);
  const krug = [...red.slice(i + 1), ...red.slice(0, i + 1)];
  return krug.find(s => s.zalbeOtvorene > 0)?.primerakId ?? null;
}

/** Ručni poeni iz polja: prazno `null`, 0 do max u koracima od 0,25; `undefined` neispravno. */
export function rucniPoeni(tekst: string, max: number): number | null | undefined {
  const t = tekst.trim().replace(',', '.');
  if (t === '') return null;
  if (!/^\d+(\.\d{1,2})?$/u.test(t)) return undefined;
  const n = Number(t);
  return n <= max && Number.isInteger(n * 4) ? n : undefined;
}

/** Nerešena žalba: koliko najmanje poena nosi „Usvoji“ (više od sadašnjih). */
export function greskaUsvajanja(z: ZahtevPrimerka, tekst: string): string | null {
  const n = rucniPoeni(tekst, z.maxPoena);
  const sada = vazeciPoeni(z) ?? 0;
  if (n === null || n === undefined) return `Upiši nove poene (do ${poeniTekst(z.maxPoena)}, korak 0,25).`;
  return n > sada ? null : `Novi poeni moraju biti veći od sadašnjih (${poeniTekst(sada)}).`;
}

export interface GrupaNalaza { kljuc: string; celija: CelijaPregleda; opis: string[]; studenti: StudentPregleda[]; }

/**
 * Studenti sa istim nalazom za jedan zahtev (spec 8.4). `nalazi` nosi udele stavki po primerku; dok nisu učitani, grupiše se po stanju i
 * udelu celog zahteva.
 */
export function grupeNalaza(p: PregledFajlTesta, rb: number, nalazi: ReadonlyMap<number, ZahtevPrimerka>): GrupaNalaza[] {
  const grupe = new Map<string, GrupaNalaza>();
  for (const s of p.studenti.filter(imaPregled)) {
    const celija = s.zahtevi.find(z => z.rb === rb);
    if (!celija) continue;
    const n = nalazi.get(s.primerakId);
    const kljuc = n?.stavke.length ? n.stavke.map(x => `${x.kljuc ?? x.naziv}:${x.udeo}`).join('|') : `${celija.stanje}:${celija.udeo}`;
    const g = grupe.get(kljuc);
    if (g) g.studenti.push(s);
    else {
      grupe.set(kljuc, { kljuc, celija, studenti: [s],
        opis: (n?.stavke ?? []).filter(x => x.udeo < 0.999).map(x => `${x.naziv}: ${Math.round(x.udeo * 100)} %`) });
    }
  }
  return [...grupe.values()].sort((a, b) => (a.celija.poeni ?? -1) - (b.celija.poeni ?? -1) || b.studenti.length - a.studenti.length);
}

/** „Menja se 14 zahteva kod 9 studenata: +32,5 p, −0 p“ */
export function tekstPreocene(p: Pick<PreocenaFajlTesta, 'zahteva' | 'studenata' | 'poenaVise' | 'poenaManje'>): string {
  if (p.zahteva === 0) return 'Ništa se ne menja: novi pregled daje iste poene.';
  return `Menja se ${sRecju(p.zahteva, 'zahtev', 'zahteva', 'zahteva')} kod ${sRecju(p.studenata, 'studenta', 'studenta', 'studenata')}: `
    + `+${poeniTekst(p.poenaVise)} p, −${poeniTekst(Math.abs(p.poenaManje))} p`;
}

/** Zadatak je menjan posle prepisa pravila na test. */
export function zadatakNoviji(f: Pick<FajlOnlineTesta, 'prepisano' | 'zadatakIzmenjen'>): boolean {
  return f.zadatakIzmenjen !== null && f.zadatakIzmenjen > f.prepisano;
}

/** Parametri provere kao parovi za prikaz; ugnežđena vrednost ide kao JSON. */
export function parametriTekst(p: Record<string, unknown>): [string, string][] {
  return Object.entries(p).map(([k, v]) => [k, typeof v === 'string' ? v : typeof v === 'boolean' ? (v ? 'da' : 'ne') : JSON.stringify(v)]);
}

/** Koliko poena zahteva nosi jedan njegov deo. */
export function poeniDela(z: Pick<ZahtevZadatka, 'poeni' | 'delovi'>, d: DeoZahteva): number {
  return z.poeni * d.tezina / z.delovi.reduce((s, x) => s + x.tezina, 0);
}

/** Nesačuvan unos nastavnika za jedan zahtev jednog primerka; čuva se dok je pregled otvoren. */
export interface NacrtOcene { poeni: string; napomena: string; }

export function nacrtIz(z: Pick<ZahtevPrimerka, 'rucniPoeni' | 'napomena'>): NacrtOcene {
  return { poeni: z.rucniPoeni === null ? '' : poeniTekst(z.rucniPoeni), napomena: z.napomena ?? '' };
}
