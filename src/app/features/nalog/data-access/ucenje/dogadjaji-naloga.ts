import type { DestroyRef } from '@angular/core';

import type { UcenjeApi } from './ucenje.api';

/** `localStorage`: lokalni dan (`YYYY-MM-DD`) kad je ovaj uređaj poslednji put javio `APLIKACIJA`. */
export const KLJUC_DANA_APLIKACIJE = 'gfs-aplikacija-dan';

/** Dovoljno od `UcenjeApi` (specovi daju lažni). */
type ApiDogadjaja = Pick<UcenjeApi, 'javiDogadjaj'>;
/** Dovoljno od `Storage`; `null` = nema skladišta. */
type Skladiste = Pick<Storage, 'getItem' | 'setItem'> | null;

/**
 * Lokalni dan za koji je ovo učitavanje strane već poslalo (ili upravo šalje) `APLIKACIJA`. Bez skladišta je to jedina
 * memorija, pa je tada granica jedno slanje po učitavanju strane.
 */
let poslatoOvogUcitavanja: string | null = null;

/** Lokalni kalendarski dan (ne UTC): `2026-12-10`. */
export function lokalniDan(d: Date): string {
  const dvo = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dvo(d.getMonth() + 1)}-${dvo(d.getDate())}`;
}

/** Nalog je otvoren iz instalirane aplikacije: `display-mode: standalone` (Android, računar) ili `navigator.standalone` (iPhone). */
export function uAplikaciji(): boolean {
  try {
    return (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches)
      || (typeof navigator !== 'undefined' && (navigator as Navigator & { standalone?: boolean }).standalone === true);
  } catch {
    return false;
  }
}

function lokalnoSkladiste(): Skladiste {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Zapamćen dan, `null` kad ga nema, `undefined` kad skladište ne radi (nema ga ili baca). */
function procitajDan(s: Skladiste): string | null | undefined {
  if (!s) {
    return undefined;
  }
  try {
    return s.getItem(KLJUC_DANA_APLIKACIJE);
  } catch {
    return undefined;
  }
}

/**
 * `APLIKACIJA` (spec podataka o učenju 4.1): nalog otvoren iz instalirane aplikacije, **najviše jednom po lokalnom
 * kalendarskom danu po uređaju** (dan u `localStorage` `gfs-aplikacija-dan`, upisan tek kad server primi događaj). Obična
 * kartica pregledača ne javlja ništa. Kad skladište ne radi (privatni prozor sa zabranom), greška se guta i šalje se, ali
 * najviše jednom po učitavanju strane. Dva poziva dok prvi čeka odgovor daju jedan zahtev. Zove ga samo ljuska naloga
 * (`NalogTabovi`), i to tek kad je student prijavljen. Vraća da li je događaj ovim pozivom primljen; nikad ne baca.
 */
export async function javiAplikaciju(api: ApiDogadjaja, sada: Date = new Date(), skladiste: Skladiste = lokalnoSkladiste()): Promise<boolean> {
  if (!uAplikaciji()) {
    return false;
  }
  const dan = lokalniDan(sada);
  const zapamcen = procitajDan(skladiste);
  const bezSkladista = zapamcen === undefined;
  if (zapamcen === dan || poslatoOvogUcitavanja === dan || (bezSkladista && poslatoOvogUcitavanja !== null)) {
    return false;
  }
  poslatoOvogUcitavanja = dan;
  let primljeno: boolean;
  try {
    primljeno = await api.javiDogadjaj('APLIKACIJA');
  } catch {
    primljeno = false;
  }
  if (!primljeno) {
    // 401 pre prijave, server, mreža: sledeći poziv (povratak u prvi plan) pokušava ponovo
    if (poslatoOvogUcitavanja === dan) {
      poslatoOvogUcitavanja = null;
    }
    return false;
  }
  try {
    skladiste?.setItem(KLJUC_DANA_APLIKACIJE, dan);
  } catch {
    // bez skladišta: pamti samo ovo učitavanje strane
  }
  return true;
}

/**
 * `APLIKACIJA_INSTALIRANA` (spec 4.1): pregledač javi `appinstalled` (Android i računar; iPhone to ne javlja). Slušalac živi
 * koliko i `destroyRef` (ljuska naloga), pa se van naloga ništa ne javlja.
 */
export function slusajInstalaciju(api: ApiDogadjaja, destroyRef: DestroyRef): void {
  if (destroyRef.destroyed || typeof window === 'undefined') {
    return;
  }
  const naInstalaciju = () => {
    try {
      void api.javiDogadjaj('APLIKACIJA_INSTALIRANA').catch(() => undefined);
    } catch {
      // `javiDogadjaj` ne baca; ovo je samo druga linija, da događaj pregledača nikad ne pukne
    }
  };
  window.addEventListener('appinstalled', naInstalaciju);
  destroyRef.onDestroy(() => window.removeEventListener('appinstalled', naInstalaciju));
}

/** Samo za specove: novo učitavanje strane (zaboravlja šta je ovo učitavanje poslalo). */
export function zaboraviUcitavanjeZaTest(): void {
  poslatoOvogUcitavanja = null;
}
