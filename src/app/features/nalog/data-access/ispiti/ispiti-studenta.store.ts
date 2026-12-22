import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Observable, Subscription } from 'rxjs';

import { porukaGreske } from '../nalog.pravila';
import { IspitiStudentaApi } from './ispiti-studenta.api';
import { IspitStudenta } from './ispiti-studenta.models';

export type StatusIspita = 'ne' | 'ucitavanje' | 'ok' | 'greska';

/**
 * Ispiti studenta, jedan spisak za karticu „Ispiti” i kalendar „Naredni časovi” na Početnoj (oba su na istoj strani, pa jedan
 * `GET`). Root: lista živi dok je student u nalogu; svaki `ucitaj()` čita iznova, a dok je čitanje u toku drugi poziv ne pravi
 * nov zahtev. Greška čitanja zadržava poslednji spisak; 401 i odjava (`zaboravi`) ga brišu.
 */
@Injectable({ providedIn: 'root' })
export class IspitiStudenta {
  private readonly api = inject(IspitiStudentaApi);

  readonly ispiti = signal<IspitStudenta[]>([]);
  readonly status = signal<StatusIspita>('ne');
  /** Id ispita čija prijava ili odjava je u toku (jedna u isto vreme). */
  readonly salje = signal<number | null>(null);
  /** Poruka uz jedan ispit (greška servera ili potvrda). */
  readonly poruka = signal<{ ispitId: number; tekst: string; greska: boolean } | null>(null);
  private citanje: Subscription | null = null;

  ucitaj(): void {
    if (this.citanje && !this.citanje.closed) return;
    if (this.status() !== 'ok') this.status.set('ucitavanje');
    this.citanje = this.api.lista().subscribe({
      next: l => {
        this.ispiti.set(l ?? []);
        this.status.set('ok');
      },
      error: (e: unknown) => {
        if (e instanceof HttpErrorResponse && e.status === 401) this.zaboravi();
        this.status.set('greska');
      },
    });
  }

  /** Kartica se na Početnoj pojavi posle kalendara, koji je spisak već zatražio: ne pita drugi put. */
  ucitajAkoTreba(): void {
    if (this.status() === 'ne' || this.status() === 'greska') this.ucitaj();
  }

  /** Odjava ili istekla sesija: sledeći student na istom telefonu ne sme da vidi tuđe ispite ni poruke. */
  zaboravi(): void {
    this.citanje?.unsubscribe();
    this.citanje = null;
    this.ispiti.set([]);
    this.poruka.set(null);
    this.status.set('ne');
  }

  /** Prijava ili izmena prijave sa izabranim testovima. */
  prijavi(i: IspitStudenta, testIds: number[]): void {
    const izmena = i.naSpisku;
    this.akcija(i, this.api.prijavi(i.id, testIds), novi => this.zameni(novi),
      izmena ? 'Prijava je izmenjena.' : 'Prijavljen si.');
  }

  odjavi(i: IspitStudenta): void {
    this.akcija(i, this.api.odjavi(i.id), () => this.zameni({ ...i, naSpisku: false, mojiTestovi: [] }), 'Odjavljen si.');
  }

  private zameni(novi: IspitStudenta): void {
    this.ispiti.update(l => l.map(x => (x.id === novi.id ? novi : x)));
  }

  private akcija<T>(i: IspitStudenta, poziv: Observable<T>, uspeh: (r: T) => void, potvrda: string): void {
    if (this.salje() !== null) return;
    this.salje.set(i.id);
    this.poruka.set(null);
    poziv.subscribe({
      next: r => {
        this.salje.set(null);
        uspeh(r);
        this.poruka.set({ ispitId: i.id, tekst: potvrda, greska: false });
      },
      error: (e: unknown) => {
        this.salje.set(null);
        this.poruka.set({ ispitId: i.id, tekst: porukaGreske(e), greska: true });
        if (e instanceof HttpErrorResponse && (e.status === 404 || e.status === 409)) {
          this.citanje = null;
          this.ucitaj();
        }
      },
    });
  }
}
