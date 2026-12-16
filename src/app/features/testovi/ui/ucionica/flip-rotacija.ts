import { ElementRef, Injector, afterNextRender, inject } from '@angular/core';

/** Trajanje prelaza posle „Rotiraj“: dovoljno da oko prati karticu, dovoljno kratko da ne smeta. */
export const TRAJANJE_ROTACIJE_MS = 420;
const KRIVA = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

type Pravougaonik = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;

/** Pomak „obrnuto“ (FLIP): iz novog mesta nazad na staro; `null` kad se element nije pomerio ni promenio veličinu. */
export function pomakFlip(pre: Pravougaonik, posle: Pravougaonik): { dx: number; dy: number; sx: number; sy: number } | null {
  if (!posle.width || !posle.height) return null;
  const dx = pre.left - posle.left;
  const dy = pre.top - posle.top;
  const sx = pre.width / posle.width;
  const sy = pre.height / posle.height;
  const isto = Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01;
  return isto ? null : { dx, dy, sx, sy };
}

/** Korisnik traži manje pokreta (sistem): tada bez animacije. */
export function smanjenoKretanje(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Mesta (`data-mesto`) i tabla (`data-tabla`) unutar korena, po ključu. */
function elementi(koren: HTMLElement): Map<string, HTMLElement> {
  const m = new Map<string, HTMLElement>();
  koren.querySelectorAll<HTMLElement>('[data-mesto], [data-tabla]').forEach(e => m.set(e.getAttribute('data-mesto') ?? 'tabla', e));
  return m;
}

/**
 * Glatka rotacija učionice (FLIP): izmeri mesta i tablu, primeni promenu, posle iscrtavanja izmeri ponovo i pusti svaki element iz
 * starog položaja u novi (`transform`, ~420 ms, Web Animations). Ključ je oznaka mesta, pa se vidi kuda je koja kartica otišla, i
 * prazna mesta i tabla klize zajedno. Uz `prefers-reduced-motion: reduce` ili bez `Element.animate` promena je trenutna.
 * Pravi se u kontekstu ubrizgavanja komponente (polje klase).
 */
export class FlipRotacija {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  izvedi(promena: () => void): void {
    const koren = this.el.nativeElement;
    if (smanjenoKretanje() || typeof koren.animate !== 'function') {
      promena();
      return;
    }
    // položaj kakav se vidi (i usred prethodne rotacije), pa tek onda promena
    const pre = new Map([...elementi(koren)].map(([k, e]) => [k, e.getBoundingClientRect()]));
    promena();
    afterNextRender(() => {
      for (const [k, e] of elementi(koren)) {
        e.getAnimations().forEach(a => a.cancel());
        const p = pre.get(k);
        const d = p ? pomakFlip(p, e.getBoundingClientRect()) : null;
        if (!d) continue;
        e.animate([
          { transformOrigin: '0 0', transform: `translate(${d.dx}px, ${d.dy}px) scale(${d.sx}, ${d.sy})` },
          { transformOrigin: '0 0', transform: 'none' },
        ], { duration: TRAJANJE_ROTACIJE_MS, easing: KRIVA });
      }
    }, { injector: this.injector });
  }
}
