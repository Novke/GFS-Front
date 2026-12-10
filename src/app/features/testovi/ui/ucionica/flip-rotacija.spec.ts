import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FlipRotacija, pomakFlip } from './flip-rotacija';

const r = (left: number, top: number, width = 100, height = 50) => ({ left, top, width, height });

describe('učionica: glatka rotacija (FLIP)', () => {
  it('pomak vodi iz novog položaja nazad u stari, sa razmerom veličine', () => {
    expect(pomakFlip(r(10, 20), r(110, 220, 50, 100))).toEqual({ dx: -100, dy: -200, sx: 2, sy: 0.5 });
  });

  it('bez pomaka i bez promene veličine nema animacije', () => {
    expect(pomakFlip(r(10, 20), r(10.2, 20))).toBeNull();
  });

  it('element bez veličine posle promene (sakriven) se ne animira', () => {
    expect(pomakFlip(r(10, 20), r(0, 0, 0, 0))).toBeNull();
  });
});

/**
 * Ćelija mreže po spec 8.6 (U6): `div.mesto[data-mesto][data-student]` > omotač > `div.kartica` i brat `button.potvrdi-indeks`. Položaj
 * na ekranu je `left` ćelije (posle rotacije druga kolona), pa je merenje lažno: svaka ćelija javlja položaj iz `data-x`.
 */
@Component({
  template: `
    <div class="mreza">
      @for (c of celije(); track c.kljuc) {
        <div class="mesto" [attr.data-mesto]="c.kljuc" [attr.data-student]="c.student" [attr.data-x]="c.x">
          <div class="mesto-sadrzaj">
            <div class="kartica" role="button" tabindex="0">Kiš Ana</div>
            <button type="button" class="potvrdi-indeks">Potvrdi indeks</button>
          </div>
        </div>
      }
      <div data-tabla data-x="0">Tabla</div>
    </div>
  `,
})
class HostMreze {
  readonly celije = signal([{ kljuc: '1-1', student: 1, x: 0 }, { kljuc: '1-2', student: 2, x: 200 }]);
  readonly flip = new FlipRotacija();
}

describe('učionica: FLIP pomera ćeliju sa karticom i dugmetom kao jednu', () => {
  afterEach(() => vi.restoreAllMocks());

  it('animira se samo ćelija `[data-mesto]` (kartica i dugme „Potvrdi indeks“ su u njoj i ne animiraju se posebno)', async () => {
    const animirani: Element[] = [];
    const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
    const imaoAnimate = 'animate' in proto;
    proto['animate'] = function (this: Element) {
      animirani.push(this);
      return {} as Animation;
    };
    proto['getAnimations'] = () => [];
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const x = Number(this.closest('[data-x]')?.getAttribute('data-x') ?? 0);
      return { left: x, top: 0, width: 160, height: 120, right: x + 160, bottom: 120, x, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    try {
      const f = TestBed.createComponent(HostMreze);
      f.detectChanges();
      const host = f.componentInstance;
      // „Rotiraj“: ćelije menjaju mesto na ekranu, ključevi i studenti ostaju
      host.flip.izvedi(() => host.celije.set([{ kljuc: '1-1', student: 1, x: 400 }, { kljuc: '1-2', student: 2, x: 600 }]));
      f.detectChanges();
      await f.whenStable();
      expect(animirani.map(e => e.getAttribute('data-mesto'))).toEqual(['1-1', '1-2']);
      for (const e of animirani) {
        expect(e.classList.contains('mesto')).toBe(true);
        expect(e.querySelector(':scope > .mesto-sadrzaj > .kartica')).toBeTruthy();
        expect(e.querySelector(':scope > .mesto-sadrzaj > button.potvrdi-indeks')).toBeTruthy();
      }
      expect(animirani.some(e => e.classList.contains('kartica') || e.tagName === 'BUTTON')).toBe(false);
    } finally {
      if (!imaoAnimate) delete proto['animate'];
      delete proto['getAnimations'];
    }
  });
});
