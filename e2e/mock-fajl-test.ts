import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { FajlPolaganja, RezultatFajlTesta, ZahtevRezultata } from '../src/app/features/nalog/data-access/fajl-test/fajl-test.models';
import type {
  BezPecata, FajlZadatakDetails, GrupnaOcenaCmd, IzvestajProvere, NoviFajlTestCmd, OdgovorNaZalbuCmd, PredatiFajl, PregledFajlTesta,
  PreocenaCmd, PrimerakFajlTesta, RucnaOcenaCmd, ZahtevPrimerka,
} from '../src/app/features/testovi/data-access/fajl-test/fajl-test.models';
import type { PodesavanjaTesta, StanjeOnline } from '../src/app/features/testovi/data-access/online.models';
import type { MockApi, Odgovor } from './mock-api';
import { NOVA_PODESAVANJA } from './mock-online-testovi';

/*
 * Mok testa sa fajlom (spec `2026-12-21-word-test-design.md`, odeljak 9). Test je online test iz `mock-online-testovi` (smena,
 * primerci, ulaz, predaja, konzola), a ovaj sloj dopunjava odgovore poljem `fajl` i dodaje putanje `fajl/*` i `fajl-zadaci`. Pregled
 * je izmišljen (isti nalaz za svaki predat fajl): e2e proverava ekrane, a pravila provere testira backend.
 */

const fiksura = (ime: string) => readFileSync(join(__dirname, 'fixtures', ime));
export const DOCX = fiksura('word-test-resenje.docx');
export const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>');
const TIP_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const ok = (telo: unknown): Odgovor => ({ telo });
const greska = (status: number, reason: string): Odgovor => ({ status, telo: { reason } });
const dva = (n: number) => String(n).padStart(2, '0');
const lokalno = (d = new Date()) =>
  `${d.getFullYear()}-${dva(d.getMonth() + 1)}-${dva(d.getDate())}T${dva(d.getHours())}:${dva(d.getMinutes())}:${dva(d.getSeconds())}`;

const deo = (provera: string, tezina: number, stavke: string[], parametri: Record<string, unknown> = {}) => ({ provera, tezina, stavke, parametri });

const ZAHTEVI = [
  { rb: 1, naziv: 'Strana i tekst', opis: 'Margine 2,5 cm (1"); Times New Roman 12, prored 1,5.', poeni: 10, zvezdica: false,
    delovi: [deo('STRANA_I_TEKST', 1, ['margine', 'font'], { margineCm: 2.5, font: 'Times New Roman' })] },
  { rb: 2, naziv: 'Čišćenje', opis: 'Nema praznog reda između pasusa.', poeni: 10, zvezdica: false, delovi: [deo('CISCENJE', 1, ['prazniPasusi'])] },
  { rb: 3, naziv: 'Lista i tabela', opis: 'Otkucane stavke su automatska lista. Zaglavlje tabele je podebljano, a tabela centrirana.', poeni: 10, zvezdica: false,
    delovi: [deo('LISTA', 50, ['automatska', 'bezRucnih']), deo('TABELA', 25, ['zaglavljePodebljano'], { redniBroj: 1 }), deo('TABELA', 25, ['centrirana'], { redniBroj: 1 })] },
  { rb: 4, naziv: 'Numerisani naslovi', opis: 'Naslovi su automatski numerisani u više nivoa.', poeni: 10, zvezdica: true,
    delovi: [deo('NUMERACIJA_NASLOVA', 1, ['automatski', 'poNivoima', 'bezBroja'])] },
];

interface Primerak {
  primerakId: number;
  fajlovi: PredatiFajl[];
  preuzet: string | null;
  otpremioTudji: boolean;
  njegovFajlKodDrugog: boolean;
  pecatTudji: PrimerakFajlTesta['pecatTudji'];
  bezPecataDozvoljeno: boolean;
  zahtevi: ZahtevPrimerka[];
}

/** Nalaz sa punim, delimičnim, nultim i neocenjenim zahtevom. */
function nalaz(): ZahtevPrimerka[] {
  const osnova = (i: number) => ({ rb: ZAHTEVI[i].rb, naziv: ZAHTEVI[i].naziv, opis: ZAHTEVI[i].opis, maxPoena: 10, rucniPoeni: null, napomena: null, zalba: null });
  const stavka = (naziv: string, udeo: number, nadjeno: string, primeri: string[] = []) => ({ kljuc: naziv, naziv, tezina: 50, udeo, nadjeno, primeri });
  return [
    { ...osnova(0), stanje: 'OCENJENO', udeo: 0.75, poeni: 7.5, stavke: [
      stavka('Margine 2,5 cm (1") sa sve četiri strane', 1, 'Sve četiri margine su 2,5 cm (1").'),
      stavka('Font Times New Roman', 0.5, '82 % teksta je Times New Roman, traži se ceo tekst.', ['Uvod je napisan drugim fontom…'])] },
    { ...osnova(1), stanje: 'OCENJENO', udeo: 1, poeni: 10, stavke: [stavka('Bez praznih pasusa', 1, 'Nema praznih pasusa.')] },
    { ...osnova(2), stanje: 'OCENJENO', udeo: 0, poeni: 0, stavke: [
      stavka('Stavke su u automatskoj listi', 0, 'U automatskoj listi je 0 od 3 stavki.'), stavka('Zaglavlje je podebljano', 0, 'Prvi red tabele nije podebljan.'),
      stavka('Tabela je centrirana', 0, 'Tabela nije centrirana.')] },
    { ...osnova(3), stanje: 'GRESKA_PROVERE', udeo: null, poeni: null, stavke: [] },
  ];
}

const vazeci = (z: { rucniPoeni: number | null; poeni: number | null }) => z.rucniPoeni ?? z.poeni;
const zbir = (l: ZahtevPrimerka[]) => l.reduce((s, z) => s + (vazeci(z) ?? 0), 0);

export class MockFajlTest {
  readonly testId: number;
  readonly primerci = new Map<number, Primerak>();
  bezPecata: BezPecata = 'PRIMI_SA_OZNAKOM';
  zadatakIzmenjen: string | null = null;
  traziPdf: boolean;
  /** Sledeće otpremanje studenta se odbija ovim tekstom (409). */
  odbij: string | null = null;
  zahteviVidljivi = true;
  readonly zalbe: { rb: number; tekst: string }[] = [];
  readonly noviTestovi: NoviFajlTestCmd[] = [];
  readonly preocene: PreocenaCmd[] = [];
  zadaci: FajlZadatakDetails[] = [this.zadatak(1)];
  private sledeci = 5000;

  constructor(private readonly mock: MockApi, stanje: StanjeOnline = 'U_TOKU',
    o: { traziPdf?: boolean; podesavanja?: Partial<PodesavanjaTesta> } = {}) {
    this.traziPdf = o.traziPdf ?? true;
    this.testId = mock.online.napravi(stanje, {}, { ...NOVA_PODESAVANJA, samoRacunar: false, potvrdaIdentiteta: false, ...o.podesavanja });
    for (const p of mock.online.testovi.get(this.testId)!.primerci) {
      this.primerci.set(p.primerakId, { primerakId: p.primerakId, fajlovi: [], preuzet: null, otpremioTudji: false, njegovFajlKodDrugog: false, pecatTudji: [], bezPecataDozvoljeno: false, zahtevi: [] });
    }
    this.student();
    this.nastavnik();
  }

  /** Prijavljeni student je predao rad. */
  predao(): Primerak {
    this.mock.online.usaoStudent(this.testId);
    const p = this.moj();
    this.dodajFajl(p, 'DOCX', 'rad.docx', 98_549, 'STUDENT');
    this.mock.online.predaoStudent(this.testId, {});
    p.zahtevi = nalaz();
    return p;
  }

  /** Još jedan student (redom iz grupe) koji je predao isti rad. */
  predaoDrugi(rb = 1): Primerak {
    const q = this.mock.online.testovi.get(this.testId)!.primerci.filter(x => x !== this.mock.online.primerakStudenta(this.testId))[rb - 1];
    q.stanje = 'PREDAO';
    q.predato = lokalno();
    const p = this.primerci.get(q.primerakId)!;
    this.dodajFajl(p, 'DOCX', 'rad.docx', 98_549, 'STUDENT');
    p.zahtevi = nalaz();
    return p;
  }

  moj(): Primerak {
    return this.primerci.get(this.mock.online.primerakStudenta(this.testId)!.primerakId)!;
  }

  private dodajFajl(p: Primerak, vrsta: 'DOCX' | 'PDF', naziv: string, velicina: number, otpremio: 'STUDENT' | 'NASTAVNIK', izmenjen = lokalno()): void {
    p.fajlovi.forEach(f => { if (f.vrsta === vrsta) f.vazeci = false; });
    p.fajlovi.push({ id: this.sledeci++, vrsta, naziv, velicina, otpremljen: lokalno(), izmenjenKodStudenta: izmenjen, otpremio,
      pecat: vrsta === 'DOCX' ? 'SVOJ' : null, vazeci: true });
  }

  private zadatak(id: number): FajlZadatakDetails {
    return {
      id, predmetId: 1, naziv: 'Priprema za test iz Worda (probni test)', trajanjeMin: 45, maxPoena: 40, brojZahteva: 4, traziPdf: true,
      arhiviran: false, brojTestova: 1, uputstvo: 'Napravi **uredan rad** po zahtevima ispod.', sidra: { naslovRada: 'Snimanje terena dronom' },
      zahtevi: ZAHTEVI,
      pocetni: { naziv: 'pocetni.docx', velicina: 94_593, sha256: 'ab'.repeat(32) }, izmenjen: '2026-12-21T18:00:00',
    };
  }

  // -------------------------------------------------------------------------------------------- student

  private fajlPolaganja(): FajlPolaganja {
    const p = this.moj();
    const f = (vrsta: string) => {
      const x = [...p.fajlovi].reverse().find(y => y.vrsta === vrsta);
      return x ? { naziv: x.naziv, velicina: x.velicina, otpremljen: x.otpremljen, izmenjenKodStudenta: x.izmenjenKodStudenta } : null;
    };
    return {
      naziv: 'Probni test', uputstvo: 'Napravi od fajla **uredan rad**.\n\n- Čuvaj često (Ctrl + S).\n- <script>alert(1)</script>Radiš sam.',
      zahtevi: ZAHTEVI.map(z => ({ rb: z.rb, naziv: z.naziv, opis: z.opis, poeni: z.poeni, zvezdica: z.zvezdica })), traziPdf: this.traziPdf, maxVelicina: 10 * 1024 * 1024, preuzet: p.preuzet,
      docx: f('DOCX'), pdf: f('PDF'),
    };
  }

  private rezultat(osnova: Record<string, unknown>): unknown {
    const p = this.moj();
    const zahtevi: ZahtevRezultata[] = this.zahteviVidljivi ? p.zahtevi.map(z => ({
      rb: z.rb, naziv: z.naziv, opis: z.opis ?? '', maxPoena: z.maxPoena, stanje: z.stanje!, udeo: z.udeo, poeni: vazeci(z),
      stavke: z.stavke.map(s => ({ naziv: s.naziv, udeo: s.udeo, nadjeno: s.nadjeno, primeri: s.primeri })), napomena: z.napomena,
      zalba: z.zalba && { ...z.zalba, id: undefined }, mozeZalba: !z.zalba,
    })) : [];
    const fajl: RezultatFajlTesta = {
      fajlovi: p.fajlovi.filter(f => f.vazeci).map(f => ({ id: f.id, vrsta: f.vrsta, naziv: f.naziv, velicina: f.velicina, otpremljen: f.otpremljen })),
      zalbeOtvorene: true, zahtevi,
    };
    return { ...osnova, zadaci: [], poeni: zbir(p.zahtevi), maxPoena: 40, privremeno: true, cekaPregled: 0, detaljiVidljivi: this.zahteviVidljivi, fajl };
  }

  private student(): void {
    const n = 'public/nalog/testovi/:id';
    const nas = (p: Record<string, string>) => Number(p['id']) === this.testId;
    const saFajlom = (o: Odgovor): Odgovor => {
      const t = o.telo as { faza?: string } | undefined;
      return t?.faza === 'U_TOKU' ? ok({ ...t, maxPoena: 40, zadaci: [], fajl: this.fajlPolaganja() }) : t?.faza ? ok({ ...t, maxPoena: 40, zadaci: null, fajl: null }) : o;
    };
    this.mock.na('GET', n, async (_z, p, dalje) => (nas(p) ? saFajlom(await dalje()) : dalje()));
    this.mock.na('POST', `${n}/ulaz`, async (_z, p, dalje) => (nas(p) ? saFajlom(await dalje()) : dalje()));
    this.mock.na('POST', `${n}/predaj`, async (_z, p, dalje) => {
      if (!nas(p)) return dalje();
      if (!this.moj().fajlovi.some(f => f.vrsta === 'DOCX')) return greska(409, 'Prvo otpremi fajl.');
      this.moj().zahtevi = nalaz();
      return saFajlom(await dalje());
    });
    this.mock.na('GET', `${n}/fajl/pocetni`, () => {
      this.moj().preuzet ??= lokalno();
      return { binarno: { telo: DOCX, tip: TIP_DOCX, naziv: 'Kolokvijum-1-GD1.docx' } };
    });
    this.mock.na('POST', `${n}/fajl`, z => {
      if (this.odbij) {
        const o = greska(409, this.odbij);
        this.odbij = null;
        this.moj().otpremioTudji = true;
        return o;
      }
      const telo = String(z.telo ?? '');
      const vrsta = /name="vrsta"\s+PDF/u.test(telo) ? 'PDF' : 'DOCX';
      const izmenjen = Number(/name="izmenjen"\s+(\d+)/u.exec(telo)?.[1] ?? Date.now());
      this.dodajFajl(this.moj(), vrsta, vrsta === 'PDF' ? 'rad.pdf' : 'rad.docx', 98_549, 'STUDENT', lokalno(new Date(izmenjen)));
      return ok(this.fajlPolaganja());
    });
    this.mock.na('GET', `${n}/rezultat`, async (_z, p, dalje) => {
      const o = await dalje();
      return nas(p) && !o.status ? ok(this.rezultat(o.telo as Record<string, unknown>)) : o;
    });
    this.mock.na('GET', `${n}/fajl/predati/:fid`, (_z, p) => this.binarno(this.moj(), Number(p['fid'])));
    this.mock.na('POST', `${n}/fajl/zahtevi/:rb/zalba`, async (z, p) => {
      const tekst = (z.telo as { tekst: string }).tekst;
      this.zalbe.push({ rb: Number(p['rb']), tekst });
      this.zalba(this.moj(), Number(p['rb']), tekst);
      return ok(this.rezultat({ testId: this.testId, tipTesta: 'Kolokvijum 1', predmet: 'Geodezija', datum: lokalno().slice(0, 10), polozio: null, tacniPrikazani: false }));
    });
  }

  zalba(p: Primerak, rb: number, tekst: string): void {
    const z = p.zahtevi.find(x => x.rb === rb)!;
    z.zalba = { id: this.sledeci++, tekst, podneta: '2026-12-21T11:02:00', stanje: 'PODNETA', odgovor: null, resena: null, poeniPre: null, poeniPosle: null };
  }

  private binarno(p: Primerak | undefined, fid: number): Odgovor {
    const f = p?.fajlovi.find(x => x.id === fid);
    if (!f) return greska(404, 'Nije pronađeno.');
    return { binarno: f.vrsta === 'PDF' ? { telo: PDF, tip: 'application/pdf', naziv: f.naziv } : { telo: DOCX, tip: TIP_DOCX, naziv: f.naziv } };
  }

  // -------------------------------------------------------------------------------------------- nastavnik

  /** Prvi je otpremio fajl drugog, i odbijen je. */
  razmena(prvi: Primerak, vlasnik: Primerak): void {
    prvi.otpremioTudji = true;
    prvi.pecatTudji.push({ ...this.osoba(vlasnik.primerakId), smer: 'OTPREMIO_NJEGOV' });
    vlasnik.njegovFajlKodDrugog = true;
    vlasnik.pecatTudji.push({ ...this.osoba(prvi.primerakId), smer: 'ON_OTPREMIO_MOJ' });
  }

  private osoba(primerakId: number) {
    const s = this.mock.online.testovi.get(this.testId)!.primerci.find(p => p.primerakId === primerakId)!.studentId;
    const x = this.mock.podaci.studenti.find(y => y.id === s)!;
    return { id: x.id, ime: x.ime, prezime: x.prezime, indeks: x.indeks, godina: x.godina ?? 2026, stariji: false };
  }

  private pregled(): PregledFajlTesta {
    const t = this.mock.online.testovi.get(this.testId)!;
    const studenti = t.primerci.map(q => {
      const p = this.primerci.get(q.primerakId)!;
      const zahtevi = p.zahtevi.length ? p.zahtevi : ZAHTEVI.map(z => ({ rb: z.rb, stanje: null, udeo: null, poeni: null, rucniPoeni: null, zalba: null }));
      return {
        primerakId: q.primerakId, student: this.osoba(q.primerakId), stanje: q.stanje, identitetPotvrdjen: true,
        poeni: q.stanje === 'PREDAO' ? zahtevi.reduce((s, z) => s + (vazeci(z) ?? 0), 0) : null, privremeno: q.stanje === 'PREDAO',
        nepotpuno: q.stanje === 'PREDAO' && zahtevi.some(z => vazeci(z) === null),
        pecat: p.fajlovi.find(f => f.vazeci && f.vrsta === 'DOCX')?.pecat ?? null, otpremioTudji: p.otpremioTudji, njegovFajlKodDrugog: p.njegovFajlKodDrugog, imaFajl: p.fajlovi.length > 0,
        zalbeOtvorene: zahtevi.filter(z => z.zalba?.stanje === 'PODNETA').length,
        zahtevi: zahtevi.map(z => ({ rb: z.rb, stanje: z.stanje, udeo: z.udeo, poeni: z.poeni, rucniPoeni: z.rucniPoeni })),
      };
    });
    return { zahtevi: ZAHTEVI.map(z => ({ rb: z.rb, naziv: z.naziv, maxPoena: z.poeni })), zalbeOtvorene: studenti.reduce((s, x) => s + x.zalbeOtvorene, 0), studenti };
  }

  private primerak(pid: number): PrimerakFajlTesta {
    const p = this.primerci.get(pid)!;
    const q = this.mock.online.testovi.get(this.testId)!.primerci.find(x => x.primerakId === pid)!;
    return {
      primerakId: pid, student: this.osoba(pid), stanje: q.stanje, poeni: zbir(p.zahtevi), pecat: p.fajlovi.at(-1)?.pecat ?? null, pecatTudji: p.pecatTudji,
      otpremioTudji: p.otpremioTudji, njegovFajlKodDrugog: p.njegovFajlKodDrugog, fajlovi: p.fajlovi, zahtevi: p.zahtevi,
      metapodaci: { autor: 'Ana', poslednjiIzmenio: 'Ana', napravljen: '2026-12-21T10:03:00', izmenjen: '2026-12-21T10:40:00', minutaUredjivanja: 37, revizija: 4 },
    };
  }

  private izvestaj(): IzvestajProvere {
    const z = nalaz();
    return { poeni: zbir(z), maxPoena: 40, zahtevi: z, pecat: null };
  }

  private nastavnik(): void {
    const nas = (p: Record<string, string>) => Number(p['id']) === this.testId;
    const online = (o: Odgovor): Odgovor => {
      const t = o.telo as { testId?: number; studenti?: unknown } | undefined;
      if (!t?.testId) return o;
      if (Array.isArray(t.studenti)) {
        return ok({ ...t, maxPoena: 40, studenti: (t.studenti as { primerakId: number }[]).map(s => {
          const p = this.primerci.get(s.primerakId)!;
          const docx = p.fajlovi.filter(f => f.vrsta === 'DOCX');
          return { ...s, popunjeno: 0, ukupnoPolja: 0, fajl: { preuzet: p.preuzet, otpremljeno: docx.at(-1)?.otpremljen ?? null, brojOtpremanja: docx.length,
            pecat: docx.at(-1)?.pecat ?? null, otpremioTudji: p.otpremioTudji, njegovFajlKodDrugog: p.njegovFajlKodDrugog, bezPecataDozvoljeno: p.bezPecataDozvoljeno } };
        }) });
      }
      return ok({ ...t, maxPoena: 40, sablonId: null, stavke: [], izbor: [], fajl: {
        zadatakId: 1, naziv: this.zadaci[0].naziv, traziPdf: this.traziPdf, bezPecata: this.bezPecata, prepisano: '2026-12-20T10:00:00',
        zadatakIzmenjen: this.zadatakIzmenjen, zahtevi: ZAHTEVI.map(z => ({ rb: z.rb, naziv: z.naziv, poeni: z.poeni })) } });
    };
    for (const [m, s] of [['GET', 'test/:id/online'], ['GET', 'test/:id/online/konzola'], ['POST', 'test/:id/online/ulaz'], ['POST', 'test/:id/online/pokreni'],
      ['POST', 'test/:id/online/zavrsi'], ['PATCH', 'test/:id/online/podesavanja']] as const) {
      this.mock.na(m, s, async (_z, p, dalje) => (nas(p) ? online(await dalje()) : dalje()));
    }
    const ponovo = async (sta: string) => online(await this.podrazumevano(sta));
    this.mock.na('PATCH', 'test/:id/fajl/podesavanja', z => {
      this.bezPecata = (z.telo as { bezPecata: BezPecata }).bezPecata;
      return ponovo('online');
    });
    this.mock.na('PATCH', 'test/:id/fajl/primerci/:pid/bez-pecata', (z, p) => {
      this.primerci.get(Number(p['pid']))!.bezPecataDozvoljeno = (z.telo as { dozvoljeno: boolean }).dozvoljeno;
      return ponovo('online/konzola');
    });
    this.mock.na('GET', 'test/:id/fajl/pregled', () => ok(this.pregled()));
    this.mock.na('GET', 'test/:id/fajl/primerci/:pid', (_z, p) => ok(this.primerak(Number(p['pid']))));
    this.mock.na('GET', 'test/:id/fajl/primerci/:pid/fajlovi/:fid', (_z, p) => this.binarno(this.primerci.get(Number(p['pid'])), Number(p['fid'])));
    this.mock.na('POST', 'test/:id/fajl/primerci/:pid/fajl', (_z, p) => {
      const pr = this.primerci.get(Number(p['pid']))!;
      this.dodajFajl(pr, 'DOCX', 'od-nastavnika.docx', 98_549, 'NASTAVNIK');
      return ok(this.primerak(pr.primerakId));
    });
    this.mock.na('PUT', 'test/:id/fajl/primerci/:pid/zahtevi/:rb', (z, p) => {
      Object.assign(this.primerci.get(Number(p['pid']))!.zahtevi.find(x => x.rb === Number(p['rb']))!, z.telo as RucnaOcenaCmd);
      return ok(this.primerak(Number(p['pid'])));
    });
    this.mock.na('PUT', 'test/:id/fajl/zahtevi/:rb/grupa', (z, p) => {
      const c = z.telo as GrupnaOcenaCmd;
      for (const pid of c.primerakIds) {
        const x = this.primerci.get(pid)!.zahtevi.find(y => y.rb === Number(p['rb']))!;
        if (x.rucniPoeni === null) Object.assign(x, { rucniPoeni: c.rucniPoeni, napomena: c.napomena });
      }
      return ok(this.pregled());
    });
    this.mock.na('POST', 'test/:id/fajl/zalbe/:zid/odgovor', (z, p) => {
      const c = z.telo as OdgovorNaZalbuCmd;
      const [pid, zahtev] = [...this.primerci].flatMap(([i, x]) => x.zahtevi.map(y => [i, y] as const)).find(([, y]) => y.zalba?.id === Number(p['zid']))!;
      const pre = vazeci(zahtev);
      if (c.ishod === 'USVOJENA') zahtev.rucniPoeni = c.poeni!;
      Object.assign(zahtev.zalba!, { stanje: c.ishod, odgovor: c.odgovor, resena: lokalno(), poeniPre: pre, poeniPosle: vazeci(zahtev) });
      return ok(this.primerak(pid));
    });
    this.mock.na('POST', 'test/:id/fajl/oceni-ponovo', z => {
      const c = z.telo as PreocenaCmd;
      this.preocene.push(c);
      const pid = this.moj().primerakId;
      return ok({ primenjeno: !c.proba, pravilaIzZadatka: c.preuzmiIzZadatka, studenata: 1, zahteva: 1, poenaVise: 2.5, poenaManje: 0,
        promene: [{ primerakId: pid, student: this.osoba(pid), rb: 1, stariPoeni: 7.5, noviPoeni: 10 }] });
    });
    this.mock.na('POST', 'test/fajl', async z => {
      this.noviTestovi.push(z.telo as NoviFajlTestCmd);
      return ponovo('online');
    });
    // zadaci sa fajlom
    this.mock.na('GET', 'fajl-zadaci', z => {
      const predmet = z.query.get('predmetId');
      return ok(predmet ? this.zadaci.filter(x => x.predmetId === Number(predmet)) : this.zadaci);
    });
    this.mock.na('GET', 'fajl-zadaci/:id', (_z, p) => {
      const x = this.zadaci.find(y => y.id === Number(p['id']));
      return x ? ok(x) : greska(404, 'Nije pronađeno.');
    });
    const uvoz = (x: FajlZadatakDetails) => ({ zadatak: x, probaPocetnog: { ...this.izvestaj(), poeni: 12 }, probaResenja: this.izvestaj() });
    this.mock.na('POST', 'fajl-zadaci', () => {
      const x = { ...this.zadatak(2), naziv: 'Uvezen zadatak', brojTestova: 0 };
      this.zadaci.push(x);
      return { status: 201, telo: uvoz(x) };
    });
    this.mock.na('PUT', 'fajl-zadaci/:id', (_z, p) => ok(uvoz(this.zadaci.find(y => y.id === Number(p['id']))!)));
    this.mock.na('PUT', 'fajl-zadaci/:id/pocetni', (_z, p) => ok(this.zadaci.find(y => y.id === Number(p['id']))));
    this.mock.na('GET', 'fajl-zadaci/:id/pocetni', () => ({ binarno: { telo: DOCX, tip: TIP_DOCX, naziv: 'pocetni.docx' } }));
    this.mock.na('POST', 'fajl-zadaci/:id/proba', () => ok(this.izvestaj()));
    this.mock.na('DELETE', 'fajl-zadaci/:id', (_z, p) => {
      this.zadaci = this.zadaci.filter(y => y.id !== Number(p['id']));
      return { status: 204 };
    });
  }

  private podrazumevano(sta: string): Promise<Odgovor> {
    return this.mock.podrazumevano('GET', `test/${this.testId}/${sta}`);
  }
}
