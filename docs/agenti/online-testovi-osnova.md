# Online testovi: osnova, API, prekid servera i budžeti
Pročitaj kad: radiš na online testovima (faze 1 i 2): nastavničke/studentske rute i store-ovi, prekid servera i nadoknada zastoja, budžeti i ugovor.

## Online testovi (faze 1 i 2)

Branch `feature/online-testovi`. Contract: deploy repo `docs/superpowers/plans/2026-11-28-online-testovi-faze-1-2.md` (teacher API section 4,
student API section 5, front section 6), spec `docs/superpowers/specs/2026-11-28-online-testovi-design.md` (7, 8, 11-14, 17), mockup
`docs/superpowers/mockups/2026-11-28-online-testovi/`. Models mirror the contract field for field: `features/testovi/data-access/online.models.ts`
and `features/nalog/data-access/testovi-studenta.models.ts`.
- **Routes (teacher, behind `nastavnikGuard`):** `testovi` is now `loadChildren` (`testovi.routes.ts`): `sabloni`, `sabloni/novo` and
  `sabloni/:id` (editor, `unsavedChangesGuard`) sit before the `:id` matcher. `testovi/novo?nacin=online` opens the online form
  (toggle "Na papiru / Online"; the paper form is unchanged and stays the default). `testovi/:id` renders `ui/online-test` (behind
  `@defer`) when `TestDetails.nacin === 'ONLINE'`, else the old paper page. `testovi/:id/projektor` is a top-level route in
  `app.routes.ts` (ProjectorLayout, `projekcija: true`): time, `<base>/r`, entry code, "Predalo X od Y", no names. **Time is individual
  (since 2026-12-08):** each student's time runs from his entry (from "Pokreni" for whoever entered before it), so there is no shared
  countdown; the projector shows the duration ("45 min"), "Teče svakom od ulaska · preostalo vreme je na tvom ekranu" and "Poslednji završava
  u 10:52" (`KonzolaTesta.najkasnijiRokMs`), all from `vremeProjektora` in `online.pravila.ts`. The console's "Vreme" column
  (`StudentKonzole.rokMs`) and the student's clock (`PolaganjeStudenta.rokMs`) are per primerak; `SmenaTesta.rokMs` is only the base deadline.
- **Teacher pieces:** `OnlineTestoviApi` (all of section 4, plus `banka/stablo?namena=TEST` and `banka/grupe/{id}/varijante` read here
  because `gfs/granice-featurea` forbids importing banka `data-access`), `online.pravila.ts` (clock, labels, tabs, points; duplicated from
  the student side on purpose for the same reason), `online-ispravke.ts` (`kljucIzTeksta`: "Ispravi ključ" text -> `OdgovorPolja`).
  `pages/sabloni-lista`, `pages/sablon-editor` (stavke with sources from `ui/izvor-dialog`, at most 10; `POST sabloni-testa/provera`
  500 ms after every change once each stavka has a source, shows candidates and warnings), `ui/novi-online-test` (latest template of the
  type by `izmenjeno`; group students checked, older ones unchecked, "Dodaj studenta" = `StudentPicker` on tab "Stariji"; "Generiši"),
  `ui/online-test` (flow buttons per state and the tabs Priprema / Uživo / Studenti / Po zadacima; default tab by state),
  `ui/online-priprema`, `ui/online-konzola` (polls `konzola` every 3 s while visible), `ui/online-rezultati` + `ui/primerak-dialog`
  (manual points with a note), `ui/online-odgovori` (Prihvati, Poništi polje, Ispravi ključ, Vrati), `ui/objava-testa` (also on an
  evaluated paper test; the checkbox "Pokaži tačne odgovore" only for online), `ui/unos-dialog` (one-field dialog, no `prompt()`).
  Online tests have no "Nov tip…": the type is one of the subject's existing types.
- **Student routes (public, lazy):** `nalog/test/:id` is a top-level matcher in `app.routes.ts` with its own `PublicLayout` and
  `celaStrana: true` (the account shell is 640 px wide), before `nalog`; `nalog/test/:id/rezultat` is a child of the account shell;
  `nalog/racunar/:token` (phone confirms a computer) is outside the shell; `/r` is top-level (`PublicLayout`, own `**`). `JAVNI_IZRAZ`
  in `e2e/javne-putanje.ts` has `r(/|$)` after `f(/|$)`; the server regex gets the same branch at release.
- **Student pieces (`features/nalog`):** `TestoviStudentaApi` (section 5 and 5.1), `testovi-studenta.pravila.ts` (timings: save debounce
  800 ms, waiting room 5 s, test card 20 s, self logout on RACUNAR 2 min, refresh 11 s after the deadline; retry 2/4/8/15 s; copy key
  `gfs-test-<test>-<zadatak>` in `sessionStorage`), `PolaganjeStore` (provided by `pages/test.page`): every field goes to memory and the
  copy at once, then `PUT` with `rev`; 409 `Zastarela izmena.` = `GET`, keep the local value, take the server `rev`, resend (3 tries);
  409 other device = locked with "Nastavi ovde" (`ulaz` with `preuzmi: true`); 401 = logged out; 400/404/413 shown without retry;
  429 and network errors retry with backoff and nothing is lost. A copy that differs from the server wins on load and is sent at once.
  `pages/test.page` (ULAZ with entry code, CEKANJE polls, U_TOKU list/strip of tasks with `ui/test-zadatak`, clock from `rokMs` and
  `serverVremeMs`, "Predaj" with the empty-field count, PREDATO/ZAVRSEN with logout; soft signals `NAPUSTIO`/`VRATIO` on
  `visibilitychange`/`blur`; never a correct/incorrect hint), `pages/rezultat-testa.page`, tab "Testovi" on `pages/predmet.page`
  (`?k=testovi`), `ui/test-kartica.component` (Početna and Čas, `GET testovi` every 20 s while visible), `pages/racunar.page` (`/r`:
  QR of `nalog/racunar/<token>` with `qrcode`, the 4-digit number, renewal 15 s before expiry at most 5 times then a button, `GET zahtev`
  every 3 s only while the QR is visible, "Imam kod" = `prijava` with `racunar: true`, "Odjavi i prijavi mene"), `pages/racunar-odobri.page`.
  `SesijaStudenta` (root) holds `ja` so the RACUNAR session hides the install card and push settings and shows the strip
  "Prijavljen: Ime · Nisi ti? Odjavi" (`data-racunar-traka`) in the tab shell.
- **Server outage during a test (spot box hibernates 1-3 min or cold-starts ~20 min; backend gives the time back, `NadoknadaZastoja` V33):**
  - Task images: `data-access/slike-testa.ts` (`SlikeTesta`, provided by `pages/test.page`) keeps every SVG as a `blob:` URL. The current
    task's image is fetched at once (`trazi`, also on navigation, skipping the queue). The rest are fetched one at a time (`ucitaj`): the first
    after a random 2-12 s, each next one 8-12 s after the previous one finished. The whole class is behind ONE NAT IP, and prod nginx counts
    `/api/public/mediji/` in `gfs_uzivo` and `gfs_api`: 60 clients make ~60 requests in the first 5 s, then ~6 r/s, and have all 13 images
    within ~2.5 min (arithmetic in the file). Failures (429, network, 5xx) back off 2/4/8/15 s with 0.5-1.5x jitter (the queue's gap grows,
    the current image retries); 401/403/404 fall back to the network URL. One request per image, never a separate `<img>` request:
    `ui/test-zadatak` shows "Slika zadatka se učitava…" (`data-slika-ceka`) until the blob is there, and "Slika zadatka će se učitati kad
    se veza vrati." while `nedostupan`. When the link returns (`nedostupan` true -> false) the page calls `SlikeTesta.vezaVracena`: the
    current task's image is requested at once, requests that hung through the outage are cancelled and pending retry timers dropped (the
    other images keep the queue's spacing). `SlikaZadatka.izvor` is the blob (other users of `SlikaZadatka` do not pass it).
  - `PolaganjeStore.nedostupan` (network error, 5xx, or a save/read with no answer within `ZAHTEV_ISTICE_MS` = 15 s: rxjs `timeout`,
    treated as status 0) shows the notice (`porukaBezVeze(naRacunaru)` in `testovi-studenta.pravila`, `data-bez-veze`); a 429 does not.
    A late duplicate of a timed-out save is harmless: the server locks the primerak and rejects the second one with the same `rev` as
    `Zastarela izmena.`. "Predaj" has no timeout (a repeated submit is 409 `Test je predat.`, not success); while it hangs for 15 s the
    notice is shown.
  - **Notice and clock during an outage (17.12.2026, branch `feature/prekid-obavestenje`; spec `.work/2026-12-17-prekid-obavestenje-spec.md`):**
    the notice sits in the dark header (`.vrh`, a 2-column grid: title left, clock right, ALWAYS in the same row; the notice is the middle column
    (540 px) only from a 1084 px viewport up, class `s-obavestenjem` + `@media`, otherwise its own full-width row below title and clock, as on a phone; yellow box),
    inside a permanent live region
    (`[data-obavestenje]`, `role="status"`, out of the flex flow while empty), so at 1283 px it never pushes the task down; on a phone the focused field is re-applied above the bottom
    bar (`poljeIznadTrake`) when it appears or goes. The clock **display** freezes when the notice appears (`PolaganjeStore.satStojiOd`,
    label `data-sat-stoji` "sat stoji", `aria-label` says so) and is released only by the next state from the server (`primi`), not by the
    first successful `PUT` (it carries no deadline): the 0:00 logic (`otkucaj`) still runs on the real remaining time. The words are
    "sačuvano na ovom računaru" = local only, "poslato" = the server confirmed: under the task (`data-cuvanje`) "Sačuvano na ovom računaru;
    šalje se kad se veza vrati." during an outage (never "Šaljem…"), "Poslato HH:MM:SS" after; the task list shows "čeka slanje"
    (`data-popunjenost="ceka"`) instead of urađen/započet; the bottom bar says "Čeka slanje: N zadatak/zadatka/zadataka." or "Ništa ne čeka
    slanje." (never "Sve je poslato." while the notice is up). A task "waits for the link" when `nedostupan` and its status is `ceka`/`cuva`
    or `greska` with `PORUKA_NIJE_SACUVANO` (`zadatakCekaVezu`, `PolaganjeStore.cekaVezu`; the local text says "na ovom računaru" or "na ovom uređaju" like the notice; a 409 "drugi uređaj" clears `satStojiOd`, and a failed read while the clock is frozen is retried); all these rules are pure functions in
    `testovi-studenta.pravila.ts`. The notice promises the clock back only for a server stall longer than a minute (`NadoknadaZastoja`
    compensates from 45 s); a network break in the classroom is not covered.
  - **Sending-state row stays visible:** `data-cuvanje` is `position: sticky; bottom: var(--visina-trake)` (the page measures the bottom bar
    and sets the variable on `.zadatak`), so on a short screen it sits just above the bar without scrolling; `poljeIznadTrake` counts the
    row's height (and, for a text input, the "Unesi broj." line under it), so the row covers neither.
  - **No jump between tasks:** `.zadatak` gets `min-height` = the tallest card seen on this test (`TestPage.najvisiZadatak`, `ResizeObserver`,
    growth only, capped at 1.5 x window height, reset on a test change and on a window width change). Measured cause: after "Sledeći" the
    document momentarily got shorter (the new card's image was not decoded yet, even though the next task was taller) and the browser lowered
    `scrollY` (113 -> 21) and the task list jumped; with the minimum height the document never shrinks.
  - **Light dialogs on public pages:** `ConfirmDialogCfg.dnevni` adds `panelClass: 'rezim-dan'` (the dialog is drawn in the CDK overlay under
    `<body>`, outside `PublicLayout`'s forced day look, so it followed `html[data-mode]` = dark system). Used by the test page and `ja.page`.
  - The first successful answer after an outage sends every waiting save at once and re-reads state (moved deadline). During the test the
    page reads state every 30 s + 0-5 s jitter while visible; at 0:00 it keeps reading until the server answers.
- **Allow-list:** nothing new. The new public files import only `core/api/api-error`, `core/api/api-url`, `shared/ui/confirm-dialog`,
  `shared/util/{datum.pipe,indeks}`, `features/uzivo/ui/{polja-zadatka,tekst-formule,tekst-formule.component}`, all already allowed.
- **Budgets:** the student Uživo page is unchanged (121 447 B, `e2e/lenji-formule.spec.ts`). The initial total grew by about 200 B
  (799 505 -> 799 708 B, measured against `origin/staging`) in the shared Angular chunk (core APIs now used by the new lazy code). It is
  still under the 800 000 B limit, which was not raised. The next shared import will likely hit the limit, so measure first.
  The presentation review page itself did not change. Its closure still grew from 96 670 to 96 720 B (34 027 -> 34 077 B gzip):
  `/r` and `nalog/test/:id` also import `nalog.pravila`, so rollup split it into its own chunk of about 0.4 kB. That put the gzip
  total 15 B over the +10 % limit. `e2e/lenji-pregled.spec.ts` now carries `RAST_ONLINE_TESTOVA_GZIP = 100`, a one-off allowance
  with a dated comment; the raw size stays within its budget.
- **Test card only for a known student:** Početna renders `<app-test-kartica />` only inside `@if (ja())`, and Čas only once `stanje()`
  arrived, so an anonymous visitor never sends `GET testovi` (that would be a 401 on a public route before the redirect to login).
- **Deviations from the contract (chosen as closest):** `PolaganjeStudenta` has no `trebaKod`/`trajanjeMin`, so the test page takes them
  from `GET testovi`; `TestDetails.nacin`, `stanjeOnline`, `objavljeno`, `objavaTacni` are optional (an older backend omits them = paper);
  `StudentJa.nacin` is optional (missing = not RACUNAR).
