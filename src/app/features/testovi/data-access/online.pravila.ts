import type { GrupaTesta, Rezim, StanjeOnline, StanjePrimerka, StudentKonzole } from './online.models';

/*
 * Čista pravila online testa, nastavnik (bez Angular-a): sat, nazivi stanja, raspodela, provera stavke šablona. Javni deo
 * (`features/nalog`) ima svoja pravila u `testovi-studenta.pravila` (`gfs/granice-featurea` zabranjuje deljenje data-access-a).
 */

/** Konzola (tab Uživo) i projektor čitaju stanje na 3 s. */
export const KONZOLA_MS = 3_000;

/** Ukupno sekundi van testa od kojih je red studenta u konzoli narandžast (meki znak „izašao“). */
export const PRAG_IZLASKA_S = 10;

/** `31:12`, `1:05:09`; `0:00` na isteku. */
export function formatSata(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Student je SADA van testa (ne ukupno): server šalje `napoljuOdMs` samo dok primerak radi i nema „vratio“ posle poslednjeg izlaska. */
export function jeVanTestaSada(s: { napoljuOdMs?: number | null }): boolean {
  return s.napoljuOdMs != null;
}

/** „Van testa 0:42“ po satu servera; vreme se ne vraća ispod 0:00 (kašnjenje sata). */
export function vanTestaTekst(napoljuOdMs: number, serverSadaMs: number): string {
  return `Van testa ${formatSata(serverSadaMs - napoljuOdMs)}`;
}

/** Sat testa: U_TOKU preostalo do roka po satu servera; pre početka trajanje; posle kraja `0:00`. */
export function satTesta(stanje: StanjeOnline, rokMs: number | null, pomak: number, sada: number, trajanjeMin: number | null): string {
  if (stanje === 'U_TOKU' && rokMs !== null) return formatSata(rokMs - (sada + pomak));
  if (stanje === 'ZAVRSEN') return '0:00';
  return trajanjeMin !== null ? formatSata(trajanjeMin * 60_000) : '—';
}

export const NAZIV_STANJA: Record<StanjeOnline, string> = {
  PRIPREMA: 'Priprema',
  ULAZ: 'Ulaz otvoren',
  U_TOKU: 'U toku',
  ZAVRSEN: 'Završen',
};

export const NAZIV_STANJA_PRIMERKA: Record<StanjePrimerka, string> = {
  NIJE_USAO: 'Nije ušao',
  CEKA: 'Čeka',
  RADI: 'Radi',
  PREDAO: 'Predao',
  PONISTEN: 'Poništen',
};

/** Nije ušao, ali sedi za računarom i bira test: spreman je, a u test ulazi tek kad je pokrenut (ili kad ga izabere). */
export const BIRA_TEST = 'Na računaru, bira test';

/** Stanje studenta u konzoli i Učionici (tekst i ton oznake). */
export function stanjeUKonzoli(s: Pick<StudentKonzole, 'stanje' | 'biraTest'>): { tekst: string; ton: 'neutral' | 'info' | 'ok' | 'warn' | 'danger' | 'uToku' } {
  if (s.stanje === 'NIJE_USAO' && s.biraTest) return { tekst: BIRA_TEST, ton: 'info' };
  return { tekst: NAZIV_STANJA_PRIMERKA[s.stanje], ton: TON_STANJA_PRIMERKA[s.stanje] };
}

export const TON_STANJA_PRIMERKA: Record<StanjePrimerka, 'neutral' | 'info' | 'ok' | 'warn' | 'danger' | 'uToku'> = {
  NIJE_USAO: 'neutral',
  CEKA: 'info',
  RADI: 'uToku',
  PREDAO: 'ok',
  PONISTEN: 'danger',
};

export const NAZIV_REZIMA: Record<Rezim, string> = {
  GRUPE: 'Po grupama (A, B, …)',
  POJEDINACNO: 'Svako svoj primerak',
};

export const GRUPE_TESTA: readonly GrupaTesta[] = ['A', 'B', 'C', 'D'];

/** Poeni sa najviše dve decimale, zarez kao decimalni znak; `—` bez vrednosti. */
export function formatPoena(p: number | null | undefined): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return '—';
  return String(Math.round(p * 100) / 100).replace('.', ',');
}

/** Ručni poeni iz polja forme (`2,5` ili `2.5`): 0..max, najviše 2 decimale; `null` za prazno; `undefined` za neispravno. */
export function rucniPoeniIzTeksta(tekst: string, max: number): number | null | undefined {
  const t = tekst.trim().replace(',', '.');
  if (t === '') return null;
  if (!/^\d+(\.\d{1,2})?$/u.test(t)) return undefined;
  const v = Number(t);
  return v >= 0 && v <= max ? v : undefined;
}

/** Ukupno poena šablona: zbir poeni × broj. */
export function maxPoenaStavki(stavke: readonly { poeni: number; broj: number }[]): number {
  return stavke.reduce((z, s) => z + (s.poeni || 0) * (s.broj || 0), 0);
}

/** Greška stavke šablona pre slanja (ugovor 4.1), ili `null`. */
export function greskaStavke(s: { naziv: string; poeni: number; broj: number; izvori: readonly unknown[] }): string | null {
  if (!s.naziv.trim()) return 'Unesi naziv stavke.';
  if (!Number.isInteger(s.poeni) || s.poeni < 1 || s.poeni > 100) return 'Poeni su ceo broj od 1 do 100.';
  if (!Number.isInteger(s.broj) || s.broj < 1 || s.broj > 20) return 'Broj zadataka je od 1 do 20.';
  if (s.izvori.length < 1 || s.izvori.length > 10) return 'Izaberi od 1 do 10 izvora iz banke.';
  return null;
}

/** Vreme iz `LocalDateTime` (`2026-12-09T10:41:07`) kao `10:41`. */
export function vremeIzIso(iso: string | null | undefined): string {
  const m = /T(\d{2}):(\d{2})/u.exec(iso ?? '');
  return m ? `${m[1]}:${m[2]}` : '';
}

/** Tekst za `uneto` jednog polja (nastavnički pregled primerka). */
export function prikazUnetog(v: unknown, opcije: { id: number; tekst: string }[] | null): string {
  if (v === null || v === undefined || v === '') return '';
  if (Array.isArray(v) || typeof v === 'number') {
    const ids = Array.isArray(v) ? v : [v];
    return (opcije ?? []).filter(o => ids.includes(o.id)).map(o => o.tekst).join(', ') || ids.join(', ');
  }
  return String(v);
}

/** Slika zadatka ili rešenja (render banke, `RENDER_SVG`). */
export function svgUrl(id: string): string {
  return `api/public/mediji/${encodeURIComponent(id)}`;
}

export type TabOnline = 'priprema' | 'uzivo' | 'studenti' | 'zadaci' | 'pregled';

/** Tab koji se otvara kad nastavnik dođe na test: priprema pre ulaza, konzola dok traje, rezultati posle. */
export function podrazumevaniTab(stanje: StanjeOnline, saFajlom = false): TabOnline {
  return stanje === 'PRIPREMA' ? 'priprema' : stanje !== 'ZAVRSEN' ? 'uzivo' : saFajlom ? 'pregled' : 'studenti';
}

export function tabIzUpita(v: string | null | undefined): TabOnline | null {
  return v === 'priprema' || v === 'uzivo' || v === 'studenti' || v === 'zadaci' || v === 'pregled' ? v : null;
}

/** `★★☆` za nivo 1-3. */
export function zvezdice(nivo: number): string {
  const n = Math.max(0, Math.min(3, Math.round(nivo)));
  return '★'.repeat(n) + '☆'.repeat(3 - n);
}

/** Šta projektor online testa pokazuje levo: naslov, veliki „sat“, napomena ispod i najkasniji kraj (ili `null`). */
export interface VremeProjektora {
  naslov: string;
  sat: string;
  napomena: string | null;
  kraj: string | null;
}

/**
 * Projektor online testa (individualno vreme, odluka 8.12.2026): vreme za rad teče svakom studentu od njegovog ulaska (ko je ušao
 * pre „Pokreni“, od „Pokreni“), pa zajednički sat koji odbrojava ne postoji i ne crta se. Pre početka trajanje kao sat; u toku
 * trajanje („30 min“), napomena da je preostalo vreme na ekranu studenta i „Poslednji završava u 10:52“ (najkasniji rok među
 * onima koji rade, `KonzolaTesta.najkasnijiRokMs`, lokalno vreme); posle kraja `0:00`.
 */
export function vremeProjektora(stanje: StanjeOnline, trajanjeMin: number | null, najkasnijiRokMs: number | null): VremeProjektora {
  const trajanje = trajanjeMin ? formatSata(trajanjeMin * 60_000) : '—';
  switch (stanje) {
    case 'PRIPREMA':
      return { naslov: 'Test još nije otvoren', sat: trajanje, napomena: null, kraj: null };
    case 'ULAZ':
      return {
        naslov: 'Ulaz je otvoren · čeka se početak', sat: trajanje,
        napomena: 'Vreme teče od početka testa, a ko uđe kasnije, od svog ulaska.', kraj: null,
      };
    case 'U_TOKU':
      return {
        naslov: 'Vreme za rad', sat: trajanjeMin ? `${trajanjeMin} min` : '—',
        napomena: 'Teče svakom od ulaska · preostalo vreme je na tvom ekranu.',
        kraj: najkasnijiRokMs === null ? null : `Poslednji završava u ${satIMinut(najkasnijiRokMs)}`,
      };
    default:
      return { naslov: 'Test je završen', sat: '0:00', napomena: null, kraj: null };
  }
}

/** `10:52` (lokalno vreme pregledača) iz epoch ms. */
function satIMinut(ms: number): string {
  const d = new Date(ms);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}
