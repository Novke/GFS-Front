import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { NotificationStore } from '../../../core/state/notification.store';
import { IspitStore } from './ispit.store';
import type { IspitDetails, SpisakIspita } from './ispiti.models';

function ispit(d: Partial<IspitDetails> = {}): IspitDetails {
  return {
    id: 3, predmet: { id: 1, naziv: 'Uvod' }, grupa: { id: 2, naziv: 'GD-2026' }, naziv: '1. kolokvijum', datum: '2026-12-22',
    mesto: null, stanje: 'NACRT', prijava: false, rokPrijave: null, brojStudenata: 0, napomena: null, najavljen: null,
    rasporedObjavljen: null, otkazan: null, testovi: [], smene: [], napravljeniTestovi: [], upozorenja: [], obavesteno: null,
    neposlato: null, ...d,
  };
}

const spisak = (d: Partial<SpisakIspita> = {}): SpisakIspita =>
  ({ ispitId: 3, rasporedObjavljen: false, smene: [], studenti: [], obavesteno: null, neposlato: null, ...d });

describe('IspitStore', () => {
  let http: HttpTestingController;
  let store: IspitStore;
  let poruke: NotificationStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), IspitStore] });
    http = TestBed.inject(HttpTestingController);
    store = TestBed.inject(IspitStore);
    poruke = TestBed.inject(NotificationStore);
    store.ucitaj(3);
    http.expectOne('api/ispiti/3').flush(ispit());
  });
  afterEach(() => http.verify());

  it('najavi šalje izbor mejla i javlja koliko je poslato', () => {
    const uspesi: string[] = [];
    const orig = poruke.uspeh.bind(poruke);
    poruke.uspeh = (t: string, ...r: never[]) => { uspesi.push(t); return orig(t, ...r); };
    store.najavi(true);
    const req = http.expectOne('api/ispiti/3/najavi');
    expect(req.request.body).toEqual({ posaljiMejl: true });
    req.flush(ispit({ stanje: 'NAJAVLJEN', najavljen: '2026-12-17T10:00:00', obavesteno: 23, neposlato: 0 }));
    expect(store.ispit()!.stanje).toBe('NAJAVLJEN');
    expect(uspesi[0]).toBe('Ispit je najavljen. Mejl je poslat: 23.');
  });

  it('jedna radnja u isto vreme; greška servera ide u traku i oslobađa dugmad', () => {
    const greske: string[] = [];
    poruke.greska = (t: string) => { greske.push(t); };
    store.rasporedi();
    store.rasporedi();
    expect(store.radi()).toBe('raspored');
    http.expectOne('api/ispiti/3/rasporedi').flush({ reason: 'Fali 4 mesta u smenama.' }, { status: 409, statusText: 'Conflict' });
    expect(store.radi()).toBeNull();
    expect(greske).toEqual(['Fali 4 mesta u smenama.']);
  });

  it('premeštanje vraća spisak, a pripremi testove pamti preskočene', () => {
    store.izmeniStudenta(100, 7, [1], false);
    const req = http.expectOne('api/ispiti/3/studenti/100');
    expect(req.request.body).toEqual({ smenaId: 7, testIds: [1], posaljiMejl: false });
    req.flush(spisak({ studenti: [] }));
    expect(store.spisak()).not.toBeNull();

    store.pripremiTestove();
    http.expectOne('api/ispiti/3/pripremi-testove')
      .flush({ napravljeno: 1, preskoceno: ['Word: nema šablon, test napravi ručno'], ispit: ispit({ stanje: 'TESTOVI_PRIPREMLJENI' }) });
    expect(store.preskoceno()).toEqual(['Word: nema šablon, test napravi ručno']);
    expect(store.ispit()!.stanje).toBe('TESTOVI_PRIPREMLJENI');
  });
});
