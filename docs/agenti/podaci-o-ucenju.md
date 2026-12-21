# Podaci o učenju
Pročitaj kad: radiš na praćenju poseta i događaja učenja (features/nalog/data-access/ucenje/), kartici "Šta GFS beleži" ili budžetima studentskih chunkova.

## Podaci o učenju (learning data, student account)

Branch `feature/podaci-o-ucenju` in all three repos. Spec `docs/superpowers/specs/2026-12-04-podaci-o-ucenju-design.md` in `Novke/GFS-deploy`
(4.1 events, app and push included, 4.2 visit summary, 4.3 practice, 4.5 the notice, 4.6 retention, 4.7 what is never recorded); backend in
`GFSSystem/CLAUDE.md`. Only for a **signed-in
student in the account**: the server records most events itself on the existing paths (subjects, presentations, files, HTML, practice
checks...); the front sends only what the server cannot see. Everything lives in `features/nalog/data-access/ucenje/`; nothing of it is in the
initial bundle, nothing reaches `upis`, `uzivo` or a teacher page, and **measuring never changes or blocks a page**.
- **Transport (`ucenje.api.ts`, `UcenjeApi`):** only `POST api/public/nalog/poseta` (visit summary) and `POST api/public/nalog/dogadjaj`
  (`{vrsta, detalj?}`, the server accepts only `APLIKACIJA_INSTALIRANA`, `APLIKACIJA`, `OBAVESTENJE_DODIR`). `fetch` with `keepalive: true`
  and `credentials: 'same-origin'`, URL against `document.baseURI`, **never `HttpClient`** (its interceptor would show a snackbar; the request must
  survive `pagehide`). No method throws, rejects or logs. `posaljiPosetu` returns `false` (= the tracker stops until the page is left, no
  message) on 400, 401, 403 (teacher cookie, or a RACUNAR session in a classroom), 404 (backend without the path) or no `fetch`; 2xx, 5xx and a
  network error return `true` (the next summary is the retry, because every summary is cumulative). `javiDogadjaj` is `true` only on 2xx.
- **Visit tracker (`pracenje-posete.ts`, `PracenjePosete`; pure rules in `pracenje-posete.pravila.ts`):** a plain class without DI, created by
  the page **after** its data loaded (the server has then recorded the opening and accepts the visit); `DestroyRef` ends it. A tracker
  that stops earlier (`zavrsi()`, or the server said stop) unregisters its `onDestroy` callback, so a page that makes a new tracker per
  item (practice: one per task type) never piles up dead callbacks; inside the destroy callback it only drops the reference (Angular is
  iterating that list then).
  - It sends an **initial summary at once** (active 0, total 0), so the server knows the real opening time; opening counts as a sign of activity.
  - **Active second** = tab visible **and** a sign (`pointerdown`, `keydown`, `scroll`, `wheel`, `touchstart`, captured and passive on `document`)
    within the last **120 s** (`AKTIVNOST_MS`, boundary included); a tick every 1 s. Coming back to the tab is not a sign. `ukupno` = clock time
    from the start to the last moment the page was visible.
  - **Summaries are cumulative** (totals so far, never deltas; the server keeps `GREATEST` and the union of lists): every **60 s** only while
    the active time grows, and on `visibilitychange` -> hidden, `pagehide` and `zavrsi()` only when something changed since the last one.
  - **Hidden longer than 30 min** (`NOVA_POSETA_MS`, strictly) -> a **new visit** (new random id, `noviIdPosete`: 22 chars `[A-Za-z0-9_-]`
    from `crypto.getRandomValues`), everything from zero.
  - **Sleep gap:** a visible page without a tick for more than 30 s (`PREKID_TIKOVA_MS`; a closed laptop often sends no `visibilitychange`
    and timers stop) counts as hidden since the last tick, so a night does not enter `ukupno` and the morning starts a new visit. On the way
    out (`pagehide`, `zavrsi()`) the old visit is closed and no new one is opened (it would be an empty 0/0); a page kept alive by bfcache
    opens it on the next tick.
  - **Slides (only `PREZENTACIJA`):** `posmatrajSlajdove(koren)` watches every `[data-slajd]` under it (attribute = slide id) with an
    `IntersectionObserver` (thresholds every 1 %, `PRAGOVI_POSMATRACA`): a slide is seen after **2 s** (`SLAJD_VIDJEN_MS`) continuously
    on screen while the tab is visible, where "on screen" (`slajdNaEkranu`) is **at least 50 % of the slide or at least 50 % of the
    viewport covered by it** (a slide taller than twice the screen never shows half of itself; viewport height from `rootBounds`, else
    `window.innerHeight`). Lists (`vidjeniSlajdovi`, `otkriveniTacni`) hold at most 200 ids (server limit); `najdaljiSlajd` is the furthest
    position (from 1). Calling it again (list re-rendered) replaces the watched elements and keeps what the visit already saw.
  - **HTML material (`okvir`):** clicks and keys inside the sandboxed frame are invisible to the account, so the sign is the moment focus
    **enters** the frame (window `blur` while `document.activeElement` is that frame, re-checked once after the event), not how long it stays
    there. **Known undercount:** long work inside a material counts only 120 s after each entry of focus; `ukupno` still shows the time.
  - Outside a browser or with a destroyed `DestroyRef` it does nothing; listeners are plain DOM listeners (no change detection).
- **Pages that measure:** `pregled-prezentacije.page` (`PREZENTACIJA`, `objekatId` = presentation, `slajdovaUkupno`; `[data-slajd]` sits on
  the **slide card** (the renderer's wrapper, or the ZADATAK slide's `section`), never on the whole list row with "Tvoj odgovor" below it, and
  "Prikaži tačan odgovor" calls `otkrivenTacan(id)` only when revealing), `materijal.page` (`HTML`, `objekatId` = file, `okvir`),
  `vezbanje.page` (`VEZBANJE`, `objekatId` = task type; a new tracker per type) and `rezultat-testa.page` (`REZULTAT_TESTA`, `objekatId` = test).
- **Practice `razlog` (4.3):** `PortalApi.noviZadatak(tipId, nivo, novi, razlog)`, `razlog` **required** (`RazlogIzvlacenja`): `PRVI` = the
  page asks by itself on opening, `NIVO` = the student changed the level, `NOVI` = "Novi zadatak" / "Sledeći zadatak" (only then `novi: true`).
  The server writes it only with a new draw; an untouched attempt followed by `NOVI` is a skipped task.
- **Test result (4.1):** `TestoviStudentaApi.rezultat(testId, pregled)`: only the result page the student opened on purpose
  (`rezultat-testa.page`) passes `true` (`?pregled=1`, the server records `REZULTAT_TESTA`); the view after submitting in the classroom and its
  refresh never do.
- **App events (`dogadjaji-naloga.ts`), called from the account shell `NalogTabovi` only for a signed-in student:** the gate is the bell's
  output `prijavljen` (`ZvonoNaloga`, emitted once when `GET obavestenja` first succeeds, the same gate as the SW registration), so a 401 or a
  login page reports nothing; a RACUNAR session (`sesija.racunar()` or the browser marker `racunarUPregledacu()`) reports nothing either.
  `javiAplikaciju(api, sada, skladiste = localStorage)` sends `APLIKACIJA` only in standalone mode (`uInstaliranojAplikaciji()`, below),
  at most once per **local calendar day** per device (`localStorage` `gfs-aplikacija-dan` = `YYYY-MM-DD`, written only after a 2xx, so a failure retries); broken or missing storage is swallowed and then it sends at most once per
  page load; concurrent calls make one request. The shell checks again on `visibilitychange` -> visible (an app left open overnight).
  `slusajInstalaciju(api, destroyRef)` listens for `appinstalled` (Android and computer; iPhone never fires it, there `APLIKACIJA` is the
  only sign) and sends `APLIKACIJA_INSTALIRANA`; the listener goes away with the shell. The standalone check exists once:
  `core/pwa/instalirana-aplikacija.ts` `uInstaliranojAplikaciji()` (`matchMedia('(display-mode: standalone)')` or iPhone
  `navigator.standalone === true`, `false` outside a browser or on an exception; no imports and no parameters, on the `features/nalog`
  allow-list), used by `javiAplikaciju`, the tracker's `rezim` (`APLIKACIJA` | `PREGLEDAC`), `PonudaInstalacije` and `PushUredjaj`. Keep it
  that short: it is a chunk of its own (~160 B) in the closure of every page with the tracker (see "Budgets").
- **Push (`sw.js`, 4.1):** the payload's `vrsta` is kept in the notification data (`niska(p.vrsta, 40)`); on `notificationclick` whose
  `putanja` starts with `nalog` the SW posts `OBAVESTENJE_DODIR` to `new URL('api/public/nalog/dogadjaj', self.registration.scope)` (`POST`,
  `credentials: 'same-origin'`, JSON, **no `keepalive`**: `waitUntil` already keeps the worker alive until the request settles, and
  `keepalive` inside a worker is not supported the same way everywhere, so a refusal would silently lose the event), `detalj` = `vrsta` in lower case and **no `detalj`** without `vrsta`
  (the student's test push from the tab Ja carries `vrsta: "PROBA"`, so its tap is recorded as `proba`; teacher pushes carry no `vrsta`). The fetch runs in
  parallel with focusing/opening the window inside `event.waitUntil(Promise.all([...]))` and its failure is swallowed, so it never delays or
  breaks the click. Teacher notifications (other paths) send nothing. `PUSH_UKLJUCEN`/`PUSH_ISKLJUCEN` are recorded by the server on the
  existing `PUT`/`DELETE api/public/nalog/push`; the silent re-sync of `PushUredjaj` adds `?sinhronizacija=1` (`ObavestenjaApi.pretplati(cmd,
  sinhronizacija)` / `odjavi(sinhronizacija)`), so only the student's own switch counts. The teacher's `NastavnikPushApi` ignores the flag.
- **Notice on the tab Ja (4.5, `ui/sta-gfs-belezi.component`, `StaGfsBelezi`, `[data-belezenje]`):** a card "Šta GFS beleži" (`h3`,
  `aria-labelledby`) with exactly this sentence (`[data-belezenje-tekst]`, a unit test pins it): „GFS beleži dolaske, odgovore na času,
  vežbanje i korišćenje materijala. Nastavnik to koristi da popravi nastavu i za zbirne preglede bez imena.” Below it a closed `<details>`
  „Šta tačno?” with the plain-language list of what the account records, what is recorded outside the account (only arrival and answers
  from class, except a file downloaded from the board link while signed in, `FAJL_KOD`), what these data do not hold, pinned word for word
  („U ovim podacima GFS ne čuva tvoju IP adresu, pregledač ni tekst koji ukucaš van odgovora na zadatke; za uređaj samo da li je telefon ili
  računar.”; scoped to these data, never "nikad": GFS keeps the IP in attempt counters and the browser in the device list on the same tab) and how long data with the
  name is kept. Change the text only together with the spec's 4.5 and the server's behaviour.
- **Budgets:** the tracker is one shared lazy chunk (with its rules; `UcenjeApi` is its own ~0.8 kB chunk since the shell imports it
  statically). `e2e/lenji-pregled.spec.ts` gives exactly two growth constants, measured on 2026-12-10: `RAST_MERACA_PREGLEDA` (7 800 B,
  3 200 B gzip) for the presentation review and `RAST_MERACA_MATERIJALA` (7 500 B, 2 650 B gzip) for the HTML material; they are not a general
  reserve. The fix wave after the final review (tall slides with thresholds every 1 %, unregistering from `DestroyRef`) added
  `RAST_DORADE_MERACA_GZIP` = 150 B gzip to both (measured +135 / +133 B gzip, raw still inside): the review is now 106 426 B / 38 040 B gzip
  of 106 549 / 38 112 and the material 19 623 / 8 606 of 20 079 / 8 683, about 75 B gzip left, so the next growth of either page needs a new
  decision. The initial bundle and the Uživo phone pay nothing (`lenji-editor`, `lenji-formule`).
- **Tests:** unit specs next to each file (rules table, tracker with fake timers and a fake `IntersectionObserver`, `UcenjeApi` statuses,
  `dogadjaji-naloga` once per day/storage/concurrency/`appinstalled`, the shell gate in `tabovi.page.spec.ts`, the bell's `prijavljen`,
  `ObavestenjaApi` and `PushUredjaj` flags, the exact Ja sentence; the tracker also covers a slide taller than the screen, stopping on 400,
  401, 403 and 404 alike, and the `DestroyRef` unregister). e2e: `fajlovi-nalog.spec.ts` (the review sends the initial summary, then
  a cumulative one with `otkriveniTacni` when the student leaves to another tab or on `pagehide`; the HTML material sends its initial
  `HTML` summary and, after "← Nazad na predmet", one with `ukupnoSekundi >= 3`), `nalog-portal.spec.ts` (standalone
  `matchMedia` -> one `APLIKACIJA` and the storage key, then `appinstalled` after a reload), `service-worker.spec.ts` (browserless, the real
  `sw.js` in a `node:vm` context with a fake `self`: data with and without `vrsta`, exact fetch URL and options, scope under `/gfs/`, teacher
  paths silent, a hanging or failing fetch never delays or rejects the click). Mock: `MockApi.portal.posete` and `.dogadjaji` (both 204); a
  public-network spec that expects them allows `POST /api/public/nalog/poseta` or `/dogadjaj` in its own `dozvoljeniApi`, the guards stay as strict.
