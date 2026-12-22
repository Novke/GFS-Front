import { CelijaPregleda, PregledFajlTesta, StudentPregleda, ZahtevPrimerka } from './fajl-test.models';
import {
  filtrirani, greskaUsvajanja, grupeNalaza, oznakeFajla, oznakeReda, parametriTekst, poeniDela, rucniPoeni, sledecaZalba, tekstPreocene, tokFajla,
  zadatakNoviji,
} from './fajl-test.pravila';

const celija = (o: Partial<CelijaPregleda> = {}): CelijaPregleda => ({ rb: 1, stanje: 'OCENJENO', udeo: 0.5, poeni: 5, rucniPoeni: null, ...o });
const student = (id: number, prezime: string, o: Partial<StudentPregleda> = {}): StudentPregleda => ({
  primerakId: id, student: { id, ime: 'Ime', prezime, indeks: `GD${id}`, godina: 2026, stariji: false }, stanje: 'PREDAO', identitetPotvrdjen: true,
  poeni: 5, privremeno: false, nepotpuno: false, pecat: 'SVOJ', otpremioTudji: false, njegovFajlKodDrugog: false, imaFajl: true, zalbeOtvorene: 0, zahtevi: [celija()], ...o,
});
const pregled = (...studenti: StudentPregleda[]): PregledFajlTesta => ({ zahtevi: [{ rb: 1, naziv: 'Strana', maxPoena: 10 }], zalbeOtvorene: 0, studenti });
const zahtev = (o: Partial<ZahtevPrimerka> = {}): ZahtevPrimerka => ({
  rb: 1, naziv: 'Strana', opis: null, maxPoena: 10, stanje: 'OCENJENO', udeo: 0.5, poeni: 5, stavke: [], rucniPoeni: null, napomena: null, zalba: null, ...o,
});

describe('pravila testa sa fajlom (nastavnik)', () => {
  it('ručni poeni: zarez i tačka, korak 0,25, prazno briše, van opsega neispravno', () => {
    expect(rucniPoeni('', 10)).toBeNull();
    expect(rucniPoeni(' 7,25 ', 10)).toBe(7.25);
    expect(rucniPoeni('7.5', 10)).toBe(7.5);
    expect(rucniPoeni('0', 10)).toBe(0);
    for (const t of ['7,3', '10,25', '-1', 'x', '1e1', '7,']) expect(rucniPoeni(t, 10)).toBeUndefined();
  });

  it('usvajanje traži više od važećih poena, i kad su važeći ručni', () => {
    expect(greskaUsvajanja(zahtev(), '5')).toContain('veći od sadašnjih (5)');
    expect(greskaUsvajanja(zahtev(), '5,25')).toBeNull();
    expect(greskaUsvajanja(zahtev({ rucniPoeni: 8 }), '7')).toContain('(8)');
    expect(greskaUsvajanja(zahtev(), '')).toContain('Upiši nove poene');
    expect(greskaUsvajanja(zahtev({ poeni: null }), '1')).toBeNull();
  });

  it('tok fajla i oznake pečata', () => {
    expect(tokFajla({ preuzet: null, otpremljeno: null, brojOtpremanja: 0 })).toBe('nije preuzeo');
    expect(tokFajla({ preuzet: '2026-12-22T10:03:00', otpremljeno: '2026-12-22T10:41:05', brojOtpremanja: 3 })).toBe('preuzeo 10:03 · otpremio 10:41 (×3)');
  });

  it('oznake fajla: prekršaj je crven, vlasnik neutralan, a uz rad stoji i ko je drugi', () => {
    const svoj = { pecat: 'SVOJ', otpremioTudji: false, njegovFajlKodDrugog: false } as const;
    expect(oznakeFajla(svoj)).toEqual([]);
    expect(oznakeFajla({ ...svoj, pecat: 'BEZ_PECATA', otpremioTudji: true })).toEqual([{ tekst: 'otpremio tuđ fajl' }, { tekst: 'bez pečata' }]);
    expect(oznakeFajla({ ...svoj, njegovFajlKodDrugog: true })).toEqual([{ tekst: 'njegov fajl kod drugog', neutralna: true }]);
    // MESANO nosi i `otpremioTudji`: jedna, preciznija oznaka
    expect(oznakeFajla({ ...svoj, pecat: 'MESANO', otpremioTudji: true })).toEqual([{ tekst: 'tuđi pečat u fajlu' }]);
    // isti student u oba smera
    const ana = { id: 1, ime: 'Ana', prezime: 'Kiš', indeks: 'GD1', godina: 2025, stariji: false };
    expect(oznakeFajla({ ...svoj, otpremioTudji: true, njegovFajlKodDrugog: true }, [{ ...ana, smer: 'OTPREMIO_NJEGOV' }, { ...ana, smer: 'ON_OTPREMIO_MOJ' }]))
      .toEqual([{ tekst: 'otpremio tuđ fajl: Kiš Ana' }, { tekst: 'njegov fajl kod drugog: Kiš Ana', neutralna: true }]);
  });

  it('greška provere je oznaka dok nema ručnih poena; filteri i redosled po prezimenu', () => {
    const greska = { stanje: 'GRESKA_PROVERE', poeni: null, udeo: null } as const;
    const a = student(1, 'Žarić', { zahtevi: [celija(greska)] });
    const b = student(2, 'Antić', { zahtevi: [celija({ ...greska, rucniPoeni: 3 })], zalbeOtvorene: 1 });
    expect(oznakeReda(a)).toEqual([{ tekst: 'greška provere' }]);
    expect(oznakeReda(b)).toEqual([]);
    const ids = (f: { zalbe: boolean; oznake: boolean }) => filtrirani(pregled(a, b), f).map(s => s.primerakId);
    expect(ids({ zalbe: false, oznake: false })).toEqual([2, 1]);
    expect(ids({ zalbe: true, oznake: false })).toEqual([2]);
    expect(ids({ zalbe: false, oznake: true })).toEqual([1]);
  });

  it('sledeća žalba ide ukrug od otvorenog studenta', () => {
    const red = [student(1, 'A', { zalbeOtvorene: 1 }), student(2, 'B'), student(3, 'C', { zalbeOtvorene: 2 })];
    expect(sledecaZalba(red, 1)).toBe(3);
    expect(sledecaZalba(red, 3)).toBe(1);
    expect(sledecaZalba([red[1]], 2)).toBeNull();
  });

  it('grupe: isti udeli stavki zajedno, isti zbir sa različitim stavkama odvojeno, nepredat ne ulazi', () => {
    const p = pregled(student(1, 'A'), student(2, 'B'), student(3, 'C'), student(4, 'D', { stanje: 'NIJE_USAO', poeni: null }));
    const s = (kljuc: string, udeo: number) => ({ kljuc, naziv: kljuc, udeo, nadjeno: null, primeri: [] });
    const nalazi = new Map([
      [1, zahtev({ stavke: [s('font', 1), s('margine', 0)] })],
      [2, zahtev({ stavke: [s('font', 0), s('margine', 1)] })],
      [3, zahtev({ stavke: [s('font', 1), s('margine', 0)] })],
    ]);
    const g = grupeNalaza(p, 1, nalazi);
    expect(g.map(x => x.studenti.map(y => y.primerakId))).toEqual([[1, 3], [2]]);
    expect(g[0].opis).toEqual(['margine: 0 %']);
  });

  it('deo zahteva nosi poene po svojoj težini', () => {
    const deo = (tezina: number) => ({ provera: 'LISTA', tezina, stavke: ['automatska'], parametri: {} });
    const delovi = [deo(50), deo(25), deo(25)];
    expect(delovi.map(d => poeniDela({ poeni: 10, delovi }, d))).toEqual([5, 2.5, 2.5]);
    expect(poeniDela({ poeni: 10, delovi: [deo(1)] }, deo(1))).toBe(10);
  });

  it('tekst preocene, noviji zadatak i parametri', () => {
    expect(tekstPreocene({ zahteva: 14, studenata: 9, poenaVise: 32.5, poenaManje: 0 })).toBe('Menja se 14 zahteva kod 9 studenata: +32,5 p, −0 p');
    expect(tekstPreocene({ zahteva: 0, studenata: 0, poenaVise: 0, poenaManje: 0 })).toContain('Ništa se ne menja');
    expect(zadatakNoviji({ prepisano: '2026-12-21T10:00:00', zadatakIzmenjen: null })).toBe(false);
    expect(zadatakNoviji({ prepisano: '2026-12-21T10:00:00', zadatakIzmenjen: '2026-12-21T10:00:01' })).toBe(true);
    expect(parametriTekst({ font: 'Arial', obavezno: true, nivoi: [1, 2] })).toEqual([['font', 'Arial'], ['obavezno', 'da'], ['nivoi', '[1,2]']]);
  });
});
