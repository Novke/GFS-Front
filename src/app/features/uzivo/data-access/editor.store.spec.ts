import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NesacuvaneIzmene } from '../../../core/state/nesacuvane-izmene';
import { NotificationStore } from '../../../core/state/notification.store';
import { RegistarCuvanja } from '../../../core/state/registar-cuvanja';
import { EditorStore, NijeSacuvano } from './editor.store';
import { Prelaz, PrezentacijaDetails, SlajdCmd, SlajdDetails } from './uzivo.models';
import { novoPlatno } from './platno-novo';
import { platno as platnoFabrika } from './platno-podaci.testing';
import type { Platno } from './platno.models';
import { isprazniMikrozadatke, pomeriSat, saLaznimSatom } from '../lazni-sat.testing';
import { oznakaSlajda } from './slajd-pravila';
import { zadatakSlajd } from './izvodjenje-podaci.testing';
import type { CvorIzbora } from '../../../core/api/banka-izbor.api';

function slajd(id: number, rb: number, naslov = `Slajd ${id}`): SlajdDetails {
  return { id, rb, tip: 'INFO', naslov, sadrzaj: null, slika: null, beleske: null, postepeno: false, pitanje: null, platno: null, prelaz: null };
}

function prezentacija(slajdovi: SlajdDetails[]): PrezentacijaDetails {
  return {
    id: 1, naziv: 'Statika', opis: null, predmet: { id: 7, naziv: 'Mehanika' }, brojSlajdova: slajdovi.length,
    brojPitanja: 0, izmenjeno: '2026-10-07T10:00:00', tema: 'NACRT', takmicenje: false, telefonPrikaz: 'DUGMAD',
    detaljiDozvoljeni: true, brojIzvodjenja: 0, aktivnoIzvodjenjeId: null, slajdovi,
    vezba: null, vrsta: 'GRADIVO', brojZadataka: 0, kreirano: '2026-10-01T10:00:00', poslednjePustanje: null,
  };
}

function info(naslov: string): SlajdCmd {
  return { tip: 'INFO', naslov, sadrzaj: null, slikaId: null, beleske: null, postepeno: false, pitanje: null, platno: null, prelaz: null };
}

describe('EditorStore', () => {
  let store: InstanceType<typeof EditorStore>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [EditorStore, provideHttpClient(), provideHttpClientTesting()] });
    store = TestBed.inject(EditorStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function ucitaj(): void {
    store.ucitaj(1);
    http.expectOne('api/prezentacije/1').flush(prezentacija([slajd(11, 1), slajd(12, 2), slajd(13, 3)]));
  }

  const ids = () => store.slajdovi().map(s => s.id);

  it('ucitaj postavlja prezentaciju i bira prvi slajd', () => {
    ucitaj();
    expect(ids()).toEqual([11, 12, 13]);
    expect(store.izabraniId()).toBe(11);
    expect(store.cuvanje()).toBe('miruje');
  });

  it('pomeri(0, 2) menja redosled odmah i šalje PUT redosled sa novim id-jevima', () => {
    ucitaj();
    store.pomeri(0, 2);
    expect(ids()).toEqual([12, 13, 11]);
    expect(store.slajdovi().map(s => s.rb)).toEqual([1, 2, 3]);
    const req = http.expectOne('api/prezentacije/1/redosled');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ slajdIds: [12, 13, 11] });
    expect(store.cuvanje()).toBe('cuva');
    req.flush(prezentacija([slajd(12, 1), slajd(13, 2), slajd(11, 3)]));
    expect(ids()).toEqual([12, 13, 11]);
    expect(store.cuvanje()).toBe('sacuvano');
  });

  it('postaviIspit: optimistično, PATCH ispit sa oba ključa, odgovor servera važi; ista vrednost ne šalje ništa', () => {
    ucitaj();
    store.postaviIspit('1. kolokvijum', '2026-12-09');
    expect(store.prezentacija()?.ispit).toBe('1. kolokvijum');
    expect(store.prezentacija()?.ispitDatum).toBe('2026-12-09');
    const req = http.expectOne('api/prezentacije/1/ispit');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ ispit: '1. kolokvijum', datum: '2026-12-09' });
    expect(store.cuvanje()).toBe('cuva');
    const lista = prezentacija([]);
    req.flush({ ...lista, ispit: '1. kolokvijum', ispitDatum: '2026-12-09' });
    expect(store.cuvanje()).toBe('sacuvano');
    store.postaviIspit('1. kolokvijum', '2026-12-09');
    http.expectNone('api/prezentacije/1/ispit');

    // nazad na „Čas”: datum se ne šalje bez naziva
    store.postaviIspit(null, '2026-12-09');
    const nazad = http.expectOne('api/prezentacije/1/ispit');
    expect(nazad.request.body).toEqual({ ispit: null, datum: null });
    nazad.flush({ ...lista, ispit: null, ispitDatum: null });
    expect(store.prezentacija()?.ispit).toBeNull();
    expect(store.prezentacija()?.ispitDatum).toBeNull();
  });

  it('postaviIspit sa tipom testa (T14): šalje tipTestaId samo kad se menja; vidljivost iz odgovora', () => {
    ucitaj();
    store.postaviIspit('1. kolokvijum', null, 5);
    expect(store.prezentacija()?.ispitVidljiv).toBe(false);
    const req = http.expectOne('api/prezentacije/1/ispit');
    expect(req.request.body).toEqual({ ispit: '1. kolokvijum', datum: null, tipTestaId: 5 });
    const lista = prezentacija([]);
    req.flush({ ...lista, ispit: '1. kolokvijum', ispitDatum: null, ispitTipTesta: { id: 5, naziv: 'Kolokvijum 1' }, ispitVidljiv: false });
    expect(store.prezentacija()?.ispitTipTesta).toEqual({ id: 5, naziv: 'Kolokvijum 1' });

    // promena datuma ne dira tip (ključ se ne šalje)
    store.postaviIspit('1. kolokvijum', '2026-12-22');
    const datum = http.expectOne('api/prezentacije/1/ispit');
    expect(datum.request.body).toEqual({ ispit: '1. kolokvijum', datum: '2026-12-22' });
    datum.flush({ ...lista, ispit: '1. kolokvijum', ispitDatum: '2026-12-22', ispitTipTesta: { id: 5, naziv: 'Kolokvijum 1' }, ispitVidljiv: true });
    expect(store.prezentacija()?.ispitVidljiv).toBe(true);
  });

  it('postaviIspit: neuspeh vraća staru oznaku i pokazuje razlog; stariji backend bez polja je „Čas”', () => {
    ucitaj();
    expect(store.prezentacija()?.ispit).toBeUndefined();
    store.postaviIspit('Teorija', null);
    http.expectOne('api/prezentacije/1/ispit')
      .flush({ reason: 'Naziv ispita može imati najviše 80 znakova.' }, { status: 400, statusText: 'Bad Request' });
    expect(store.prezentacija()?.ispit).toBeNull();
    expect(store.prezentacija()?.ispitDatum).toBeNull();
    expect(store.cuvanje()).toBe('greska');
    expect(store.greska()).toBe('Naziv ispita može imati najviše 80 znakova.');
  });

  it('neuspeo redosled vraća stari redosled i pokazuje razlog', () => {
    ucitaj();
    store.pomeri(0, 2);
    http.expectOne('api/prezentacije/1/redosled').flush(
      { reason: 'Redosled mora sadržati tačno sve slajdove prezentacije.' }, { status: 400, statusText: 'Bad Request' });
    expect(ids()).toEqual([11, 12, 13]);
    expect(store.cuvanje()).toBe('greska');
    expect(store.greska()).toBe('Redosled mora sadržati tačno sve slajdove prezentacije.');
  });

  it('dve izmene istog slajda u 800 ms -> jedan PUT sa poslednjom izmenom', saLaznimSatom(async () => {
    ucitaj();
    store.izmeniSlajd(11, info('Prvo'));
    await pomeriSat(300);
    store.izmeniSlajd(11, info('Drugo'));
    expect(store.slajdovi()[0].naslov).toBe('Drugo');
    await pomeriSat(799);
    http.expectNone('api/slajdovi/11');
    await pomeriSat(1);
    const req = http.expectOne('api/slajdovi/11');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body.naslov).toBe('Drugo');
    req.flush(slajd(11, 1, 'Drugo'));
    expect(store.cuvanje()).toBe('sacuvano');
  }));

  it('izmene različitih slajdova se čuvaju nezavisno', saLaznimSatom(async () => {
    ucitaj();
    store.izmeniSlajd(11, info('A'));
    store.izmeniSlajd(12, info('B'));
    await pomeriSat(800);
    http.expectOne('api/slajdovi/11').flush(slajd(11, 1, 'A'));
    http.expectOne('api/slajdovi/12').flush(slajd(12, 2, 'B'));
  }));

  it('promena izabranog slajda odmah šalje nesačuvanu izmenu', saLaznimSatom(async () => {
    ucitaj();
    store.izmeniSlajd(11, info('Izmena'));
    await pomeriSat(100);
    store.izaberi(12);
    const req = http.expectOne('api/slajdovi/11');
    expect(req.request.body.naslov).toBe('Izmena');
    req.flush(slajd(11, 1, 'Izmena'));
    expect(store.izabraniId()).toBe(12);
    await pomeriSat(800);
  }));

  it('sacuvajOdmah (Ctrl+S) šalje bez čekanja', saLaznimSatom(async () => {
    ucitaj();
    store.izmeniSlajd(12, info('Odmah'));
    store.sacuvajOdmah();
    http.expectOne('api/slajdovi/12').flush(slajd(12, 2, 'Odmah'));
    await pomeriSat(800);
  }));

  it('neispravan slajd se ne šalje, a greška kaže zašto', saLaznimSatom(async () => {
    ucitaj();
    store.izmeniSlajd(11, info(''));
    await pomeriSat(800);
    http.expectNone('api/slajdovi/11');
    expect(store.cuvanje()).toBe('greska');
    expect(store.greska()).toContain('Info slajd mora imati naslov, tekst ili sliku.');
  }));

  it('odgovor servera zamenjuje lokalni slajd (novi id-jevi opcija)', saLaznimSatom(async () => {
    ucitaj();
    const cmd: SlajdCmd = {
      tip: 'PITANJE', naslov: null, sadrzaj: null, slikaId: null, beleske: null, postepeno: false, platno: null, prelaz: null,
      pitanje: {
        tip: 'JEDAN_TACAN', tekst: 'Pitanje?', slikaId: null, vremeSekunde: null,
        opcije: [{ tekst: 'a', tacna: true }, { tekst: 'b', tacna: false }], brojTacno: null, brojOdstupanje: null,
        odstupanjeTip: null, jedinica: null, tekstPrikaz: null, prihvatljiviOdgovori: [], skalaMinOznaka: null,
        skalaMaxOznaka: null,
      },
    };
    store.izmeniSlajd(13, cmd);
    await pomeriSat(800);
    const odServera: SlajdDetails = {
      ...slajd(13, 3), tip: 'PITANJE', naslov: null,
      pitanje: {
        id: 5, tip: 'JEDAN_TACAN', tekst: 'Pitanje?', slika: null, vremeSekunde: null,
        opcije: [{ id: 901, rb: 1, tekst: 'a', tacna: true }, { id: 902, rb: 2, tekst: 'b', tacna: false }],
        brojTacno: null, brojOdstupanje: null, odstupanjeTip: null, jedinica: null, tekstPrikaz: null,
        prihvatljiviOdgovori: null, skalaMinOznaka: null, skalaMaxOznaka: null,
      },
    };
    http.expectOne('api/slajdovi/13').flush(odServera);
    expect(store.slajdovi()[2].pitanje?.opcije.map(op => op.id)).toEqual([901, 902]);
  }));

  it('dodaj pravi lokalni nacrt posle izabranog; prva ispravna izmena ga šalje kao POST posle tog slajda', saLaznimSatom(async () => {
    ucitaj();
    store.izaberi(11);
    store.dodaj('PITANJE', 'TACNO_NETACNO');
    http.expectNone(() => true);
    const nacrt = store.izabrani()!;
    expect(nacrt.id).toBeLessThan(0);
    expect(ids()).toEqual([11, nacrt.id, 12, 13]);
    expect(nacrt.pitanje?.opcije.map(op => [op.tekst, op.tacna])).toEqual([['Tačno', true], ['Netačno', false]]);

    const cmd: SlajdCmd = {
      tip: 'PITANJE', naslov: null, sadrzaj: null, slikaId: null, beleske: null, postepeno: false, platno: null, prelaz: null,
      pitanje: { ...nacrtPitanje(nacrt), tekst: 'Zemlja je okrugla.' },
    };
    store.izmeniSlajd(nacrt.id, cmd);
    await pomeriSat(800);
    const req = http.expectOne(r => r.url === 'api/prezentacije/1/slajdovi');
    expect(req.request.method).toBe('POST');
    expect(req.request.params.get('posle')).toBe('11');
    req.flush({ ...slajd(20, 2), tip: 'PITANJE', naslov: null, pitanje: { ...nacrt.pitanje!, id: 8, tekst: 'Zemlja je okrugla.' } });
    expect(ids()).toEqual([11, 20, 12, 13]);
    expect(store.izabraniId()).toBe(20);

    // sledeća izmena istog (sada sačuvanog) slajda ide kao PUT na pravi id, i kad stigne sa starim id-jem
    store.izmeniSlajd(nacrt.id, { ...cmd, beleske: 'b' });
    await pomeriSat(800);
    http.expectOne('api/slajdovi/20').flush({ ...slajd(20, 2) });
  }));

  it('brisanje nacrta ne zove server', () => {
    ucitaj();
    store.dodaj('INFO');
    const id = store.izabraniId()!;
    store.obrisi(id);
    http.expectNone(() => true);
    expect(ids()).toEqual([11, 12, 13]);
  });

  it('obrisi sačuvan slajd šalje DELETE i bira suseda', () => {
    ucitaj();
    store.izaberi(12);
    store.obrisi(12);
    expect(ids()).toEqual([11, 13]);
    expect(store.izabraniId()).toBe(13);
    const req = http.expectOne('api/slajdovi/12');
    expect(req.request.method).toBe('DELETE');
    req.flush(null);
  });

  it('pomeri preko nacrta šalje samo sačuvane id-jeve', () => {
    ucitaj();
    store.izaberi(13);
    store.dodaj('INFO');
    store.pomeri(3, 0);
    expect(ids()[0]).toBeLessThan(0);
    http.expectNone('api/prezentacije/1/redosled');
    store.pomeri(1, 3);
    expect(http.expectOne('api/prezentacije/1/redosled').request.body).toEqual({ slajdIds: [12, 13, 11] });
  });

  it('neuspelo čuvanje pri izlasku (prelaz na drugu prezentaciju) javlja grešku korisniku', () => {
    const greska = vi.spyOn(TestBed.inject(NotificationStore), 'greska');
    ucitaj();
    store.izmeniSlajd(11, info('Pre izlaska'));
    store.ucitaj(2);
    http.expectOne('api/prezentacije/2').flush(prezentacija([slajd(21, 1)]));
    const put = http.expectOne('api/slajdovi/11');
    expect(put.request.body).toMatchObject({ naslov: 'Pre izlaska' });
    put.flush({ reason: 'Slajd nije pronađen.' }, { status: 404, statusText: 'Not Found' });
    expect(greska).toHaveBeenCalledExactlyOnceWith('Izmena slajda nije sačuvana: Slajd nije pronađen.', expect.anything());
    vi.restoreAllMocks();
  });

  it('primeniUvoz: slajdovi po rb, izabran prvi uvezen; kasnija izmena postojećeg i dalje ide PUT-om na njegov id', saLaznimSatom(async () => {
    store.ucitaj(1);
    http.expectOne('api/prezentacije/1').flush(prezentacija([slajd(1, 1, 'A'), slajd(2, 2, 'B')]));
    store.izaberi(1);
    // odgovor servera namerno nije poređan po rb
    store.primeniUvoz(prezentacija([slajd(2, 4, 'B'), slajd(6, 3, 'U2'), slajd(1, 1, 'A'), slajd(5, 2, 'U1')]));
    expect(ids()).toEqual([1, 5, 6, 2]);
    expect(store.slajdovi().map(s => s.rb)).toEqual([1, 2, 3, 4]);
    expect(store.izabraniId()).toBe(5);
    expect(store.prezentacija()!.brojSlajdova).toBe(4);
    store.izmeniSlajd(1, info('A izmenjen'));
    await pomeriSat(800);
    const put = http.expectOne('api/slajdovi/1');
    expect(put.request.method).toBe('PUT');
    put.flush(slajd(1, 1, 'A izmenjen'));
    expect(ids()).toEqual([1, 5, 6, 2]);
  }));

  it('primeniUvoz bez novih slajdova zadržava izbor', () => {
    ucitaj();
    store.izaberi(12);
    store.primeniUvoz(prezentacija([slajd(11, 1), slajd(12, 2), slajd(13, 3)]));
    expect(store.izabraniId()).toBe(12);
  });

  describe('sacuvajSve', () => {
    it('završava se tek kad PUT stigne', saLaznimSatom(async () => {
      ucitaj();
      store.izmeniSlajd(11, info('Pre pokretanja'));
      let gotovo = false;
      store.sacuvajSve().subscribe(() => (gotovo = true));
      const req = http.expectOne('api/slajdovi/11');
      await isprazniMikrozadatke();
      expect(gotovo).toBe(false);
      req.flush(slajd(11, 1, 'Pre pokretanja'));
      expect(gotovo).toBe(true);
      await pomeriSat(800);
    }));

    it('bez nesačuvanog se završava odmah', () => {
      ucitaj();
      let gotovo = false;
      store.sacuvajSve().subscribe(() => (gotovo = true));
      expect(gotovo).toBe(true);
    });

    it('neuspelo čuvanje daje grešku sa razlogom servera', saLaznimSatom(async () => {
      ucitaj();
      store.izmeniSlajd(11, info('X'));
      let greska: unknown = null;
      store.sacuvajSve().subscribe({ error: e => (greska = e) });
      http.expectOne('api/slajdovi/11').flush({ reason: 'Slajd nije pronađen.' }, { status: 404, statusText: 'Not Found' });
      expect(greska instanceof NijeSacuvano).toBe(true);
      expect((greska as Error).message).toBe('Slajd nije pronađen.');
      await pomeriSat(800);
    }));

    it('neispravan nacrt daje grešku odmah, bez zahteva', () => {
      ucitaj();
      store.izaberi(13);
      store.dodaj('PITANJE', 'JEDAN_TACAN');
      let greska: unknown = null;
      store.sacuvajSve().subscribe({ error: e => (greska = e) });
      http.expectNone(() => true);
      expect((greska as Error).message).toBe('Slajd 4 nije sačuvan: Tekst pitanja je obavezan (najviše 2000 znakova).');
    });

    it('čeka POST nacrta i izmenu stiglu dok je POST trajao', saLaznimSatom(async () => {
      ucitaj();
      store.izaberi(13);
      store.dodaj('INFO');
      const nacrt = store.izabraniId()!;
      store.izmeniSlajd(nacrt, info('Prvi'));
      let gotovo = false;
      store.sacuvajSve().subscribe(() => (gotovo = true));
      const post = http.expectOne(r => r.url === 'api/prezentacije/1/slajdovi');
      store.izmeniSlajd(nacrt, info('Drugi'));
      post.flush(slajd(30, 4, 'Prvi'));
      await isprazniMikrozadatke();
      expect(gotovo).toBe(false);
      const put = http.expectOne('api/slajdovi/30');
      expect(put.request.body.naslov).toBe('Drugi');
      put.flush(slajd(30, 4, 'Drugi'));
      expect(gotovo).toBe(true);
      await pomeriSat(800);
    }));
  });
});

describe('EditorStore: PLATNO', () => {
  let store: InstanceType<typeof EditorStore>;
  let http: HttpTestingController;
  const P0 = platnoFabrika();
  const P1: Platno = { ...platnoFabrika(), pozadina: { boja: '#EEEEEE', medijId: null } };
  const P2: Platno = { ...platnoFabrika(), pozadina: { boja: '#DDDDDD', medijId: null } };
  const platnoSlajd = (beleske: string | null = null, p: Platno = P0): SlajdDetails => ({
    id: 52, rb: 2, tip: 'PLATNO', naslov: null, sadrzaj: null, slika: null, beleske, postepeno: false, pitanje: null, platno: p,
    prelaz: null,
  });
  const platnoCmd = (beleske: string | null, p: Platno): SlajdCmd => ({
    tip: 'PLATNO', naslov: null, sadrzaj: null, slikaId: null, beleske, postepeno: false, pitanje: null, platno: p,
    prelaz: null,
  });

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [EditorStore, provideHttpClient(), provideHttpClientTesting()] });
    store = TestBed.inject(EditorStore);
    http = TestBed.inject(HttpTestingController);
    store.ucitaj(1);
    http.expectOne('api/prezentacije/1').flush({ ...prezentacija([slajd(51, 1), platnoSlajd()]), tema: 'PAPIR' });
  });

  afterEach(() => http.verify());

  it('dodaj(PLATNO) pravi nacrt sa praznim platnom teme i šalje POST odmah (nacrt je ispravan)', saLaznimSatom(async () => {
    store.izaberi(51);
    store.dodaj('PLATNO');
    const nacrt = store.izabrani()!;
    expect(nacrt.id).toBeLessThan(0);
    expect(nacrt.tip).toBe('PLATNO');
    expect(nacrt.platno).toEqual(novoPlatno('PAPIR', 'PRAZNO'));
    const post = http.expectOne(r => r.url === 'api/prezentacije/1/slajdovi');
    expect(post.request.method).toBe('POST');
    expect(post.request.params.get('posle')).toBe('51');
    expect(post.request.body.platno).toEqual(novoPlatno('PAPIR', 'PRAZNO'));
    post.flush({ ...platnoSlajd(null, novoPlatno('PAPIR', 'PRAZNO')), id: 60 });
    expect(store.izabraniId()).toBe(60);
    await pomeriSat(800);
  }));

  it('dodaj(PLATNO, undefined, NASLOV_I_TEKST) pravi naslov i telo iz teme', saLaznimSatom(async () => {
    store.dodaj('PLATNO', undefined, 'NASLOV_I_TEKST');
    expect(store.izabrani()!.platno).toEqual(novoPlatno('PAPIR', 'NASLOV_I_TEKST'));
    http.expectOne(r => r.url === 'api/prezentacije/1/slajdovi').flush({ ...platnoSlajd(), id: 61, rb: 3 });
    await pomeriSat(800);
  }));

  it('dodaj(INFO) ne šalje ništa (prazan info nije ispravan)', saLaznimSatom(async () => {
    store.dodaj('INFO');
    await pomeriSat(800);
    http.expectNone(() => true);
  }));

  it('izmeniPlatno posle izmene beleški: PUT nosi i beleške i novo platno', saLaznimSatom(async () => {
    store.izmeniSlajd(52, platnoCmd('B1', P0));
    store.izmeniPlatno(52, P1);
    expect(store.slajdovi()[1].platno).toBe(P1);
    expect(store.slajdovi()[1].beleske).toBe('B1');
    await pomeriSat(800);
    const put = http.expectOne('api/slajdovi/52');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body.beleske).toBe('B1');
    expect(put.request.body.platno).toBe(P1);
    put.flush(platnoSlajd('B1', P1));
  }));

  it('izmeniPlatno bez ranije lokalne izmene polazi od sačuvanog slajda (beleške sa servera ostaju)', saLaznimSatom(async () => {
    store.ucitaj(1);
    http.expectOne('api/prezentacije/1').flush({ ...prezentacija([slajd(51, 1), platnoSlajd('Sa servera')]), tema: 'PAPIR' });
    store.izmeniPlatno(52, P1);
    await pomeriSat(800);
    const put = http.expectOne('api/slajdovi/52');
    expect(put.request.body).toMatchObject({ tip: 'PLATNO', beleske: 'Sa servera' });
    expect(put.request.body.platno).toBe(P1);
    put.flush(platnoSlajd('Sa servera', P1));
  }));

  it('izmeniPlatno za INFO slajd ne radi ništa', saLaznimSatom(async () => {
    const pre = store.slajdovi()[0];
    store.izmeniPlatno(51, P1);
    expect(store.slajdovi()[0]).toBe(pre);
    await pomeriSat(800);
    http.expectNone(() => true);
  }));

  it('isto platno (isti objekat) ne pravi novu izmenu ni PUT', saLaznimSatom(async () => {
    store.izmeniPlatno(52, P0);
    await pomeriSat(800);
    http.expectNone(() => true);
    expect(store.imaNesacuvano()).toBe(false);
  }));

  it('pražnjenje: sacuvajSve prvo upisuje otvorenu izmenu editora, pa PUT nosi to platno', saLaznimSatom(async () => {
    store.registrujPraznjenje(() => store.izmeniPlatno(52, P2), () => true);
    let gotovo = false;
    store.sacuvajSve().subscribe(() => (gotovo = true));
    const put = http.expectOne('api/slajdovi/52');
    expect(put.request.body.platno).toBe(P2);
    put.flush(platnoSlajd(null, P2));
    expect(gotovo).toBe(true);
    await pomeriSat(800);
  }));

  it('sacuvajOdmah i sacuvajPreIzlaska zovu pražnjenje (jednom svaki)', saLaznimSatom(async () => {
    const isprazni = vi.fn();
    store.registrujPraznjenje(isprazni);
    store.sacuvajOdmah();
    expect(isprazni).toHaveBeenCalledTimes(1);
    store.sacuvajPreIzlaska();
    expect(isprazni).toHaveBeenCalledTimes(2);
    store.isprazni();
    expect(isprazni).toHaveBeenCalledTimes(3);
    await pomeriSat(800);
  }));

  it('sacuvajPreIzlaska šalje platno upisano pražnjenjem', () => {
    store.registrujPraznjenje(() => store.izmeniPlatno(52, P2), () => true);
    store.sacuvajPreIzlaska();
    const put = http.expectOne('api/slajdovi/52');
    expect(put.request.body.platno).toBe(P2);
    put.flush(platnoSlajd(null, P2));
  });

  it('imaNesacuvano je true dok je u editoru nešto otvoreno (i bez izmene), false posle odjave', () => {
    let otvoreno = true;
    const odjavi = store.registrujPraznjenje(() => undefined, () => otvoreno);
    expect(store.imaNesacuvano()).toBe(true);
    otvoreno = false;
    expect(store.imaNesacuvano()).toBe(false);
    otvoreno = true;
    odjavi();
    expect(store.imaNesacuvano()).toBe(false);
  });

  it('registrujPraznjenje vraća odjavu koja briše samo svoju registraciju (stara instanca editora ne briše novu)', () => {
    const stara = vi.fn();
    const nova = vi.fn();
    const odjaviStaru = store.registrujPraznjenje(stara, () => true);
    const odjaviNovu = store.registrujPraznjenje(nova, () => true);
    odjaviStaru();
    store.isprazni();
    expect(stara).not.toHaveBeenCalled();
    expect(nova).toHaveBeenCalledTimes(1);
    expect(store.imaNesacuvano()).toBe(true);
    odjaviNovu();
    store.isprazni();
    expect(nova).toHaveBeenCalledTimes(1);
    expect(store.imaNesacuvano()).toBe(false);
    odjaviNovu();   // ponovljena odjava ne smeta
    const treca = vi.fn();
    const odjaviTrecu = store.registrujPraznjenje(treca);
    odjaviStaru();
    store.isprazni();
    expect(treca).toHaveBeenCalledTimes(1);
    odjaviTrecu();
    store.isprazni();
    expect(treca).toHaveBeenCalledTimes(1);
  });

  it('dokument koji server ne bi primio (#ggg) se ne šalje; status kaže zašto', saLaznimSatom(async () => {
    const los: Platno = { ...P0, pozadina: { boja: '#ggg', medijId: null } };
    store.izmeniPlatno(52, los);
    expect(store.neispravni().has(52)).toBe(false);   // lista proverava samo brojeve (odluka 10)
    await pomeriSat(800);
    http.expectNone('api/slajdovi/52');
    expect(store.cuvanje()).toBe('greska');
    expect(store.greska()).toBe('Slajd 2 nije sačuvan: Boja nije ispravna (#RRGGBB).');
    let greska: unknown = null;
    store.sacuvajSve().subscribe({ error: e => (greska = e) });
    expect((greska as Error).message).toBe('Slajd 2 nije sačuvan: Boja nije ispravna (#RRGGBB).');
    store.sacuvajPreIzlaska();
    http.expectNone(() => true);
  }));
});

describe('EditorStore: RegistarCuvanja (sesija prezentacija-<id>)', () => {
  let http: HttpTestingController;
  let registar: RegistarCuvanja;
  let nesacuvane: NesacuvaneIzmene;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    registar = TestBed.inject(RegistarCuvanja);
    nesacuvane = TestBed.inject(NesacuvaneIzmene);
  });

  afterEach(() => http.verify());

  /** Store u svom injektoru (kao stranica editora), da test može da ga uništi (napušten editor). */
  function napravi(): { store: InstanceType<typeof EditorStore>; unisti: () => void } {
    const injektor = createEnvironmentInjector([EditorStore], TestBed.inject(EnvironmentInjector));
    return { store: injektor.get(EditorStore), unisti: () => injektor.destroy() };
  }

  function prez(id: number, slajdovi: SlajdDetails[]): PrezentacijaDetails {
    return { ...prezentacija(slajdovi), id };
  }

  function ucitajU(store: InstanceType<typeof EditorStore>, id = 1, slajdovi = [slajd(11, 1), slajd(12, 2)]): void {
    store.ucitaj(id);
    http.expectOne(`api/prezentacije/${id}`).flush(prez(id, slajdovi));
  }

  it('napušten editor (PUT iz sacuvajPreIzlaska na putu): drugi store čita prezentaciju tek posle odgovora na PUT', saLaznimSatom(async () => {
    const a = napravi();
    ucitajU(a.store);
    a.store.izmeniSlajd(11, info('Pre izlaska'));
    a.unisti();
    const put = http.expectOne('api/slajdovi/11');
    expect(put.request.method).toBe('PUT');
    const b = napravi();
    b.store.ucitaj(1);
    http.expectNone('api/prezentacije/1');
    put.flush(slajd(11, 1, 'Pre izlaska'));
    http.expectOne('api/prezentacije/1').flush(prez(1, [slajd(11, 1, 'Pre izlaska'), slajd(12, 2)]));
    http.expectNone('api/prezentacije/1');
    expect(b.store.slajdovi()[0].naslov).toBe('Pre izlaska');
    b.unisti();
  }));

  it('napušten editor, PUT padne (500): drugi store čita prezentaciju posle neuspeha', saLaznimSatom(async () => {
    const a = napravi();
    ucitajU(a.store);
    a.store.izmeniSlajd(11, info('Pre izlaska'));
    a.unisti();
    const put = http.expectOne('api/slajdovi/11');
    const b = napravi();
    b.store.ucitaj(1);
    http.expectNone('api/prezentacije/1');
    put.flush({ reason: 'Greška.' }, { status: 500, statusText: 'Server Error' });
    http.expectOne('api/prezentacije/1').flush(prez(1, [slajd(11, 1), slajd(12, 2)]));
    expect(b.store.prezentacija()?.id).toBe(1);
    b.unisti();
  }));

  it('brojač sesije preživi ponovno učitavanje: PUT započet pre ucitaj iste prezentacije i dalje drži sesiju', saLaznimSatom(async () => {
    const a = napravi();
    ucitajU(a.store);
    a.store.izmeniSlajd(11, info('X'));
    a.store.sacuvajOdmah();
    const put = http.expectOne('api/slajdovi/11');
    // ponovno čitanje iste prezentacije: generacija se menja, brojač store-a ide na 0
    a.store.ucitaj(1);
    expect(registar.zauzet('prezentacija-1')).toBe(true);
    let mir = false;
    registar.sacekaj('prezentacija-1').subscribe(() => (mir = true));
    const b = napravi();
    b.store.ucitaj(1);
    http.expectNone('api/prezentacije/1');
    expect(mir).toBe(false);
    put.flush(slajd(11, 1, 'X'));
    expect(registar.zauzet('prezentacija-1')).toBe(false);
    expect(mir).toBe(true);
    const citanja = http.match('api/prezentacije/1');
    expect(citanja.length).toBe(2);
    for (const c of citanja) c.flush(prez(1, [slajd(11, 1, 'X'), slajd(12, 2)]));
    expect(b.store.slajdovi()[0].naslov).toBe('X');
    a.unisti();
    b.unisti();
  }));

  it('ucitaj druge prezentacije ne čeka upis prve', saLaznimSatom(async () => {
    const a = napravi();
    ucitajU(a.store);
    a.store.izmeniSlajd(11, info('Pre izlaska'));
    a.unisti();
    const put = http.expectOne('api/slajdovi/11');
    const b = napravi();
    b.store.ucitaj(2);
    http.expectOne('api/prezentacije/2').flush(prez(2, [slajd(21, 1)]));
    expect(b.store.prezentacija()?.id).toBe(2);
    put.flush(slajd(11, 1, 'Pre izlaska'));
    b.unisti();
  }));

  it('NesacuvaneIzmene: izmena na čekanju i njen PUT se broje jednom; otvoreno() u editoru platna broji se i bez izmene', saLaznimSatom(async () => {
    const slusalac = vi.spyOn(window, 'addEventListener');
    const a = napravi();
    ucitajU(a.store);
    expect(nesacuvane.broj()).toBe(0);
    a.store.izmeniSlajd(11, info('A'));
    expect(nesacuvane.broj()).toBe(1);
    // registar.promena(): upozorenje pre zatvaranja kartice je uključeno odmah, pre debounce-a
    expect(slusalac).toHaveBeenCalledWith('beforeunload', expect.any(Function));
    await pomeriSat(800);
    const put = http.expectOne('api/slajdovi/11');
    expect(nesacuvane.broj()).toBe(1);
    put.flush(slajd(11, 1, 'A'));
    expect(nesacuvane.broj()).toBe(0);
    let otvoreno = true;
    const odjavi = a.store.registrujPraznjenje(() => undefined, () => otvoreno);
    expect(nesacuvane.broj()).toBe(1);
    otvoreno = false;
    expect(nesacuvane.broj()).toBe(0);
    odjavi();
    a.unisti();
    expect(nesacuvane.broj()).toBe(0);
    vi.restoreAllMocks();
  }));

  it('prelaz 5 -> 6: PUT iz sacuvajPreIzlaska je u sesiji prezentacija-5, a ucitaj(5) u drugom store-u ga čeka', saLaznimSatom(async () => {
    const a = napravi();
    ucitajU(a.store, 5, [slajd(51, 1), slajd(52, 2)]);
    a.store.izmeniSlajd(51, info('U petici'));
    a.store.ucitaj(6);
    const put = http.expectOne('api/slajdovi/51');
    http.expectOne('api/prezentacije/6').flush(prez(6, [slajd(61, 1), slajd(62, 2)]));
    expect(registar.zauzet('prezentacija-5')).toBe(true);
    expect(registar.zauzet('prezentacija-6')).toBe(false);
    // zatvorena sesija 5 broji samo svoj PUT, ne izmene prezentacije 6 (te su u sesiji 6)
    a.store.izmeniSlajd(61, info('a'));
    a.store.izmeniSlajd(62, info('b'));
    expect(nesacuvane.broj()).toBe(3);
    const b = napravi();
    b.store.ucitaj(5);
    http.expectNone('api/prezentacije/5');
    put.flush(slajd(51, 1, 'U petici'));
    expect(registar.zauzet('prezentacija-5')).toBe(false);
    http.expectOne('api/prezentacije/5').flush(prez(5, [slajd(51, 1, 'U petici'), slajd(52, 2)]));
    expect(b.store.slajdovi()[0].naslov).toBe('U petici');
    expect(nesacuvane.broj()).toBe(2);
    await pomeriSat(800);
    http.expectOne('api/slajdovi/61').flush(slajd(61, 1, 'a'));
    http.expectOne('api/slajdovi/62').flush(slajd(62, 2, 'b'));
    expect(nesacuvane.broj()).toBe(0);
    a.unisti();
    b.unisti();
  }));

  it('zahtev koji odgovor na POST nacrta pokrene posle napuštanja editora (DELETE obrisanog nacrta) se i dalje čeka', saLaznimSatom(async () => {
    const a = napravi();
    ucitajU(a.store);
    a.store.izaberi(12);
    a.store.dodaj('INFO');
    const nacrt = a.store.izabraniId()!;
    a.store.izmeniSlajd(nacrt, info('Nov'));
    a.store.sacuvajOdmah();
    const post = http.expectOne(r => r.url === 'api/prezentacije/1/slajdovi');
    a.store.obrisi(nacrt);
    a.unisti();
    const b = napravi();
    b.store.ucitaj(1);
    http.expectNone('api/prezentacije/1');
    post.flush(slajd(30, 3, 'Nov'));
    const del = http.expectOne('api/slajdovi/30');
    expect(del.request.method).toBe('DELETE');
    http.expectNone('api/prezentacije/1');
    del.flush(null);
    http.expectOne('api/prezentacije/1').flush(prez(1, [slajd(11, 1), slajd(12, 2)]));
    expect(registar.zauzet('prezentacija-1')).toBe(false);
    b.unisti();
  }));

  /** Nacrt, POST u toku i izmena stigla dok POST traje (čeka u store-u). */
  function nacrtUSlanju(store: InstanceType<typeof EditorStore>, id: number, posle: number) {
    store.izaberi(posle);
    store.dodaj('INFO');
    const nacrt = store.izabraniId()!;
    store.izmeniSlajd(nacrt, info('Prvi'));
    store.sacuvajOdmah();
    const post = http.expectOne(r => r.url === `api/prezentacije/${id}/slajdovi`);
    expect(post.request.body.naslov).toBe('Prvi');
    store.izmeniSlajd(nacrt, info('Drugi'));
    return { nacrt, post };
  }

  it('izmena nacrta stigla dok traje POST, pa napušten editor: odgovor na POST šalje PUT sa izmenom, registar ga čeka', saLaznimSatom(async () => {
    const a = napravi();
    ucitajU(a.store);
    const { post } = nacrtUSlanju(a.store, 1, 12);
    a.unisti();
    expect(nesacuvane.broj()).toBe(1);
    const b = napravi();
    b.store.ucitaj(1);
    http.expectNone('api/prezentacije/1');
    post.flush(slajd(30, 3, 'Prvi'));
    const put = http.expectOne('api/slajdovi/30');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body.naslov).toBe('Drugi');
    expect(nesacuvane.broj()).toBe(1);
    http.expectNone('api/prezentacije/1');
    put.flush(slajd(30, 3, 'Drugi'));
    http.expectOne('api/prezentacije/1').flush(prez(1, [slajd(11, 1), slajd(12, 2), slajd(30, 3, 'Drugi')]));
    expect(b.store.slajdovi()[2].naslov).toBe('Drugi');
    expect(nesacuvane.broj()).toBe(0);
    expect(registar.zauzet('prezentacija-1')).toBe(false);
    b.unisti();
  }));

  it('izmena nacrta stigla dok traje POST, pa prelaz 5 -> 6: PUT ide za slajd prezentacije 5, stanje 6 ostaje, ponovno otvaranje 5 čeka PUT', saLaznimSatom(async () => {
    const a = napravi();
    ucitajU(a.store, 5, [slajd(51, 1), slajd(52, 2)]);
    const { post } = nacrtUSlanju(a.store, 5, 52);
    a.store.ucitaj(6);
    http.expectOne('api/prezentacije/6').flush(prez(6, [slajd(61, 1)]));
    const stanje6 = a.store.prezentacija();
    const b = napravi();
    b.store.ucitaj(5);
    http.expectNone('api/prezentacije/5');
    post.flush(slajd(30, 3, 'Prvi'));
    const put = http.expectOne('api/slajdovi/30');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body.naslov).toBe('Drugi');
    expect(registar.zauzet('prezentacija-5')).toBe(true);
    expect(registar.zauzet('prezentacija-6')).toBe(false);
    expect(a.store.prezentacija()).toBe(stanje6);
    expect(a.store.izabraniId()).toBe(61);
    expect(nesacuvane.broj()).toBe(1);
    http.expectNone('api/prezentacije/5');
    put.flush(slajd(30, 3, 'Drugi'));
    http.expectOne('api/prezentacije/5').flush(prez(5, [slajd(51, 1), slajd(52, 2), slajd(30, 3, 'Drugi')]));
    expect(registar.zauzet('prezentacija-5')).toBe(false);
    expect(nesacuvane.broj()).toBe(0);
    a.unisti();
    b.unisti();
  }));

  it('nacrt obrisan dok traje POST, pa prelaz 5 -> 6: odgovor na POST briše napravljen slajd (DELETE u sesiji 5)', saLaznimSatom(async () => {
    const a = napravi();
    ucitajU(a.store, 5, [slajd(51, 1), slajd(52, 2)]);
    const { nacrt, post } = nacrtUSlanju(a.store, 5, 52);
    a.store.obrisi(nacrt);
    a.store.ucitaj(6);
    http.expectOne('api/prezentacije/6').flush(prez(6, [slajd(61, 1)]));
    post.flush(slajd(30, 3, 'Prvi'));
    const del = http.expectOne('api/slajdovi/30');
    expect(del.request.method).toBe('DELETE');
    expect(registar.zauzet('prezentacija-5')).toBe(true);
    del.flush(null);
    expect(registar.zauzet('prezentacija-5')).toBe(false);
    expect(a.store.slajdovi().map(s => s.id)).toEqual([61]);
    a.unisti();
  }));

  describe('neuspeh posle napuštanja editora ili prelaza: globalna poruka (store više nije na ekranu)', () => {
    let greska: ReturnType<typeof vi.spyOn>;
    const pao = { status: 500, statusText: 'Server Error' };

    beforeEach(() => {
      greska = vi.spyOn(TestBed.inject(NotificationStore), 'greska');
    });

    afterEach(() => vi.restoreAllMocks());

    it('POST nacrta padne posle napuštanja editora', saLaznimSatom(async () => {
      const a = napravi();
      ucitajU(a.store);
      const { post } = nacrtUSlanju(a.store, 1, 12);
      a.unisti();
      post.flush({ reason: 'Server ne radi.' }, pao);
      expect(greska).toHaveBeenCalledExactlyOnceWith('Novi slajd nije sačuvan: Server ne radi.', { grupa: 'uzivo-cuvanje-pri-izlasku' });
      expect(registar.zauzet('prezentacija-1')).toBe(false);
    }));

    it('POST nacrta padne posle prelaza 5 -> 6 (stanje 6 se ne dira)', saLaznimSatom(async () => {
      const a = napravi();
      ucitajU(a.store, 5, [slajd(51, 1), slajd(52, 2)]);
      const { post } = nacrtUSlanju(a.store, 5, 52);
      a.store.ucitaj(6);
      http.expectOne('api/prezentacije/6').flush(prez(6, [slajd(61, 1)]));
      post.flush({ reason: 'Server ne radi.' }, pao);
      expect(greska).toHaveBeenCalledExactlyOnceWith('Novi slajd nije sačuvan: Server ne radi.', { grupa: 'uzivo-cuvanje-pri-izlasku' });
      expect(a.store.greska()).toBeNull();
      a.unisti();
    }));

    it('naknadni PUT izmene nacrta padne posle napuštanja editora', saLaznimSatom(async () => {
      const a = napravi();
      ucitajU(a.store);
      const { post } = nacrtUSlanju(a.store, 1, 12);
      a.unisti();
      post.flush(slajd(30, 3, 'Prvi'));
      http.expectOne('api/slajdovi/30').flush({ reason: 'Server ne radi.' }, pao);
      expect(greska).toHaveBeenCalledExactlyOnceWith('Izmena slajda nije sačuvana: Server ne radi.', { grupa: 'uzivo-cuvanje-pri-izlasku' });
    }));

    it('naknadni DELETE nacrta obrisanog dok je POST trajao padne posle napuštanja editora', saLaznimSatom(async () => {
      const a = napravi();
      ucitajU(a.store);
      const { nacrt, post } = nacrtUSlanju(a.store, 1, 12);
      a.store.obrisi(nacrt);
      a.unisti();
      post.flush(slajd(30, 3, 'Prvi'));
      http.expectOne('api/slajdovi/30').flush({ reason: 'Server ne radi.' }, pao);
      expect(greska).toHaveBeenCalledExactlyOnceWith('Brisanje slajda nije uspelo: Server ne radi.', { grupa: 'uzivo-cuvanje-pri-izlasku' });
    }));

    it('nacrt poslat tek pri napuštanju (POST iz sacuvajPreIzlaska) padne: poruka kaže da novi slajd nije sačuvan', saLaznimSatom(async () => {
      const a = napravi();
      ucitajU(a.store);
      a.store.izaberi(12);
      a.store.dodaj('INFO');
      a.store.izmeniSlajd(a.store.izabraniId()!, info('Nov'));
      a.unisti();
      http.expectOne(r => r.url === 'api/prezentacije/1/slajdovi').flush({ reason: 'Server ne radi.' }, pao);
      expect(greska).toHaveBeenCalledExactlyOnceWith('Novi slajd nije sačuvan: Server ne radi.', { grupa: 'uzivo-cuvanje-pri-izlasku' });
    }));

    it('podešavanja prezentacije padnu posle napuštanja editora', saLaznimSatom(async () => {
      const a = napravi();
      ucitajU(a.store);
      const p = a.store.prezentacija()!;
      a.store.izmeniPodesavanja({
        naziv: 'Novi naziv', opis: p.opis, tema: p.tema, takmicenje: p.takmicenje, telefonPrikaz: p.telefonPrikaz,
        detaljiDozvoljeni: p.detaljiDozvoljeni,
      });
      const req = http.expectOne('api/prezentacije/1');
      expect(req.request.method).toBe('PUT');
      a.unisti();
      req.flush({ reason: 'Server ne radi.' }, pao);
      expect(greska).toHaveBeenCalledExactlyOnceWith('Podešavanja prezentacije nisu sačuvana: Server ne radi.', { grupa: 'uzivo-cuvanje-pri-izlasku' });
    }));

    it('neuspeh dok je editor otvoren ide samo u status editora, ne u globalnu poruku', saLaznimSatom(async () => {
      const a = napravi();
      ucitajU(a.store);
      const { post } = nacrtUSlanju(a.store, 1, 12);
      post.flush({ reason: 'Server ne radi.' }, pao);
      expect(greska).not.toHaveBeenCalled();
      expect(a.store.greska()).toBe('Server ne radi.');
      a.unisti();
      http.expectOne(r => r.url === 'api/prezentacije/1/slajdovi').flush(slajd(30, 3, 'Drugi'));
    }));
  });

  it('registracija i odjava pražnjenja javljaju registru: upozorenje pre zatvaranja kartice prati otvoreno()', () => {
    const dodat = vi.spyOn(window, 'addEventListener');
    const skinut = vi.spyOn(window, 'removeEventListener');
    const a = napravi();
    ucitajU(a.store);
    const odjavi = a.store.registrujPraznjenje(() => undefined, () => true);
    expect(dodat).toHaveBeenCalledWith('beforeunload', expect.any(Function));
    odjavi();
    expect(skinut).toHaveBeenCalledWith('beforeunload', expect.any(Function));
    dodat.mockClear();
    const odjaviDrugu = a.store.registrujPraznjenje(() => undefined, () => true);
    expect(dodat).toHaveBeenCalledWith('beforeunload', expect.any(Function));
    skinut.mockClear();
    odjaviDrugu();
    expect(skinut).toHaveBeenCalledWith('beforeunload', expect.any(Function));
    a.unisti();
    vi.restoreAllMocks();
  });
});

function nacrtPitanje(s: SlajdDetails) {
  const p = s.pitanje!;
  return {
    tip: p.tip, tekst: p.tekst, slikaId: null, vremeSekunde: null, opcije: p.opcije.map(o => ({ tekst: o.tekst, tacna: o.tacna })),
    brojTacno: null, brojOdstupanje: null, odstupanjeTip: null, jedinica: null, tekstPrikaz: null,
    prihvatljiviOdgovori: [], skalaMinOznaka: null, skalaMaxOznaka: null,
  };
}

describe('EditorStore: prelaz preživi svaki PUT koji ga ne menja (F16; PUT je puna zamena)', () => {
  let store: InstanceType<typeof EditorStore>;
  let http: HttpTestingController;
  const PR: Prelaz = { efekat: 'GURANJE', smer: 'GORE', trajanjeMs: 900 };
  const P1: Platno = { ...platnoFabrika(), pozadina: { boja: '#EEEEEE', medijId: null } };
  const sa = (s: SlajdDetails, prelaz: Prelaz | null = PR): SlajdDetails => ({ ...s, prelaz });
  const platnoSlajd = (id: number, rb: number): SlajdDetails => ({
    id, rb, tip: 'PLATNO', naslov: null, sadrzaj: null, slika: null, beleske: 'B', postepeno: false, pitanje: null,
    platno: platnoFabrika(), prelaz: PR,
  });

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [EditorStore, provideHttpClient(), provideHttpClientTesting()] });
    store = TestBed.inject(EditorStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function ucitaj(slajdovi: SlajdDetails[]): void {
    store.ucitaj(1);
    http.expectOne('api/prezentacije/1').flush(prezentacija(slajdovi));
  }

  it('izmeniPlatno bez lokalne izmene: PUT nosi prelaz sa servera', saLaznimSatom(async () => {
    ucitaj([sa(slajd(11, 1)), platnoSlajd(12, 2)]);
    store.izmeniPlatno(12, P1);
    await pomeriSat(800);
    const put = http.expectOne('api/slajdovi/12');
    expect(put.request.body.platno).toBe(P1);
    expect(put.request.body.prelaz).toEqual(PR);
    put.flush({ ...platnoSlajd(12, 2), platno: P1 });
  }));

  it('izmeniPlatno posle lokalne izmene prelaza: PUT nosi nov prelaz (poslednja komanda), lokalni prikaz ga normalizuje', saLaznimSatom(async () => {
    ucitaj([platnoSlajd(12, 1)]);
    const cmd: SlajdCmd = {
      tip: 'PLATNO', naslov: null, sadrzaj: null, slikaId: null, beleske: 'B', postepeno: false, pitanje: null,
      platno: platnoFabrika(), prelaz: { efekat: 'BRISANJE', smer: null, trajanjeMs: 400 },
    };
    store.izmeniSlajd(12, cmd);
    expect(store.slajdovi()[0].prelaz).toEqual({ efekat: 'BRISANJE', smer: 'DESNO', trajanjeMs: 400 });
    store.izmeniPlatno(12, P1);
    await pomeriSat(800);
    const put = http.expectOne('api/slajdovi/12');
    expect(put.request.body.prelaz).toEqual({ efekat: 'BRISANJE', smer: null, trajanjeMs: 400 });
    put.flush({ ...platnoSlajd(12, 1), platno: P1, prelaz: { efekat: 'BRISANJE', smer: 'DESNO', trajanjeMs: 400 } });
  }));

  it('odgovor servera bez polja prelaz (stari server, fikstura): PUT iz izmeniPlatno šalje ključ prelaz: null', saLaznimSatom(async () => {
    const bez = platnoSlajd(12, 1) as Partial<SlajdDetails>;
    delete bez.prelaz;
    ucitaj([bez as SlajdDetails]);
    store.izmeniPlatno(12, P1);
    await pomeriSat(800);
    const put = http.expectOne('api/slajdovi/12');
    expect('prelaz' in put.request.body).toBe(true);
    expect(put.request.body.prelaz).toBeNull();
    put.flush({ ...platnoSlajd(12, 1), platno: P1, prelaz: null });
  }));

  it('dupliraj nesačuvanog slajda: kopija (POST) nosi prelaz; dupliraj sačuvanog: server kopira, lista prima odgovor', saLaznimSatom(async () => {
    ucitaj([sa(slajd(11, 1)), sa(slajd(12, 2), { efekat: 'FADE', smer: null, trajanjeMs: 300 })]);
    store.izmeniSlajd(11, { ...info('Izmenjen'), prelaz: PR });
    store.dupliraj(11);
    const post = http.expectOne(r => r.url === 'api/prezentacije/1/slajdovi');
    expect(post.request.body.prelaz).toEqual(PR);
    post.flush({ ...sa(slajd(60, 2, 'Izmenjen')) });
    store.dupliraj(12);
    const kopija = http.expectOne('api/slajdovi/12/dupliraj');
    kopija.flush(sa(slajd(61, 4), { efekat: 'FADE', smer: null, trajanjeMs: 300 }));
    expect(store.slajdovi().find(s => s.id === 61)!.prelaz).toEqual({ efekat: 'FADE', smer: null, trajanjeMs: 300 });
    await pomeriSat(800);
    for (const r of http.match('api/slajdovi/11')) r.flush(sa(slajd(11, 1, 'Izmenjen')));
  }));

  it('primeniUvoz: postojeći slajd zadržava prelaz iz odgovora, slajd sa lokalnom izmenom svoj; sledeći PUT ga nosi', saLaznimSatom(async () => {
    ucitaj([sa(slajd(1, 1, 'A')), sa(slajd(2, 2, 'B'))]);
    const lokalni: Prelaz = { efekat: 'BRISANJE', smer: 'LEVO', trajanjeMs: 1500 };
    store.izmeniSlajd(2, { ...info('B lokalno'), prelaz: lokalni });
    store.primeniUvoz(prezentacija([sa(slajd(1, 1, 'A')), sa(slajd(2, 3, 'B')), sa(slajd(5, 2, 'U1'), null)]));
    expect(store.slajdovi().map(s => [s.id, s.prelaz])).toEqual([[1, PR], [5, null], [2, lokalni]]);
    store.izmeniSlajd(1, { ...info('A izmenjen'), prelaz: store.slajdovi()[0].prelaz });
    await pomeriSat(800);
    const put1 = http.expectOne('api/slajdovi/1');
    expect(put1.request.body.prelaz).toEqual(PR);
    put1.flush(sa(slajd(1, 1, 'A izmenjen')));
    const put2 = http.expectOne('api/slajdovi/2');
    expect(put2.request.body.prelaz).toEqual(lokalni);
    put2.flush(sa(slajd(2, 3, 'B lokalno'), lokalni));
  }));

  it('sacuvajPreIzlaska šalje poslednju komandu sa prelazom', () => {
    ucitaj([platnoSlajd(12, 1)]);
    store.izmeniPlatno(12, P1);
    store.sacuvajPreIzlaska();
    const put = http.expectOne('api/slajdovi/12');
    expect(put.request.body.prelaz).toEqual(PR);
    put.flush({ ...platnoSlajd(12, 1), platno: P1 });
  });

  it('neispravan prelaz (50 ms) se ne šalje, a slajd je u listi neispravnih', saLaznimSatom(async () => {
    ucitaj([sa(slajd(11, 1))]);
    store.izmeniSlajd(11, { ...info('Uvod'), prelaz: { efekat: 'FADE', smer: null, trajanjeMs: 50 } });
    expect(store.neispravni().has(11)).toBe(true);
    await pomeriSat(800);
    http.expectNone('api/slajdovi/11');
    expect(store.greska()).toBe('Slajd 1 nije sačuvan: Trajanje prelaza mora biti od 0,1 do 5 sekundi.');
  }));
});

describe('EditorStore: ZADATAK', () => {
  let store: InstanceType<typeof EditorStore>;
  let http: HttpTestingController;
  const LIST: CvorIzbora = { id: 2, naziv: '2 → 10', list: true, brojAktivnih: 1, iskljucena: false, deca: [] };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [EditorStore, provideHttpClient(), provideHttpClientTesting()] });
    store = TestBed.inject(EditorStore);
    http = TestBed.inject(HttpTestingController);
    store.ucitaj(1);
    http.expectOne('api/prezentacije/1').flush(prezentacija([slajd(11, 1), slajd(12, 2)]));
  });

  afterEach(() => http.verify());

  const ids = () => store.slajdovi().map(s => s.id);

  it('dodajZadatak: nacrt posle izabranog sa opisom iz čvora (oznaka odmah), POST odmah sa grupom, bez tajmera, sve aktivne', saLaznimSatom(async () => {
    store.izaberi(11);
    store.dodajZadatak(LIST);
    const nacrt = store.izabrani()!;
    expect(nacrt.id).toBeLessThan(0);
    expect(ids()).toEqual([11, nacrt.id, 12]);
    expect(nacrt.tip).toBe('ZADATAK');
    expect(oznakaSlajda(nacrt)).toBe('Zadatak: 2 → 10');
    expect(nacrt.zadatak).toEqual(expect.objectContaining({
      grupaId: 2, grupaNaziv: '2 → 10', putanja: [{ id: 2, naziv: '2 → 10' }], list: true, brojAktivnihVarijanti: 1, iskljucena: false,
      upozorenja: [],
    }));

    const post = http.expectOne(r => r.url === 'api/prezentacije/1/slajdovi');
    expect(post.request.method).toBe('POST');
    expect(post.request.params.get('posle')).toBe('11');
    expect(post.request.body).toEqual(expect.objectContaining({
      tip: 'ZADATAK', pitanje: null, platno: null, zadatak: { grupaId: 2, vremeSekunde: null, brojVarijanti: null, nivo: null },
    }));
    post.flush({ ...zadatakSlajd({ vremeSekunde: null }), id: 30, rb: 2 });
    expect(ids()).toEqual([11, 30, 12]);
    expect(store.izabraniId()).toBe(30);
    // opis sa servera zamenjuje lokalni (putanja od korena)
    expect(store.izabrani()!.zadatak!.putanja.map(p => p.id)).toEqual([1, 2]);
    await pomeriSat(800);
  }));

  it('dodajZadatak(čvor, posle): posle zadatog slajda; unutrašnji čvor i isključena tema se prenose u nacrt', saLaznimSatom(async () => {
    store.izaberi(11);
    store.dodajZadatak({ id: 1, naziv: 'Konverzije brojeva', list: false, brojAktivnih: 3, iskljucena: true, deca: [LIST] }, 12);
    expect(ids().slice(0, 2)).toEqual([11, 12]);
    expect(store.izabrani()!.zadatak).toEqual(expect.objectContaining({ list: false, brojAktivnihVarijanti: 3, iskljucena: true }));
    const post = http.expectOne(r => r.url === 'api/prezentacije/1/slajdovi');
    expect(post.request.params.get('posle')).toBe('12');
    post.flush({ ...zadatakSlajd(), id: 31, rb: 3 });
    await pomeriSat(800);
  }));

  it('brojPitanja broji sačuvane PITANJE i ZADATAK slajdove (dijalog "Pokreni" pita gde se čuvaju odgovori)', saLaznimSatom(async () => {
    expect(store.brojPitanja()).toBe(0);
    store.dodajZadatak(LIST);
    // nacrt se ne broji dok ne postane pravi slajd
    expect(store.brojPitanja()).toBe(0);
    http.expectOne(r => r.url === 'api/prezentacije/1/slajdovi').flush({ ...zadatakSlajd(), id: 32, rb: 3 });
    expect(store.brojPitanja()).toBe(1);
    await pomeriSat(800);
  }));

  it('izmena broja različitih iste grupe: PUT nosi samo izbor, opis sa servera (putanja, upozorenja) ostaje u prikazu', saLaznimSatom(async () => {
    store.ucitaj(1);
    http.expectOne('api/prezentacije/1').flush(prezentacija([zadatakSlajd({ upozorenja: ['Tema je isključena.'] })]));
    const s = store.slajdovi()[0];
    store.izmeniSlajd(s.id, {
      tip: 'ZADATAK', naslov: null, sadrzaj: null, slikaId: null, beleske: null, postepeno: false, pitanje: null, platno: null,
      prelaz: null, zadatak: { grupaId: 2, vremeSekunde: 120, brojVarijanti: 3, nivo: null },
    });
    expect(store.slajdovi()[0].zadatak).toEqual(expect.objectContaining({ brojVarijanti: 3, grupaNaziv: '2 → 10', upozorenja: ['Tema je isključena.'] }));
    await pomeriSat(800);
    const put = http.expectOne(`api/slajdovi/${s.id}`);
    expect(put.request.body.zadatak).toEqual({ grupaId: 2, vremeSekunde: 120, brojVarijanti: 3, nivo: null });
    put.flush(zadatakSlajd({ brojVarijanti: 3 }));
  }));
});

describe('EditorStore: verzija slajda i Klodova izmena', () => {
  let store: InstanceType<typeof EditorStore>;
  let http: HttpTestingController;
  let registar: RegistarCuvanja;
  let nesacuvane: NesacuvaneIzmene;

  const SUKOB = { reason: 'Slajd je u međuvremenu izmenjen.' };
  const sa = (id: number, rb: number, verzija: number, naslov = `Slajd ${id}`): SlajdDetails => ({ ...slajd(id, rb, naslov), verzija });

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [EditorStore, provideHttpClient(), provideHttpClientTesting()] });
    store = TestBed.inject(EditorStore);
    http = TestBed.inject(HttpTestingController);
    registar = TestBed.inject(RegistarCuvanja);
    nesacuvane = TestBed.inject(NesacuvaneIzmene);
  });

  afterEach(() => http.verify());

  function ucitaj(slajdovi = [sa(11, 1, 3), sa(12, 2, 7)]): void {
    store.ucitaj(1);
    http.expectOne('api/prezentacije/1').flush(prezentacija(slajdovi));
  }

  /** Izmena slajda 11, pa 409 servera: slajd je u sukobu. */
  async function sukobNa11(): Promise<void> {
    store.izmeniSlajd(11, info('Moje'));
    await pomeriSat(800);
    http.expectOne('api/slajdovi/11').flush(SUKOB, { status: 409, statusText: 'Conflict' });
  }

  describe('slanje', () => {
    it('PUT nosi verziju učitanog slajda', saLaznimSatom(async () => {
      ucitaj();
      store.izmeniSlajd(12, info('B'));
      await pomeriSat(800);
      const put = http.expectOne('api/slajdovi/12');
      expect(put.request.body.verzija).toBe(7);
      put.flush(sa(12, 2, 7, 'B'));
    }));

    it('slajd bez verzije (stari odgovor) šalje `verzija: null`, ključ postoji', saLaznimSatom(async () => {
      ucitaj([slajd(11, 1)]);
      store.izmeniSlajd(11, info('A'));
      await pomeriSat(800);
      const put = http.expectOne('api/slajdovi/11');
      expect(put.request.body).toHaveProperty('verzija', null);
      put.flush(slajd(11, 1, 'A'));
    }));

    it('ista verzija preko više čuvanja i otkazanog zahteva (nastavnikov upis je ne menja)', saLaznimSatom(async () => {
      ucitaj();
      store.izmeniSlajd(11, info('Prvo'));
      await pomeriSat(800);
      const otkazan = http.expectOne('api/slajdovi/11');
      expect(otkazan.request.body.verzija).toBe(3);
      store.izmeniSlajd(11, info('Drugo'));
      await pomeriSat(800);
      expect(otkazan.cancelled).toBe(true);
      const drugi = http.expectOne('api/slajdovi/11');
      expect(drugi.request.body).toMatchObject({ naslov: 'Drugo', verzija: 3 });
      drugi.flush(sa(11, 1, 3, 'Drugo'));
      store.izmeniSlajd(11, info('Treće'));
      await pomeriSat(800);
      const treci = http.expectOne('api/slajdovi/11');
      expect(treci.request.body).toMatchObject({ naslov: 'Treće', verzija: 3 });
      treci.flush(sa(11, 1, 3, 'Treće'));
    }));

    it('nacrt: POST bez verzije, a sledeći PUT sa verzijom iz odgovora, i kad je izmena stigla dok je POST trajao', saLaznimSatom(async () => {
      ucitaj();
      store.dodaj('INFO');
      const nacrt = store.izabraniId()!;
      store.izmeniSlajd(nacrt, info('Nov'));
      store.sacuvajOdmah();
      const post = http.expectOne(r => r.url === 'api/prezentacije/1/slajdovi');
      expect(post.request.body).not.toHaveProperty('verzija');
      store.izmeniSlajd(nacrt, info('Nov 2'));
      post.flush(sa(30, 2, 5, 'Nov'));
      await pomeriSat(800);
      const put = http.expectOne('api/slajdovi/30');
      expect(put.request.body).toMatchObject({ naslov: 'Nov 2', verzija: 5 });
      put.flush(sa(30, 2, 5, 'Nov 2'));
    }));

    it('dupliranje nesačuvanog slajda: POST bez verzije; dupliranje sačuvanog: server kopira, verzija kopije važi za njen PUT', saLaznimSatom(async () => {
      ucitaj();
      store.izmeniSlajd(11, info('Lokalno'));
      store.dupliraj(11);
      const post = http.expectOne(r => r.url === 'api/prezentacije/1/slajdovi');
      expect(post.request.body).not.toHaveProperty('verzija');
      http.expectOne('api/slajdovi/11').flush(sa(11, 1, 3, 'Lokalno'));
      post.flush(sa(30, 2, 0, 'Lokalno'));
      await pomeriSat(800);

      store.dupliraj(12);
      http.expectOne('api/slajdovi/12/dupliraj').flush(sa(31, 4, 9));
      store.izmeniSlajd(31, info('Kopija'));
      await pomeriSat(800);
      const put = http.expectOne('api/slajdovi/31');
      expect(put.request.body.verzija).toBe(9);
      put.flush(sa(31, 4, 9, 'Kopija'));
    }));

    it('primeniUvoz: slajd sa izmenom na čekanju ostaje na učitanoj verziji, ostali uzimaju novu; uvezen slajd nosi svoju', saLaznimSatom(async () => {
      ucitaj();
      store.izmeniSlajd(11, info('Moje'));
      store.primeniUvoz(prezentacija([sa(11, 1, 4), sa(12, 2, 8), sa(30, 3, 1)]));
      await pomeriSat(800);
      const put = http.expectOne('api/slajdovi/11');
      expect(put.request.body.verzija).toBe(3);
      put.flush(sa(11, 1, 3, 'Moje'));
      store.izmeniSlajd(12, info('B'));
      await pomeriSat(800);
      const drugi = http.expectOne('api/slajdovi/12');
      expect(drugi.request.body.verzija).toBe(8);
      drugi.flush(sa(12, 2, 8, 'B'));
    }));

    it('sacuvajPreIzlaska: PUT nosi verziju, i kad editor napušta novu prezentaciju', () => {
      ucitaj();
      store.izmeniSlajd(11, info('Pre izlaska'));
      store.ucitaj(2);
      http.expectOne('api/prezentacije/2').flush({ ...prezentacija([sa(21, 1, 1)]), id: 2 });
      const put = http.expectOne('api/slajdovi/11');
      expect(put.request.body).toMatchObject({ naslov: 'Pre izlaska', verzija: 3 });
      put.flush(sa(11, 1, 3, 'Pre izlaska'));
    });

    it('izmena nacrta stigla dok POST traje, pa prelaz na drugu prezentaciju: PUT posle POST-a nosi verziju iz odgovora', () => {
      ucitaj();
      store.dodaj('INFO');
      const nacrt = store.izabraniId()!;
      store.izmeniSlajd(nacrt, info('Nov'));
      store.sacuvajOdmah();
      const post = http.expectOne(r => r.url === 'api/prezentacije/1/slajdovi');
      store.izmeniSlajd(nacrt, info('Nov 2'));
      store.ucitaj(2);
      http.expectOne('api/prezentacije/2').flush({ ...prezentacija([sa(21, 1, 1)]), id: 2 });
      post.flush(sa(30, 2, 5, 'Nov'));
      const put = http.expectOne('api/slajdovi/30');
      expect(put.request.body).toMatchObject({ naslov: 'Nov 2', verzija: 5 });
      put.flush(sa(30, 2, 5, 'Nov 2'));
    });

    it('izmena nacrta stigla dok POST traje, pa napušten editor: PUT posle POST-a nosi verziju iz odgovora', () => {
      const injektor = createEnvironmentInjector([EditorStore], TestBed.inject(EnvironmentInjector));
      const drugi = injektor.get(EditorStore);
      drugi.ucitaj(1);
      http.expectOne('api/prezentacije/1').flush(prezentacija([sa(11, 1, 3)]));
      drugi.dodaj('INFO');
      const nacrt = drugi.izabraniId()!;
      drugi.izmeniSlajd(nacrt, info('Nov'));
      drugi.sacuvajOdmah();
      const post = http.expectOne(r => r.url === 'api/prezentacije/1/slajdovi');
      drugi.izmeniSlajd(nacrt, info('Nov 2'));
      injektor.destroy();
      post.flush(sa(30, 2, 5, 'Nov'));
      const put = http.expectOne('api/slajdovi/30');
      expect(put.request.body).toMatchObject({ naslov: 'Nov 2', verzija: 5 });
      put.flush(sa(30, 2, 5, 'Nov 2'));
    });
  });

  describe('409: Klod je izmenio slajd', () => {
    it('poruka ostaje, slajd se više ne šalje (ni nova izmena, ni Ctrl+S, ni promena izbora)', saLaznimSatom(async () => {
      ucitaj();
      await sukobNa11();
      expect(store.sukobi()).toEqual([11]);
      expect(store.porukaSukoba()).toBe('Klod je izmenio slajd 1 dok je bio otvoren.');
      expect(store.greska()).toBe('Klod je izmenio slajd 1 dok je bio otvoren.');
      expect(store.cuvanje()).toBe('greska');

      store.izmeniSlajd(11, info('Još moje'));
      await pomeriSat(800);
      store.sacuvajOdmah();
      store.izaberi(12);
      await pomeriSat(800);
      http.expectNone('api/slajdovi/11');
      expect(store.slajdovi()[0].naslov).toBe('Još moje');
      expect(store.imaNesacuvano()).toBe(true);
      expect(nesacuvane.broj()).toBeGreaterThan(0);
    }));

    it('ostali slajdovi se čuvaju, a njihov uspeh ne briše poruku o sukobu', saLaznimSatom(async () => {
      ucitaj();
      await sukobNa11();
      store.izmeniSlajd(12, info('Drugi'));
      await pomeriSat(800);
      const put = http.expectOne('api/slajdovi/12');
      expect(put.request.body).toMatchObject({ naslov: 'Drugi', verzija: 7 });
      put.flush(sa(12, 2, 7, 'Drugi'));
      expect(store.sukobi()).toEqual([11]);
      expect(store.greska()).toBe('Klod je izmenio slajd 1 dok je bio otvoren.');
      expect(store.cuvanje()).toBe('greska');
    }));

    it('dva slajda u sukobu: jedna poruka sa oba broja', saLaznimSatom(async () => {
      ucitaj();
      await sukobNa11();
      store.izmeniSlajd(12, info('Drugi'));
      await pomeriSat(800);
      http.expectOne('api/slajdovi/12').flush(SUKOB, { status: 409, statusText: 'Conflict' });
      expect(store.porukaSukoba()).toBe('Klod je izmenio slajdove 1, 2 dok su bili otvoreni.');
    }));

    it('drugi 409 nije sukob: obična greška čuvanja, sledeća izmena se šalje', saLaznimSatom(async () => {
      ucitaj();
      store.izmeniSlajd(11, info('A'));
      await pomeriSat(800);
      http.expectOne('api/slajdovi/11').flush({ reason: 'Izvođenje je u toku.' }, { status: 409, statusText: 'Conflict' });
      expect(store.sukobi()).toEqual([]);
      expect(store.greska()).toBe('Izvođenje je u toku.');
      store.izmeniSlajd(11, info('B'));
      await pomeriSat(800);
      http.expectOne('api/slajdovi/11').flush(sa(11, 1, 3, 'B'));
      expect(store.greska()).toBeNull();
    }));

    it('sacuvajSve ne visi na slajdu u sukobu: greška sa porukom (Pokreni i uvoz staju)', saLaznimSatom(async () => {
      ucitaj();
      await sukobNa11();
      const greska = vi.fn();
      store.sacuvajSve().subscribe({ error: greska });
      await isprazniMikrozadatke();
      expect(greska).toHaveBeenCalledOnce();
      expect(greska.mock.calls[0][0]).toBeInstanceOf(NijeSacuvano);
      expect(greska.mock.calls[0][0].message).toBe('Klod je izmenio slajd 1 dok je bio otvoren.');
    }));

    it('sacuvajSve čija izmena dobije 409: greška, bez ponovnog slanja', saLaznimSatom(async () => {
      ucitaj();
      store.izmeniSlajd(11, info('Moje'));
      const greska = vi.fn();
      store.sacuvajSve().subscribe({ error: greska });
      http.expectOne('api/slajdovi/11').flush(SUKOB, { status: 409, statusText: 'Conflict' });
      await isprazniMikrozadatke();
      expect(greska.mock.calls[0][0].message).toBe('Klod je izmenio slajd 1 dok je bio otvoren.');
      await pomeriSat(800);
      http.expectNone('api/slajdovi/11');
    }));

    it('sacuvajPreIzlaska ne šalje slajd u sukobu, a ostale šalje', saLaznimSatom(async () => {
      ucitaj();
      await sukobNa11();
      store.izmeniSlajd(12, info('Drugi'));
      store.sacuvajPreIzlaska();
      http.expectNone('api/slajdovi/11');
      http.expectOne('api/slajdovi/12').flush(sa(12, 2, 7, 'Drugi'));
      await pomeriSat(800);
    }));

    it('409 kad editor više nije na ekranu: globalna poruka sa razlogom servera', () => {
      const poruka = vi.spyOn(TestBed.inject(NotificationStore), 'greska');
      ucitaj();
      store.izmeniSlajd(11, info('Pre izlaska'));
      store.ucitaj(2);
      http.expectOne('api/prezentacije/2').flush({ ...prezentacija([sa(21, 1, 1)]), id: 2 });
      http.expectOne('api/slajdovi/11').flush(SUKOB, { status: 409, statusText: 'Conflict' });
      expect(poruka).toHaveBeenCalledExactlyOnceWith('Izmena slajda nije sačuvana: Slajd je u međuvremenu izmenjen.', expect.anything());
      expect(store.sukobi()).toEqual([]);
      vi.restoreAllMocks();
    });

    it('obrisan slajd u sukobu ne drži poruku; Pokreni posle toga prolazi', saLaznimSatom(async () => {
      ucitaj();
      await sukobNa11();
      store.obrisi(11);
      http.expectOne('api/slajdovi/11').flush(null, { status: 204, statusText: 'No Content' });
      expect(store.porukaSukoba()).toBeNull();
      expect(store.greska()).toBeNull();
      const kraj = vi.fn();
      store.sacuvajSve().subscribe(kraj);
      await isprazniMikrozadatke();
      expect(kraj).toHaveBeenCalledOnce();
    }));
  });

  describe('Učitaj ponovo (sacuvajOstale, pa ucitaj)', () => {
    it('čuva izmene ostalih slajdova, pa čita; lokalne izmene sukoba nestaju, nova verzija važi', saLaznimSatom(async () => {
      ucitaj();
      await sukobNa11();
      store.izmeniSlajd(12, info('Drugi'));

      const kraj = vi.fn();
      store.sacuvajOstale().subscribe(kraj);
      const put = http.expectOne('api/slajdovi/12');
      expect(put.request.body.naslov).toBe('Drugi');
      expect(kraj).not.toHaveBeenCalled();
      put.flush(sa(12, 2, 7, 'Drugi'));
      await isprazniMikrozadatke();
      expect(kraj).toHaveBeenCalledOnce();

      store.ucitaj(1);
      expect(store.sukobi()).toEqual([11]);
      http.expectOne('api/prezentacije/1').flush(prezentacija([sa(11, 1, 4, 'Klodovo'), sa(12, 2, 7, 'Drugi')]));
      expect(store.sukobi()).toEqual([]);
      expect(store.porukaSukoba()).toBeNull();
      expect(store.greska()).toBeNull();
      expect(store.cuvanje()).toBe('miruje');
      expect(store.imaNesacuvano()).toBe(false);
      expect(store.slajdovi()[0].naslov).toBe('Klodovo');
      await pomeriSat(800);
      http.expectNone('api/slajdovi/11');
      expect(nesacuvane.broj()).toBe(0);

      store.izmeniSlajd(11, info('Posle'));
      await pomeriSat(800);
      const novi = http.expectOne('api/slajdovi/11');
      expect(novi.request.body).toMatchObject({ naslov: 'Posle', verzija: 4 });
      novi.flush(sa(11, 1, 4, 'Posle'));
    }));

    it('nepotpun drugi slajd: `sacuvajOstale` je greška, ništa se ne odbacuje', saLaznimSatom(async () => {
      ucitaj();
      await sukobNa11();
      store.dodaj('INFO');
      const greska = vi.fn();
      store.sacuvajOstale().subscribe({ error: greska });
      await isprazniMikrozadatke();
      expect(greska.mock.calls[0][0]).toBeInstanceOf(NijeSacuvano);
      expect(store.sukobi()).toEqual([11]);
      expect(store.slajdovi()[0].naslov).toBe('Moje');
    }));

    it('nov sukob dok se ostali čuvaju: greška, da se njegove izmene ne odbace bez reči', saLaznimSatom(async () => {
      ucitaj();
      await sukobNa11();
      store.izmeniSlajd(12, info('Drugi'));
      const greska = vi.fn();
      store.sacuvajOstale().subscribe({ error: greska });
      http.expectOne('api/slajdovi/12').flush(SUKOB, { status: 409, statusText: 'Conflict' });
      await isprazniMikrozadatke();
      expect(greska.mock.calls[0][0].message).toBe('Klod je izmenio slajdove 1, 2 dok su bili otvoreni.');
      expect(store.sukobi()).toEqual([11, 12]);
    }));

    it('izmena slajda u sukobu dok čitanje traje se ne šalje ni posle odgovora', saLaznimSatom(async () => {
      ucitaj();
      await sukobNa11();
      store.ucitaj(1);
      const get = http.expectOne('api/prezentacije/1');
      store.izmeniSlajd(11, info('Kasno'));
      await pomeriSat(300);
      get.flush(prezentacija([sa(11, 1, 4, 'Klodovo'), sa(12, 2, 7)]));
      await pomeriSat(800);
      http.expectNone('api/slajdovi/11');
      expect(store.slajdovi()[0].naslov).toBe('Klodovo');
      expect(store.imaNesacuvano()).toBe(false);
    }));

    it('otvoren dokument editora platna ide u slajd pre zamene: instanca koja nestaje ne preda ništa sveže učitanom slajdu', saLaznimSatom(async () => {
      const dokument = platnoFabrika();
      ucitaj([{ ...slajd(11, 1), tip: 'PLATNO', platno: platnoFabrika(), verzija: 3 }]);
      store.izmeniPlatno(11, dokument);
      await pomeriSat(800);
      http.expectOne('api/slajdovi/11').flush(SUKOB, { status: 409, statusText: 'Conflict' });
      store.ucitaj(1);
      const otkucano = { ...dokument, slojevi: [] };
      const odjava = store.registrujPraznjenje(() => store.izmeniPlatno(11, otkucano));
      http.expectOne('api/prezentacije/1').flush(prezentacija([{ ...slajd(11, 1), tip: 'PLATNO', platno: platnoFabrika(), verzija: 4 }]));
      odjava();
      await pomeriSat(800);
      http.expectNone('api/slajdovi/11');
      expect(store.imaNesacuvano()).toBe(false);
    }));

    it('`obnova` raste sa svakim čitanjem, a ne sa čuvanjem (forma se ne gradi iznova posle PUT-a)', saLaznimSatom(async () => {
      ucitaj();
      const posleCitanja = store.obnova();
      store.izmeniSlajd(11, info('A'));
      await pomeriSat(800);
      http.expectOne('api/slajdovi/11').flush(sa(11, 1, 3, 'A'));
      expect(store.obnova()).toBe(posleCitanja);
      store.ucitaj(1);
      http.expectOne('api/prezentacije/1').flush(prezentacija([sa(11, 1, 3, 'A'), sa(12, 2, 7)]));
      expect(store.obnova()).toBe(posleCitanja + 1);
    }));

    it('čeka zahtev u letu pre čitanja (registar), pa odgovor ne kasni iza upisa', saLaznimSatom(async () => {
      ucitaj();
      await sukobNa11();
      store.izmeniSlajd(12, info('Drugi'));
      await pomeriSat(800);
      const put = http.expectOne('api/slajdovi/12');
      expect(registar.zauzet('prezentacija-1')).toBe(true);
      store.ucitaj(1);
      http.expectNone('api/prezentacije/1');
      put.flush(sa(12, 2, 7, 'Drugi'));
      http.expectOne('api/prezentacije/1').flush(prezentacija([sa(11, 1, 4), sa(12, 2, 7, 'Drugi')]));
    }));
  });
});
