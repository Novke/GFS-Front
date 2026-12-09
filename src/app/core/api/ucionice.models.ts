/*
 * Učionice i računari (spec `2026-12-09-ucionica-racunari-design.md` u `Novke/GFS-deploy`, odeljak 7.2): DTO-i tačno kao na
 * serveru (`dto/ucionica/*`). U `core/api`, jer ih koriste dve celine (`testovi` i `podesavanja`).
 */

/** `GET ucionice` (po `id`): `glavna` = najmanji `id`, `racunara` = broj računara sa naučenim mestom. */
export interface UcionicaInfo {
  id: number;
  naziv: string;
  /** 1-10 */
  redovi: number;
  /** 1-10 */
  kolone: number;
  glavna: boolean;
  racunara: number;
}

/** `POST ucionice` i `PUT ucionice/{id}` (cela zamena): naziv do 60 znakova, redovi i kolone 1-10. */
export interface UcionicaCmd {
  naziv: string;
  redovi: number;
  kolone: number;
}

/** `GET ucionice/{id}/racunari` (po redu pa koloni). Oznaka računara (ni njen heš) nikad ne izlazi sa servera. */
export interface RacunarInfo {
  id: number;
  red: number;
  kolona: number;
  /** opis uređaja (npr. „Chrome na Windowsu“); može da nedostaje */
  opis: string | null;
  /** kad je računar naučio mesto (ISO bez zone) */
  naucio: string;
  /** poslednji put viđen na strani /test (ISO bez zone) */
  poslednjiPut: string;
}
