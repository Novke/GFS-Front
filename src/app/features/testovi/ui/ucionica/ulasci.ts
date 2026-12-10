import { signal } from '@angular/core';

/**
 * Ponuda „Gde sedi?“ (Učionica jednog testa i Učionica uživo): pri svakom osvežavanju konzole roditelj javlja ušle studente bez mesta
 * („bez mesta“ = `mesto == null` iz konzole ili mesto van veličine izabrane učionice, `usliBezMesta`; mesto menja samo server).
 * Ko se tu pojavi prvi put, ide na kraj reda ponude; red se nudi jedan po jedan (glava reda), sa brojačem ostalih.
 * - Prvo osvežavanje je polazno stanje: ko je već ušao pre otvaranja strane ne iskače (stoji u traci „Nisu raspoređeni“).
 * - Svaki student se nudi najviše jednom po otvaranju strane: „Kasnije“ ga skida iz reda, a ostaje u traci bez novog iskakanja
 *   (i kad ga nastavnik kasnije skine sa mesta).
 * - Ko u međuvremenu dobije mesto na serveru (nastavnik, računar ili drugi uređaj) izlazi iz reda pri sledećem osvežavanju; prikaz
 *   ga skriva odmah, jer red filtrira trenutnim spiskom bez mesta (`aktivni`).
 */
export class PracenjeUlazaka {
  /** `studentId` redom ponude */
  readonly red = signal<readonly number[]>([]);
  private readonly videni = new Set<number>();
  private polazno = true;

  azuriraj(usliBezMesta: readonly number[]): void {
    const sada = new Set(usliBezMesta);
    if (this.polazno) {
      this.polazno = false;
      sada.forEach(id => this.videni.add(id));
      return;
    }
    const novi = usliBezMesta.filter(id => !this.videni.has(id));
    novi.forEach(id => this.videni.add(id));
    const stari = this.red();
    const red = [...stari.filter(id => sada.has(id)), ...novi];
    if (red.length !== stari.length || red.some((id, i) => id !== stari[i])) this.red.set(red);
  }

  /**
   * Polazno stanje bez ponude (npr. kad se na strani „Učionica uživo“ uključi još jedan test): ovi studenti se smatraju viđenim, pa
   * ne iskaču; red ostaje kakav je.
   */
  upoznaj(ids: readonly number[]): void {
    this.polazno = false;
    ids.forEach(id => this.videni.add(id));
  }

  /** „Kasnije“ (ili postavljen na mesto): student izlazi iz reda i više ne iskače. */
  skloni(studentId: number): void {
    if (this.red().includes(studentId)) this.red.set(this.red().filter(id => id !== studentId));
  }

  /** Red ponude među trenutno ušlima bez mesta (redom ponude). */
  aktivni(bezMesta: readonly number[]): number[] {
    const s = new Set(bezMesta);
    return this.red().filter(id => s.has(id));
  }
}
