# Prijava nastavnika, diktirani kod i Moodle LTI
Pročitaj kad: radiš na nastavničkoj sesiji (SesijaStore, nastavnikGuard, /prijava, 401 istek, top bar), kodu za diktiranje ili Moodle LTI integraciji (studentskoj i nastavničkoj).

## Prijava (teacher session and student account)

Spec `docs/superpowers/specs/2026-10-19-prijava-design.md` in `Novke/GFS-deploy` (sections 4, 5, 10). The backend decides;
the front only routes and shows.

- **Teacher session** (`core/auth/`): `SesijaStore` (root; `proveri()` = one shared `GET api/auth/ja`, success cached; 401
  `odjavljen`, network/5xx `nepoznato` and the route loads anyway, so a deploy does not log anybody out; `ponisti()`),
  `AuthApi` (`api/auth/*`), `nastavnikGuard` (`canMatch`) **per route**: on the shell route and on every teacher route
  outside it (the `ProjectorLayout` routes: lecture Ekran (the old `predavanja/:id/projektor` only redirects to it), onboarding QR,
  publika, konzola, daljinski, test projector, lecture board; the two
  legacy `onboarding/:id[/qr]` redirects in `legacy-redirects.ts`). Without a session it returns a `UrlTree` to
  `/prijava?nazad=<nazadIzUrla(url)>`. **No guard** on `upis`, `uzivo`, `nalog`, `prijava` (and later `render/slajd`); a new
  teacher route outside the shell must get `canMatch: [nastavnikGuard]` (`app.routes.spec.ts` lists the guarded URLs).
- **`/prijava`** (`features/prijava/pages/prijava.page`, in `PublicLayout`, day look): injects only `SesijaStore` and
  `Router`, so its only requests are `GET api/auth/ja` (guard of the target) and `POST api/auth/prijava` (`API_BEZ_SESIJE`
  in `e2e/javne-putanje.ts`). It is **not** in `JAVNI_IZRAZ` (a teacher page; on staging behind basic-auth) and not a
  `JAVNI_FEATURE` (it must call `api/auth/*`); `e2e/prijava.spec.ts` checks its network instead. Errors: 401/429/503 show the
  server's `reason` in the form banner (503 read from the body, `toApiError` hides 5xx), network/other 5xx generic.
- **`nazad`** (`shared/util/nazad.ts`, no imports, also on the public allow-list): `bezbednoNazad(v)` passes only a relative
  app path (`^[A-Za-z0-9][A-Za-z0-9/_.?=&%-]*$`, no `//`, `..`, `:`, `\`), anything else is `null` and ignored
  (`//evil.com`, `https://x`, `/\evil`, `javascript:`); `nazadIzUrla(routerUrl)` builds it (drops the leading `/` and the
  fragment, percent-encodes the rest, e.g. the comma of `sort=datum,desc`). Use is always `navigateByUrl(bezbednoNazad(x) ?? ...)`.
- **401 = expiry** (`sesija.interceptor.ts`, before `errorInterceptor`): a 401 on a teacher API (`jeIstekSesije`: `api/*`
  except `api/public/*`, `auth/prijava`, `auth/ja`, `auth/odjava`) dynamically imports `istek-sesije` (lazy chunk, budget) and
  calls `IstekSesije.obradi()` once for all parallel 401s: `ponisti()`, then `/prijava?nazad=<current URL>` through the router.
  With unsaved work in `RegistarCuvanja` (`NesacuvaneIzmene.broj() > 0`) a `ConfirmDialog` ("Prijava je istekla") asks first,
  also on routes with `canDeactivate`; "Odustani" keeps the page, shows `PORUKA_OSTAO` once per URL, and rows keep
  "Pokušaj ponovo" for after a login in another tab. The error interceptor shows no snackbar for that 401. **Never from a
  public route:** when the current URL or the navigation in progress targets `/upis`, `/uzivo` or `/nalog`, `obradi` only
  calls `ponisti()` (a late teacher response must not take a student to `/prijava`).
- **Shell-lifetime refresh:** the root stores that poll a teacher API run only while the shell lives:
  `DashboardCountsStore.pokreni(DestroyRef)` (called by `Shell`) and `ObavestenjaStore.pokreni(DestroyRef)` (called by the bell
  in the top bar) load at once, then follow `core/state/periodicno-osvezavanje.ts` (after navigation at most once per 15 s,
  every 60 s while the tab is visible) and stop (and cancel the request in flight) when that `DestroyRef` ends. Creating the
  store alone requests nothing. A new teacher-side polling store must follow the same pattern; `e2e/nalog.spec.ts` ("posle
  ljuske u istoj kartici") checks that no teacher request fires on `/nalog` after leaving the shell in the same tab.
- **Top bar and nav** (F2): `@defer (on immediate)` holds the bell (`obavestenja-meni`, badge = unread) and the user menu
  (`korisnik-meni`: "Prijavljeni uređaji" (lazy `sesije.dialog`), "Odjava" (`ConfirmDialog` only with unsaved work; 401 counts
  as success; other errors keep the teacher on the page)); the notifications list is a lazy dialog anchored under the bell
  (`obavestenja-panel`, several actions per item, so not a menu). All of it is outside the initial bundle. The side nav shows
  the username (`SideNav.korisnik` from `SesijaStore.korisnik`). Home shows the "Obaveštenja" card next to "Čeka na tebe"
  (renamed from "Nalozi" when `MNOGO_NAJAVA` arrived: not every notification is about a student account; its link comes from
  `vezaObavestenja`, as in the bell list).
- **Moodle, student side** (`features/nalog/pages/moodle.page.ts`, public child `nalog/moodle`, spec prijave 8.3): the backend
  redirects here after a Moodle launch. `?greska=<kod>` shows a fixed text per code (`nepoznata-registracija`,
  `istekla-sesija`, `bez-kolacica`, `neispravan-token`, `nepodrzana-poruka`; unknown code = generic text, the code itself is
  never shown) and a link "Otvori GFS" (`/nalog`); `?uloga=nastavnik` shows "Alat je ispravno registrovan."; both make no
  request. Without them it is the pairing flow: first `GET api/public/lti/povezivanje` (the Moodle account name from the launch, kept
  for the confirmation step; 410 = "Povezivanje nije uspelo" with the server text and no pairing; any other error, e.g. 404, network
  or 5xx, continues without a name), then `GET stanje` (+ `ja`), the same `IndeksKorak`/`KodKorak`, then the confirmation step.
  **Linking is never automatic (R18/R19):** a code proves only the GFS identity, while the Moodle account in the browser may belong
  to someone else (shared lab PC). So after a fresh code login the page always goes to the confirmation step ("GFS nalog: <ime>
  (<indeks>)" and, when Moodle sent a name, "Moodle nalog: <ime>"; without a name the text "Moodle nije poslao ime naloga. Poveži
  samo ako je Moodle na ovom računaru otvoren pod tvojim nalogom." instead) and only the button "Poveži" sends
  `POST api/public/lti/povezi` (`NalogApi.poveziMoodle`, cookie `__Host-gfs_lti_par`) -> "Moodle nalog je povezan". An already signed-in
  student lands on the same step. "Poveži" has `aria-describedby` on the warning and on the `role="group"` accounts block. "Drugi
  indeks" logs the device out (error ignored) and clears the index field. 409/410 are the server text verbatim (fallbacks
  `PORUKA_VEC_POVEZAN`, `PORUKA_POVEZIVANJE_ISTEKLO`) with "Otvori GFS"; 401 goes back to the index step; network/5xx keep the
  signed-in student on "Poveži" with the error. `nazad` (public only) gives "Nastavi" after pairing. Both pages share the card
  frame `ui/nalog-okvir.component.ts`. The page requests only `api/public/nalog/*`, `api/public/lti/povezi` and
  `api/public/lti/povezivanje` (`e2e/nalog.spec.ts`, "nalog/moodle").
- **`/prijava` is for teachers only** (h1 "Prijava za nastavnike", "korisničko ime i lozinka"); a large link "Student si? Prijavi se brojem
  indeksa" goes to `/nalog` (`routerLink`, no import from `features/nalog`) and passes `nazad` only when `javnoNazad` accepts it.
- **Dictated code, teacher side (plan C):** "Kod za diktiranje" on the student card (`app-student-nalog`, also for a student without mail)
  and on notification items with a student (`obavestenja-panel`) calls `core/api/kod-za-diktiranje.api` (`POST
  api/studenti/{id}/nalog/kod-za-diktiranje`, shared by a feature and `core`, hence in `core`) and shows the result once in
  `core/layout/kod-za-diktiranje-dialog` (large code "123 456", valid until HH:mm, the index and year the student types, the server's
  warning if the index is not `GD` + number); the server resolves the student's open notifications, so the badge and list refresh.
- **Moodle, teacher side** (`features/podesavanja/`, route `podesavanja` in the shell via `loadChildren`, `podesavanja` ->
  `podesavanja/moodle`; side nav section "Podešavanja" -> "Moodle"): `MoodleRegistracijePage` lists registrations
  (`LtiApi`, `api/lti/registracije`), "Nova registracija"/"Izmeni" open `RegistracijaDialog` (typed form; empty auth/JWKS
  URL = derived from the issuer, the hint shows the derived address, `lti.pravila.uFormu` blanks a stored URL equal to the
  derived one so it follows issuer edits; 400/409 server text in the form banner), "Obriši" with `ConfirmDialog`. "Vrednosti
  za Moodle" (`GET api/lti/registracije/vrednosti`) has a "Kopiraj" button per address (`shared/util/kopiraj`, snackbar
  confirmation) and the short Moodle guide (More -> LTI External tools -> Add tool; LTI 1.3, Keyset URL, New window,
  services off, name Always, e-mail Never). e2e: `podesavanja-moodle.spec.ts`; mock routes `lti/registracije*` and
  `public/lti/povezi` (`MockApi.moodlePar` = cookie `__Host-gfs_lti_par`), fixture `e2e/fixtures/lti.json`.
- **Tests:** `core/auth/sesija.testing.ts` `prijaviNastavnika()` signs the real `SesijaStore` in for specs that go through the
  real routes. e2e: `MockApi.prijavljen` (teacher cookie; `false` = every teacher API answers 401 before overrides, as the
  server), `MockApi.LOZINKA`, `MockApi.studentPrijavljen` and `MockApi.KOD_NALOGA` (student cookie and the only accepted code
  for `podaci.nalogStudenta`, fixture `e2e/fixtures/nalozi.json`, which also holds notifications and teacher sessions). Before
  revoking the teacher session in a test wait for the top bar (`trakaSpremna` in `prijava.spec.ts`): the deferred bell's first
  `GET obavestenja/broj` would otherwise get the 401. Specs: `prijava.spec.ts`, `nalog-nastavnika.spec.ts`, `nalog.spec.ts`, `podesavanja-moodle.spec.ts`.
