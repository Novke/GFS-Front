import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { TestListItem } from '../../../../core/api/testovi.models';
import { danasIso } from './ucionica-uzivo.model';
import { UcionicaUzivoStanje } from './ucionica-uzivo.stanje';
import { konzolaTesta, smena, stKonzole } from './ucionica-uzivo.testing';

function stavka(id: number, naziv: string): TestListItem {
  return {
    id, datum: danasIso(), tipTesta: { id, naziv } as TestListItem['tipTesta'], maxPoena: 20, pragProlaza: null, pregledan: false,
    predmet: { id: 1, naziv: 'Uvod' } as TestListItem['predmet'], grupa: { id: 1, naziv: 'GD-2026' } as TestListItem['grupa'], brojPolaganja: 2,
    prosek: null, procenatProlaznosti: null, nacin: 'ONLINE', stanjeOnline: 'U_TOKU',
  };
}

describe('Učionica uživo: stanje strane', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('oznake testova istog kratkog naziva dobijaju vreme početka smene čim stignu konzole; pre toga važi današnje pravilo', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), UcionicaUzivoStanje] });
    const http = TestBed.inject(HttpTestingController);
    const stanje = TestBed.inject(UcionicaUzivoStanje);
    http.expectOne(r => r.url.endsWith('test/pretraga'))
      .flush({ content: [stavka(1, '1. termin – teorija'), stavka(2, '2. termin – teorija')], page: { size: 100, number: 0, totalElements: 2, totalPages: 1 } });
    TestBed.tick();
    await new Promise(r => setTimeout(r));

    expect([stanje.nazivi().get(1), stanje.nazivi().get(2)]).toEqual(['1. termin – teorija', '2. termin – teorija']);

    const dan = `${danasIso()}T`;
    http.expectOne(r => r.url.endsWith('test/1/online/konzola'))
      .flush(konzolaTesta(1, [stKonzole(1)], { smena: smena(1, `${dan}10:10:00`) }));
    http.expectOne(r => r.url.endsWith('test/2/online/konzola'))
      .flush(konzolaTesta(2, [stKonzole(2)], { smena: smena(2, `${dan}11:40:00`) }));

    expect([stanje.nazivi().get(1), stanje.nazivi().get(2)]).toEqual(['Teorija 10:10', 'Teorija 11:40']);
    expect([stanje.slova().get(1), stanje.slova().get(2)]).toEqual(['T1', 'T2']);
    expect(stanje.studenti().map(s => s.redovi[0].kratak)).toEqual(['Teorija 10:10', 'Teorija 11:40']);
  });

  it('promena mesta: osvežavanje koje leti se prekida, novo se ne šalje dok promena traje, a posle nje se odmah čitaju sve praćene konzole', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), UcionicaUzivoStanje] });
    const http = TestBed.inject(HttpTestingController);
    const stanje = TestBed.inject(UcionicaUzivoStanje);
    http.expectOne(r => r.url.endsWith('test/pretraga'))
      .flush({ content: [stavka(1, '1. kolokvijum – zadaci'), stavka(2, '1. kolokvijum – teorija')], page: { size: 100, number: 0, totalElements: 2, totalPages: 1 } });
    TestBed.tick();
    await new Promise(r => setTimeout(r));
    const prve = http.match(r => r.url.endsWith('/online/konzola'));
    expect(prve).toHaveLength(2);
    // jedno osvežavanje leti kad počne promena mesta: prekida se (njegov odgovor bi mogao biti stariji od odgovora promene)
    prve[1].flush(konzolaTesta(2, [stKonzole(1)]));
    expect(prve[0].cancelled).toBe(false);
    const promena = new Subject<string>();
    const ishod: string[] = [];
    stanje.promenaMesta(promena).subscribe(v => ishod.push(v));
    expect(prve[0].cancelled).toBe(true);
    stanje.upitKonzola();
    http.expectNone(r => r.url.endsWith('/online/konzola'));
    promena.next('ok');
    promena.complete();
    expect(ishod).toEqual(['ok']);
    const posle = http.match(r => r.url.endsWith('/online/konzola'));
    expect(posle.map(r => r.request.url.match(/test\/(\d+)\//u)![1]).sort()).toEqual(['1', '2']);
    posle.forEach(r => r.flush(konzolaTesta(Number(r.request.url.match(/test\/(\d+)\//u)![1]), [stKonzole(1)])));
    // ni posle greške promena ne ostaje blokirana
    const greska = new Subject<string>();
    stanje.promenaMesta(greska).subscribe({ error: () => undefined });
    greska.error(new Error('409'));
    expect(http.match(r => r.url.endsWith('/online/konzola'))).toHaveLength(2);
  });

  it('zbirovi nose da li je test završen (traka punog ekrana ih stavlja na kraj)', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), UcionicaUzivoStanje] });
    const http = TestBed.inject(HttpTestingController);
    const stanje = TestBed.inject(UcionicaUzivoStanje);
    http.expectOne(r => r.url.endsWith('test/pretraga'))
      .flush({ content: [stavka(1, '1. kolokvijum – zadaci'), stavka(2, '1. kolokvijum – teorija')], page: { size: 100, number: 0, totalElements: 2, totalPages: 1 } });
    TestBed.tick();
    await new Promise(r => setTimeout(r));
    http.expectOne(r => r.url.endsWith('test/1/online/konzola')).flush(konzolaTesta(1, [stKonzole(1)], { stanje: 'ZAVRSEN' }));
    http.expectOne(r => r.url.endsWith('test/2/online/konzola')).flush(konzolaTesta(2, [stKonzole(1)]));
    expect(stanje.zbirovi().map(z => [z.testId, z.zavrsen])).toEqual([[1, true], [2, false]]);
  });
});
