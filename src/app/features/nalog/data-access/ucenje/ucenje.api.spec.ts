import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SazetakPosete, UcenjeApi } from './ucenje.api';

const SAZETAK: SazetakPosete = {
  poseta: 'abcdefghijklmnopqrstuv',
  vrsta: 'PREZENTACIJA',
  objekatId: 7,
  aktivnoSekundi: 60,
  ukupnoSekundi: 75,
  slajdovaUkupno: 3,
  vidjeniSlajdovi: [31, 32],
  najdaljiSlajd: 2,
  otkriveniTacni: [31],
  rezim: 'PREGLEDAC',
};

describe('UcenjeApi (fetch sa keepalive, bez HttpClient-a i bez snackbara)', () => {
  let api: UcenjeApi;
  let lazniFetch: ReturnType<typeof vi.fn>;
  let greske: ReturnType<typeof vi.spyOn>;

  const odgovori = (status: number) => lazniFetch.mockResolvedValue({ status, ok: status >= 200 && status < 300 } as Response);

  beforeEach(() => {
    api = new UcenjeApi();
    lazniFetch = vi.fn();
    vi.stubGlobal('fetch', lazniFetch);
    greske = vi.spyOn(console, 'error');
  });
  afterEach(() => {
    expect(greske).not.toHaveBeenCalled();
    greske.mockRestore();
    vi.unstubAllGlobals();
  });

  describe('posaljiPosetu', () => {
    it('POST na api/public/nalog/poseta u odnosu na base href, JSON telo, keepalive, isti origin', async () => {
      odgovori(204);
      await api.posaljiPosetu(SAZETAK);
      expect(lazniFetch).toHaveBeenCalledTimes(1);
      const [url, opcije] = lazniFetch.mock.calls[0] as [URL, RequestInit];
      expect(String(url)).toBe(new URL('api/public/nalog/poseta', document.baseURI).href);
      expect(opcije).toEqual({
        method: 'POST',
        keepalive: true,
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(SAZETAK),
      });
    });

    it.each([200, 204])('%s: true (merač nastavlja)', async status => {
      odgovori(status);
      await expect(api.posaljiPosetu(SAZETAK)).resolves.toBe(true);
    });

    it.each([500, 502, 503])('%s: true (sledeći zbirni sažetak je ponovni pokušaj)', async status => {
      odgovori(status);
      await expect(api.posaljiPosetu(SAZETAK)).resolves.toBe(true);
    });

    it('greška mreže: true, bez izuzetka', async () => {
      lazniFetch.mockRejectedValue(new TypeError('Failed to fetch'));
      await expect(api.posaljiPosetu(SAZETAK)).resolves.toBe(true);
    });

    it.each([
      [400, 'neispravno telo'],
      [401, 'istekla sesija ili odjava'],
      [403, 'kolačić nastavnika ili računar u učionici'],
      [404, 'backend bez putanje'],
    ])('%s (%s): false, merač staje', async status => {
      odgovori(status);
      await expect(api.posaljiPosetu(SAZETAK)).resolves.toBe(false);
    });

    it('fetch baci sinhrono: true, bez izuzetka', async () => {
      lazniFetch.mockImplementation(() => { throw new TypeError('keepalive'); });
      await expect(api.posaljiPosetu(SAZETAK)).resolves.toBe(true);
    });

    it('pregledač bez fetch-a: false, bez izuzetka', async () => {
      vi.stubGlobal('fetch', undefined);
      await expect(api.posaljiPosetu(SAZETAK)).resolves.toBe(false);
    });
  });

  describe('javiDogadjaj', () => {
    it('POST na api/public/nalog/dogadjaj, telo bez detalja kad ga nema', async () => {
      odgovori(204);
      await api.javiDogadjaj('APLIKACIJA');
      const [url, opcije] = lazniFetch.mock.calls[0] as [URL, RequestInit];
      expect(String(url)).toBe(new URL('api/public/nalog/dogadjaj', document.baseURI).href);
      expect(opcije).toEqual({
        method: 'POST',
        keepalive: true,
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vrsta: 'APLIKACIJA' }),
      });
    });

    it('detalj ide u telo', async () => {
      odgovori(204);
      await api.javiDogadjaj('OBAVESTENJE_DODIR', 'otkazan_cas');
      const opcije = lazniFetch.mock.calls[0][1] as RequestInit;
      expect(JSON.parse(opcije.body as string)).toEqual({ vrsta: 'OBAVESTENJE_DODIR', detalj: 'otkazan_cas' });
    });

    it('204: true', async () => {
      odgovori(204);
      await expect(api.javiDogadjaj('APLIKACIJA_INSTALIRANA')).resolves.toBe(true);
    });

    it.each([400, 401, 403, 404, 500])('%s: false, bez izuzetka', async status => {
      odgovori(status);
      await expect(api.javiDogadjaj('APLIKACIJA')).resolves.toBe(false);
    });

    it('greška mreže: false, bez izuzetka', async () => {
      lazniFetch.mockRejectedValue(new TypeError('Failed to fetch'));
      await expect(api.javiDogadjaj('APLIKACIJA')).resolves.toBe(false);
    });

    it('pregledač bez fetch-a: false, bez izuzetka', async () => {
      vi.stubGlobal('fetch', undefined);
      await expect(api.javiDogadjaj('APLIKACIJA')).resolves.toBe(false);
    });
  });
});
