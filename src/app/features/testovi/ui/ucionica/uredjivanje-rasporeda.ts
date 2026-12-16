import { WritableSignal, signal } from '@angular/core';

import { Raspored, ogranici, postavi, rotiraj, ukloni } from './ucionica.model';

/**
 * Izmene rasporeda mesta iz prikaza Učionica (jednog testa i Učionice uživo): dimenzije, „Rotiraj“, smeštanje kroz meni, „Ukloni sa
 * mesta“ i prevlačenje (dodatak; sve radi i tastaturom kroz menije). Svaka izmena ide u signal i odmah u `sacuvaj` (localStorage pod
 * ključem prikaza). Mesta mapiraju „red-kolona“ u `studentId`, pa isto radi za karticu jednog testa i spojenu karticu.
 */
export class UredjivanjeRasporeda {
  /** `studentId` koji se trenutno prevlači */
  readonly vuceni = signal<number | null>(null);

  /** `animacija`: izvodi promenu „Rotiraj“ (npr. `FlipRotacija.izvedi`, glatko); bez nje promena je trenutna. */
  constructor(
    private readonly raspored: WritableSignal<Raspored>,
    private readonly sacuvaj: (r: Raspored) => void,
    private readonly animacija: (promena: () => void) => void = p => p(),
  ) {}

  postavljen(r: Raspored): void {
    this.raspored.set(r);
    this.sacuvaj(r);
  }

  rotirajTablu(): void {
    this.animacija(() => this.postavljen({ ...this.raspored(), tabla: rotiraj(this.raspored().tabla) }));
  }

  dimenzija(polje: 'redovi' | 'kolone', el: HTMLInputElement): void {
    const n = ogranici(Number(el.value));
    el.value = String(n);
    this.postavljen({ ...this.raspored(), [polje]: n });
  }

  smesti(kljuc: string, studentId: number): void {
    this.postavljen(postavi(this.raspored(), kljuc, studentId));
  }

  ukloniSaMesta(kljuc: string): void {
    this.postavljen(ukloni(this.raspored(), kljuc));
  }

  povuci(e: DragEvent, studentId: number): void {
    this.vuceni.set(studentId);
    e.dataTransfer?.setData('text/plain', String(studentId));
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  }

  preko(e: DragEvent): void {
    if (this.vuceni() !== null) e.preventDefault();
  }

  /** `kljuc` = mesto, `null` = traka „Nisu raspoređeni“ (skida sa mesta) */
  spusti(e: DragEvent, kljuc: string | null): void {
    const id = this.vuceni();
    this.vuceni.set(null);
    if (id === null) return;
    e.preventDefault();
    const r = this.raspored();
    if (kljuc === null) {
      const staro = Object.entries(r.mesta).find(([, sid]) => sid === id)?.[0];
      if (staro) this.postavljen(ukloni(r, staro));
      return;
    }
    this.postavljen(postavi(r, kljuc, id));
  }
}
