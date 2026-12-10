import type { VrstaUredjaja } from '../../../shared/util/vrsta-uredjaja';
import type { StudentJa, UredjajInfo } from './nalog.models';

/*
 * Oznaka uređaja u tabu Ja i opis sesije u traci „Odjavi se” ljuske naloga (T21, spec 5.7 i 5.8). Odvojeno od `nalog.pravila`,
 * koje uvozi i stranica pregleda prezentacije: tamo bi ovi tekstovi samo rasli u njenom lenjom paketu (`e2e/lenji-pregled.spec.ts`).
 */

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
