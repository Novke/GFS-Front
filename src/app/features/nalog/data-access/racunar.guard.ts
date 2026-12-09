import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { SesijaStudenta } from './sesija-studenta';

/** Jedina strana naloga za računar u učionici: izbor testa (`nalog/test`), odakle se ide pravo u test. */
export const NA_TEST_RACUNARA = 'nalog/test';

/**
 * Čuvar ruta naloga (9.12.2026): sesija **RACUNAR** (prijava računara u učionici na `/test`) vidi samo test, pa svaka druga strana
 * naloga (ljuska tabova sa Početnom, Predmetima, Ja…, HTML materijal, Moodle, odobravanje drugog računara) vodi na
 * `nalog/test`. Server isto odbija sve van testa (403 „Na računaru je dostupan samo test.“); ovo je da student nikad ne vidi
 * Početnu. Odluka bez zahteva: poslednji `GET ja` ovog taba (`SesijaStudenta.ja`), a dok ga nema, oznaka računara koju je
 * postavila strana `/test` (izbor testa je proverava sa `GET ja` i briše kad sesija nije RACUNAR). Telefon nikad nema oznaku, pa
 * mu čuvar ne dodaje nijedan zahtev; ljuska tabova sama vodi na test čim sazna da je sesija RACUNAR (druga linija).
 */
export const samoTestNaRacunaru: CanActivateFn = () => {
  const sesija = inject(SesijaStudenta);
  const ja = sesija.ja();
  const racunar = ja ? ja.nacin === 'RACUNAR' : sesija.racunarUPregledacu();
  return racunar ? inject(Router).parseUrl(`/${NA_TEST_RACUNARA}`) : true;
};
