/*
 * Ispiti na nalogu studenta (zakazivanje ispita, plan `2026-12-17-zakazivanje-ispita.md` 1.4 u `Novke/GFS-deploy`): samo
 * `api/public/nalog/ispiti*`. Nikad ne nosi grupu testa, tuđa imena ni broj prijavljenih. Datum `yyyy-MM-dd`, vreme smene `HH:mm`,
 * rok prijave ISO bez zone.
 */

export interface TestIspitaStudenta { id: number; naziv: string }

export interface PrijavaIspita {
  /** Prijava (ili izmena, odjava) još sme: najavljen, rok nije prošao, raspored nije objavljen. */
  otvorena: boolean;
  rok: string | null;
}

export interface IspitStudenta {
  id: number;
  naziv: string;
  predmet: string;
  /** `null` = „Datum uskoro”. */
  datum: string | null;
  /** Mesto njegove smene (posle objave), inače ispita. */
  mesto: string | null;
  napomena: string | null;
  otkazan: boolean;
  testovi: TestIspitaStudenta[];
  naSpisku: boolean;
  mojiTestovi: number[];
  /** Vreme njegove smene (`10:10`), tek posle objave rasporeda. */
  smena: string | null;
  /** Samo za ispit sa prijavom. */
  prijava: PrijavaIspita | null;
  /** Napomena uz prijavu (`Ova prijava ne zamenjuje zvaničnu prijavu ispita na fakultetu.`); stariji backend je ne šalje. */
  napomenaPrijave?: string | null;
}

export type StanjeUlaza = 'NIJE_NA_SPISKU' | 'DRUGA_SMENA' | 'ODBIJEN';

/** Student na računaru čeka (`GET ispiti/ulaz` sa telom); 204 = nema šta da čeka. */
export interface UlazIspita {
  ispitId: number;
  naziv: string;
  mesto: string | null;
  /** Njegova smena (`11:40`), `null` = nije na spisku ili bez smene. */
  mojaSmena: string | null;
  trenutnaSmena: string;
  stanje: StanjeUlaza;
}
