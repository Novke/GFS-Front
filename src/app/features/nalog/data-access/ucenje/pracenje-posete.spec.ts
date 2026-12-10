import { DestroyRef } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OpcijePracenja, PracenjePosete } from './pracenje-posete';
import { PRAGOVI_POSMATRACA } from './pracenje-posete.pravila';
import { SazetakPosete, UcenjeApi } from './ucenje.api';

const SADA = Date.UTC(2026, 11, 10, 9, 0, 0);
const MIN = 60_000;
const SAT = 60 * MIN;

class LazniDestroyRef extends DestroyRef {
  private povratni: (() => void)[] = [];
  private unisten = false;
  override get destroyed(): boolean {
    return this.unisten;
  }
  /** Koliko povratnih poziva je još prijavljeno (merač koji je stao mora da se odjavi). */
  get brojPovratnih(): number {
    return this.povratni.length;
  }
  override onDestroy(povratni: () => void): () => void {
    if (this.unisten) {
      throw new Error('NG0911: View has already been destroyed.');
    }
    this.povratni.push(povratni);
    return () => { this.povratni = this.povratni.filter(p => p !== povratni); };
  }
  unisti(): void {
    this.unisten = true;
    const p = this.povratni;
    this.povratni = [];
    p.forEach(f => f());
  }
}

/**
 * Deo ekrana koji slajd pokriva: visina preseka i visina korena (`rootBounds`, `null` kao u okviru drugog porekla). Bez njega
 * slajd je visok 100 px na ekranu od 1 000 px, pa odlučuje samo deo slajda (`odnos`).
 */
interface Pokrivenost {
  visinaPreseka: number;
  visinaEkrana: number | null;
}

/** jsdom nema IntersectionObserver: lažni, test sam javlja koliki deo slajda je na ekranu. */
class LazniPosmatrac {
  static svi: LazniPosmatrac[] = [];
  readonly posmatrani = new Set<Element>();
  iskljucen = false;
  constructor(private readonly povratni: IntersectionObserverCallback, readonly opcije?: IntersectionObserverInit) {
    LazniPosmatrac.svi.push(this);
  }
  observe(el: Element): void { this.posmatrani.add(el); }
  unobserve(el: Element): void { this.posmatrani.delete(el); }
  disconnect(): void { this.posmatrani.clear(); this.iskljucen = true; }
  takeRecords(): IntersectionObserverEntry[] { return []; }
  javi(el: Element, odnos: number, p: Pokrivenost = { visinaPreseka: odnos * 100, visinaEkrana: 1_000 }): void {
    const unos = {
      target: el, isIntersecting: odnos > 0, intersectionRatio: odnos,
      intersectionRect: { height: p.visinaPreseka } as DOMRectReadOnly,
      rootBounds: p.visinaEkrana === null ? null : { height: p.visinaEkrana } as DOMRectReadOnly,
    } as IntersectionObserverEntry;
    this.povratni([unos], this as unknown as IntersectionObserver);
  }
}

describe('PracenjePosete (merač posete, spec podataka o učenju 4.2)', () => {
  let vidljivost: DocumentVisibilityState;
  let poslato: SazetakPosete[];
  let odgovorApija: boolean;
  let api: UcenjeApi;
  let ref: LazniDestroyRef;
  let meraci: PracenjePosete[];

  const sakrij = () => { vidljivost = 'hidden'; document.dispatchEvent(new Event('visibilitychange')); };
  const prikazi = () => { vidljivost = 'visible'; document.dispatchEvent(new Event('visibilitychange')); };
  const pomeri = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  /** Telefon zaključan: tajmeri stranice ne rade, sat ide dalje. */
  const preskociVreme = (ms: number) => vi.setSystemTime(Date.now() + ms);
  const dodir = () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  const napravi = (o: OpcijePracenja, a: UcenjeApi = api) => {
    const m = new PracenjePosete(o, a, ref);
    meraci.push(m);
    return m;
  };
  const brojevi = (s: SazetakPosete[] = poslato) => s.map(p => [p.aktivnoSekundi, p.ukupnoSekundi]);
  const prezentacija = (): OpcijePracenja => ({ vrsta: 'PREZENTACIJA', objekatId: 7, slajdovaUkupno: 3 });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(SADA);
    vidljivost = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => vidljivost });
    LazniPosmatrac.svi = [];
    vi.stubGlobal('IntersectionObserver', LazniPosmatrac);
    poslato = [];
    odgovorApija = true;
    api = {
      posaljiPosetu: vi.fn(async (t: SazetakPosete) => {
        poslato.push(JSON.parse(JSON.stringify(t)) as SazetakPosete);
        return odgovorApija;
      }),
      javiDogadjaj: vi.fn(async () => true),
    };
    ref = new LazniDestroyRef();
    meraci = [];
  });

  afterEach(() => {
    meraci.forEach(m => m.zavrsi());
    expect(vi.getTimerCount(), 'tajmer merača je ostao posle zavrsi()').toBe(0);
    delete (document as unknown as Record<string, unknown>)['visibilityState'];
    vi.unstubAllGlobals();
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  describe('početni sažetak i zbirni sažeci', () => {
    it('pri pravljenju šalje početni sažetak: aktivno 0, ukupno 0, prazne liste, režim pregledača', async () => {
      napravi(prezentacija());
      await pomeri(0);
      expect(poslato).toEqual([{
        poseta: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/),
        vrsta: 'PREZENTACIJA',
        objekatId: 7,
        aktivnoSekundi: 0,
        ukupnoSekundi: 0,
        slajdovaUkupno: 3,
        vidjeniSlajdovi: [],
        najdaljiSlajd: 0,
        otkriveniTacni: [],
        rezim: 'PREGLEDAC',
      }]);
    });

    it('90 s aktivnosti: početni, posle 60 s sažetak sa aktivno 60, pa na hidden drugi sa 90', async () => {
      napravi(prezentacija());
      await pomeri(30_000);
      dodir();
      await pomeri(30_000);
      expect(brojevi()).toEqual([[0, 0], [60, 60]]);
      dodir();
      await pomeri(30_000);
      sakrij();
      await pomeri(0);
      expect(brojevi()).toEqual([[0, 0], [60, 60], [90, 90]]);
      expect(new Set(poslato.map(p => p.poseta)).size).toBe(1);
      window.dispatchEvent(new Event('pagehide'));
      await pomeri(0);
      expect(poslato.length).toBe(3);
    });

    it('otvaranje strane je znak: bez dodira aktivno raste 120 s, posle toga sažetak na 60 s ne ide', async () => {
      const m = napravi(prezentacija());
      await pomeri(5 * MIN);
      expect(brojevi()).toEqual([[0, 0], [60, 60], [120, 120]]);
      m.zavrsi();
      await pomeri(0);
      expect(brojevi()).toEqual([[0, 0], [60, 60], [120, 120], [120, 300]]);
    });

    it.each(['pointerdown', 'keydown', 'scroll', 'wheel', 'touchstart'])('%s je znak aktivnosti (i bez mehurića, npr. skrol unutar elementa)', async tip => {
      const m = napravi(prezentacija());
      await pomeri(5 * MIN);
      const unutra = document.createElement('div');
      document.body.appendChild(unutra);
      unutra.dispatchEvent(new Event(tip, { bubbles: false }));
      await pomeri(30_000);
      m.zavrsi();
      await pomeri(0);
      expect(poslato.at(-1)).toMatchObject({ aktivnoSekundi: 150, ukupnoSekundi: 330 });
    });

    it('slušaoci znakova su pasivni', () => {
      const dodato = vi.spyOn(document, 'addEventListener');
      napravi(prezentacija());
      for (const tip of ['pointerdown', 'keydown', 'scroll', 'wheel', 'touchstart']) {
        const poziv = dodato.mock.calls.find(c => c[0] === tip);
        expect(poziv, tip).toBeDefined();
        expect(poziv![2]).toMatchObject({ passive: true, capture: true });
      }
    });

    it('pagehide dok je strana vidljiva šalje sažetak, a merač radi dalje (bfcache)', async () => {
      napravi(prezentacija());
      await pomeri(20_000);
      window.dispatchEvent(new Event('pagehide'));
      await pomeri(0);
      expect(brojevi()).toEqual([[0, 0], [20, 20]]);
      dodir();
      await pomeri(60_000);
      expect(brojevi().at(-1)).toEqual([80, 80]);
    });

    it('zbirniSazetakSaUnijomSlajdova: slajd 2 s na pola ekrana je viđen, liste rastu i nikad se ne ponavljaju', async () => {
      const m = napravi(prezentacija());
      const ol = document.createElement('ol');
      ol.innerHTML = '<li data-slajd="31"></li><li data-slajd="32"></li><li data-slajd="33"></li>';
      document.body.appendChild(ol);
      const [s1, s2, s3] = Array.from(ol.children);
      m.posmatrajSlajdove(ol);
      const io = LazniPosmatrac.svi.at(-1)!;
      expect(io.opcije?.threshold).toEqual(PRAGOVI_POSMATRACA);
      expect(io.posmatrani.size).toBe(3);

      io.javi(s1, 0.6);
      await pomeri(2_000);
      io.javi(s2, 0.4);
      await pomeri(3_000);
      io.javi(s3, 0.8);
      await pomeri(1_500);
      io.javi(s3, 0.2);
      io.javi(s1, 0);
      io.javi(s2, 0.7);
      await pomeri(2_000);
      m.otkrivenTacan(31);
      m.otkrivenTacan(31);
      m.otkrivenTacan(33);
      sakrij();
      await pomeri(0);
      expect(poslato.at(-1)).toMatchObject({ vidjeniSlajdovi: [31, 32], najdaljiSlajd: 2, otkriveniTacni: [31, 33], slajdovaUkupno: 3 });

      prikazi();
      io.javi(s2, 0);
      io.javi(s1, 0.9);
      io.javi(s3, 1);
      await pomeri(2_000);
      m.otkrivenTacan(31);
      m.zavrsi();
      await pomeri(0);
      expect(poslato.at(-1)).toMatchObject({ vidjeniSlajdovi: [31, 32, 33], najdaljiSlajd: 3, otkriveniTacni: [31, 33] });
      expect(io.iskljucen).toBe(true);
    });

    it('visok slajd: viđen kad 2 s pokriva bar pola ekrana, iako mu je na ekranu manje od pola; bez rootBounds visina prozora', async () => {
      vi.stubGlobal('innerHeight', 1_000);
      const m = napravi(prezentacija());
      const ol = document.createElement('ol');
      ol.innerHTML = '<li data-slajd="41"></li><li data-slajd="42"></li><li data-slajd="43"></li>';
      const [s1, s2, s3] = Array.from(ol.children);
      m.posmatrajSlajdove(ol);
      const io = LazniPosmatrac.svi.at(-1)!;
      // 41: 3 000 px visok na ekranu od 800 px, vidi se 600 px = 20 % slajda, 75 % ekrana
      io.javi(s1, 0.2, { visinaPreseka: 600, visinaEkrana: 800 });
      await pomeri(2_000);
      io.javi(s1, 0, { visinaPreseka: 0, visinaEkrana: 800 });
      // 42: manje od pola slajda i manje od pola ekrana (399 od 800 px)
      io.javi(s2, 0.1, { visinaPreseka: 399, visinaEkrana: 800 });
      await pomeri(3_000);
      io.javi(s2, 0, { visinaPreseka: 0, visinaEkrana: 800 });
      // 43: rootBounds null, pa visina prozora (1 000 px): 500 px je tačno pola ekrana
      io.javi(s3, 0.1, { visinaPreseka: 500, visinaEkrana: null });
      await pomeri(2_000);
      m.zavrsi();
      await pomeri(0);
      expect(poslato.at(-1)).toMatchObject({ vidjeniSlajdovi: [41, 43], najdaljiSlajd: 3 });
    });

    it('slajd na ekranu dok je kartica skrivena se ne broji; posle povratka treba opet 2 s', async () => {
      const m = napravi(prezentacija());
      const ol = document.createElement('ol');
      ol.innerHTML = '<li data-slajd="31"></li>';
      document.body.appendChild(ol);
      m.posmatrajSlajdove(ol);
      const io = LazniPosmatrac.svi.at(-1)!;
      io.javi(ol.children[0], 1);
      await pomeri(1_000);
      sakrij();
      await pomeri(5_000);
      prikazi();
      await pomeri(1_500);
      m.otkrivenTacan(99);
      sakrij();
      await pomeri(0);
      expect(poslato.at(-1)).toMatchObject({ vidjeniSlajdovi: [] });
      prikazi();
      await pomeri(2_000);
      m.zavrsi();
      await pomeri(0);
      expect(poslato.at(-1)).toMatchObject({ vidjeniSlajdovi: [31], najdaljiSlajd: 1 });
    });

    it('liste najviše 200 id-jeva', async () => {
      const m = napravi({ vrsta: 'PREZENTACIJA', objekatId: 7, slajdovaUkupno: 250 });
      const ol = document.createElement('ol');
      ol.innerHTML = Array.from({ length: 250 }, (_, i) => `<li data-slajd="${1000 + i}"></li>`).join('');
      document.body.appendChild(ol);
      m.posmatrajSlajdove(ol);
      const io = LazniPosmatrac.svi.at(-1)!;
      Array.from(ol.children).forEach(li => io.javi(li, 1));
      for (let i = 0; i < 250; i++) {
        m.otkrivenTacan(1000 + i);
      }
      await pomeri(2_000);
      m.zavrsi();
      await pomeri(0);
      const s = poslato.at(-1)!;
      expect(s.vidjeniSlajdovi!.length).toBe(200);
      expect(s.otkriveniTacni!.length).toBe(200);
      expect(new Set(s.vidjeniSlajdovi).size).toBe(200);
    });

    it('slajd bez ispravnog id-ja se ne posmatra', () => {
      const m = napravi(prezentacija());
      const ol = document.createElement('ol');
      ol.innerHTML = '<li data-slajd="31"></li><li data-slajd="x"></li><li data-slajd="-2"></li><li data-slajd="1.5"></li>';
      m.posmatrajSlajdove(ol);
      expect(LazniPosmatrac.svi.at(-1)!.posmatrani.size).toBe(1);
    });

    it('ponovno posmatranje (lista ponovo nacrtana) ne gubi slajd koji je upravo prešao 2 s', async () => {
      const m = napravi(prezentacija());
      const ol = document.createElement('ol');
      ol.innerHTML = '<li data-slajd="31"></li>';
      m.posmatrajSlajdove(ol);
      await pomeri(500);
      LazniPosmatrac.svi.at(-1)!.javi(ol.children[0], 1);
      // Tikovi na 1 s i 2 s vide slajd 0,5 s i 1,5 s; ponovno posmatranje je na 2,1 s.
      await pomeri(2_100);
      m.posmatrajSlajdove(ol);
      m.zavrsi();
      await pomeri(0);
      expect(poslato.at(-1)).toMatchObject({ vidjeniSlajdovi: [31], najdaljiSlajd: 1 });
    });

    it('redni broj slajda broji samo prihvaćene [data-slajd] (neispravan id između ne pomera najdaljiSlajd)', async () => {
      const m = napravi(prezentacija());
      const ol = document.createElement('ol');
      ol.innerHTML = '<li data-slajd="31"></li><li data-slajd="x"></li><li data-slajd="33"></li>';
      m.posmatrajSlajdove(ol);
      LazniPosmatrac.svi.at(-1)!.javi(ol.children[2], 1);
      await pomeri(2_000);
      m.zavrsi();
      await pomeri(0);
      expect(poslato.at(-1)).toMatchObject({ vidjeniSlajdovi: [33], najdaljiSlajd: 2 });
    });

    it('bez IntersectionObserver-a posmatranje slajdova ne radi ništa, sažeci idu dalje', async () => {
      vi.stubGlobal('IntersectionObserver', undefined);
      const m = napravi(prezentacija());
      const ol = document.createElement('ol');
      ol.innerHTML = '<li data-slajd="31"></li>';
      expect(() => m.posmatrajSlajdove(ol)).not.toThrow();
      await pomeri(60_000);
      expect(brojevi()).toEqual([[0, 0], [60, 60]]);
    });
  });

  describe('skrivena strana i nova poseta', () => {
    it('skriveno kraće od 30 min: ista poseta, skriveno vreme nije aktivno, ukupno je sat od početka', async () => {
      napravi(prezentacija());
      await pomeri(10_000);
      sakrij();
      await pomeri(10 * MIN);
      prikazi();
      dodir();
      await pomeri(60_000);
      expect(brojevi()).toEqual([[0, 0], [10, 10], [70, 670]]);
      expect(new Set(poslato.map(p => p.poseta)).size).toBe(1);
    });

    it('povratak na karticu nije znak: alt-tab nazad bez unosa, aktivno ne raste', async () => {
      const m = napravi(prezentacija());
      await pomeri(3 * MIN);
      sakrij();
      await pomeri(MIN);
      prikazi();
      await pomeri(2 * MIN);
      m.zavrsi();
      await pomeri(0);
      expect(brojevi()).toEqual([[0, 0], [60, 60], [120, 120], [120, 180], [120, 360]]);
    });

    it('skrivenoPreko30MinNoviId: telefon zaključan preko noći, ujutru nova poseta; ukupno stare ne prelazi trenutak zaključavanja', async () => {
      const m = napravi(prezentacija());
      const ol = document.createElement('ol');
      ol.innerHTML = '<li data-slajd="31"></li>';
      m.posmatrajSlajdove(ol);
      LazniPosmatrac.svi.at(-1)!.javi(ol.children[0], 1);
      await pomeri(10_000);
      m.otkrivenTacan(31);
      sakrij();
      await pomeri(0);
      const stara = poslato[0].poseta;
      preskociVreme(9 * SAT);
      await pomeri(30 * MIN);
      vi.advanceTimersByTime(500);
      prikazi();
      await pomeri(0);
      const nova = poslato.at(-1)!;
      expect(nova.poseta).not.toBe(stara);
      expect(nova.poseta).toMatch(/^[A-Za-z0-9_-]{22}$/);
      expect(nova).toMatchObject({ aktivnoSekundi: 0, ukupnoSekundi: 0, vidjeniSlajdovi: [], najdaljiSlajd: 0, otkriveniTacni: [] });
      const stareSazetke = poslato.filter(p => p.poseta === stara);
      expect(brojevi(stareSazetke)).toEqual([[0, 0], [10, 10]]);
      expect(stareSazetke.at(-1)).toMatchObject({ vidjeniSlajdovi: [31], otkriveniTacni: [31] });

      await pomeri(61_000);
      const posle = poslato.filter(p => p.poseta === nova.poseta);
      expect(posle.length).toBe(2);
      expect(posle[1].aktivnoSekundi).toBeGreaterThan(0);
      expect(posle[1].aktivnoSekundi).toBeLessThanOrEqual(posle[1].ukupnoSekundi);
      expect(posle[1].vidjeniSlajdovi).toEqual([31]);
      expect(poslato.filter(p => p.poseta === stara).length).toBe(2);
    });

    it('laptop zatvoren bez visibilitychange (tajmeri stoje, kartica "vidljiva"): posle buđenja nova poseta, ukupno stare do poslednjeg tika', async () => {
      napravi(prezentacija());
      await pomeri(30_000);
      const stara = poslato[0].poseta;
      preskociVreme(9 * SAT);
      dodir();
      await pomeri(1_000);
      const stareSazetke = poslato.filter(p => p.poseta === stara);
      expect(brojevi(stareSazetke)).toEqual([[0, 0], [30, 30]]);
      const nova = poslato.filter(p => p.poseta !== stara);
      expect(nova.length).toBe(1);
      expect(nova[0]).toMatchObject({ aktivnoSekundi: 0, ukupnoSekundi: 0, vidjeniSlajdovi: [] });
      await pomeri(60_000);
      expect(poslato.filter(p => p.poseta === stara).length).toBe(2);
      expect(poslato.at(-1)!.poseta).toBe(nova[0].poseta);
    });

    it('laptop zatvoren, pa odmah zatvorena kartica (pagehide pre prvog tika): noć ne ulazi u ukupno stare posete', async () => {
      napravi(prezentacija());
      await pomeri(30_000);
      const stara = poslato[0].poseta;
      preskociVreme(9 * SAT);
      window.dispatchEvent(new Event('pagehide'));
      await pomeri(0);
      expect(brojevi()).toEqual([[0, 0], [30, 30]]);
      expect(new Set(poslato.map(p => p.poseta))).toEqual(new Set([stara]));
      // Strana je ostala živa (bfcache): prvi sledeći tik tek otvara novu posetu.
      await pomeri(1_000);
      expect(poslato.length).toBe(3);
      expect(poslato[2]).toMatchObject({ aktivnoSekundi: 0, ukupnoSekundi: 0 });
      expect(poslato[2].poseta).not.toBe(stara);
    });

    it('san preko 30 min pa zavrsi pre prvog tika: stara poseta je zatvorena, nova se ne otvara (nema praznog 0/0)', async () => {
      const m = napravi(prezentacija());
      await pomeri(30_000);
      preskociVreme(9 * SAT);
      m.zavrsi();
      await pomeri(0);
      expect(brojevi()).toEqual([[0, 0], [30, 30]]);
      expect(new Set(poslato.map(p => p.poseta)).size).toBe(1);
    });

    it('skriveno preko 30 min, povratak bez visibilitychange pa zavrsi: nova poseta se ne otvara', async () => {
      const m = napravi(prezentacija());
      await pomeri(10_000);
      sakrij();
      await pomeri(31 * MIN);
      vidljivost = 'visible';
      m.zavrsi();
      await pomeri(0);
      expect(brojevi()).toEqual([[0, 0], [10, 10]]);
      expect(new Set(poslato.map(p => p.poseta)).size).toBe(1);
    });

    it('kratak san (10 min) bez visibilitychange: ista poseta, a slajd sa ekrana ne postaje viđen dok sistem spava', async () => {
      const m = napravi(prezentacija());
      const ol = document.createElement('ol');
      ol.innerHTML = '<li data-slajd="31"></li>';
      m.posmatrajSlajdove(ol);
      await pomeri(29_000);
      LazniPosmatrac.svi.at(-1)!.javi(ol.children[0], 1);
      await pomeri(1_000);
      preskociVreme(10 * MIN);
      await pomeri(1_000);
      expect(new Set(poslato.map(p => p.poseta)).size).toBe(1);
      expect(poslato.at(-1)).toMatchObject({ aktivnoSekundi: 30, ukupnoSekundi: 30, vidjeniSlajdovi: [] });
      await pomeri(2_000);
      m.zavrsi();
      await pomeri(0);
      expect(poslato.at(-1)!.vidjeniSlajdovi).toEqual([31]);
    });

    it('ukupno ne ide unazad: pagehide između dva tika (bfcache), pa san bez visibilitychange', async () => {
      napravi(prezentacija());
      await pomeri(5_000);
      sakrij();
      preskociVreme(31 * MIN);
      await pomeri(500);
      prikazi();
      await pomeri(0);
      const nova = poslato.at(-1)!.poseta;
      // Poseta je počela pola sekunde pre tika: poslednji tik je na 29,5 s posete (ukupno 29), pagehide na 30,4 s (ukupno 30).
      await pomeri(30_000);
      await pomeri(400);
      window.dispatchEvent(new Event('pagehide'));
      preskociVreme(2 * SAT);
      await pomeri(1_000);
      const ukupni = poslato.filter(p => p.poseta === nova).map(p => p.ukupnoSekundi);
      expect(ukupni).toEqual([0, 30]);
    });

    it('strana napravljena u pozadini: početni sažetak ide, aktivno ne raste dok je skrivena', async () => {
      vidljivost = 'hidden';
      const m = napravi(prezentacija());
      await pomeri(5 * MIN);
      m.zavrsi();
      await pomeri(0);
      expect(brojevi()).toEqual([[0, 0]]);
    });
  });

  describe('server kaže stani (401, 403, 400, 404)', () => {
    it('posle401NeSaljeVise: ni na 60 s, ni na hidden, ni na pagehide, ni na zavrsi; tajmer stane', async () => {
      odgovorApija = false;
      const m = napravi(prezentacija());
      await pomeri(0);
      expect(poslato.length).toBe(1);
      expect(vi.getTimerCount()).toBe(0);
      dodir();
      await pomeri(3 * MIN);
      sakrij();
      window.dispatchEvent(new Event('pagehide'));
      prikazi();
      m.otkrivenTacan(31);
      m.zavrsi();
      await pomeri(0);
      expect(poslato.length).toBe(1);
    });

    it.each([400, 401, 403, 404])('pravi UcenjeApi, %s: merač ćuti, bez greške u konzoli i bez odbijenog obećanja', async status => {
      const lazniFetch = vi.fn(async () => ({ status, ok: false }) as Response);
      vi.stubGlobal('fetch', lazniFetch);
      const greske = vi.spyOn(console, 'error');
      try {
        const m = napravi(prezentacija(), new UcenjeApi());
        await pomeri(0);
        dodir();
        await pomeri(3 * MIN);
        sakrij();
        window.dispatchEvent(new Event('pagehide'));
        m.zavrsi();
        await pomeri(0);
        expect(lazniFetch).toHaveBeenCalledTimes(1);
        expect(greske).not.toHaveBeenCalled();
      } finally {
        greske.mockRestore();
      }
    });

    it('pravi UcenjeApi, 500 pa 204: merač nastavlja, sledeći sažetak je zbirni', async () => {
      const statusi = [500, 204, 204];
      const lazniFetch = vi.fn(async () => ({ status: statusi.shift() ?? 204, ok: true }) as Response);
      vi.stubGlobal('fetch', lazniFetch);
      napravi(prezentacija(), new UcenjeApi());
      await pomeri(60_000);
      expect(lazniFetch).toHaveBeenCalledTimes(2);
      const telo = JSON.parse((lazniFetch.mock.calls[1] as unknown as [URL, RequestInit])[1].body as string) as SazetakPosete;
      expect(telo).toMatchObject({ aktivnoSekundi: 60, ukupnoSekundi: 60 });
    });

    it.each([
      ['baci sinhrono', () => { throw new Error('pad'); }],
      ['vrati odbijeno obećanje', () => Promise.reject(new Error('pad'))],
    ])('API koji %s ne ruši merač', async (_opis, pad: () => Promise<boolean>) => {
      let prvi = true;
      const a: UcenjeApi = {
        posaljiPosetu: vi.fn((t: SazetakPosete) => {
          if (prvi) {
            prvi = false;
            return pad();
          }
          poslato.push(t);
          return Promise.resolve(true);
        }),
        javiDogadjaj: vi.fn(async () => true),
      };
      napravi(prezentacija(), a);
      await pomeri(60_000);
      expect(brojevi()).toEqual([[60, 60]]);
    });
  });

  describe('HTML materijal, režim i telo po vrsti', () => {
    it('HTML: ulazak fokusa u okvir (blur prozora, aktivan je okvir) je znak, pa još 2 min; neprekidan fokus nije; telo bez slajdova', async () => {
      const okvir = document.createElement('iframe');
      document.body.appendChild(okvir);
      vi.spyOn(document, 'hasFocus').mockReturnValue(true);
      const m = napravi({ vrsta: 'HTML', objekatId: 12, okvir: () => okvir });
      await pomeri(5 * MIN);
      okvir.focus();
      expect(document.activeElement).toBe(okvir);
      window.dispatchEvent(new Event('blur'));
      await pomeri(5 * MIN);
      m.zavrsi();
      await pomeri(0);
      expect(poslato.at(-1)).toEqual({
        poseta: expect.any(String), vrsta: 'HTML', objekatId: 12, aktivnoSekundi: 240, ukupnoSekundi: 600, rezim: 'PREGLEDAC',
      });
      expect(Object.keys(poslato[0]).sort()).toEqual(['aktivnoSekundi', 'objekatId', 'poseta', 'rezim', 'ukupnoSekundi', 'vrsta']);
    });

    it('HTML: pregledač pomeri fokus u okvir tek posle blur-a: provera još jednom odmah posle', async () => {
      const okvir = document.createElement('iframe');
      document.body.appendChild(okvir);
      vi.spyOn(document, 'hasFocus').mockReturnValue(true);
      const m = napravi({ vrsta: 'HTML', objekatId: 12, okvir: () => okvir });
      await pomeri(5 * MIN);
      window.dispatchEvent(new Event('blur'));
      okvir.focus();
      await pomeri(5 * MIN);
      m.zavrsi();
      await pomeri(0);
      expect(poslato.at(-1)).toMatchObject({ aktivnoSekundi: 240, ukupnoSekundi: 600 });
    });

    it('HTML: blur kad prozor nema fokus (druga aplikacija) ili fokus nije u okviru nije znak', async () => {
      const okvir = document.createElement('iframe');
      document.body.appendChild(okvir);
      const fokus = vi.spyOn(document, 'hasFocus').mockReturnValue(true);
      const m = napravi({ vrsta: 'HTML', objekatId: 12, okvir: () => okvir });
      await pomeri(5 * MIN);
      window.dispatchEvent(new Event('blur'));
      okvir.focus();
      fokus.mockReturnValue(false);
      window.dispatchEvent(new Event('blur'));
      await pomeri(5 * MIN);
      m.zavrsi();
      await pomeri(0);
      expect(poslato.at(-1)).toMatchObject({ aktivnoSekundi: 120, ukupnoSekundi: 600 });
    });

    it('HTML: okvir() koji baci ne ruši merač i ne piše u konzolu', async () => {
      const greska = vi.spyOn(console, 'error');
      const m = napravi({ vrsta: 'HTML', objekatId: 12, okvir: () => { throw new Error('nema okvira'); } });
      window.dispatchEvent(new Event('blur'));
      await pomeri(60_000);
      dodir();
      window.dispatchEvent(new Event('blur'));
      await pomeri(60_000);
      m.zavrsi();
      await pomeri(0);
      expect(brojevi()).toEqual([[0, 0], [60, 60], [120, 120]]);
      expect(greska).not.toHaveBeenCalled();
    });

    it.each(['VEZBANJE', 'REZULTAT_TESTA'] as const)('%s: telo bez slajdova', async vrsta => {
      napravi({ vrsta, objekatId: 5 });
      await pomeri(0);
      expect(Object.keys(poslato[0]).sort()).toEqual(['aktivnoSekundi', 'objekatId', 'poseta', 'rezim', 'ukupnoSekundi', 'vrsta']);
      expect(poslato[0].vrsta).toBe(vrsta);
    });

    it('instalirana aplikacija (display-mode: standalone): režim APLIKACIJA', async () => {
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(display-mode: standalone)', media: q }));
      napravi(prezentacija());
      await pomeri(0);
      expect(poslato[0].rezim).toBe('APLIKACIJA');
    });

    it('iPhone sa početnog ekrana (navigator.standalone): režim APLIKACIJA', async () => {
      Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
      try {
        napravi(prezentacija());
        await pomeri(0);
        expect(poslato[0].rezim).toBe('APLIKACIJA');
      } finally {
        delete (navigator as unknown as Record<string, unknown>)['standalone'];
      }
    });
  });

  describe('kraj (DestroyRef i zavrsi)', () => {
    it('uništenje strane (SPA navigacija) šalje sažetak ako se nešto promenilo i skida sve slušaoce', async () => {
      const dodatoD = vi.spyOn(document, 'addEventListener');
      const dodatoW = vi.spyOn(window, 'addEventListener');
      const skinutoD = vi.spyOn(document, 'removeEventListener');
      const skinutoW = vi.spyOn(window, 'removeEventListener');
      const m = napravi(prezentacija());
      const ol = document.createElement('ol');
      ol.innerHTML = '<li data-slajd="31"></li>';
      m.posmatrajSlajdove(ol);
      await pomeri(30_000);
      ref.unisti();
      await pomeri(0);
      expect(brojevi()).toEqual([[0, 0], [30, 30]]);
      expect(LazniPosmatrac.svi.at(-1)!.iskljucen).toBe(true);
      const kljuc = (c: unknown[]) => `${String(c[0])}|${c[1] === undefined ? '' : 'f'}`;
      expect(skinutoD.mock.calls.length).toBe(dodatoD.mock.calls.length);
      expect(skinutoW.mock.calls.length).toBe(dodatoW.mock.calls.length);
      for (const [dodato, skinuto] of [[dodatoD, skinutoD], [dodatoW, skinutoW]] as const) {
        for (const c of dodato.mock.calls) {
          expect(skinuto.mock.calls.some(s => s[0] === c[0] && s[1] === c[1]
            && (s[2] as EventListenerOptions | undefined)?.capture === (c[2] as AddEventListenerOptions | undefined)?.capture), kljuc(c)).toBe(true);
        }
      }
      dodir();
      sakrij();
      window.dispatchEvent(new Event('pagehide'));
      await pomeri(2 * MIN);
      m.zavrsi();
      await pomeri(0);
      expect(poslato.length).toBe(2);
    });

    it('merač koji stane (zavrsi, server kaže stani) se odjavljuje sa DestroyRef-a: strana koja pravi nove merače ne drži stare', async () => {
      const prvi = napravi(prezentacija());
      expect(ref.brojPovratnih).toBe(1);
      prvi.zavrsi();
      expect(ref.brojPovratnih).toBe(0);

      odgovorApija = false;
      napravi(prezentacija());
      expect(ref.brojPovratnih).toBe(1);
      await pomeri(0);
      expect(ref.brojPovratnih, 'posle "stani" servera').toBe(0);

      odgovorApija = true;
      napravi(prezentacija());
      await pomeri(30_000);
      ref.unisti();
      await pomeri(0);
      expect(brojevi().at(-1), 'živ merač i dalje šalje sažetak pri uništenju strane').toEqual([30, 30]);
    });

    it('zavrsi bez promene od poslednjeg sažetka ne šalje ništa; drugi poziv ne radi ništa', async () => {
      const m = napravi(prezentacija());
      m.zavrsi();
      m.zavrsi();
      await pomeri(0);
      expect(poslato.length).toBe(1);
    });

    it('DestroyRef već uništen (strana napuštena pre učitavanja): merač ne radi ništa', async () => {
      const dodato = vi.spyOn(document, 'addEventListener');
      ref.unisti();
      const m = napravi(prezentacija());
      m.posmatrajSlajdove(document.body);
      m.otkrivenTacan(1);
      await pomeri(2 * MIN);
      expect(poslato.length).toBe(0);
      expect(dodato).not.toHaveBeenCalled();
      expect(LazniPosmatrac.svi.length).toBe(0);
    });

    it('bez document-a (van pregledača) merač ne radi ništa i ne baca', async () => {
      vi.stubGlobal('document', undefined);
      let m: PracenjePosete | undefined;
      expect(() => { m = napravi(prezentacija()); }).not.toThrow();
      expect(() => { m!.otkrivenTacan(1); m!.zavrsi(); }).not.toThrow();
      vi.unstubAllGlobals();
      await pomeri(2 * MIN);
      expect(poslato.length).toBe(0);
    });
  });
});
