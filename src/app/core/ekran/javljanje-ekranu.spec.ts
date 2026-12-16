import { ApplicationRef, createEnvironmentInjector, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { JavljanjeEkranu, javljajEkranu } from './javljanje-ekranu';

/** Kao BroadcastChannel: poruka ide odmah drugim otvorenim kanalima istog imena. */
class LazniKanal {
  static otvoreni: LazniKanal[] = [];
  private readonly slusaoci: ((e: MessageEvent) => void)[] = [];
  constructor(readonly name: string) { LazniKanal.otvoreni.push(this); }
  addEventListener(_t: string, cb: (e: MessageEvent) => void) { this.slusaoci.push(cb); }
  postMessage(data: unknown) {
    const kopija = JSON.parse(JSON.stringify(data)) as unknown;
    for (const k of LazniKanal.otvoreni) if (k !== this && k.name === this.name) k.slusaoci.forEach(cb => cb({ data: kopija } as MessageEvent));
  }
  close() { LazniKanal.otvoreni = LazniKanal.otvoreni.filter(k => k !== this); }
}

describe('javljajEkranu', () => {
  let primljeno: unknown[];
  let ekran: LazniKanal;
  let skriven = false;

  beforeEach(() => {
    LazniKanal.otvoreni = [];
    vi.stubGlobal('BroadcastChannel', LazniKanal);
    skriven = false;
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => skriven);
    primljeno = [];
    ekran = new LazniKanal('gfs-ekran-17');
    ekran.addEventListener('message', e => primljeno.push(e.data));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function pokreni(j: JavljanjeEkranu | null) {
    TestBed.runInInjectionContext(() => javljajEkranu(signal(j)));
    TestBed.tick();
  }

  it('odmah javi; na „pitaj” izvođenje ide kao odgovor (ne menja izbor na Ekranu)', () => {
    pokreni({ predavanjeId: 17, poruka: { tip: 'izvodjenje', id: 5 } });
    expect(primljeno).toEqual([{ tip: 'izvodjenje', id: 5 }]);
    ekran.postMessage({ tip: 'pitaj' });
    expect(primljeno.at(-1)).toEqual({ tip: 'izvodjenje', id: 5, odgovor: true });
  });

  it('tabla na „pitaj” šalje svoju poruku bez izmene', () => {
    pokreni({ predavanjeId: 17, poruka: { tip: 'tabla', prikazana: true } });
    ekran.postMessage({ tip: 'pitaj' });
    expect(primljeno).toEqual([{ tip: 'tabla', prikazana: true }, { tip: 'tabla', prikazana: true }]);
  });

  it('fokus prozora i povratak kartice ponovo javljaju (konzola koju nastavnik koristi ide na Ekran); skriven prozor ne', () => {
    pokreni({ predavanjeId: 17, poruka: { tip: 'izvodjenje', id: 5 } });
    primljeno.length = 0;
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(primljeno).toEqual([{ tip: 'izvodjenje', id: 5 }, { tip: 'izvodjenje', id: 5 }]);
    skriven = true;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(primljeno).toHaveLength(2);
  });

  it('klik ili taster u prozoru ponovo javljaju i bez događaja fokusa, najviše jednom u sekundi', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      pokreni({ predavanjeId: 17, poruka: { tip: 'izvodjenje', id: 5 } });
      primljeno.length = 0;
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      expect(primljeno).toEqual([{ tip: 'izvodjenje', id: 5 }]);
      vi.advanceTimersByTime(999);
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      expect(primljeno).toHaveLength(1);
      vi.advanceTimersByTime(1);
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      expect(primljeno).toEqual([{ tip: 'izvodjenje', id: 5 }, { tip: 'izvodjenje', id: 5 }]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('posle uništenja klik i taster ne šalju ništa', () => {
    const ref = TestBed.inject(ApplicationRef);
    const inj = createEnvironmentInjector([], ref.injector);
    runInInjectionContext(inj, () => javljajEkranu(signal<JavljanjeEkranu | null>({ predavanjeId: 17, poruka: { tip: 'izvodjenje', id: 5 } })));
    TestBed.tick();
    inj.destroy();
    primljeno.length = 0;
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(primljeno).toEqual([]);
  });

  it('bez poruke (izvođenje nije aktivno) fokus ne šalje ništa', () => {
    pokreni(null);
    window.dispatchEvent(new Event('focus'));
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(primljeno).toEqual([]);
  });
});
