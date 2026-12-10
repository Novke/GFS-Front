import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { UcionicaCmd, UcionicaInfo } from '../../../../core/api/ucionice.models';
import { ucitajTablu } from './ucionica.model';
import { UredjivanjeRasporeda, racunaraVanVelicine, tekstSmanjenja } from './uredjivanje-rasporeda';

const GLAVNA: UcionicaInfo = { id: 1, naziv: 'Glavna učionica', redovi: 5, kolone: 3, glavna: true, racunara: 3 };
const NOVA: UcionicaInfo = { id: 2, naziv: 'Laboratorija', redovi: 4, kolone: 6, glavna: false, racunara: 0 };
const racunar = (red: number, kolona: number) => ({ id: red * 10 + kolona, red, kolona, opis: null, naucio: '2026-12-09T10:00:00', poslednjiPut: '2026-12-09T10:00:00' });
const DRUGA_RECENICA = 'Mesta studenata van nove veličine brišu se sa testova koji nisu u toku.';

describe('tekst smanjenja', () => {
  it('broji računare van nove veličine', () => {
    const r = [racunar(4, 1), racunar(5, 3), racunar(2, 1), racunar(1, 3)];
    expect(racunaraVanVelicine(r, 3, 3)).toBe(2);
    expect(racunaraVanVelicine(r, 5, 2)).toBe(2);
    expect(racunaraVanVelicine(r, 5, 3)).toBe(0);
  });

  it('prva rečenica samo kad je N > 0', () => {
    expect(tekstSmanjenja(0)).toBe(DRUGA_RECENICA);
    expect(tekstSmanjenja(2)).toBe(`Računari na 2 mesta van nove veličine biće zaboravljeni. ${DRUGA_RECENICA}`);
  });
});

describe('UredjivanjeRasporeda', () => {
  let http: HttpTestingController;
  let izabrana: ReturnType<typeof signal<UcionicaInfo | null>>;
  let izmeni: ReturnType<typeof vi.fn<(id: number, cmd: UcionicaCmd) => Observable<UcionicaInfo>>>;
  /** `GET ucionice` pre izmene; kao `UcioniceStanje.sveza`, sveže stanje odmah ide u prikaz (`izabrana`) */
  let sveza: ReturnType<typeof vi.fn<(id: number) => Observable<UcionicaInfo | null>>>;
  let odgovorDijaloga: boolean;
  let open: ReturnType<typeof vi.fn>;
  let animacija: ReturnType<typeof vi.fn<(p: () => void) => void>>;

  beforeEach(() => {
    localStorage.clear();
    izabrana = signal<UcionicaInfo | null>(GLAVNA);
    izmeni = vi.fn((_id: number, cmd: UcionicaCmd) => of({ ...GLAVNA, ...cmd }));
    sveza = vi.fn<(id: number) => Observable<UcionicaInfo | null>>(() => of(izabrana()));
    odgovorDijaloga = true;
    open = vi.fn(() => ({ afterClosed: () => of(odgovorDijaloga) }));
    animacija = vi.fn((p: () => void) => p());
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: MatDialog, useValue: { open } }],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  function napravi(): UredjivanjeRasporeda {
    return TestBed.runInInjectionContext(() => new UredjivanjeRasporeda({ izabrana, izmeni, sveza }, animacija));
  }

  function polje(vrednost: string): HTMLInputElement {
    const el = document.createElement('input');
    el.value = vrednost;
    return el;
  }

  const podaciDijaloga = () => (open.mock.calls[0] as unknown[])[1] as { data: Record<string, unknown> };

  it('povećanje šalje izmenu bez potvrde', () => {
    const u = napravi();
    const el = polje('7');
    u.dimenzija('redovi', el);
    expect(open).not.toHaveBeenCalled();
    expect(izmeni).toHaveBeenCalledWith(1, { naziv: 'Glavna učionica', redovi: 7, kolone: 3 });
    expect(el.value).toBe('7');
  });

  /** drugi uređaj je promenio učionicu posle poslednjeg osvežavanja (do 30 s): `sveza` vraća `server` i stavlja ga u prikaz */
  function serverJe(server: UcionicaInfo | null): void {
    sveza.mockImplementation(() => {
      if (server) izabrana.set(server);
      return of(server);
    });
  }

  it('zastareo spisak: pre PUT-a sveže stanje; naziv i nedirnuta dimenzija sa servera, rast prema svežoj bez potvrde', () => {
    serverJe({ ...GLAVNA, naziv: 'Laboratorija A', redovi: 6 });
    const u = napravi();
    const el = polje('4');
    u.dimenzija('kolone', el);
    expect(sveza).toHaveBeenCalledExactlyOnceWith(1);
    expect(open).not.toHaveBeenCalled();
    expect(izmeni).toHaveBeenCalledExactlyOnceWith(1, { naziv: 'Laboratorija A', redovi: 6, kolone: 4 });
    expect(el.value).toBe('4');
  });

  it('rast prema zastarelom spisku, a smanjenje prema svežem: potvrda sa brojem računara; „Odustani“ upisuje svežu vrednost', () => {
    serverJe({ ...GLAVNA, redovi: 7 });
    odgovorDijaloga = false;
    const u = napravi();
    const el = polje('6');
    u.dimenzija('redovi', el);
    http.expectOne('api/ucionice/1/racunari').flush([racunar(7, 1)]);
    expect(podaciDijaloga().data['tekst']).toBe(`Računari na 1 mesta van nove veličine biće zaboravljeni. ${DRUGA_RECENICA}`);
    expect(izmeni).not.toHaveBeenCalled();
    expect(el.value).toBe('7');

    odgovorDijaloga = true;
    el.value = '6';
    u.dimenzija('redovi', el);
    // polje je sad prema svežoj (7): 6 je opet smanjenje
    http.expectOne('api/ucionice/1/racunari').flush([racunar(7, 1)]);
    expect(izmeni).toHaveBeenCalledExactlyOnceWith(1, { naziv: 'Glavna učionica', redovi: 6, kolone: 3 });
  });

  it('server već ima upisanu vrednost: bez potvrde i bez PUT-a', () => {
    serverJe({ ...GLAVNA, redovi: 6 });
    const u = napravi();
    const el = polje('6');
    u.dimenzija('redovi', el);
    expect(open).not.toHaveBeenCalled();
    expect(izmeni).not.toHaveBeenCalled();
    expect(el.value).toBe('6');
  });

  it('sveže stanje ne stigne: bez PUT-a, stara vrednost u polje', () => {
    sveza.mockReturnValue(throwError(() => ({ status: 503, reason: 'Sistemska greška.' })));
    const u = napravi();
    const el = polje('7');
    u.dimenzija('redovi', el);
    expect(izmeni).not.toHaveBeenCalled();
    expect(el.value).toBe('5');
  });

  it('učionice više nema na serveru: PUT ide sa poslednjim poznatim stanjem (server odgovara 404), vrednost se vraća', () => {
    serverJe(null);
    izmeni.mockReturnValue(throwError(() => ({ status: 404, reason: 'Učionica ne postoji.' })));
    const u = napravi();
    const el = polje('7');
    u.dimenzija('redovi', el);
    expect(izmeni).toHaveBeenCalledExactlyOnceWith(1, { naziv: 'Glavna učionica', redovi: 7, kolone: 3 });
    expect(el.value).toBe('5');
  });

  it('vrednost van 1-10 se ograničava, ista vrednost ne šalje ništa', () => {
    const u = napravi();
    const el = polje('15');
    u.dimenzija('kolone', el);
    expect(el.value).toBe('10');
    expect(izmeni).toHaveBeenCalledWith(1, { naziv: 'Glavna učionica', redovi: 5, kolone: 10 });

    izmeni.mockClear();
    u.dimenzija('redovi', polje('5'));
    expect(izmeni).not.toHaveBeenCalled();
  });

  it('prazno ili nebroj vraća staru vrednost bez zahteva', () => {
    const u = napravi();
    const prazno = polje('  ');
    u.dimenzija('redovi', prazno);
    expect(prazno.value).toBe('5');
    const slovo = polje('abc');
    u.dimenzija('kolone', slovo);
    expect(slovo.value).toBe('3');
    expect(izmeni).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it('smanjenje: broj računara sa servera, potvrda, „Odustani” vraća staru vrednost', () => {
    odgovorDijaloga = false;
    const u = napravi();
    const el = polje('3');
    u.dimenzija('redovi', el);
    expect(open).not.toHaveBeenCalled();
    const z = http.expectOne('api/ucionice/1/racunari');
    expect(z.request.method).toBe('GET');
    z.flush([racunar(4, 1), racunar(5, 3), racunar(2, 1)]);

    expect(open).toHaveBeenCalledTimes(1);
    expect(podaciDijaloga().data).toEqual({
      naslov: 'Smanjiti učionicu?',
      tekst: `Računari na 2 mesta van nove veličine biće zaboravljeni. ${DRUGA_RECENICA}`,
      potvrdi: 'Smanji',
      destruktivno: true,
    });
    expect(el.value).toBe('5');
    expect(izmeni).not.toHaveBeenCalled();
  });

  it('potvrđeno smanjenje šalje izmenu; bez računara van veličine samo druga rečenica', () => {
    const u = napravi();
    const el = polje('2');
    u.dimenzija('kolone', el);
    http.expectOne('api/ucionice/1/racunari').flush([racunar(1, 1), racunar(5, 2)]);
    expect(podaciDijaloga().data['tekst']).toBe(DRUGA_RECENICA);
    expect(izmeni).toHaveBeenCalledWith(1, { naziv: 'Glavna učionica', redovi: 5, kolone: 2 });
    expect(el.value).toBe('2');
  });

  it('greška pri čitanju računara ne smanjuje i vraća vrednost', () => {
    const u = napravi();
    const el = polje('3');
    u.dimenzija('redovi', el);
    http.expectOne('api/ucionice/1/racunari').flush({ reason: 'Sistemska greška.' }, { status: 500, statusText: 'Server Error' });
    expect(open).not.toHaveBeenCalled();
    expect(izmeni).not.toHaveBeenCalled();
    expect(el.value).toBe('5');
  });

  it('greška servera vraća staru vrednost u polje', () => {
    izmeni.mockReturnValue(throwError(() => ({ status: 409, reason: 'Van nove veličine sedi student na testu koji je u toku (Klupa 4 · 1). Prvo ga premesti.' })));
    const u = napravi();
    const el = polje('3');
    u.dimenzija('redovi', el);
    http.expectOne('api/ucionice/1/racunari').flush([]);
    expect(el.value).toBe('5');
  });

  it('Enter pa blur dok zahtev traje: jedna izmena; drugo polje dobija svoju vrednost nazad', () => {
    const odgovor = new Subject<UcionicaInfo>();
    izmeni.mockReturnValue(odgovor);
    const u = napravi();
    const redovi = polje('7');
    u.dimenzija('redovi', redovi);
    u.dimenzija('redovi', redovi);
    const kolone = polje('4');
    u.dimenzija('kolone', kolone);
    expect(izmeni).toHaveBeenCalledTimes(1);
    expect(kolone.value).toBe('3');
    expect(redovi.value).toBe('7');

    odgovor.next({ ...GLAVNA, redovi: 7 });
    odgovor.complete();
    izabrana.set({ ...GLAVNA, redovi: 7 });
    izmeni.mockReturnValue(of({ ...GLAVNA, redovi: 7, kolone: 4 }));
    kolone.value = '4';
    u.dimenzija('kolone', kolone);
    expect(izmeni).toHaveBeenLastCalledWith(1, { naziv: 'Glavna učionica', redovi: 7, kolone: 4 });
  });

  it('dve potvrde smanjenja se ne otvaraju naporedo', () => {
    const u = napravi();
    const el = polje('3');
    u.dimenzija('redovi', el);
    u.dimenzija('redovi', el);
    http.expectOne('api/ucionice/1/racunari').flush([]);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('bez učitane učionice ne radi ništa', () => {
    izabrana.set(null);
    const u = napravi();
    u.dimenzija('redovi', polje('7'));
    u.rotirajTablu();
    expect(izmeni).not.toHaveBeenCalled();
    expect(u.tabla()).toBe('levo');
  });

  it('tabla se pamti po učionici i prati izbor', () => {
    const u = napravi();
    expect(u.tabla()).toBe('levo');
    u.rotirajTablu();
    expect(animacija).toHaveBeenCalledTimes(1);
    expect(u.tabla()).toBe('dole');
    expect(ucitajTablu(1)).toBe('dole');

    izabrana.set(NOVA);
    expect(u.tabla()).toBe('levo');
    u.rotirajTablu();
    u.rotirajTablu();
    expect(ucitajTablu(2)).toBe('desno');
    expect(ucitajTablu(1)).toBe('dole');

    izabrana.set(GLAVNA);
    expect(u.tabla()).toBe('dole');
  });

  it('spuštanje vraća promenu mesta, a stranu ostavlja da je pošalje', () => {
    const u = napravi();
    const dogadjaj = () => ({ preventDefault: vi.fn(), dataTransfer: null }) as unknown as DragEvent;

    const bez = dogadjaj();
    expect(u.spusti(bez, { red: 1, kolona: 1 })).toBeNull();
    expect(bez.preventDefault).not.toHaveBeenCalled();

    u.povuci(dogadjaj(), 42);
    expect(u.vuceni()).toBe(42);
    const na = dogadjaj();
    expect(u.spusti(na, { red: 2, kolona: 3 })).toEqual({ vrsta: 'smesti', studentId: 42, red: 2, kolona: 3 });
    expect(na.preventDefault).toHaveBeenCalled();
    expect(u.vuceni()).toBeNull();

    u.povuci(dogadjaj(), 42);
    expect(u.spusti(dogadjaj(), null)).toEqual({ vrsta: 'ukloni-mesto', studentId: 42 });
  });
});
