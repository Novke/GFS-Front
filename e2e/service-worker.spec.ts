import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createContext, runInContext } from 'node:vm';

// bez pregledača: `sw.js` je običan JS, pa se izvršava u lažnom globalnom objektu service worker-a (`node:vm`)
import { expect, test } from '@playwright/test';

const KOD = readFileSync(join(__dirname, '..', 'src', 'assets', 'pwa', 'sw.js'), 'utf8');

type Slusalac = (e: unknown) => void;
interface Prozor {
  url: string;
  focus: () => Promise<Prozor | null>;
  navigate: (url: string) => Promise<Prozor | null>;
}
interface PozivFetch {
  url: string;
  opcije: RequestInit;
}

/**
 * Service worker sa opsegom `opseg`: lažni `self` (registracija, klijenti, slušaoci) i `fetch`. Vraća slušaoce i šta je
 * service worker uradio (prikazana obaveštenja, pozivi `fetch`-a, otvoreni i fokusirani prozori, obećanja iz `waitUntil`).
 */
function pokreni(o: { opseg?: string; fetch?: (url: string, opcije: RequestInit) => unknown; prozori?: Prozor[] } = {}) {
  const opseg = o.opseg ?? 'https://gfs.example.test/';
  const origin = new URL(opseg).origin;
  const slusaoci = new Map<string, Slusalac>();
  const prikazana: { naslov: string; opcije: Record<string, unknown> }[] = [];
  const pozivi: PozivFetch[] = [];
  const otvoreni: string[] = [];
  const cekanja: Promise<unknown>[] = [];
  const self = {
    location: { href: new URL('assets/pwa/sw.js', opseg).href, origin },
    registration: {
      scope: opseg,
      showNotification: async (naslov: string, opcije: Record<string, unknown>) => {
        prikazana.push({ naslov, opcije: JSON.parse(JSON.stringify(opcije)) as Record<string, unknown> });
      },
    },
    clients: {
      claim: async () => undefined,
      matchAll: async () => o.prozori ?? [],
      openWindow: async (url: string) => {
        otvoreni.push(url);
        return null;
      },
    },
    skipWaiting: () => undefined,
    addEventListener: (tip: string, fn: Slusalac) => slusaoci.set(tip, fn),
  };
  const fetch = (url: unknown, opcije: RequestInit) => {
    pozivi.push({ url: String(url), opcije: JSON.parse(JSON.stringify(opcije)) as RequestInit });
    return o.fetch ? o.fetch(String(url), opcije) : Promise.resolve({ status: 204, ok: true });
  };
  runInContext(KOD, createContext({ self, URL, fetch }));

  const waitUntil = (p: Promise<unknown>) => {
    cekanja.push(Promise.resolve(p));
  };
  return {
    prikazana,
    pozivi,
    otvoreni,
    /** Sva obećanja iz `waitUntil` (odbijanje bi ovde bacilo). */
    zavrseno: () => Promise.all(cekanja),
    push(podaci: unknown) {
      slusaoci.get('push')!({ data: { json: () => podaci }, waitUntil });
    },
    klik(podaci: unknown) {
      slusaoci.get('notificationclick')!({ notification: { data: podaci, close: () => undefined }, waitUntil });
    },
  };
}

/** Jedan krug event loop-a: sve što service worker radi bez čekanja na mrežu je dotle gotovo. */
const krug = () => new Promise(r => setImmediate(r));

const DOGADJAJ = 'https://gfs.example.test/api/public/nalog/dogadjaj';
/** Bez `keepalive`: `event.waitUntil` drži worker živim do kraja zahteva, a `keepalive` u workeru pregledači ne podržavaju isto. */
const opcijeDogadjaja = (telo: unknown) => ({
  method: 'POST',
  credentials: 'same-origin',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(telo),
});

/**
 * Podaci o učenju (spec 4.1, `OBAVESTENJE_DODIR`): dodir na studentsko obaveštenje service worker javlja na
 * `POST api/public/nalog/dogadjaj`, uporedo sa otvaranjem prozora (nikad ga ne usporava ni ne obara); nastavnička ne.
 */
test.describe('service worker: obaveštenja i dodir (sw.js)', () => {
  test('push: data nosi putanju i vrstu iz poruke (vrsta samo kad je ima)', async () => {
    const sw = pokreni();
    sw.push({ naslov: 'Sutra nema časa', tekst: 'Uvod', putanja: 'student/cas', oznaka: 'otkazan-17', vrsta: 'OTKAZAN_CAS' });
    sw.push({ naslov: 'Nastavnik', putanja: 'raspored/termini?od=2026-12-10', oznaka: 'mnogo' });
    sw.push({ naslov: 'Predug', putanja: 'student', vrsta: 'X'.repeat(41) });
    await sw.zavrseno();
    expect(sw.prikazana.map(p => p.opcije['data'])).toEqual([
      { putanja: 'student/cas', vrsta: 'OTKAZAN_CAS' },
      { putanja: 'raspored/termini?od=2026-12-10' },
      { putanja: 'student' },
    ]);
    expect(Object.keys(sw.prikazana[1].opcije['data'] as object)).toEqual(['putanja']);
    expect(sw.pozivi).toEqual([]);
  });

  test('dodir na studentsko obaveštenje sa vrstom: OBAVESTENJE_DODIR sa detaljem (mala slova), pa prozor', async () => {
    const sw = pokreni();
    sw.klik({ putanja: 'student/cas', vrsta: 'OTKAZAN_CAS' });
    await sw.zavrseno();
    expect(sw.pozivi).toEqual([{ url: DOGADJAJ, opcije: opcijeDogadjaja({ vrsta: 'OBAVESTENJE_DODIR', detalj: 'otkazan_cas' }) }]);
    expect(sw.pozivi[0].opcije).not.toHaveProperty('keepalive');
    expect(sw.otvoreni).toEqual(['https://gfs.example.test/student/cas']);
  });

  test('bez vrste (obaveštenje od pre izdanja): događaj se šalje bez detalja', async () => {
    const sw = pokreni();
    sw.klik({ putanja: 'student' });
    sw.klik({ putanja: 'student/predmet/3', vrsta: '  ' });
    sw.klik({ putanja: 'student?k=1', vrsta: 7 });
    await sw.zavrseno();
    expect(sw.pozivi.map(p => p.opcije.body)).toEqual([
      JSON.stringify({ vrsta: 'OBAVESTENJE_DODIR' }),
      JSON.stringify({ vrsta: 'OBAVESTENJE_DODIR' }),
      JSON.stringify({ vrsta: 'OBAVESTENJE_DODIR' }),
    ]);
  });

  test('stari prefiks naloga (server pre šifre predmeta): nalog/... je i dalje studentsko obaveštenje; prozor ga otvara, aplikacija preusmerava', async () => {
    const sw = pokreni();
    sw.klik({ putanja: 'nalog/cas', vrsta: 'OTKAZAN_CAS' });
    sw.klik({ putanja: 'nalog' });
    sw.klik({ putanja: 'nalozi', vrsta: 'X' });
    await sw.zavrseno();
    expect(sw.pozivi.map(p => p.opcije.body)).toEqual([
      JSON.stringify({ vrsta: 'OBAVESTENJE_DODIR', detalj: 'otkazan_cas' }),
      JSON.stringify({ vrsta: 'OBAVESTENJE_DODIR' }),
    ]);
    expect(sw.otvoreni).toEqual(['https://gfs.example.test/nalog/cas', 'https://gfs.example.test/nalog', 'https://gfs.example.test/nalozi']);
  });

  test('putanja se računa prema opsegu (aplikacija ispod /gfs/)', async () => {
    const sw = pokreni({ opseg: 'https://primer.test/gfs/' });
    sw.klik({ putanja: 'student/cas', vrsta: 'PODSETNIK' });
    await sw.zavrseno();
    expect(sw.pozivi.map(p => p.url)).toEqual(['https://primer.test/gfs/api/public/nalog/dogadjaj']);
    expect(sw.otvoreni).toEqual(['https://primer.test/gfs/student/cas']);
  });

  test('nastavnička obaveštenja i sve van naloga: ništa se ne šalje, prozor se otvara kao pre', async () => {
    const sw = pokreni();
    for (const podaci of [
      { putanja: '', vrsta: 'MNOGO_NAJAVA' },
      { putanja: 'raspored/termini?od=2026-12-10', vrsta: 'MNOGO_NAJAVA' },
      { putanja: '?obavestenja=otvori' },
      { putanja: 'nalozi', vrsta: 'X' },
      { putanja: 'https://drugi.test/nalog', vrsta: 'X' },
      {},
      null,
    ]) {
      sw.klik(podaci);
    }
    await sw.zavrseno();
    expect(sw.pozivi).toEqual([]);
    expect(sw.otvoreni).toHaveLength(7);
  });

  test('mreža koja visi ne usporava otvaranje ni fokus prozora', async () => {
    const sw = pokreni({ fetch: () => new Promise(() => undefined) });
    sw.klik({ putanja: 'student/cas', vrsta: 'OTKAZAN_CAS' });
    await krug();
    expect(sw.pozivi).toHaveLength(1);
    expect(sw.otvoreni).toEqual(['https://gfs.example.test/student/cas']);

    const fokusirani: string[] = [];
    const prozor: Prozor = {
      url: 'https://gfs.example.test/student/pocetna',
      focus: async () => {
        fokusirani.push('focus');
        return prozor;
      },
      navigate: async url => {
        fokusirani.push(url);
        return prozor;
      },
    };
    const sw2 = pokreni({ fetch: () => new Promise(() => undefined), prozori: [prozor] });
    sw2.klik({ putanja: 'student/cas', vrsta: 'OTKAZAN_CAS' });
    await krug();
    expect(fokusirani).toEqual(['focus', 'https://gfs.example.test/student/cas']);
    expect(sw2.otvoreni).toEqual([]);
  });

  test('odbijen ili pukao fetch ne obara waitUntil i prozor se otvara', async () => {
    const odbija = pokreni({ fetch: () => Promise.reject(new TypeError('mreža')) });
    odbija.klik({ putanja: 'student/cas', vrsta: 'OTKAZAN_CAS' });
    await expect(odbija.zavrseno()).resolves.toBeDefined();
    expect(odbija.otvoreni).toEqual(['https://gfs.example.test/student/cas']);

    const baca = pokreni({
      fetch: () => {
        throw new TypeError('nema fetch-a');
      },
    });
    baca.klik({ putanja: 'student/cas', vrsta: 'OTKAZAN_CAS' });
    await expect(baca.zavrseno()).resolves.toBeDefined();
    expect(baca.otvoreni).toEqual(['https://gfs.example.test/student/cas']);
  });
});
