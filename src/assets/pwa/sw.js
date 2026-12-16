/*
 * Service worker GFS aplikacije (spec „Aplikacija i obaveštenja“, odeljci 4.2 i 5; ugovor u planu, „Sadržaj push poruke“).
 *
 * Namerno bez keša i bez `fetch` handler-a: ništa ne presreće (ni `/api/`), pa nema mešanja verzija. Samo prikazuje push
 * poruke i na klik otvara putanju iz poruke, i to samo unutar svog opsega (isti origin). Registruje ga `core/pwa/service-worker.ts`
 * sa opsegom korena aplikacije; nginx fronta za ovaj fajl šalje `Service-Worker-Allowed: /` i `no-store`.
 *
 * Poruka: JSON `{naslov, tekst, putanja, oznaka, vrsta?}`; `putanja` je relativna prema korenu aplikacije (`student`, `student/cas`,
 * `student/predmet/7`, stari server `nalog/...` (aplikacija ga preusmerava na `student/...`), `raspored/termini?od=2026-11-03`,
 * `?obavestenja=otvori`, `` za nastavničku početnu); `vrsta` je vrsta
 * obaveštenja (`OTKAZAN_CAS`, `PODSETNIK`, ...).
 *
 * Podaci o učenju (spec 4.1, `OBAVESTENJE_DODIR`): dodir na studentsko obaveštenje (putanja u nalogu) javlja se na
 * `POST api/public/nalog/dogadjaj` sa kolačićem studenta, uporedo sa otvaranjem prozora (nikad ga ne usporava ni ne obara).
 * Nastavnička obaveštenja ne javljaju ništa.
 */
'use strict';

const OSNOVNO = { naslov: 'GFS', tekst: 'Imaš novo obaveštenje.', putanja: 'student', oznaka: 'gfs' };
/** Ikonice su pored ovog fajla (`assets/pwa/`), a ne relativno prema korenu. */
const IKONA = new URL('ikona-192.png', self.location.href).href;
const ZNACKA = new URL('znacka-96.png', self.location.href).href;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

function niska(v, max) {
  return typeof v === 'string' && v.trim() !== '' && v.length <= max ? v : null;
}

/** Adresa za putanju iz poruke: samo unutar opsega service worker-a; sve ostalo (drugi origin, smeće) vodi na nalog. */
function adresa(putanja) {
  const opseg = self.registration.scope;
  if (typeof putanja === 'string' && putanja.length <= 500) {
    try {
      const url = new URL(putanja, opseg);
      if (url.origin === self.location.origin && url.href.startsWith(opseg)) {
        return url.href;
      }
    } catch (e) {
      // neispravna putanja: osnovna
    }
  }
  return new URL(OSNOVNO.putanja, opseg).href;
}

function procitaj(data) {
  let p = null;
  try {
    p = data ? data.json() : null;
  } catch (e) {
    p = null;
  }
  if (!p || typeof p !== 'object') {
    return OSNOVNO;
  }
  return {
    naslov: niska(p.naslov, 120) || OSNOVNO.naslov,
    tekst: niska(p.tekst, 500) || '',
    putanja: typeof p.putanja === 'string' ? p.putanja : OSNOVNO.putanja,
    oznaka: niska(p.oznaka, 120) || OSNOVNO.oznaka,
    vrsta: niska(p.vrsta, 40),
  };
}

/**
 * Dodir na obaveštenje iz naloga studenta (`student`, `student/...`, `student?...`, i stari prefiks `nalog`): `OBAVESTENJE_DODIR`, detalj = vrsta malim slovima.
 * Bez `keepalive`: `event.waitUntil` već drži worker živim dok se zahtev ne završi, a podrška za `keepalive` u workeru se razlikuje
 * po pregledačima (odbijen zahtev bi tiho izgubio događaj).
 */
function javiDodir(podaci) {
  const putanja = podaci && podaci.putanja;
  if (typeof putanja !== 'string' || !/^(?:student|nalog)(?:[/?#]|$)/.test(putanja)) {
    return Promise.resolve();
  }
  const vrsta = podaci.vrsta;
  const telo = typeof vrsta === 'string' && vrsta.trim() !== ''
    ? { vrsta: 'OBAVESTENJE_DODIR', detalj: String(vrsta).toLowerCase() }
    : { vrsta: 'OBAVESTENJE_DODIR' };
  try {
    return fetch(new URL('api/public/nalog/dogadjaj', self.registration.scope), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(telo),
    }).catch(() => undefined);
  } catch (e) {
    return Promise.resolve();
  }
}

/** Otvoreni prozori aplikacije osvežavaju zvono odmah (`core/pwa/service-worker.ts`, `porukeServiceWorkera`). */
async function javiProzorima() {
  const prozori = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const prozor of prozori) {
    prozor.postMessage({ tip: 'gfs-obavestenje' });
  }
}

self.addEventListener('push', event => {
  // Chrome traži vidljivo obaveštenje za svaku push poruku, pa se prikazuje i kad je sadržaj neispravan (osnovni tekst).
  const p = procitaj(event.data);
  event.waitUntil(Promise.all([
    self.registration.showNotification(p.naslov, {
      body: p.tekst,
      tag: p.oznaka,
      icon: IKONA,
      badge: ZNACKA,
      lang: 'sr-Latn',
      data: p.vrsta ? { putanja: p.putanja, vrsta: p.vrsta } : { putanja: p.putanja },
    }),
    javiProzorima().catch(() => undefined),
  ]));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const podaci = event.notification.data;
  const cilj = adresa(podaci && podaci.putanja);
  event.waitUntil(Promise.all([(async () => {
    const prozori = await self.clients.matchAll({ type: 'window' });
    const prozor = prozori.find(p => p.url.startsWith(self.registration.scope));
    if (prozor) {
      try {
        const fokusiran = (await prozor.focus()) || prozor;
        if (await fokusiran.navigate(cilj)) {
          return;
        }
      } catch (e) {
        // prozor ne može da se preusmeri: novi prozor ispod
      }
    }
    await self.clients.openWindow(cilj);
  })(), javiDodir(podaci)]));
});
