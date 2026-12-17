import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl, FormControl, ValidationErrors, ValidatorFn } from '@angular/forms';

import { PORUKA_SISTEM, toApiError } from '../../../core/api/api-error';
import { greskaSifre } from '../../../shared/util/sifra-predmeta';

/*
 * Polje „Šifra“ predmeta (dijalog „Nov predmet“ i „Dodaj/Promeni šifru“ u zaglavlju predmeta; spec šifre predmeta 3.3): isto
 * pravilo kao server (`shared/util/sifra-predmeta`), a greška servera (zauzeta, rezervisana) stoji ispod polja dok se unos ne
 * promeni.
 */

/** Greška `sifra` sa porukom kao na serveru; vrednost se proverava u kanonskom obliku (velika slova, bez razmaka na krajevima). */
export const validatorSifre: ValidatorFn = (c: AbstractControl): ValidationErrors | null => {
  const g = greskaSifre(c.value as string | null);
  return g ? { sifra: g } : null;
};

export function kontrolaSifre(pocetna = ''): FormControl<string> {
  return new FormControl(pocetna, { nonNullable: true, validators: [validatorSifre] });
}

/** Poruka ispod polja: prvo greška servera, pa pravila. */
export function porukaSifre(errors: ValidationErrors | null): string | null {
  const g = (errors?.['server'] ?? errors?.['sifra']) as unknown;
  return typeof g === 'string' ? g : null;
}

/**
 * Greška servera za polje (400/409 čiji `reason` govori o šifri: „Šifra X je zauzeta.“, „… rezervisana.“, oblik) ili `null`
 * (ostale greške idu u baner forme).
 */
export function greskaServeraZaSifru(e: unknown): string | null {
  if (!(e instanceof HttpErrorResponse) || (e.status !== 400 && e.status !== 409)) {
    return null;
  }
  const reason = toApiError(e).reason;
  return /^Šifra\b/u.test(reason) ? reason : null;
}

/** Poruka za baner forme (sve što nije greška polja). */
export function porukaGreskeForme(e: unknown): string {
  return e instanceof HttpErrorResponse ? toApiError(e).reason : PORUKA_SISTEM;
}
