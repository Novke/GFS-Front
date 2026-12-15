import { afterEach, describe, expect, it, vi } from 'vitest';

import { EKRAN_ODGOVOR_MS, KanalEkrana, ekranOtvoren, ekranPredavanja, kanalEkrana, procitajPoruku } from './kanal-ekrana';

describe('kanal Ekrana', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('ime kanala i putanja Ekrana', () => {
    expect(kanalEkrana(17)).toBe('gfs-ekran-17');
    expect(ekranPredavanja(17)).toBe('predavanja/17/ekran');
  });

  it('čita samo poznate oblike poruka', () => {
    expect(procitajPoruku({ tip: 'izvodjenje', id: 5 })).toEqual({ tip: 'izvodjenje', id: 5 });
    expect(procitajPoruku({ tip: 'tabla', prikazana: false })).toEqual({ tip: 'tabla', prikazana: false });
    expect(procitajPoruku({ tip: 'pitaj', visak: 1 })).toEqual({ tip: 'pitaj' });
    expect(procitajPoruku({ tip: 'izvodjenje', id: 5, odgovor: true })).toEqual({ tip: 'izvodjenje', id: 5, odgovor: true });
    expect(procitajPoruku({ tip: 'izvodjenje', id: 5, odgovor: 'da' })).toEqual({ tip: 'izvodjenje', id: 5 });
    expect(procitajPoruku({ tip: 'ima-ekrana' })).toEqual({ tip: 'ima-ekrana' });
    expect(procitajPoruku({ tip: 'ekran', id: 3 })).toEqual({ tip: 'ekran' });
    for (const lose of [null, 'pitaj', 5, {}, { tip: 'x' }, { tip: 'izvodjenje' }, { tip: 'izvodjenje', id: '5' },
      { tip: 'izvodjenje', id: 0 }, { tip: 'izvodjenje', id: 1.5 }, { tip: 'tabla' }, { tip: 'tabla', prikazana: 'da' }]) {
      expect(procitajPoruku(lose)).toBeNull();
    }
  });

  it('bez BroadcastChannel-a ništa ne radi i ne baca', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    const k = new KanalEkrana(3);
    const cb = vi.fn();
    k.naPoruku(cb);
    k.posalji({ tip: 'pitaj' });
    k.zatvori();
    expect(cb).not.toHaveBeenCalled();
  });

  it('prosleđuje ispravne poruke, a odbacuje loše; posle zatvaranja posalji ne baca', () => {
    const slusaoci: ((e: MessageEvent) => void)[] = [];
    const poslato: unknown[] = [];
    class LazniKanal {
      constructor(readonly ime: string) {}
      postMessage(p: unknown) { poslato.push(p); }
      addEventListener(_t: string, cb: (e: MessageEvent) => void) { slusaoci.push(cb); }
      close() { /* ništa */ }
    }
    vi.stubGlobal('BroadcastChannel', LazniKanal);
    const k = new KanalEkrana(3);
    const cb = vi.fn();
    k.naPoruku(cb);
    slusaoci[0]({ data: { tip: 'tabla', prikazana: true } } as MessageEvent);
    slusaoci[0]({ data: { tip: 'tabla' } } as MessageEvent);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith({ tip: 'tabla', prikazana: true });
    k.posalji({ tip: 'izvodjenje', id: 9 });
    expect(poslato).toEqual([{ tip: 'izvodjenje', id: 9 }]);
    k.zatvori();
    expect(() => k.posalji({ tip: 'pitaj' })).not.toThrow();
    expect(poslato).toHaveLength(1);
  });

  describe('ekranOtvoren', () => {
    /** Kao BroadcastChannel: poruka ide odmah drugim otvorenim kanalima istog imena (`core` ne uvozi lažnjak iz `features`). */
    class LazniKanal {
      static otvoreni: LazniKanal[] = [];
      private readonly slusaoci: ((e: MessageEvent) => void)[] = [];
      constructor(readonly name: string) { LazniKanal.otvoreni.push(this); }
      addEventListener(_t: string, cb: (e: MessageEvent) => void) { this.slusaoci.push(cb); }
      postMessage(data: unknown) {
        for (const k of LazniKanal.otvoreni) if (k !== this && k.name === this.name) k.slusaoci.forEach(cb => cb({ data } as MessageEvent));
      }
      close() { LazniKanal.otvoreni = LazniKanal.otvoreni.filter(k => k !== this); }
    }
    afterEach(() => vi.useRealTimers());

    it('Ekran odgovori: true, i kanal pitanja se zatvara', async () => {
      LazniKanal.otvoreni = [];
      vi.stubGlobal('BroadcastChannel', LazniKanal);
      const ekran = new LazniKanal('gfs-ekran-3');
      ekran.addEventListener('message', e => {
        if ((e.data as { tip: string }).tip === 'ima-ekrana') ekran.postMessage({ tip: 'ekran' });
      });
      await expect(ekranOtvoren(3)).resolves.toBe(true);
      expect(LazniKanal.otvoreni).toEqual([ekran]);
    });

    it('niko ne odgovori (ili Ekran drugog predavanja): false posle čekanja', async () => {
      vi.useFakeTimers();
      LazniKanal.otvoreni = [];
      vi.stubGlobal('BroadcastChannel', LazniKanal);
      const drugi = new LazniKanal('gfs-ekran-4');
      drugi.addEventListener('message', () => drugi.postMessage({ tip: 'ekran' }));
      let ishod: boolean | null = null;
      void ekranOtvoren(3).then(o => (ishod = o));
      await vi.advanceTimersByTimeAsync(EKRAN_ODGOVOR_MS - 1);
      expect(ishod).toBeNull();
      await vi.advanceTimersByTimeAsync(1);
      expect(ishod).toBe(false);
      expect(LazniKanal.otvoreni).toEqual([drugi]);
    });

    it('bez BroadcastChannel-a: false', async () => {
      vi.useFakeTimers();
      vi.stubGlobal('BroadcastChannel', undefined);
      const p = ekranOtvoren(3);
      await vi.advanceTimersByTimeAsync(EKRAN_ODGOVOR_MS);
      await expect(p).resolves.toBe(false);
    });
  });
});
