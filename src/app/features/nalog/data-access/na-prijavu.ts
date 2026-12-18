import type { NavigationBehaviorOptions, Router } from '@angular/router';

import { putanjaPrijave, sesijaNastavnika } from './portal.pravila';

/** Stanje istorije koje strana prijave čita: `nastavnik` = umesto forme kaže da je u pregledaču prijavljen nastavnik. */
export interface StanjePrijave {
  nastavnik?: boolean;
}

/**
 * Opcije navigacije na prijavu za grešku `e`: sesija nastavnika ide kroz stanje istorije (`{ nastavnik: true }`), inače nema opcija.
 * Van `portal.pravila` jer ih stranica pregleda prezentacije ne treba (njen lenji chunk ima ~75 B gzip rezerve).
 */
export function opcijePrijave(e: unknown): NavigationBehaviorOptions | undefined {
  const stanje: StanjePrijave = { nastavnik: true };
  return sesijaNastavnika(e) ? { state: stanje } : undefined;
}

/**
 * Strana naloga ide na prijavu studenta sa povratkom ovde (`putanjaPrijave`). Kad pregledač nosi sesiju nastavnika (403
 * „Nemaš pristup.“), stanje istorije `{ nastavnik: true }` kaže strani prijave da to objasni umesto da pokaže formu.
 */
export function naPrijavu(router: Router, e: unknown): Promise<boolean> {
  const putanja = putanjaPrijave(router.url);
  const opcije = opcijePrijave(e);
  return opcije ? router.navigateByUrl(putanja, opcije) : router.navigateByUrl(putanja);
}
