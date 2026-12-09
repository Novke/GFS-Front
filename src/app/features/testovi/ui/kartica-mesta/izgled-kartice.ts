import type { Mera } from './mera-teksta';
import { KarticaPodaci, Korak, Nivo, RedKartice, TekstReda, cifreUNule } from './tekstovi-kartice';

export type { Mera } from './mera-teksta';

/*
 * Raspored kompaktne kartice mesta (spec 8.4): čista funkcija koja iz veličine ćelije, sadržaja kartice i merila teksta računa
 * osnovu, veličine slova, nivo širine N, korak po visini S, oblik ugla, dugme i broj vidljivih testova. Ne čita DOM.
 * Prenos funkcije `izgled` iz prototipa (plan, Dodatak B); konstante i redosled koraka daju referentnu tabelu iz spec 8.4, pa
 * izmena bilo kog broja traži novo merenje tabele (`izgled-kartice.mere.testing.ts`) i spec-a. CSS kartice (`kartica-mesta`)
 * mora da odgovara pretpostavkama visine i širine ispod (prored, unutrašnje margine reda, razmaci čipova).
 */

/** Ishod rasporeda; dužine u px, veličine slova u px. */
export interface IzgledKartice {
  /** osnova */
  b: number;
  /** veličina imena */
  ime: number;
  /** primarni tekst: indeks, redovi testova, čipovi, identitet, dugme */
  prim: number;
  /** sporedni tekst: klupa i vreme potvrde (vidi se samo kad je `sporedno`) */
  spor: number;
  /** unutrašnja margina gore i dole, levo i desno */
  padY: number;
  padX: number;
  /** položaj dugmeta „Potvrdi indeks“ (top, right) u ćeliji: margina plus ivica kartice */
  padYDugme: number;
  padXDugme: number;
  /** razmaci: posle ugla i imena, pre testova, između redova testova */
  gG: number;
  gT: number;
  gR: number;
  /** visina reda ugla (i dugmeta) */
  ugaoH: number;
  /** širina dugmeta „Potvrdi indeks“ / „Potvrdi“ (i rezerve za njega u uglu) */
  dugmeW: number;
  /** sporedni tekst je bar 9 px, pa se prikazuje */
  sporedno: boolean;
  /** dugme „Potvrdi indeks“ se crta (pun ekran, ćelija ≥ 150 px, indeks čeka potvrdu, S0-S2) */
  dugme: boolean;
  korak: Korak;
  nivo: Nivo;
  /**
   * oblik ugla: 1 klupa i identitet sa vremenom, 2 bez vremena potvrde, 3 kratka klupa („2 · 3“), 4 kratak identitet („Potvrdi“,
   * „!“), 5 bez klupe
   */
  ugao: 1 | 2 | 3 | 4 | 5;
  /** koliko testova se vidi; manje od broja redova samo na S6 (poslednji čip je „+k“) */
  vidljivih: number;
}

/** Visina kartice na koraku S0 u jedinicama osnove, za n redova testova. */
const EV = (n: number): number => 6.22 + 1.3325 * n;
/** Širina u koju red testa staje na nivou N2, u jedinicama osnove. */
const EH = 14.3;
/** Ikonica stanja (N3, čipovi) se meri kao ovaj tekst u težini 400 i crta te širine. */
export const MERA_IKONICE = '✓ ';

const NIVOI: readonly Nivo[] = [0, 1, 2, 3];
const KORACI_PRE_S6: readonly Korak[] = [0, 1, 2, 3, 4, 5];
/** razmak između čipova u redu (CSS `gap: 1px 3px`) */
const RAZMAK_CIPOVA = 3;

/**
 * Tekst prvog čipa (S5-S6): „+N“ i identitet („!“ čeka, „✓“ potvrđen), npr. „+2 !“; `null` kad nema ni jednog.
 * Odstupa od bukvalne formule plana (Dodatak B, `(jos ? '+N ' : '') + (ceka ? '!' : '✓')`): kad je identitet „ništa“ (spec 8.4:
 * nijedan test ne traži potvrdu ili student nije ušao) „✓“ se ne crta, pa je tekst samo „+2“. Isti tekst se meri (`visina`, S6)
 * i crta (FE5), pa širina čipa uvek odgovara nacrtanom.
 */
export function tekstCipaIdentiteta(k: Pick<KarticaPodaci, 'jos' | 'identitet'>): string | null {
  const znak = k.identitet === 'ceka' ? '!' : k.identitet === 'potvrdjen' ? '✓' : '';
  const tekst = [k.jos ? `+${k.jos}` : '', znak].filter(Boolean).join(' ');
  return tekst || null;
}

/** Stanje kako se meri: ikonica kao `MERA_IKONICE`, inače tekst sa ciframa u nulama (tabularne cifre su iste širine). */
function stanjeZaMeru(t: TekstReda): string {
  return t.ikonica ? MERA_IKONICE : cifreUNule(t.stanje);
}

/** Širina reda testa u px: oznaka (600), znaci (400, jaki 700), stanje (400), unutrašnje margine reda i leva ivica 3 px. */
function sirinaReda(t: TekstReda, r: number, mera: Mera): number {
  let w = mera(t.oznaka, 600) + mera(stanjeZaMeru(t), 400) + 0.7 + 3 / r + 0.4;
  if (t.znaci.length) w += 0.4 + 0.3 * (t.znaci.length - 1);
  for (const z of t.znaci) w += mera(z, t.jak ? 700 : 400) + 0.5;
  return w * r;
}

/** Širina čipa testa (S4+): slovo i stanje kao na N3, bez znakova; ivica 1 px sa obe strane. */
function sirinaCipa(red: RedKartice, r: number, mera: Mera): number {
  const t = red.nivoi[3];
  return (mera(t.oznaka, 600) + mera(stanjeZaMeru(t), 400) + 0.25 + 0.6) * r + 2;
}

/** Broj linija u koje se čipovi prelamaju na unutrašnjoj širini. */
function brojLinija(cipovi: readonly number[], unutraS: number): number {
  let l = 1;
  let x = 0;
  for (const c of cipovi) {
    if (x > 0 && x + RAZMAK_CIPOVA + c > unutraS) {
      l++;
      x = c;
    } else {
      x += (x > 0 ? RAZMAK_CIPOVA : 0) + c;
    }
  }
  return l;
}

/**
 * Raspored kartice u ćeliji V × Š (px). `nMax` je najveći broj redova testova na jednoj kartici mreže (ista osnova za sve kartice
 * u punom ekranu); `pun` = pun ekran (osnova iz veličine ćelije), inače običan prikaz sa stalnim veličinama.
 */
export function izgledKartice(V: number, S: number, k: KarticaPodaci, nMax: number, pun: boolean, mera: Mera): IzgledKartice {
  const n = k.redovi.length;
  const b = pun ? Math.min(34, Math.max(10, Math.min(V / EV(nMax), S / EH))) : 13;
  const r = pun ? Math.max(10, 0.85 * b) : 12;
  const m = pun ? Math.max(12, 1.25 * b) : 15;
  const s = pun ? 0.72 * b : 11;
  const padY = pun ? Math.max(3, 0.3 * b) : 4;
  const padX = pun ? Math.max(8, 0.45 * b) : 8;
  // ivica kartice: 1 px, a kartica studenta koji je sada van testa 3 px, levo 10 px
  const ivica = k.van ? { h: 13, v: 6 } : { h: 2, v: 2 };
  const unutraS = S - 2 * padX - ivica.h;
  const unutraV = V - 2 * padY - ivica.v;
  const sporedno = s >= 9;
  const ceka = k.identitet === 'ceka';
  const dugmeMoguce = pun && V >= 150 && ceka;
  const gG = Math.max(1, 0.1 * b);
  const gT = Math.max(2, 0.25 * b);
  const gR = Math.max(1, 0.1 * b);

  // nivo širine: prvi na kome svi redovi staju
  let nivo: Nivo = 3;
  for (const i of NIVOI) {
    if (k.redovi.every(red => sirinaReda(red.nivoi[i], r, mera) <= unutraS)) {
      nivo = i;
      break;
    }
  }

  // ugao: klupa (sporedni tekst), „+N“, identitet ili rezerva za dugme; prvi oblik koji staje
  const ugaoH = Math.max(dugmeMoguce ? Math.max(28, 1.5 * b) : 0, 1.25 * r, sporedno ? 1.2 * s : 0);
  const jos = k.jos ? mera(`+${k.jos}`, 700) * r : 0;
  const identitet = (v: number): number => {
    if (ceka) {
      if (dugmeMoguce) return (mera(v >= 2 ? 'Potvrdi' : 'Potvrdi indeks', 600) + 1.2) * r;
      return v >= 2 ? 1.7 * r : (mera('nije potvrđen', 600) + 0.6) * r;
    }
    if (k.identitet === 'potvrdjen') {
      const vreme = v < 1 && sporedno && k.potvrdjenU ? mera(` ${cifreUNule(k.potvrdjenU)}`, 400) * s : 0;
      return mera('✓', 400) * r + vreme;
    }
    return 0;
  };
  // [identitet: 0 sa vremenom, 1 bez vremena, 2 kratak; tekst klupe]
  const oblici: readonly [number, string][] = [[0, k.klupa], [1, k.klupa], [1, k.klupaKratko], [2, k.klupaKratko], [2, '']];
  let ugao: IzgledKartice['ugao'] = 5;
  for (let i = 0; i < oblici.length; i++) {
    const [v, klupa] = oblici[i];
    const w = (klupa && sporedno ? mera(klupa, 400) * s + 0.4 * b : 0) + (jos ? jos + 0.4 * b : 0) + identitet(v) + 0.4 * b;
    if (w <= unutraS) {
      ugao = (i + 1) as IzgledKartice['ugao'];
      break;
    }
  }

  // čip identiteta (S5-S6) postoji kad ima „+N“ ili identiteta
  const tekstIdentiteta = tekstCipaIdentiteta(k);
  const sirinaIdentiteta = tekstIdentiteta === null ? null : (mera(tekstIdentiteta, 600) + 0.6) * r + 2;
  const izmedjuRedova = Math.max(0, n - 1);

  const visina = (korak: Korak): number => {
    let h = 0;
    if (korak <= 2) h += ugaoH + gG;
    h += m * 1.1 * (korak === 0 ? 2 : 1);
    if (korak <= 4) h += gG + r * 1.2; // red indeksa
    h += gT;
    if (korak <= 1) {
      h += n * r * 1.45 + izmedjuRedova * gR;
    } else if (korak <= 3) {
      h += n * r * 1.15 + izmedjuRedova;
    } else {
      const cipovi = k.redovi.map(red => sirinaCipa(red, r, mera));
      if (korak >= 5 && sirinaIdentiteta !== null) cipovi.push(sirinaIdentiteta);
      const linija = brojLinija(cipovi, unutraS);
      h += linija * (r * 1.15 + 2) + (linija - 1);
    }
    return h;
  };

  let korak: Korak = 6;
  for (const i of KORACI_PRE_S6) {
    if (visina(i) <= unutraV) {
      korak = i;
      break;
    }
  }

  let vidljivih = n;
  if (korak === 6) {
    // koliko linija čipova staje ispod imena; čip identiteta je prvi i ostaje, poslednji vidljivi je „+k“
    const ostatak = unutraV - m * 1.1 - gT;
    const linija = Math.max(1, Math.floor((ostatak + 1) / (r * 1.15 + 3)));
    const prvi = sirinaIdentiteta === null ? [] : [sirinaIdentiteta];
    const cipovi = [...prvi, ...k.redovi.map(red => sirinaCipa(red, r, mera))];
    for (vidljivih = n; vidljivih >= 0; vidljivih--) {
      const niz = cipovi.slice(0, prvi.length + vidljivih);
      if (vidljivih < n) niz.push((mera(`+${n - vidljivih}`, 700) + 0.6) * r + 2);
      if (brojLinija(niz, unutraS) <= linija) break;
    }
    vidljivih = Math.max(0, vidljivih);
  }

  return {
    b, ime: m, prim: r, spor: s, padY, padX,
    padYDugme: padY + (k.van ? 3 : 1), padXDugme: padX + (k.van ? 3 : 1),
    gG, gT, gR, ugaoH,
    dugmeW: (mera(ugao >= 4 ? 'Potvrdi' : 'Potvrdi indeks', 600) + 1.2) * r,
    sporedno, dugme: dugmeMoguce && korak <= 2,
    korak, nivo: korak >= 4 ? 3 : nivo, ugao, vidljivih,
  };
}
