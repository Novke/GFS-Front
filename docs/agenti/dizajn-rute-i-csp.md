# Izdanja (stale tabs), rute, Markdown slike, CSP i dizajn
Pročitaj kad: menjaš core/izdanje (detekcija nove verzije), legacy/relativne rute (BASE_HREF), Markdown slike/CSP (nginx.conf, e2e/csp.ts), Nacrt tokene ili datum/vreme pickere.

## Releases and stale tabs (`core/izdanje`)

A tab opened before a deploy keeps running the old build. It breaks the moment it asks for a lazy chunk the new build no longer
has (hashed names, 404: routes, `@defer`, every dialog and import opened with `import()`) or sends a request the new backend
changed. Real case (2026-10-28): a tab from 21.10 created a presentation "Iz PowerPointa", then the import chunk was a 404, so an
empty presentation stayed behind. The fix is one mechanism, not a guard per call site:

- **Release id.** `scripts/oznaci-izdanje.mjs` (Dockerfile, right after `ng build`) hashes `index.html` (it lists the hashed initial
  files, so the id changes exactly when the front changes; the same source built twice gives the same id) and writes it to
  `<meta name="gfs-izdanje">` in `index.html` (what this tab loaded) and `assets/izdanje.json` (what the server serves now;
  `assets/` is `no-store` in `docker/nginx.conf` and public in the staging regex, so phones read it too). `ng serve`, unit tests and
  the e2e build have no meta, and then `Izdanje` does nothing at all (no request, no listener).
- **`Izdanje`** (root, created by `provideAppInitializer`) reads `assets/izdanje.json` with `fetch` (`cache: 'no-store'`, outside the
  HTTP interceptors). It asks every 10 min while the tab is visible, on `visibilitychange` back to visible and on `online` (at most
  once a minute), and "hitno" (at most every 5 s) after a failed chunk: `NavigationError`, `GfsErrorHandler` (the app's `ErrorHandler`),
  an unhandled rejection and a 404 of a hashed file in Resource Timing (`responseStatus`; not in Safari). `izdanjeInterceptor` asks
  (normal rate) after a 4xx other than 401/403/409/429. A failed chunk is recognised by `jeGreskaUcitavanja` (Chromium, Firefox and
  Safari messages, also wrapped in `cause`/`error`/`reason`).
- **When a newer release is known:** the next navigation to **another path** (after the deactivate guards, `GuardsCheckEnd`)
  loads that URL fully from the server, so the teacher gets the new version without doing anything; a query-only change (list
  filters) never does. A route whose chunk fails loads its target URL fully, but only when the server really has a newer release (a
  missing chunk of the same release is a real fault: no reload, no loop). Never automatically while `NesacuvaneIzmene` has unsaved
  work, and at most once towards the same release within 5 min (`sessionStorage` `gfs.izdanje.osvezavanje`), so a cache or proxy
  that keeps serving the old page cannot loop. `IzdanjeTraka` (in `AppComponent`) shows "Dostupna je nova verzija GFS-a."
  with "Osveži" (plain reload; the browser asks when there is unsaved work) and "Kasnije" (hidden until an even newer release); not
  on routes with `data: { projekcija: true }` (lecture Ekran, onboarding QR, uživo audience), which are seen on the wall.
- **Everything of it lives in the initial bundle** (+6 974 B; the budget became 800 000 B): a stale tab cannot load any lazy chunk,
  so nothing here may be lazy, and nothing here may import a feature. Do not "optimise" it into a `@defer` or a dynamic import.
- **A flow that creates something before it needs a lazy chunk** must load the chunk first: "Nova prezentacija" -> "Iz PowerPointa"
  awaits `UvozPptxOtvarac.pripremi()` before `POST /prezentacije` (a failed load shows `PORUKA_UVOZ_NIJE_UCITAN` in the dialog and
  creates nothing; a dialog closed while it loads creates nothing either). Follow the same order in any new flow of that kind.
- **Tests:** `core/izdanje/*.spec.ts` (fake fetch through `DOHVATI_IZDANJE`, page loads through `UCITAVANJE_STRANE`),
  `e2e/izdanje.spec.ts` (a simulated deploy: the spec adds the meta to every document, serves `assets/izdanje.json` and answers 404 for
  chunks the tab has not loaded yet until the next full load; banner, next navigation, route with a missing chunk, a real fault with
  the same release, the PowerPoint flow, axe day and night) and `e2e/oznaci-izdanje.spec.ts` (the script and its Dockerfile step).

## Routes and paths

- Old routes (`predavanje/...`, `domaci/new`, `test/...`, ...) redirect to the new ones in
  `features/legacy-redirects.ts` until the end of the semester; printed QR codes and shared links use `upis/:token`
  and `uzivo/:kod`, which never change (the uživo teacher paths kept their pre-redesign URLs too). The teacher's old
  `student/:id` and `student/:s/predmet/:p` redirects are gone: `/student` is the student account now (teacher: `/studenti/:id`).
- `/nalog/**` redirects to `/student/**` **forever** (`naStudenta` in `app.routes.ts`, rest of the path, query and fragment kept;
  `prviSegment('nalog')` in `core/route-matchers.ts` matches only the whole first segment, so `/nalogx` is a teacher URL).
- All URLs are **relative** (`api/...`, `assets/...`, `new URL('upis/' + token, document.baseURI)`): the app is built with
  a `BASE_HREF` (`/` on staging and prod, `/gfs/` historically), so never write root-relative `/api` or `/assets`.

## Markdown images and CSP

MCP A1 (spec 6.5): Claude writes slides through MCP, so a Markdown image may only point into GFS, and the browser enforces it.

- **Markdown** (`features/uzivo/ui/markdown.ts`: INFO `sadrzaj` through `renderMarkdown`, question text through `markdownSaFormulama`,
  two own `Marked` instances, raw HTML dropped) renders an image only when its resolved target is exactly
  `api/public/mediji/<uuid>` (`DOZVOLJENA_SLIKA`, lower-case UUID, relative to `<base href>`), in the inline form and in the
  reference form alike (`![a][r]` with `[r]: url`: `marked` resolves the reference first, so a reference to a GFS medium draws);
  `renderer.image` returns `''` for any other target in **both** instances (external URL, `data:`, another path, or a reference whose
  definition points there), so nothing is drawn and no request is made. Same rule as the backend (`SlajdPP` / `PrezentacijaService`: 400 "Slika u tekstu mora biti otpremljena u GFS.",
  and only media of kind `SLIKA`), which guards every write; the front rule is the second layer and covers rows written before the
  backend rule. Option text is plain text on the front (no Markdown images). `markdown.ts` is on the public allow-list (phone), so
  the regex lives in it with no new import.
  A new image source for slides means changing this regex, the backend rule and the CSP together.
- **CSP** of the frontend container: `img-src 'self' data: blob:; connect-src 'self' ws: wss:` (`docker/nginx.conf`, `add_header ...
  always` in `location /` **and** in the hashed-file location, because `add_header` is not inherited into a location with its own;
  `/api/` responses do not get it: they are JSON and media served by the backend, and the bank's render SVGs carry the backend's own
  CSP). It restricts only images and connections: images and `fetch`/XHR are limited to the app's own origin, but `ws:`/`wss:` are
  scheme sources, so a WebSocket to **any** host is allowed (uživo uses its own origin; narrowing it to explicit hosts would be a
  deliberate later change); scripts, styles, fonts and workers are deliberately free (MathLive, pdf.js and its web worker, the inline theme script of `index.html`). The same string is
  `CSP` in `e2e/csp.ts` (no imports: Node runs `e2e/staticki-server.ts` directly, and it sends `CSP` on every response, so every e2e
  spec runs under it). `e2e/csp.spec.ts` checks that `nginx.conf` has exactly that line in both locations and no other CSP header,
  that the browser enforces it (off-origin image and `fetch` refused), that the bank, the variant editor, the presentation editor
  with the canvas and the projector with a formula log no "Content Security Policy" message, and that a slide with
  `![x](https://primer.invalid/x.png)` makes no request to it on the projector (INFO) or the phone (PITANJE) while a GFS image still
  draws.
- **A new image or connection source** (a CDN, another API origin; a WebSocket host needs nothing while `ws:`/`wss:` stay) goes into
  `e2e/csp.ts` and both `add_header` lines of `docker/nginx.conf` in one change (`csp.spec.ts` fails otherwise), and is checked by
  running the whole e2e suite; restricting
  `script-src`/`default-src` would also need `worker-src 'self'` and `script-src 'self' 'wasm-unsafe-eval'` for PDF import (see
  `docs/agenti/uzivo-uvoz-i-prelazi.md`, phase 5d) and a check of MathLive. Never add an off-origin source just for a Markdown image: upload it into GFS instead.

## Design

Theme "Nacrt": `src/styles/_tokens.scss` is the only source of colours (`--bg`, `--surface`, `--ink`, `--primary`, ...),
day/night via `data-mode` on `<html>`, `.rezim-dan` forces day tokens (projector screens). The focus ring is always
`--focus`; dark shell bars use `.ljuska-tamna`, which switches `--focus` to `--side-focus`. No hex colours in
components. Check layouts at 390 px (no horizontal scroll from 360 px) and 1280 px, day and night.

**Date and time fields:** a native `type="date"` or `type="time"` inside `mat-form-field` has no popup, because Material hides
the browser's picker icon (`.mdc-text-field__input::-webkit-calendar-picker-indicator { display: none }`), and in a narrow field
a click lands in the year segment, so typed digits leave the value empty (the bug in the Raspored form, 2026-10-29). New date
and time fields use `MatDatepicker` / `MatTimepicker` with `shared/forms/datum-vreme`: `provideSrpskiDatum()` in the
component's `providers` (adapter that reads `29. 10. 2026.`, `29.10.2026` and ISO, rejects everything else instead of guessing
US order, Monday first, `08:05`, Serbian calendar labels; local on purpose, the initial bundle sits at the 800 kB budget), the
control holds a `Date`, and `isoIzDatuma` / `hhmmIzVremena` / `vremeIzHhmm` convert at the form boundary. `porukaValidacije`
reports `matDatepickerParse` / `matTimepickerParse` before `required`. The older native fields (domaći, test, predavanje,
student dialogs, `/upis`, the date-range chip) still have the hidden icon; move them when they are touched.
