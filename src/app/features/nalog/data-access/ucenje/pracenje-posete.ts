import type { DestroyRef } from '@angular/core';

import { uInstaliranojAplikaciji } from '../../../../core/pwa/instalirana-aplikacija';

import {
  aktivnaSekunda, NAJVISE_ID, noviIdPosete, novaPoseta, PRAGOVI_POSMATRACA, prekidTikova, SAZETAK_MS, slajdNaEkranu, slajdVidjen,
} from './pracenje-posete.pravila';
import type { SazetakPosete, UcenjeApi, VrstaPosete } from './ucenje.api';

/** Šta strana meri. Slajdovi samo uz `PREZENTACIJA`, okvir samo uz `HTML`. */
export interface OpcijePracenja {
  vrsta: VrstaPosete;
  /** Prezentacija, fajl (HTML), tip zadatka (vežbanje) ili test. */
  objekatId: number;
  /** Samo `PREZENTACIJA`: koliko slajdova strana prikazuje. */
  slajdovaUkupno?: number;
  /** Samo `HTML`: trenutni okvir materijala; ulazak fokusa u njega je znak aktivnosti (klikovi unutra se iz naloga ne vide). */
  okvir?: () => HTMLIFrameElement | null;
}

const ZNACI_AKTIVNOSTI = ['pointerdown', 'keydown', 'scroll', 'wheel', 'touchstart'] as const;
/** `capture`: skrol unutar elementa nema mehurić, a hvatanjem ga dokument ipak vidi. */
const OPCIJE_ZNAKA: AddEventListenerOptions = { passive: true, capture: true };
const OPCIJE_STRANE: AddEventListenerOptions = { passive: true };
const TIK_MS = 1_000;

interface PosmatraniSlajd {
  id: number;
  /** Redni broj (od 1) među prihvaćenim `[data-slajd]` korena (ispravan id), za `najdaljiSlajd`. */
  pozicija: number;
  /** Na ekranu (`slajdNaEkranu`: pola slajda ili pola ekrana) po poslednjoj poruci posmatrača. */
  naEkranu: boolean;
  /** Od kada je na ekranu dok je kartica vidljiva; `null` = nije (ili je kartica skrivena). */
  vidljivOdMs: number | null;
}

/**
 * Merač posete (spec podataka o učenju 4.2): koliko dugo i kako prijavljen student koristi stranu materijala u nalogu. Obična
 * klasa bez DI; strana je pravi **posle** učitavanja svojih podataka (server je tada već zabeležio otvaranje, pa prihvata posetu):
 *
 * ```ts
 * this.merac = new PracenjePosete({ vrsta: 'PREZENTACIJA', objekatId: p.id, slajdovaUkupno: p.slajdovi.length },
 *   this.ucenjeApi, this.destroyRef);
 * ```
 *
 * - Odmah šalje početni sažetak (aktivno 0, ukupno 0), pa server zna stvarno vreme otvaranja. Otvaranje posete je znak aktivnosti;
 *   povratak na karticu nije (spec 4.2 broji samo dodir, klik, taster, skrol i točkić).
 * - Tik svake sekunde: aktivna sekunda = kartica vidljiva i znak (`pointerdown`, `keydown`, `scroll`, `wheel`, `touchstart`) u
 *   poslednjih 120 s. `ukupno` = sat od početka posete do poslednjeg trenutka dok je strana bila vidljiva (zaključan telefon ga ne
 *   produžava).
 * - HTML materijal: klikovi i tasteri unutar okvira se iz naloga ne vide, pa je znak trenutak kad fokus **uđe** u okvir (`blur`
 *   prozora dok je aktivan element okvir iz `okvir()`), ne trajanje fokusa. Poznato potcenjivanje: dug rad unutar materijala broji
 *   samo 120 s posle svakog ulaska fokusa; `ukupno` ipak pokazuje celo vreme.
 * - Sažetak je uvek zbirni: na 60 s samo dok aktivno raste, i na `visibilitychange` -> hidden, `pagehide` i `zavrsi()` (uništenje
 *   strane) samo kad se nešto promenilo od poslednjeg. Skriveno duže od 30 min -> nova poseta (nov id, sve od nule).
 * - Vidljiva strana bez tika duže od 30 s (sistem je spavao, a `visibilitychange` nije stigao) je skrivena od poslednjeg tika: noć sa
 *   zatvorenim laptopom ne ulazi u `ukupno`, a ujutru počinje nova poseta. Na izlazu (`pagehide`, `zavrsi()`) se stara poseta zatvori,
 *   a nova ne otvara (bila bi prazna, 0/0); strana koja ostane živa (bfcache) je otvara na prvom sledećem tiku.
 * - Server kaže stani (`UcenjeApi.posaljiPosetu` -> `false`: 400, 401, 403, 404): merač se gasi do kraja strane, bez poruke.
 * - Merač koji stane (`zavrsi()`, "stani" servera) odjavljuje svoj povratni poziv sa `DestroyRef`-a, pa strana koja pravi nove merače
 *   (vežbanje, rezultat testa) ne drži stare do svog kraja.
 * - Van pregledača (bez `window`/`document`) ili sa već uništenim `DestroyRef` ne radi ništa. Slušaoci su obični DOM slušaoci
 *   (pasivni, bez signala), pa ne pokreću detekciju promena.
 */
export class PracenjePosete {
  private readonly opcije: OpcijePracenja;
  private readonly api: UcenjeApi;

  private ziv = false;
  private readonly skidanja: (() => void)[] = [];
  /** Odjava povratnog poziva sa `DestroyRef`-a; `null` kad je strana već uništena (poziv je u toku) ili merač ne radi. */
  private odjavaUnistenja: (() => void) | null = null;
  private tik: ReturnType<typeof setInterval> | null = null;
  /** Odložena provera posle `blur`-a: neki pregledači fokus u okvir pomere tek posle događaja. */
  private proveraOkvira: ReturnType<typeof setTimeout> | null = null;
  private posmatrac: IntersectionObserver | null = null;
  private readonly slajdovi = new Map<Element, PosmatraniSlajd>();

  private poseta = '';
  private pocetakMs = 0;
  private poslednjiSignalMs = 0;
  private poslednjiZnakMs = 0;
  /** Poslednji tik dok je strana bila vidljiva (ili trenutak kad je postala vidljiva); duži prekid = sistem je spavao. */
  private poslednjiTikMs = 0;
  private skrivenoOdMs: number | null = null;
  private aktivnoSekundi = 0;
  private aktivnoPoslato = 0;
  /** Poslednji sažetak ili provera na 60 s; sledeća provera je 60 s posle. */
  private poslednjaProveraMs = 0;
  /** JSON poslednjeg poslatog sažetka: isti se ne šalje ponovo. */
  private poslednjeTelo = '';
  private najdaljiSlajd = 0;
  private readonly vidjeni = new Set<number>();
  private readonly otkriveni = new Set<number>();

  constructor(opcije: OpcijePracenja, api: UcenjeApi, destroyRef: DestroyRef) {
    this.opcije = opcije;
    this.api = api;
    if (!pregledacPodrzava() || destroyRef.destroyed) {
      return;
    }
    try {
      this.odjavaUnistenja = destroyRef.onDestroy(() => {
        // strana se upravo uništava: odjava usred obilaska povratnih poziva nije potrebna
        this.odjavaUnistenja = null;
        this.zavrsi();
      });
    } catch {
      return;
    }
    this.ziv = true;
    // `Date.now()` nije monoton (sat sistema može da skoči); `ukupno` iz njega server ionako seče (prema svom satu i 6 h).
    const sada = Date.now();
    this.zapocniPosetu(sada);
    this.poslednjiTikMs = sada;
    if (!vidljivo()) {
      this.skrivenoOdMs = sada;
    }
    for (const tip of ZNACI_AKTIVNOSTI) {
      this.slusaj(document, tip, this.naZnak, OPCIJE_ZNAKA);
    }
    this.slusaj(document, 'visibilitychange', this.naVidljivost, OPCIJE_STRANE);
    this.slusaj(window, 'pagehide', this.naOdlazak, OPCIJE_STRANE);
    if (opcije.okvir !== undefined) {
      this.slusaj(window, 'blur', this.naBlurProzora, OPCIJE_STRANE);
    }
    this.tik = setInterval(this.naTik, TIK_MS);
    this.posalji(sada);
  }

  /**
   * Posmatra `[data-slajd]` elemente pod `koren` (atribut = id slajda); slajd je viđen posle 2 s neprekidno "na ekranu" (bar pola
   * slajda ili bar pola ekrana, `slajdNaEkranu`) dok je kartica vidljiva. Ponovni poziv (lista ponovo nacrtana) zamenjuje posmatrane elemente; viđeni slajdovi posete ostaju, a slajd koji
   * je upravo prešao 2 s se pre zamene zabeleži. Bez `IntersectionObserver`-a ne radi ništa.
   */
  posmatrajSlajdove(koren: HTMLElement): void {
    if (!this.ziv || typeof IntersectionObserver !== 'function') {
      return;
    }
    this.uskladiIZabelezi(Date.now());
    this.posmatrac?.disconnect();
    this.slajdovi.clear();
    const posmatrac = new IntersectionObserver(this.naPresek, { threshold: [...PRAGOVI_POSMATRACA] });
    this.posmatrac = posmatrac;
    let pozicija = 0;
    koren.querySelectorAll('[data-slajd]').forEach(el => {
      const id = idSlajda(el.getAttribute('data-slajd'));
      if (id !== null) {
        pozicija++;
        this.slajdovi.set(el, { id, pozicija, naEkranu: false, vidljivOdMs: null });
        posmatrac.observe(el);
      }
    });
  }

  /** Student je otkrio tačan odgovor na slajdu (samo pri otkrivanju, ne pri skrivanju); lista bez ponavljanja, najviše 200. */
  otkrivenTacan(slajdId: number): void {
    if (this.ziv && Number.isSafeInteger(slajdId) && slajdId >= 0 && this.otkriveni.size < NAJVISE_ID) {
      this.otkriveni.add(slajdId);
    }
  }

  /** Kraj merenja (uništenje strane, SPA navigacija): poslednji sažetak ako se nešto promenilo, pa skida sve. Ponovni poziv ne radi ništa. */
  zavrsi(): void {
    if (!this.ziv) {
      return;
    }
    this.sazetakNaIzlazu(Date.now());
    this.ugasi();
  }

  private readonly naZnak = (): void => {
    this.poslednjiZnakMs = Date.now();
  };

  private readonly naVidljivost = (): void => {
    this.uskladiVidljivost(Date.now());
  };

  /** `pagehide`: zatvaranje kartice, odlazak sa sajta ili bfcache. Merač ostaje živ (strana može da se vrati iz bfcache-a). */
  private readonly naOdlazak = (): void => {
    this.sazetakNaIzlazu(Date.now());
  };

  /** `blur` prozora: fokus je možda ušao u okvir HTML materijala; neki pregledači ga pomere tek posle događaja, pa još jedna provera. */
  private readonly naBlurProzora = (): void => {
    if (!this.ziv || this.proveriUlazakUOkvir()) {
      return;
    }
    if (this.proveraOkvira !== null) {
      clearTimeout(this.proveraOkvira);
    }
    this.proveraOkvira = setTimeout(() => {
      this.proveraOkvira = null;
      this.proveriUlazakUOkvir();
    }, 0);
  };

  private readonly naTik = (): void => {
    const sada = Date.now();
    this.uskladiVidljivost(sada);
    if (!this.ziv || this.skrivenoOdMs !== null) {
      return;
    }
    this.poslednjiTikMs = sada;
    // Aktivno vreme se broji u tikovima, ne satom: zagušena ili usporena nit (pozadinska kartica, slab telefon) broji manje, nikad
    // više. Prvi tik posle prekida od 31-120 s (san bez visibilitychange) može da doda 1 s: znak pre prekida je još u 120 s.
    if (aktivnaSekunda({ vidljivo: true, poslednjiZnakMs: this.poslednjiZnakMs }, sada)) {
      this.aktivnoSekundi++;
    }
    this.zabeleziTrenutak(sada);
    if (sada - this.poslednjaProveraMs >= SAZETAK_MS) {
      this.poslednjaProveraMs = sada;
      if (this.aktivnoSekundi > this.aktivnoPoslato) {
        this.posalji(sada);
      }
    }
  };

  private readonly naPresek = (unosi: IntersectionObserverEntry[]): void => {
    if (!this.ziv) {
      return;
    }
    const sada = Date.now();
    this.uskladiVidljivost(sada);
    const karticaVidljiva = this.skrivenoOdMs === null;
    for (const unos of unosi) {
      const s = this.slajdovi.get(unos.target);
      // koren je prozor; `rootBounds` je `null` u okviru drugog porekla, tada visina prozora
      const naEkranu = unos.isIntersecting && slajdNaEkranu(unos.intersectionRatio, unos.intersectionRect.height,
        unos.rootBounds?.height ?? window.innerHeight);
      if (!s || s.naEkranu === naEkranu) {
        continue;
      }
      if (!naEkranu && slajdVidjen(s.vidljivOdMs, sada)) {
        this.zabeleziSlajd(s);
      }
      s.naEkranu = naEkranu;
      s.vidljivOdMs = naEkranu && karticaVidljiva ? sada : null;
    }
  };

  /**
   * Prelaz vidljivosti, i kad događaj nije stigao (tik i posmatrač ga proveravaju). Skrivanje: slajdovi dovršeni do sada se
   * računaju, njihovo vreme na ekranu se prekida, sažetak. Vidljiva strana bez tika duže od 30 s je skrivena od poslednjeg tika
   * (sistem je spavao). Povratak: posle više od 30 min nova poseta (početni sažetak; na izlazu se ne otvara, strana ostaje skrivena),
   * inače ista poseta; povratak sam nije znak aktivnosti. Slajdovi na ekranu kreću od nule.
   */
  private uskladiVidljivost(sada: number, naIzlazu = false): void {
    if (!this.ziv) {
      return;
    }
    if (this.skrivenoOdMs === null && prekidTikova(this.poslednjiTikMs, sada)) {
      this.sakrij(this.poslednjiTikMs, sada);
    }
    const vidi = vidljivo();
    if (!vidi && this.skrivenoOdMs === null) {
      this.sakrij(sada, sada);
    } else if (vidi && this.skrivenoOdMs !== null) {
      const nova = novaPoseta(this.skrivenoOdMs, sada);
      if (nova && naIzlazu) {
        return;
      }
      this.skrivenoOdMs = null;
      if (nova) {
        this.zapocniPosetu(sada);
      }
      this.poslednjaProveraMs = sada;
      this.poslednjiTikMs = sada;
      for (const s of this.slajdovi.values()) {
        s.vidljivOdMs = s.naEkranu ? sada : null;
      }
      if (nova) {
        this.posalji(sada);
      }
    }
  }

  /** Usklađuje vidljivost; ako je strana (i dalje) vidljiva, `sada` je njen poslednji trenutak (kraj `ukupno`, viđeni slajdovi). */
  private uskladiIZabelezi(sada: number, naIzlazu = false): void {
    this.uskladiVidljivost(sada, naIzlazu);
    if (this.ziv && this.skrivenoOdMs === null) {
      this.zabeleziTrenutak(sada);
    }
  }

  /** Izlaz (`pagehide`, `zavrsi()`): poslednji vidljiv trenutak i sažetak; nova poseta se ovde ne otvara. */
  private sazetakNaIzlazu(sada: number): void {
    this.uskladiIZabelezi(sada, true);
    this.posalji(sada);
  }

  /** Strana je skrivena od `od` (sada, ili poslednji tik kad je sistem spavao): tu se završava `ukupno`, slajdovi staju, sažetak. */
  private sakrij(od: number, sada: number): void {
    this.zabeleziTrenutak(od);
    this.skrivenoOdMs = od;
    for (const s of this.slajdovi.values()) {
      s.vidljivOdMs = null;
    }
    this.posalji(sada);
  }

  private zapocniPosetu(sada: number): void {
    this.poseta = noviIdPosete();
    this.pocetakMs = sada;
    this.poslednjiSignalMs = sada;
    this.poslednjiZnakMs = sada;
    this.poslednjaProveraMs = sada;
    this.aktivnoSekundi = 0;
    this.aktivnoPoslato = 0;
    this.poslednjeTelo = '';
    this.najdaljiSlajd = 0;
    this.vidjeni.clear();
    this.otkriveni.clear();
  }

  /** Strana je vidljiva u trenutku `sada`: tu se završava `ukupno`, a slajdovi koji su dotle odstajali 2 s su viđeni. */
  private zabeleziTrenutak(sada: number): void {
    for (const s of this.slajdovi.values()) {
      if (slajdVidjen(s.vidljivOdMs, sada)) {
        this.zabeleziSlajd(s);
      }
    }
    // Posle `pagehide` (bfcache) poslednji tik može biti malo pre poslednjeg zabeleženog trenutka; `ukupno` ne ide unazad.
    this.poslednjiSignalMs = Math.max(this.poslednjiSignalMs, sada);
  }

  private zabeleziSlajd(s: PosmatraniSlajd): void {
    if (this.vidjeni.size < NAJVISE_ID) {
      this.vidjeni.add(s.id);
    }
    this.najdaljiSlajd = Math.max(this.najdaljiSlajd, s.pozicija);
  }

  /** Fokus je upravo u okviru HTML materijala (i prozor ima fokus): to je znak aktivnosti u tom trenutku. */
  private proveriUlazakUOkvir(): boolean {
    if (!this.ziv || !this.fokusUOkviru()) {
      return false;
    }
    this.poslednjiZnakMs = Date.now();
    return true;
  }

  /** `okvir()` strane može da baci (okvir uklonjen, greška u strani): tada fokus nije u okviru, bez poruke. */
  private fokusUOkviru(): boolean {
    try {
      const okvir = this.opcije.okvir?.() ?? null;
      return okvir !== null && document.activeElement === okvir && document.hasFocus();
    } catch {
      return false;
    }
  }

  private sazetak(): SazetakPosete {
    // Iz `Date.now()` (nije monoton): sat vraćen unazad daje 0, skok unapred više; server seče `ukupno` na stvarno vreme od početka
    // posete + 90 s i na 6 h. Aktivno je u tikovima (vidi `naTik`), pa ga skok sata ne menja.
    const ukupno = Math.max(0, Math.floor((this.poslednjiSignalMs - this.pocetakMs) / 1000));
    const telo: SazetakPosete = {
      poseta: this.poseta,
      vrsta: this.opcije.vrsta,
      objekatId: this.opcije.objekatId,
      // Tik nije poravnat sa početkom nove posete, pa brojač može za sekundu da prestigne sat; server bi ga isto odsekao.
      aktivnoSekundi: Math.min(this.aktivnoSekundi, ukupno),
      ukupnoSekundi: ukupno,
      rezim: uInstaliranojAplikaciji() ? 'APLIKACIJA' : 'PREGLEDAC',
    };
    if (this.opcije.vrsta === 'PREZENTACIJA') {
      const n = this.opcije.slajdovaUkupno;
      if (n !== undefined && Number.isSafeInteger(n) && n >= 0) {
        telo.slajdovaUkupno = n;
      }
      telo.vidjeniSlajdovi = [...this.vidjeni];
      telo.najdaljiSlajd = this.najdaljiSlajd;
      telo.otkriveniTacni = [...this.otkriveni];
    }
    return telo;
  }

  /** Šalje sažetak ako se razlikuje od poslednjeg poslatog. Ne baca; `false` od API-ja gasi merač do kraja strane. */
  private posalji(sada: number): void {
    if (!this.ziv) {
      return;
    }
    const telo = this.sazetak();
    const json = JSON.stringify(telo);
    if (json === this.poslednjeTelo) {
      return;
    }
    this.poslednjeTelo = json;
    this.aktivnoPoslato = this.aktivnoSekundi;
    this.poslednjaProveraMs = sada;
    let odgovor: Promise<boolean>;
    try {
      odgovor = this.api.posaljiPosetu(telo);
    } catch {
      return;
    }
    Promise.resolve(odgovor).then(
      dalje => {
        if (dalje === false) {
          this.ugasi();
        }
      },
      () => undefined,
    );
  }

  private ugasi(): void {
    this.ziv = false;
    const odjava = this.odjavaUnistenja;
    this.odjavaUnistenja = null;
    try {
      odjava?.();
    } catch {
      // odjava sa već uništenog `DestroyRef`-a nema šta da skine
    }
    if (this.tik !== null) {
      clearInterval(this.tik);
      this.tik = null;
    }
    if (this.proveraOkvira !== null) {
      clearTimeout(this.proveraOkvira);
      this.proveraOkvira = null;
    }
    this.posmatrac?.disconnect();
    this.posmatrac = null;
    this.slajdovi.clear();
    this.skidanja.splice(0).forEach(skini => skini());
  }

  private slusaj(cilj: EventTarget, tip: string, slusalac: EventListener, opcije: AddEventListenerOptions): void {
    cilj.addEventListener(tip, slusalac, opcije);
    this.skidanja.push(() => cilj.removeEventListener(tip, slusalac, opcije));
  }
}

function pregledacPodrzava(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined'
    && typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function';
}

function vidljivo(): boolean {
  return document.visibilityState === 'visible';
}

/** Id iz `data-slajd`: samo nenegativan ceo broj zapisan ciframa (kao `[attr.data-slajd]="s.id"`). */
function idSlajda(vrednost: string | null): number | null {
  if (vrednost === null || !/^\d{1,15}$/.test(vrednost)) {
    return null;
  }
  return Number(vrednost);
}
