# Uživo: uvoz iz PowerPointa, uvoz iz PDF-a i prelazi slajdova
Pročitaj kad: menjaš uvoz iz PowerPointa (faza 2, uvoz-pptx), uvoz iz PDF-a (faza 5d, pdf.js) ili prelaze između slajdova (faza 5e).

- **PowerPoint import (phase 2):** `uvoz-pptx/` holds the import as pure TS functions without Angular (`paket`, `xml`, `tema`,
  `preset-boje`, `tipovi`, `kontekst`, `nasledjivanje`, `tekst`, `oblik`, `slika`, `tabela`/`tabela-stilovi`, `crtez`,
  `formula`/`omml-latex`, `png`, `animacije`, `prelaz`, `beleske`, `granice`, `ime-fajla`, `format-slike`, `slike`, `slanje`,
  `izvestaj`, `uvoz`; `slike` uses browser canvas APIs and is not loaded by the Node sample check, `format-slike` is its
  browser-free part; synthetic PPTX files for specs come from `pptx-fabrika.testing.ts`). The only
  entry from the rest of the app is `pages/uvoz-pptx-otvarac.ts` (`UvozPptxOtvarac`): a dynamic `import()` of
  `uvoz-pptx.dialog`, so the dialog, the modules and `fflate` (used only here) live in a lazy chunk and the main bundle and
  the editor carry none of it (`e2e/lenji-uvoz.spec.ts` checks it). The dialog analyses the file in the browser, shows the
  report, then sends slides and images through `slanje.ts`; `editor.store.primeniUvoz(prezentacija)` merges the result
  into the open editor (ids of existing slides stay, the first new slide is selected). A small hostile file must not hang
  the tab: building a slide stops past 300 layers or 400 animations (the slide then fails with the usual limit message), and
  a picture whose bytes are neither a server format nor BMP (`format-slike`) is skipped at conversion, never at send time.
  **`javno/` imports nothing from `uvoz-pptx/`** (`gfs/javna-ruta-uvozi` also forbids `fflate` there). Local check on real decks (outside `ng test` and CI,
  `*.uzorci.ts` read files with `node:fs`): `PPTX_UZORCI=<dir> npx vitest run --config vitest.uzorci.config.mts`; the
  samples are private and **never go into the repo** (not text, images or XML; fixtures are synthetic).
- **PDF import (phase 5d; backend and nginx unchanged).** The editor's "PDF" button (accessible name "Uvezi iz PDF-a", next to
  "PowerPoint") turns pages of a PDF into PLATNO slides. **The PDF never goes to the server** (only page images do) and **the app
  never asks for a password**: `getDocument` gets no `password`/`onPassword`, so pdf.js rejects a locked file with
  `PasswordException` -> "PDF je zaključan lozinkom…". `uvoz-pdf/` modules: `strane` (limits: PDF <= 100 MB, <= 200 pages
  per import, presentation <= 200 slides, page image <= 10 MB (`MAX_SLIKA_STRANE` = `MAX_SLIKA` of phase 2), PNG above 3 MB ->
  WebP 0.9 -> JPEG 0.9; contain in 1920 x 1080; slide = theme background + one locked SLIKA `s1` contain in 960 x 540, name
  `<file> - str. N` <= 60), `slanje-pdf` (`uveziPdf`: pages are drawn one by one while images upload, at most 3 uploads and 4
  images in memory, SHA-256 dedup, retries of phase 2 via `posaljiSliku`, then one `POST slajdovi/uvoz`; "Otkaži" works even
  in the middle of drawing; the abort observable is a small `new Observable` with `addEventListener`, **not rxjs `fromEvent`**:
  an rxjs operator nobody else uses lands in the shared rxjs chunk of the initial bundle as soon as lazy code uses it
  (+638 B once; `lenji-editor.spec.ts` forbids its string `Invalid event target` in the initial closure)), `pdf-crtac`
  (adapter over pdf.js, tested with a fake API; `verbosity: 0`, so pdf.js writes no `Warning: …` to the console for odd files;
  `spremanRadnik` waits for the worker's first message, because pdf.js does not wait for `ready` on a `workerPort`),
  `pdf-token` (`UCITAJ_PDFJS`, `NAPRAVI_PLATNO_PDF`), `pdf-ucitavanje` (the **only** importer of `pdfjs-dist`, once per tab),
  `pdf.worker.ts`, `uvoz-pdf.dialog` (lazy chunk, marker `gfs-uvoz-pdf`; imports nothing of `uvoz-pptx.dialog`/`uvoz`, so no
  `fflate`). The only entry is `pages/uvoz-pdf-otvarac.ts` (dynamic `import()`). pdf.js and the worker load only after a file is
  chosen. **`pdfjs-dist` is exactly 6.4.299, legacy build** (the modern build needs `Map.prototype.getOrInsertComputed`; no
  `eval` in 6.x). The worker is an **Angular web worker** (`webWorkerTsConfig`, `tsconfig.worker.json`, handed over as
  `GlobalWorkerOptions.workerPort`), not the `.mjs` copied from assets: nginx 1.27 of the frontend image has no `mjs` in
  `mime.types`, so a module worker would arrive as `application/octet-stream`; the hashed `worker-*.js` is already covered by the
  long-cache rule. pdf.js data is copied by `angular.json` to `assets/pdfjs/` (`standard_fonts`, `cmaps`, `iccs`, `wasm` only
  `jbig2*`/`openjpeg*`/`qcms*` and licences; never `quickjs-eval.*`, which is for scripts in PDFs), always same origin, never a
  CDN. Specs use `UCITAJ_PDFJS` instead of `vi.mock` and never import `pdf-ucitavanje` (its `new Worker(new URL(...))` would
  pull the worker into the unit-test build; `pdf-token.spec.ts` shows that importing the token is safe). pdf.js 6 shares one
  `PDFWorker` per port, so the dialog serializes shutdowns per tab (`gasenje`, at most 5 s per document, also for a document
  abandoned while it is still being read). `@napi-rs/canvas` comes in as an **optional** Node-only dependency of `pdfjs-dist`
  (no install scripts, never bundled: `browser: { canvas: false }`); do not drop it with `npm ci --omit=optional`, which would
  also drop esbuild's platform packages. The container's CSP (since MCP A1, see `docs/agenti/dizajn-rute-i-csp.md`) limits only `img-src` and
  `connect-src` (`'self'` is all pdf.js needs there); if `script-src` or `default-src` is ever restricted, PDF import also needs
  `worker-src 'self'` and `script-src 'self' 'wasm-unsafe-eval'`. E2E: synthetic PDFs from `e2e/fixtures/pdf-fabrika.ts`
  (no library: coloured rectangle and Helvetica "Strana N" per page; `zakljucanPdf` has an R2 `/Encrypt` whose `/U` does not
  match the empty password), `uvoz-pdf.spec.ts` (two pages 16:9 and 4:3 -> two `image/png` uploads and one import with
  `s1` {0, 0, 960, 540} and {120, 0, 720, 540}; nothing of PDF before the click, only the dialog after it, pdf.js and
  `worker-*.js` after the file; same-origin `assets/pdfjs/`; locked, not-a-PDF and "Otkaži" during an upload; console without
  warnings or errors, including the worker's), `lenji-pdf.spec.ts` (over the build: initial and editor-page closures without
  `nizoviPdf`, dialog only dynamic and its static closure without fflate or pdf.js, pdf.js file <= 520 000 B and only dynamic,
  `worker-*.js` <= 1 300 000 B and never `import`ed, student page cannot reach any of it; sizes as `velicina` annotations),
  dialog in `pristupacnost.spec.ts` (preview and sending, day and night).
- **Slide transition (phase 5e; backend GFSSystem B2, Flyway V10).** `SlajdCmd.prelaz` / `SlajdDetails.prelaz`
  (`Prelaz { efekat: FADE | GURANJE | BRISANJE; smer: LEVO | DESNO | GORE | DOLE | null; trajanjeMs }`, `null` = none) belongs to
  a slide of **any** type, not to the canvas document. `slajd-pravila`: `PRELAZ` (100-5000 ms, default 500), `normalizujPrelaz`
  (same as `SlajdPP.normalizuj(Prelaz)`: no effect -> `null`, FADE has no direction, otherwise DESNO), `PORUKE.prelaz` (the
  server's text), checked in `greskeSlajda` after the notes and before the type branch (so for PLATNO too); `slajdIzCmd`
  normalises it for the local view. **`PUT /slajdovi/{id}` is a full replacement, so a command without `prelaz` deletes it**:
  `slajdUCmd` copies it (`?? null`: a response or fixture without the field gives `null`, never a missing key), the form always
  sends its own fields, `izmeniPlatno`, duplicating a local (unsaved) copy and leaving the editor reuse the last command (a saved
  slide is duplicated by the server, which copies the transition), and "Poništi pretvaranje"
  sends the slide's **current** transition (changed in the PLATNO form after converting), like the notes. `EditorStore` and
  page specs cover each path (block "prelaz preživi svaki PUT"); `e2e/mock-api.ts` replaces it on PUT like the server, so an
  e2e PUT without it would lose it. The PDF import (`uvoz-pdf/strane.ts`) sends `prelaz: null`. **The PPTX import (F18)**
  maps `p:transition` in `uvoz-pptx/prelaz.ts` (`elementPrelaza`, `prelazSlajda`; read directly or from `mc:AlternateContent`:
  a `mc:Choice` only when every `Requires` prefix is p14, otherwise `mc:Fallback`): `p:fade` -> FADE, `p:push` -> GURANJE,
  `p:wipe` -> BRISANJE, `p:cut`/empty -> `null`, any other effect -> FADE plus `PRELAZ_SLAJDA` on that slide; `dir` is the
  direction of motion (`l` -> DESNO, `r` -> LEVO, `u` -> DOLE, `d` -> GORE, default `l`); duration from `p14:dur`, otherwise
  `spd` (fast 500, med 750, slow 1000), clamped to 100-5000; `advTm`/`advClick="0"` and `p:sndAc` are dropped with a
  `PRELAZ_SLAJDA` warning per slide (no more file-wide "transitions are not imported" warning; a deck with `advTm` on every
  slide gets one warning per slide). The
  form fields ("Prelaz na ovaj slajd": Efekat with "Bez prelaza", Smer only for GURANJE/BRISANJE, "Trajanje (s)" 0.1-5,
  "Pregledaj prelaz" -> `SlajdFormaComponent.pregledPrelaza`) live in `pages/prelaz-polja.component.ts`, rendered by the form
  in `@defer (on immediate)` with an `@error` line ("Polja prelaza nisu učitana…"), so they are a lazy chunk (~3 kB) and the
  editor page file grows only by the controls (~0.9 kB). "Trajanje (s)" is a **text** field (`inputmode="decimal"`, value
  shown with a decimal comma): `type="number"` gives an empty value for "0,8" in many locales, which became 0 ms;
  `slajd-pravila` `trajanjeIzSekundi` reads comma or dot (empty or invalid -> 0 ms -> `PORUKE.prelaz`), and the field itself
  shows the error (`mat-error`, `aria-invalid`) through an `ErrorStateMatcher` with the same 100-5000 ms rule;
  the controls stay in the slide form (`[formControl]`, the child cannot use `formControlName` across the component
  boundary) and the form passes the effect as a signal. Names: `ui/prelaz-slajda.ts` (`NAZIVI_PRELAZA`, `NAZIVI_SMERA_PRELAZA`).
  Specs: the form spec renders the block with `DeferBlockBehavior.Manual` + `render(Complete)`; `prezentacija-editor.spec.ts`
  imports the chunk once in `beforeAll`, otherwise its first (real) dynamic import could finish inside a `saLaznimSatom` test and
  leave the scheduler's timers behind. The phone gets nothing (`JavnoStanje` has no slide content).
  **Playing it (F17):** only in the audience window (`animiraj`), only without `prefers-reduced-motion` (`ui/kretanje.ts`
  `smanjenoKretanje`, shared with `platno-prikaz`) and only for exactly one slide forward (`platno-koraci` `napredNaSlajd`, the
  same rule as group 0: PRIJAVA -> first slide or index + 1, step 0, newer version, another slide). `publika-scena` draws the
  SLAJD branch in `.uz-scena-slajdovi` (grid, both wrappers in one cell, `.uz-scena-ulazni` above with `z-index: 1`; without a
  transition only the incoming wrapper exists, so the scene looks as before; these three rules are in the component's `styles`
  and copied in the preview dialog, **not** in the global `uzivo-izvodjenje.css`, so the initial bundle and the phone do not get
  them). The wrappers are an `@for` tracked by slide id (`omotaci`): the slide on screen **becomes the outgoing one in the same
  `app-slajd-prikaz` instance and element** (only its class, `aria-hidden` and inputs change), so its formulas, images and strokes
  stay drawn in the first frame (a new instance showed the LaTeX source for at least one frame; e2e checks every
  `MutationObserver` call). Every slide change therefore makes a **new** `app-slajd-prikaz` (before 5e the incoming wrapper
  kept one instance across slides); so that a new question (PITANJE -> PITANJE without a transition) and new options never show
  `$…$` for a frame, `app-tekst-formule` keeps the module per loader pair once module **and** style have loaded (`ucitani`,
  `WeakMap`, reset by `resetujStilTekstaFormule`) and a new instance starts with it, so the markup goes in during the first render
  (`uzivo-prelaz.spec.ts`, block "5e, M1"). FORMULA layers of the canvas (`formula-prikaz`) and "Ponovi" in the preview dialog
  still load asynchronously and may show the source for one frame. The outgoing slide (`aria-hidden`) is drawn from the
  **previous** snapshot's inputs (`ulaziSlajda`: phase, public result, correct answer, answer count, timer, code strip; strokes from
  the cache), and `ui/prelaz.directive.ts` (`[appPrelaz]`, `appPrelazZadrzi`, `appPrelazKraj`; the plan's contract called it
  `[uzPrelaz]`, renamed to the project's `app` prefix without an `eslint-disable`) runs one WAAPI animation per wrapper (`kadroviPrelaza`: only `transform`/`opacity`/`clip-path` of the whole wrapper, so formula
  `k` measuring, tab measuring and stroke paths inside see the same layout; translation is uniform, `getBoundingClientRect`
  differences stay the same). After the end the incoming animation is `cancel()`ed (no inline style, no animation left), the
  outgoing one keeps its last frame until its wrapper is removed. **Group 0 starts after the transition** (PowerPoint): while it
  runs the incoming slide is drawn at step -1 and `animacija` is `null`, then step 0 and the key arrive together. A snapshot that
  keeps view, slide and step (participant joins, new answer) carries the transition and group 0 on; any other snapshot or a
  reconnect epoch interrupts it (end state) and **never starts a new transition while one runs** (fast
  paging); a transition is only created when it will actually play (`animiraj`, no reduced motion), so "running" cannot stick.
  Known: three or more quick clicks alternate transition and cut (the interrupting snapshot clears the transition, so the next
  step may start one again); never two slides stuck on screen.
  The `zavrsen` key is read `untracked` in the `linkedSignal`, otherwise the end of the transition would recompute it and
  drop group 0. Editor: "Pregledaj prelaz" -> `pregledajPrelaz` (dynamic `import()` of `pages/prelaz-pregled.dialog.ts`, a
  lazy chunk of ~3.7 kB; page file +426 B on 2026-10-15) with the previous slide, the selected slide from the store (the
  form's transition before saving) and the theme; the dialog uses the same wrappers, directive and keyframes, plays on open,
  "Ponovi" = new key, a PLATNO previous slide is drawn after all steps, group 0 of a PLATNO slide plays after the transition,
  the form's duration is clamped to 0.1-5 s, `autoFocus: false` and focus on "Ponovi" (`afterNextRender`); a double click (or a
  click while the chunk loads, or with any dialog open) opens exactly one dialog (`pregledSeOtvara`, `openDialogs`). Specs fake
  `Element.prototype.animate` with a manually resolved `finished` (`cancel` rejects it, like WAAPI) and find the wrapper
  calls through `animate.mock.contexts`, with the wrapper's class recorded **at call time** (a wrapper changes class when it
  becomes the outgoing one); a fake `matchMedia` needs `addListener`/`removeListener` (CDK `BreakpointObserver`).
  **E2E (F19):** `e2e/uzivo-prelaz.spec.ts` over the live fixture (`uzivo-izvodjenje.json`: 104 GURANJE from the right 3000 ms,
  105 FADE 3000 ms with group 0 = title FADE 2000 ms after previous; 3 s so "transition running" surely exists while the test
  reads it). "Never two slides" reads a peak (`window.__vrhunac`, a `MutationObserver` on the scene installed **before** the
  command), not a sample; positive checks use `expect.poll` over `document.getAnimations()` targets (`.uz-scena-ulazni`,
  `.uz-scena-odlazni`, `.uz-pl-sloj`). Covered: forward with two wrappers then one, back (no transition), reduced motion,
  console, group 0 only after the transition, outgoing question with formulas and an image drawn in every frame, and the editor
  form (comma duration -> PUT 800 ms, field error, double click -> one preview dialog, focus "Ponovi", Esc). The synthetic PPTX
  (`e2e/pptx-uzorak.ts`) has `<p:push dir="u"/>` `spd="med"` on slide 2 (`uvoz-pptx.spec.ts`: `{GURANJE, DOLE, 750}`), and
  `pristupacnost.spec.ts` scans the transition fields (with the field error) and the preview dialog, day and night.
