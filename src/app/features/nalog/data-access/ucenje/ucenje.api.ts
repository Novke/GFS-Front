import { Injectable } from '@angular/core';

import { API_URL } from '../../../../core/api/api-url';

/** Vrsta posete (`VrstaPosete` na serveru). */
export type VrstaPosete = 'PREZENTACIJA' | 'HTML' | 'VEZBANJE' | 'REZULTAT_TESTA';
/** `APLIKACIJA` = nalog otvoren iz instalirane aplikacije (`display-mode: standalone`). */
export type RezimPosete = 'PREGLEDAC' | 'APLIKACIJA';
/** Jedine vrste koje `POST /public/nalog/dogadjaj` prima (ostalo je 400). */
export type VrstaDogadjajaFronta = 'APLIKACIJA_INSTALIRANA' | 'APLIKACIJA' | 'OBAVESTENJE_DODIR';

/**
 * Sažetak posete (`PosetaCmd` na serveru): brojevi su **zbirni** za celu posetu (ukupno do sada, nikad razlika), pa ponovljen ili
 * zakasneo sažetak ne smeta (server upisuje `GREATEST` i uniju lista). Slajdovi i liste idu samo uz `PREZENTACIJA`.
 */
export interface SazetakPosete {
  /** `[A-Za-z0-9_-]{8,40}`, pravi ga pregledač (`noviIdPosete`). */
  poseta: string;
  vrsta: VrstaPosete;
  objekatId: number;
  aktivnoSekundi: number;
  ukupnoSekundi: number;
  slajdovaUkupno?: number;
  /** Id-jevi slajdova, najviše 200, bez ponavljanja. */
  vidjeniSlajdovi?: number[];
  /** Najveći redni broj (od 1) viđenog slajda. */
  najdaljiSlajd?: number;
  /** Id-jevi slajdova na kojima je otkriven tačan odgovor, najviše 200. */
  otkriveniTacni?: number[];
  rezim: RezimPosete;
}

/** Posle ovih odgovora merač staje do kraja strane: 400 neispravno telo, 401 bez sesije studenta, 403 nastavnik ili računar u učionici, 404 backend bez putanje. */
const STANI = new Set([400, 401, 403, 404]);

/**
 * Podaci o učenju sa fronta (spec 4.1 i 4.2): samo `api/public/nalog/poseta` i `api/public/nalog/dogadjaj`. Ide kroz `fetch` sa
 * `keepalive` (zahtev preživi `pagehide` i zatvaranje kartice), **nikad kroz `HttpClient`**: njegov presretač bi na grešku pokazao
 * snackbar, a merenje mora da bude nevidljivo. Nijedna metoda ne baca, ne odbija obećanje i ne piše u konzolu.
 */
@Injectable({ providedIn: 'root' })
export class UcenjeApi {
  /**
   * Šalje sažetak posete. `false` = merač treba da stane (400, 401, 403, 404, ili pregledač bez `fetch`); `true` za 2xx, 5xx i
   * grešku mreže (sledeći zbirni sažetak je ponovni pokušaj).
   */
  async posaljiPosetu(telo: SazetakPosete): Promise<boolean> {
    if (!imaFetch()) {
      return false;
    }
    const status = await posalji('poseta', telo);
    return status === null || !STANI.has(status);
  }

  /** Javlja događaj koji server sam ne vidi. `true` samo kad ga je server primio (2xx); svaka greška je `false`, bez izuzetka. */
  async javiDogadjaj(vrsta: VrstaDogadjajaFronta, detalj?: string): Promise<boolean> {
    if (!imaFetch()) {
      return false;
    }
    const status = await posalji('dogadjaj', detalj === undefined ? { vrsta } : { vrsta, detalj });
    return status !== null && status >= 200 && status < 300;
  }
}

function imaFetch(): boolean {
  return typeof fetch === 'function' && typeof document !== 'undefined';
}

/** Status odgovora, ili `null` kad zahtev nije stigao do servera (mreža, prekid, odbijen `keepalive`). */
async function posalji(putanja: 'poseta' | 'dogadjaj', telo: object): Promise<number | null> {
  try {
    const odgovor = await fetch(new URL(`${API_URL}/public/nalog/${putanja}`, document.baseURI), {
      method: 'POST',
      keepalive: true,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(telo),
    });
    return odgovor.status;
  } catch {
    return null;
  }
}
