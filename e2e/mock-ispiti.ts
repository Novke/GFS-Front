import type { ZahtevUlaza } from '../src/app/core/api/zahtevi-ulaza.api';
import type {
  DanIspita, IspitDetails, IspitInfo, IspitStudent, NapravljenTest, SacuvajIspitCmd, SpisakIspita,
} from '../src/app/features/ispiti/data-access/ispiti.models';
import type { IspitStudenta, UlazIspita } from '../src/app/features/nalog/data-access/ispiti/ispiti-studenta.models';

/*
 * Mok zakazivanja ispita za e2e (plan `2026-12-17-zakazivanje-ispita.md`, ugovor 1.3 i 1.4): ispiti nastavnika u memoriji sa
 * pojednostavljenim pravilima servera (najava puni spisak grupom, raspored ravnomerno po smenama, objava traži smenu za svakog,
 * priprema pravi po jedan test za par smena × test ispita), zahtevi za ulaz koje test postavlja (`zahtevi`) i strana studenta:
 * spisak ispita (`studentu`, postavlja test) i ulaz na računaru (`ulaz`: `null` = 204). Podrazumevano je sve prazno, pa stari
 * specovi (konzola testa, Učionica uživo, Početna studenta) dobijaju prazne odgovore. Rute registruje `mock-api.ts`.
 */

interface Odgovor { status?: number; telo?: unknown }
type Rukovalac = (z: { telo: unknown; query: URLSearchParams }, p: Record<string, string>) => Odgovor;
type Ruta = (sablon: string, h: Rukovalac) => void;

/** Ono što mok ispita čita iz ostatka moka. */
export interface OkolinaIspita {
  studentPrijavljen(): boolean;
  predmet(id: number): string;
  grupa(id: number): string;
  tipTesta(id: number): string;
  sablon(id: number): string;
  studentiGrupe(grupaId: number): { id: number; ime: string; prezime: string; indeks: string; godina: number | null }[];
}

interface IspitM {
  d: IspitDetails;
  studenti: IspitStudent[];
}

const ok = (telo: unknown): Odgovor => ({ telo });
const greska = (status: number, reason: string): Odgovor => ({ status, telo: { reason, time: new Date().toISOString() } });
const sada = () => new Date().toISOString().slice(0, 19);

export class MockIspiti {
  readonly ispiti: IspitM[] = [];
  /** Zahtevi za ulaz (svi današnji; traka prikazuje `CEKA`). */
  readonly zahtevi: ZahtevUlaza[] = [];
  /** Telo poslednjeg „Pusti“ po id-ju zahteva. */
  readonly pusteno = new Map<number, unknown>();
  /** Ispiti na nalogu studenta (`GET public/nalog/ispiti`). */
  studentu: IspitStudenta[] = [];
  /** Ulaz na računaru: `null` = 204 (nema šta da čeka). */
  ulaz: UlazIspita | null = null;
  /** Broj upita `ispiti/ulaz`. */
  upitaUlaza = 0;
  private sledeciId = 500;

  constructor(private readonly o: OkolinaIspita) {}

  /** Najavljen ispit grupe 1 (predmet 1), sa dva testa i dve smene, za scenarije koji ne prolaze kroz formu. */
  napravi(izmena: Partial<IspitDetails> = {}): number {
    const m = this.novIspit({
      predmetId: 1, grupaId: 1, naziv: '1. kolokvijum', datum: null, mesto: 'učionica 12', napomena: null, prijava: false, rokPrijave: null,
      testovi: [{ id: null, tipTestaId: 1, sablonId: 1, trajanjeMin: 45 }],
      smene: [{ id: null, pocetak: '10:10', kapacitet: null, mesto: null }, { id: null, pocetak: '11:40', kapacitet: null, mesto: null }],
    });
    Object.assign(m.d, izmena);
    return m.d.id;
  }

  nastavnickeRute(get: Ruta, post: Ruta, put: Ruta, del: Ruta): void {
    const saIspitom = (h: (m: IspitM, z: { telo: unknown; query: URLSearchParams }, p: Record<string, string>) => Odgovor): Rukovalac =>
      (z, p) => {
        const m = this.ispiti.find(x => x.d.id === Number(p['id']));
        return m ? h(m, z, p) : greska(404, 'Nije pronađeno.');
      };

    // zahtevi pre `:id`
    get('ispiti/zahtevi', () => ok(this.zahtevi.filter(z => z.stanje === 'CEKA')));
    post('ispiti/zahtevi/:id/pusti', (z, p) => this.resi(Number(p['id']), 'PUSTEN', z.telo));
    post('ispiti/zahtevi/:id/odbij', (_z, p) => this.resi(Number(p['id']), 'ODBIJEN', null));

    get('ispiti', z => {
      const predmet = z.query.get('predmetId');
      return ok(this.ispiti.filter(m => !predmet || m.d.predmet.id === Number(predmet)).map(m => this.info(m)));
    });
    post('ispiti', z => {
      const cmd = z.telo as SacuvajIspitCmd;
      if (!cmd.naziv?.trim()) return greska(400, 'Upiši naziv ispita.');
      return { status: 201, telo: this.details(this.novIspit(cmd)) };
    });
    get('ispiti/:id', saIspitom(m => ok(this.details(m))));
    put('ispiti/:id', saIspitom((m, z) => {
      const cmd = z.telo as SacuvajIspitCmd;
      if (m.d.otkazan) return greska(409, 'Ispit je otkazan.');
      if (m.d.najavljen && cmd.prijava !== m.d.prijava) return greska(409, 'Prijava se ne uključuje ni isključuje posle najave.');
      const izbaceni = m.d.testovi.filter(t => !cmd.testovi.some(x => x.id === t.id)).map(t => t.id);
      if (m.studenti.some(s => s.testIds.length > 0 && s.testIds.every(id => izbaceni.includes(id)))) {
        return greska(409, 'Neki studenti polažu samo taj test; prvo im promeni testove.');
      }
      if (m.studenti.some(s => s.smenaId !== null && !cmd.smene.some(x => x.id === s.smenaId))) {
        return greska(409, 'Smena ima studente; prvo ih premesti.');
      }
      const promena = !!m.d.najavljen && (cmd.datum !== m.d.datum || cmd.mesto !== m.d.mesto);
      this.primeni(m, cmd);
      return ok(this.details(m, promena && cmd.posaljiMejl !== false ? m.studenti.length : null));
    }));
    del('ispiti/:id', saIspitom(m => {
      if (m.d.najavljen) return greska(409, 'Najavljen ispit se ne briše; otkaži ga.');
      this.ispiti.splice(this.ispiti.indexOf(m), 1);
      return { status: 204 };
    }));
    post('ispiti/:id/najavi', saIspitom((m, z) => {
      if (m.d.najavljen) return greska(409, 'Ispit je već najavljen.');
      m.d.najavljen = sada();
      m.d.stanje = 'NAJAVLJEN';
      if (!m.d.prijava) {
        m.studenti = this.o.studentiGrupe(m.d.grupa.id).map(s => ({
          studentId: s.id, ime: s.ime, prezime: s.prezime, indeks: s.indeks, godina: s.godina, smenaId: null,
          testIds: m.d.testovi.map(t => t.id), izvor: 'SPISAK', prijavljen: null, primerci: [],
        }));
      }
      return ok(this.details(m, this.mejl(z) ? m.studenti.length : null));
    }));
    post('ispiti/:id/otkazi', saIspitom((m, z) => {
      m.d.otkazan = sada();
      m.d.stanje = 'OTKAZAN';
      return ok(this.details(m, this.mejl(z) ? m.studenti.length : null));
    }));
    get('ispiti/:id/studenti', saIspitom(m => ok(this.spisak(m, null))));
    get('ispiti/:id/kandidati', saIspitom(m => ok(this.o.studentiGrupe(m.d.grupa.id)
      .filter(s => !m.studenti.some(x => x.studentId === s.id))
      .map(s => ({ studentId: s.id, ime: s.ime, prezime: s.prezime, indeks: s.indeks, godina: s.godina })))));
    put('ispiti/:id/studenti/:sid', saIspitom((m, z, p) => {
      const s = m.studenti.find(x => x.studentId === Number(p['sid']));
      if (!s) return greska(404, 'Nije pronađeno.');
      const cmd = z.telo as { smenaId: number | null; testIds: number[]; posaljiMejl: boolean };
      s.smenaId = cmd.smenaId;
      s.testIds = cmd.testIds;
      return ok(this.spisak(m, m.d.rasporedObjavljen && cmd.posaljiMejl ? 1 : null));
    }));
    del('ispiti/:id/studenti/:sid', saIspitom((m, _z, p) => {
      m.studenti = m.studenti.filter(x => x.studentId !== Number(p['sid']));
      return ok(this.spisak(m, null));
    }));
    post('ispiti/:id/rasporedi', saIspitom(m => {
      if (m.d.rasporedObjavljen) return greska(409, 'Raspored je već objavljen; premeštaj ručno.');
      const smene = [...m.d.smene].sort((a, b) => a.rb - b.rb);
      m.studenti.forEach((s, i) => (s.smenaId = smene[i % smene.length].id));
      return ok(this.spisak(m, null));
    }));
    post('ispiti/:id/objavi-raspored', saIspitom((m, z) => {
      if (!m.d.datum) return greska(409, 'Ispit nema datum.');
      const bez = m.studenti.filter(s => s.smenaId === null).length;
      if (bez > 0) return greska(409, `${bez} studenata nema smenu.`);
      m.d.rasporedObjavljen = sada();
      m.d.stanje = 'RASPORED_OBJAVLJEN';
      return ok(this.spisak(m, this.mejl(z) ? m.studenti.length : null));
    }));
    post('ispiti/:id/pripremi-testove', saIspitom(m => {
      let napravljeno = 0;
      const preskoceno: string[] = [];
      for (const t of m.d.testovi) {
        if (!t.sablon) {
          preskoceno.push(`${t.tipTesta.naziv}: nema šablon, test napravi ručno`);
          continue;
        }
        for (const s of m.d.smene) {
          if (m.d.napravljeniTestovi.some(n => n.ispitTestId === t.id && n.smenaId === s.id)) continue;
          if (!m.studenti.some(x => x.smenaId === s.id && x.testIds.includes(t.id))) continue;
          m.d.napravljeniTestovi.push({
            testId: 9000 + this.sledeciId++, ispitTestId: t.id, smenaId: s.id, opis: `${t.tipTesta.naziv} · smena ${s.rb} (${s.pocetak})`,
            stanje: 'PRIPREMA',
          });
          napravljeno++;
        }
      }
      if (napravljeno > 0) m.d.stanje = 'TESTOVI_PRIPREMLJENI';
      return ok({ napravljeno, preskoceno, ispit: this.details(m) });
    }));
    get('ispiti/:id/dan', saIspitom(m => ok(this.dan(m))));
    post('ispiti/:id/smene/:sid/otvori-ulaz', saIspitom((m, _z, p) => {
      m.d.napravljeniTestovi.filter(n => n.smenaId === Number(p['sid']) && n.stanje === 'PRIPREMA').forEach(n => (n.stanje = 'ULAZ'));
      return ok(this.dan(m));
    }));
  }

  studentskeRute(get: Ruta, put: Ruta, del: Ruta): void {
    const bez = () => greska(401, 'Potrebna je prijava.');
    get('public/nalog/ispiti', () => (this.o.studentPrijavljen() ? ok(this.studentu) : bez()));
    get('public/nalog/ispiti/ulaz', () => {
      if (!this.o.studentPrijavljen()) return bez();
      this.upitaUlaza++;
      return this.ulaz ? ok(this.ulaz) : { status: 204 };
    });
    put('public/nalog/ispiti/:id/prijava', (z, p) => {
      if (!this.o.studentPrijavljen()) return bez();
      const i = this.studentu.find(x => x.id === Number(p['id']));
      if (!i) return greska(404, 'Nije pronađeno.');
      if (!i.prijava?.otvorena) return greska(409, 'Prijava je zatvorena.');
      const testIds = (z.telo as { testIds: number[] }).testIds ?? [];
      if (testIds.length === 0) return greska(400, 'Izaberi bar jedan test.');
      Object.assign(i, { naSpisku: true, mojiTestovi: testIds });
      return ok(i);
    });
    del('public/nalog/ispiti/:id/prijava', (_z, p) => {
      if (!this.o.studentPrijavljen()) return bez();
      const i = this.studentu.find(x => x.id === Number(p['id']));
      if (!i) return greska(404, 'Nije pronađeno.');
      Object.assign(i, { naSpisku: false, mojiTestovi: [] });
      return { status: 204 };
    });
  }

  // ------------------------------------------------------------------------------------------------ pomoćne

  private mejl(z: { telo: unknown }): boolean {
    return (z.telo as { posaljiMejl?: boolean } | null)?.posaljiMejl !== false;
  }

  private resi(id: number, stanje: 'PUSTEN' | 'ODBIJEN', telo: unknown): Odgovor {
    const z = this.zahtevi.find(x => x.id === id);
    if (!z) return greska(404, 'Nije pronađeno.');
    if (z.stanje !== 'CEKA') return greska(409, 'Zahtev je već rešen.');
    z.stanje = stanje;
    z.resen = sada();
    this.pusteno.set(id, telo);
    return ok(z);
  }

  private novIspit(cmd: SacuvajIspitCmd): IspitM {
    const m: IspitM = {
      d: {
        id: this.sledeciId++, predmet: { id: cmd.predmetId, naziv: this.o.predmet(cmd.predmetId) },
        grupa: { id: cmd.grupaId, naziv: this.o.grupa(cmd.grupaId) }, naziv: '', datum: null, mesto: null, stanje: 'NACRT', prijava: false,
        rokPrijave: null, brojStudenata: 0, napomena: null, najavljen: null, rasporedObjavljen: null, otkazan: null, testovi: [], smene: [],
        napravljeniTestovi: [], upozorenja: [], obavesteno: null, neposlato: null,
      },
      studenti: [],
    };
    this.primeni(m, cmd);
    this.ispiti.push(m);
    return m;
  }

  private primeni(m: IspitM, cmd: SacuvajIspitCmd): void {
    Object.assign(m.d, {
      naziv: cmd.naziv.trim(), datum: cmd.datum, mesto: cmd.mesto, napomena: cmd.napomena, prijava: cmd.prijava, rokPrijave: cmd.rokPrijave,
    });
    m.d.testovi = cmd.testovi.map((t, i) => ({
      id: t.id ?? this.sledeciId++, rb: i + 1, tipTesta: { id: t.tipTestaId, naziv: this.o.tipTesta(t.tipTestaId) },
      sablon: t.sablonId === null ? null : { id: t.sablonId, naziv: this.o.sablon(t.sablonId) }, trajanjeMin: t.trajanjeMin,
    }));
    m.d.smene = cmd.smene.map((s, i) => ({
      id: s.id ?? this.sledeciId++, rb: i + 1, pocetak: s.pocetak, kapacitet: s.kapacitet, mesto: s.mesto, brojStudenata: 0,
    }));
  }

  private smene(m: IspitM) {
    return m.d.smene.map(s => ({ ...s, brojStudenata: m.studenti.filter(x => x.smenaId === s.id).length }));
  }

  private details(m: IspitM, obavesteno: number | null = null): IspitDetails {
    return { ...m.d, brojStudenata: m.studenti.length, smene: this.smene(m), obavesteno, neposlato: obavesteno === null ? null : 0 };
  }

  private info(m: IspitM): IspitInfo {
    const d = this.details(m);
    return {
      id: d.id, predmet: d.predmet, grupa: d.grupa, naziv: d.naziv, datum: d.datum, mesto: d.mesto, stanje: d.stanje, prijava: d.prijava,
      rokPrijave: d.rokPrijave, brojStudenata: d.brojStudenata, smene: d.smene.map(s => s.pocetak),
    };
  }

  private spisak(m: IspitM, obavesteno: number | null): SpisakIspita {
    return {
      ispitId: m.d.id, rasporedObjavljen: !!m.d.rasporedObjavljen, smene: this.smene(m), studenti: m.studenti.map(s => ({ ...s })),
      obavesteno, neposlato: obavesteno === null ? null : 0,
    };
  }

  private dan(m: IspitM): DanIspita {
    const otvorena = m.d.smene.filter(s => m.d.napravljeniTestovi.some(n => n.smenaId === s.id && n.stanje !== 'PRIPREMA' && n.stanje !== 'ZAVRSEN'));
    const trenutna = otvorena.at(-1)?.id ?? null;
    return {
      ispitId: m.d.id, naziv: m.d.naziv, datum: m.d.datum,
      smene: m.d.smene.map(s => ({
        id: s.id, rb: s.rb, pocetak: s.pocetak, trenutna: s.id === trenutna,
        testovi: m.d.napravljeniTestovi.filter((n: NapravljenTest) => n.smenaId === s.id),
      })),
      zahtevi: this.zahtevi.filter(z => z.ispitId === m.d.id && z.stanje === 'CEKA'),
    };
  }
}
