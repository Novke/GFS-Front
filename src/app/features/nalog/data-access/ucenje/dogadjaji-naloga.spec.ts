import type { DestroyRef } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  javiAplikaciju, KLJUC_DANA_APLIKACIJE, lokalniDan, slusajInstalaciju, zaboraviUcitavanjeZaTest,
} from './dogadjaji-naloga';

type Odgovor = boolean | Promise<boolean>;

function laznaApi(odgovor: () => Odgovor = () => true) {
  return { javiDogadjaj: vi.fn<(vrsta: string, detalj?: string) => Promise<boolean>>(() => Promise.resolve(odgovor())) };
}

/** `localStorage` ovog uređaja (Map), ili skladište koje baca (privatni prozor sa zabranom). */
function skladiste(baca = false) {
  const m = new Map<string, string>();
  return {
    m,
    getItem: vi.fn((k: string) => {
      if (baca) {
        throw new DOMException('zabranjeno', 'SecurityError');
      }
      return m.get(k) ?? null;
    }),
    setItem: vi.fn((k: string, v: string) => {
      if (baca) {
        throw new DOMException('zabranjeno', 'SecurityError');
      }
      m.set(k, v);
    }),
  };
}

/** `display-mode: standalone` (Android, računar); jsdom nema `matchMedia`. */
function uAplikaciji(da: boolean): void {
  vi.stubGlobal('matchMedia', (upit: string) => ({ matches: da && upit === '(display-mode: standalone)', media: upit }));
}

/** Lažni `DestroyRef` (merač i slušaoci ga samo pitaju i prijavljuju se). */
function lazniDestroyRef() {
  const kraj: (() => void)[] = [];
  const ref = {
    destroyed: false,
    onDestroy: (fn: () => void) => {
      kraj.push(fn);
      return () => undefined;
    },
  };
  return {
    ref: ref as unknown as DestroyRef,
    unisti: () => {
      ref.destroyed = true;
      kraj.splice(0).forEach(fn => fn());
    },
  };
}

const DAN_1_JUTRO = new Date(2026, 11, 10, 8, 15);
const DAN_1_VECE = new Date(2026, 11, 10, 23, 59);
const DAN_2_RANO = new Date(2026, 11, 11, 0, 5);

/** Podaci o učenju (spec 4.1): `APLIKACIJA` najviše jednom dnevno po uređaju i `APLIKACIJA_INSTALIRANA` na `appinstalled`. */
describe('dogadjaji naloga', () => {
  beforeEach(() => zaboraviUcitavanjeZaTest());

  afterEach(() => {
    vi.unstubAllGlobals();
    delete (navigator as Navigator & { standalone?: boolean }).standalone;
    localStorage.removeItem(KLJUC_DANA_APLIKACIJE);
    zaboraviUcitavanjeZaTest();
  });

  it('lokalniDan: lokalni kalendarski dan (ne UTC), sa vodećim nulama', () => {
    expect(lokalniDan(new Date(2026, 0, 5, 0, 0))).toBe('2026-01-05');
    expect(lokalniDan(DAN_1_VECE)).toBe('2026-12-10');
    expect(lokalniDan(DAN_2_RANO)).toBe('2026-12-11');
  });

  it('javiAplikaciju jednom dnevno: prvi put šalje i pamti lokalni dan, isti dan više ne, sledeći dan ponovo', async () => {
    uAplikaciji(true);
    const api = laznaApi();
    const s = skladiste();
    expect(await javiAplikaciju(api, DAN_1_JUTRO, s)).toBe(true);
    expect(api.javiDogadjaj.mock.calls).toEqual([['APLIKACIJA']]);
    expect(s.m.get(KLJUC_DANA_APLIKACIJE)).toBe('2026-12-10');

    expect(await javiAplikaciju(api, DAN_1_VECE, s)).toBe(false);
    // novo učitavanje strane istog dana: dan iz skladišta važi
    zaboraviUcitavanjeZaTest();
    expect(await javiAplikaciju(api, DAN_1_VECE, s)).toBe(false);
    expect(api.javiDogadjaj).toHaveBeenCalledTimes(1);

    expect(await javiAplikaciju(api, DAN_2_RANO, s)).toBe(true);
    expect(api.javiDogadjaj).toHaveBeenCalledTimes(2);
    expect(s.m.get(KLJUC_DANA_APLIKACIJE)).toBe('2026-12-11');
  });

  it('van standalone ne javlja (obična kartica pregledača), i ne dira skladište', async () => {
    uAplikaciji(false);
    const api = laznaApi();
    const s = skladiste();
    expect(await javiAplikaciju(api, DAN_1_JUTRO, s)).toBe(false);
    expect(api.javiDogadjaj).not.toHaveBeenCalled();
    expect(s.getItem).not.toHaveBeenCalled();
    expect(s.setItem).not.toHaveBeenCalled();
  });

  it('jsdom bez matchMedia i bez navigator.standalone: nije aplikacija', async () => {
    const api = laznaApi();
    expect(await javiAplikaciju(api, DAN_1_JUTRO, skladiste())).toBe(false);
    expect(api.javiDogadjaj).not.toHaveBeenCalled();
  });

  it('iPhone sa početnog ekrana (navigator.standalone) javlja', async () => {
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    const api = laznaApi();
    expect(await javiAplikaciju(api, DAN_1_JUTRO, skladiste())).toBe(true);
    expect(api.javiDogadjaj).toHaveBeenCalledWith('APLIKACIJA');
  });

  it('server nije primio (401 pre prijave, 5xx, mreža): dan se ne pamti, sledeći poziv ponovo šalje', async () => {
    uAplikaciji(true);
    let primljeno = false;
    const api = laznaApi(() => primljeno);
    const s = skladiste();
    expect(await javiAplikaciju(api, DAN_1_JUTRO, s)).toBe(false);
    expect(s.m.has(KLJUC_DANA_APLIKACIJE)).toBe(false);
    primljeno = true;
    expect(await javiAplikaciju(api, DAN_1_JUTRO, s)).toBe(true);
    expect(api.javiDogadjaj).toHaveBeenCalledTimes(2);
    expect(s.m.get(KLJUC_DANA_APLIKACIJE)).toBe('2026-12-10');
  });

  it('API koji ipak baci ili odbije: false, bez izuzetka', async () => {
    uAplikaciji(true);
    const baca = { javiDogadjaj: vi.fn(() => { throw new Error('x'); }) };
    expect(await javiAplikaciju(baca, DAN_1_JUTRO, skladiste())).toBe(false);
    const odbija = { javiDogadjaj: vi.fn(() => Promise.reject(new Error('y'))) };
    expect(await javiAplikaciju(odbija, DAN_1_JUTRO, skladiste())).toBe(false);
  });

  it('skladište ne radi (privatni prozor): greška se guta, šalje se, ali najviše jednom po učitavanju strane', async () => {
    uAplikaciji(true);
    const api = laznaApi();
    const s = skladiste(true);
    expect(await javiAplikaciju(api, DAN_1_JUTRO, s)).toBe(true);
    expect(await javiAplikaciju(api, DAN_1_VECE, s)).toBe(false);
    // ni sledećeg dana u istom učitavanju: bez skladišta granica je učitavanje strane
    expect(await javiAplikaciju(api, DAN_2_RANO, s)).toBe(false);
    expect(api.javiDogadjaj).toHaveBeenCalledTimes(1);
    // novo učitavanje strane: bez skladišta nema pamćenja, pa ponovo
    zaboraviUcitavanjeZaTest();
    expect(await javiAplikaciju(api, DAN_1_VECE, s)).toBe(true);
    expect(api.javiDogadjaj).toHaveBeenCalledTimes(2);
  });

  it('bez skladišta (null) isto: jednom po učitavanju strane', async () => {
    uAplikaciji(true);
    const api = laznaApi();
    expect(await javiAplikaciju(api, DAN_1_JUTRO, null)).toBe(true);
    expect(await javiAplikaciju(api, DAN_1_JUTRO, null)).toBe(false);
    expect(await javiAplikaciju(api, DAN_2_RANO, null)).toBe(false);
    expect(api.javiDogadjaj).toHaveBeenCalledTimes(1);
  });

  it('dva poziva dok prvi čeka odgovor: jedan zahtev', async () => {
    uAplikaciji(true);
    let pusti!: (v: boolean) => void;
    const api = { javiDogadjaj: vi.fn(() => new Promise<boolean>(r => (pusti = r))) };
    const s = skladiste();
    const prvi = javiAplikaciju(api, DAN_1_JUTRO, s);
    const drugi = javiAplikaciju(api, DAN_1_JUTRO, s);
    pusti(true);
    expect(await Promise.all([prvi, drugi])).toEqual([true, false]);
    expect(api.javiDogadjaj).toHaveBeenCalledTimes(1);
  });

  it('podrazumevano skladište je localStorage ovog uređaja', async () => {
    uAplikaciji(true);
    const api = laznaApi();
    expect(await javiAplikaciju(api, DAN_1_JUTRO)).toBe(true);
    expect(localStorage.getItem(KLJUC_DANA_APLIKACIJE)).toBe('2026-12-10');
  });

  it('appinstalled javlja APLIKACIJA_INSTALIRANA (bez detalja); posle uništenja slušalac je skinut', async () => {
    const api = laznaApi();
    const d = lazniDestroyRef();
    slusajInstalaciju(api, d.ref);
    window.dispatchEvent(new Event('appinstalled'));
    expect(api.javiDogadjaj.mock.calls).toEqual([['APLIKACIJA_INSTALIRANA']]);
    d.unisti();
    window.dispatchEvent(new Event('appinstalled'));
    expect(api.javiDogadjaj).toHaveBeenCalledTimes(1);
  });

  it('slusajInstalaciju sa već uništenim DestroyRef ne sluša ništa; API koji baci ne obara događaj', () => {
    const api = laznaApi();
    const d = lazniDestroyRef();
    d.unisti();
    slusajInstalaciju(api, d.ref);
    window.dispatchEvent(new Event('appinstalled'));
    expect(api.javiDogadjaj).not.toHaveBeenCalled();

    const baca = { javiDogadjaj: vi.fn(() => { throw new Error('x'); }) };
    const d2 = lazniDestroyRef();
    slusajInstalaciju(baca, d2.ref);
    expect(() => window.dispatchEvent(new Event('appinstalled'))).not.toThrow();
    expect(baca.javiDogadjaj).toHaveBeenCalledTimes(1);
    d2.unisti();
  });
});
