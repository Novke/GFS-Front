import { HttpErrorResponse } from '@angular/common/http';

import { PORUKA_SISTEM, toApiError } from '../../../core/api/api-error';
import type { VrstaUredjaja } from '../../../shared/util/vrsta-uredjaja';
import type { StudentJa, UredjajInfo } from './nalog.models';

/*
 * Čista pravila naloga studenta (bez Angular servisa): normalizacija koda (indeks: `shared/util/indeks`), `nazad` javnih ruta, tekst greške za ekran,
 * oznaka uređaja u tabu Ja i opis sesije u traci „Odjavi se” (T21).
 */

/** Samo cifre, najviše 6 (`123 456`, `123-456` -> `123456`): nalepljen ili automatski popunjen kod. */
export function samoCifreKoda(v: string): string {
  return v.replace(/\D+/gu, '').slice(0, 6);
}

export const KOD = /^\d{6}$/;

/**
 * Tekst greške za baner: poruka servera (`reason`) doslovno za 4xx i za 503 (npr. "Slanje koda trenutno nije moguće. Javi se
 * nastavniku."; `toApiError` bi ga, kao svaku 5xx, sakrio), mreža i ostale 5xx opšte poruke.
 */
export function porukaGreske(e: unknown): string {
  if (!(e instanceof HttpErrorResponse)) {
    return PORUKA_SISTEM;
  }
  return (e.status === 503 ? razlogServera(e) : null) ?? toApiError(e).reason;
}

/** Neprazan `reason` iz tela greške servera, inače `null`. */
export function razlogServera(e: unknown): string | null {
  const reason = e instanceof HttpErrorResponse ? (e.error as { reason?: unknown } | null)?.reason : null;
  return typeof reason === 'string' && reason.trim() !== '' ? reason : null;
}

/** `javnoNazad` živi u `shared/util/nazad` (koristi ga i veza za studente na `/prijava`); ovde ostaje izvoz zbog postojećih uvoza. */
export { javnoNazad } from '../../../shared/util/nazad';

/**
 * Tab Početna: podrazumevana strana prijavljenog studenta (pozdrav, WhatsApp grupa, naredni časovi). Živi ovde, a ne u
 * `nalog.page`, da je strana `/test` uveze bez cele strane prijave u svom lenjom paketu (`nalog.page` je i dalje izvozi).
 */
export const NALOG_POCETNA = 'nalog/pocetna';

/** Putanja cilja bez query-ja i završne `/` (`nalog/?x=1` -> `nalog`): da li `nazad` vodi na istu stranicu. */
export function putanjaCilja(cilj: string): string {
  return cilj.split('?', 1)[0].replace(/\/+$/u, '');
}

/** 409 servera na `POST racunar/zahtev` kad je u istom pregledaču prijavljen nastavnik (`RacunarPublicRest`); strana `/test` uz nju nudi „Testovi”. */
export const PORUKA_ODJAVI_NASTAVNIKA = 'Odjavi se kao nastavnik.';

/** `HH:mm` iz `LocalDateTime` bez zone (`2026-12-09T22:40:00` -> `22:40`): server šalje lokalno vreme, pa nema pretvaranja. */
function satIMinut(vreme: string): string {
  return vreme.slice(11, 16);
}

/**
 * Oznaka uređaja u tabu Ja (T21, spec 5.8): `LTI` Moodle, `RACUNAR` računar u učionici, kratka KOD sesija „do zatvaranja pregledača,
 * najkasnije do HH:mm” (vreme iz `istice`), ostali KOD „Kod na mejl” (i stari backend bez `kratka`).
 */
export function oznakaUredjaja(u: UredjajInfo): string {
  if (u.nacin === 'LTI') return 'Moodle';
  if (u.nacin === 'RACUNAR') return 'Računar u učionici';
  if (u.kratka === true) {
    return u.istice ? `Kod · do zatvaranja pregledača, najkasnije do ${satIMinut(u.istice)}` : 'Kod · do zatvaranja pregledača';
  }
  return 'Kod na mejl';
}

/**
 * Opis sesije u traci „Odjavi se” ljuske naloga (T21, spec 5.7), ili `null` kad trake nema: bez studenta i za `RACUNAR` (ta sesija ima
 * svoju traku). Kratka sesija na svakom uređaju; na računaru i `LTI` i duga KOD sesija (i stari backend bez `nacin`); na telefonu duga
 * KOD i `LTI` sesija nemaju traku (odjava je u tabu Ja).
 */
export function opisSesije(ja: StudentJa | null, vrsta: VrstaUredjaja): string | null {
  if (ja === null || ja.nacin === 'RACUNAR') return null;
  if (ja.kratkaSesija === true) return 'do zatvaranja pregledača';
  if (vrsta !== 'racunar') return null;
  return ja.nacin === 'LTI' ? 'preko Moodle-a (odjavljuje se posle 12 sati bez korišćenja)' : 'zapamćen na ovom računaru';
}
