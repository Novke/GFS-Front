import { afterEach, describe, expect, it, vi } from 'vitest';

import { KanalEkrana, ekranPredavanja, kanalEkrana, procitajPoruku } from './kanal-ekrana';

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
});
