import { DOCUMENT } from '@angular/common';
import { DestroyRef, ElementRef, inject, signal } from '@angular/core';

/** Esc zatvara režim samo kad nema otvorenog menija ili dijaloga (`overlayUzimaEsc`): njima Esc pripada prvi. */
export function escZatvaraRezim(e: Pick<KeyboardEvent, 'key' | 'defaultPrevented'>, overlayOtvoren: boolean): boolean {
  return e.key === 'Escape' && !e.defaultPrevented && !overlayOtvoren;
}

/**
 * Da li je otvoren CDK overlay kome Esc pripada prvi (dijalog, meni, izbor). Poruka (MatSnackBar) je takođe CDK pane, ali ne uzima
 * Esc, a greška stoji dok je nastavnik ne zatvori: ona se ne broji, inače Esc ne bi izlazio iz punog ekrana posle svakog smeštanja.
 */
export function overlayUzimaEsc(koren: ParentNode): boolean {
  return [...koren.querySelectorAll('.cdk-overlay-container .cdk-overlay-pane')]
    .some(p => !p.querySelector('.mat-mdc-snack-bar-container'));
}

/**
 * Režim „Proširi“ prikaza Učionica (jednog testa i Učionice uživo): host komponente prekriva ceo prozor aplikacije (bez Fullscreen
 * API), Esc i „Zatvori“ ga vraćaju. Pravi se u kontekstu ubrizgavanja komponente (polje klase), jer uzima njen `ElementRef`.
 *
 * Shell (`mat-sidenav-content`) pravi svoj stacking context, pa `position: fixed` iznutra ne može iznad bočne navigacije i gornje
 * trake. Zato se u režimu preko celog ekrana host seli pod `<body>` (Angular i dalje upravlja njegovim sadržajem), a oznaka
 * (komentar) čuva mesto za povratak. CDK overlay (z-index 1000) ostaje iznad sloja (500).
 */
export class PunEkran {
  readonly pun = signal(false);
  private readonly dokument = inject(DOCUMENT);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  /** mesto u strani na koje se vraća host posle režima preko celog ekrana */
  private oznaka: Comment | null = null;

  /** `fokus`: dugme koje dobija fokus posle uključivanja (`zatvori`) i posle isključivanja (`prosiri`). */
  constructor(private readonly fokus = { zatvori: '[data-zatvori]', prosiri: '[data-prosiri]' }) {
    // capture: meni i dijalog (CDK overlay) još postoje kad stigne Esc, pa im on pripada prvi
    const esc = (e: KeyboardEvent) => {
      if (this.pun() && escZatvaraRezim(e, overlayUzimaEsc(this.dokument))) this.postavi(false);
    };
    this.dokument.addEventListener('keydown', esc, true);
    inject(DestroyRef).onDestroy(() => {
      this.dokument.removeEventListener('keydown', esc, true);
      this.vratiNaMesto();
    });
  }

  postavi(da: boolean): void {
    if (da) this.odvoji(); else this.vratiNaMesto();
    this.pun.set(da);
    setTimeout(() => this.el.nativeElement.querySelector<HTMLElement>(da ? this.fokus.zatvori : this.fokus.prosiri)?.focus());
  }

  private odvoji(): void {
    const host = this.el.nativeElement;
    if (this.oznaka || !host.parentNode) return;
    this.oznaka = this.dokument.createComment('ucionica');
    host.parentNode.insertBefore(this.oznaka, host);
    this.dokument.body.appendChild(host);
  }

  private vratiNaMesto(): void {
    const host = this.el.nativeElement;
    const o = this.oznaka;
    this.oznaka = null;
    if (!o) return;
    if (o.parentNode) o.parentNode.insertBefore(host, o);
    else host.remove();
    o.remove();
  }
}
