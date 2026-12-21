# Uživo: predavanja, redosled prezentacija i formule u pitanjima
Pročitaj kad: menjaš pokretanje prezentacija sa predavanja, redosled prezentacija (vezba) ili formule $...$ u tekstovima pitanja i opcija (faza 5a, budžeti javnog chunka).

## Uživo (`features/uzivo`)

Interactive presentation with live questions (spec `docs/superpowers/specs/2026-10-07-interaktivna-prezentacija-design.md`
in `Novke/GFS-deploy`). The server is the only source of truth: every change arrives as a whole snapshot with `verzija`
over STOMP; teacher commands are REST.

- **Presentations on a lecture (`features/predavanja`, not `features/uzivo`).** The live lecture page (`/predavanja/:id` until finished) has
  "Pokreni prezentaciju": `ui/pokreni-prezentaciju.dialog.ts` shows `GET prezentacije/izbor?predmetId&grupaId` through the shared
  `shared/ui/izbor-prezentacije` ("Sledeće za <grupa>" on top, then every presentation grouped by vežba, a vrsta filter, search above 6;
  see "Order of presentations" below) and starts a run bound to the lecture (`POST prezentacije/{id}/izvodjenja`, `cuvanje: true`, `predavanjeId`, also for a
  presentation without questions) and opens its console in a **new tab**, so recording continues. The tab is opened **synchronously from the click** as
  `about:blank` and gets its address when the server answers (popup blockers refuse `window.open` after an async call); on a server error it is closed,
  and when even the blank tab is blocked the run still starts and the page tells the teacher to use "Nastavi". A presentation with a run in progress for this
  lecture offers "Nastavi" (link, no second start); one running elsewhere is locked (the server allows one active run per presentation, 409).
  `ui/prezentacije-na-predavanju.ts` ("Prezentacije na ovom predavanju", live and finished view) lists `GET izvodjenja?predavanjeId` with status,
  "Nastavi" (console) or "Pregled", reloads when the browser tab becomes visible again. The API client and DTOs are in `core/api/prezentacije-predavanja.api.ts`
  (`features/predavanja` must not import `features/uzivo/data-access`); it does not import `features/uzivo/uzivo-putanje.ts` either (a shared chunk would grow the student closure past its e2e budget): `ui/izvodjenje-putanje.ts` holds the two paths, pinned equal to `UzivoPutanje` by `izvodjenje-putanje.spec.ts`. The route
  `prezentacije/:id?predavanje=ID` (editor, "Pokreni" without dialog) still exists and is unchanged.

- **Order of presentations (branch `feature/redosled-prezentacija`, backend V21).** Every presentation has an optional `vezba` (0-99, `null` =
  "Bez broja vežbe"; a multi-vežba deck takes the first number; the "Nova prezentacija" dialog proposes it from the name, `vezbaIzNaziva`,
  until the field is touched; the editor's Podešavanja saves it with `PATCH prezentacije/{id}/vezba`, `EditorStore.postaviVezbu`, optimistic
  with revert) and a server-derived `vrsta` (`GRADIVO` only slides, `PITANJA` questions without Zadatak, `ZADACI` at least one Zadatak slide;
  `brojZadataka`, `kreirano`, `poslednjePustanje` next to it, and the optional `brojFajlova`: `opisSadrzaja` in
  `shared/ui/izbor-prezentacije` adds "· N fajl/fajla/fajlova" only when it is above 0, in the list, the start dialog and the console end screen). In the same three places each presentation starts with
  `app-plocica-prezentacije` (`shared/ui/plocica-prezentacije.ts`, replaces the former kind chip/column): colour = `vrsta` (PITANJA `--primary`,
  ZADACI `--accent`, GRADIVO `--surface`), vežba number in the middle, corner mark `?` / pencil (ZADACI wins, GRADIVO none; without a number the
  mark is in the middle) and, independent of the kind, a download arrow when `brojFajlova > 0`; text for screen readers = `opisPlocice`. Pure helpers in `core/api/redosled-prezentacija.ts` (labels, `poVezbama`,
  `grupisiPoVezbi`, `PORUKA_VEZBE` = the server text). The list page (`prezentacije`) groups by vežba (`?sort=` naziv | kreirano | izmenjeno |
  pustanje, default by vežba), filters `?predmet`, `?vrsta`, `?q` (URL is the source of truth, `upitIzUrla`, `sortirajListu`). The suggestion
  (`IzborPrezentacija.predlog`, at most 3 ids) comes only from the server (`GET prezentacije/izbor`: with `grupaId` owed zadaci of earlier
  vežbe first, then everything from the furthest vežba the group has run; without a group `posle=<id>` = the next ones after that deck);
  the front never recomputes it. **Console end screen:** a finished run shows `pages/kraj-izvodjenja.component` instead of jumping to the
  overview: summary, the suggestion, "Vidi sve prezentacije" (`SvePrezentacijeDialog`, the same `IzborPrezentacije` in a dialog, the page
  does not change), "Nazad na predavanje" (`window.close()`, the console was opened in a new tab from the lecture; if the browser refuses,
  it navigates to `/predavanja/:id`) or "Nazad na prezentacije". "Pokreni" starts the next run **in the same tab** (`komandaNastavka`: same
  lecture, or same group and `cuvanje`; never `boduje`, a scored run is started from the lecture) and announces it on the `BroadcastChannel`
  `gfs-uzivo-izvodjenje` (`data-access/novo-izvodjenje.ts`), so an open `publika` window of the old run navigates to the new one itself.
  The end screen follows the app's day/night mode: the console sets `core/layout/rezim-projektora` `RezimProjektora` while it shows it and
  `ProjectorLayout` then drops `.rezim-dan` (like `pratiRezim` of the remote); the live console stays day. E2E `e2e/uzivo-kraj.spec.ts`
  (suggestion, dialog, same-tab start with the audience window following, closing the tab, axe day and night; the run mock gets its
  lecture through `MockIzvodjenje.naPredavanju`), list and dialog in `prezentacije-lista` / `predavanje-prezentacija.spec.ts`.

- **Formulas in question and option text (phase 5a).** Syntax `$...$` by pandoc's `tex_math_dollars` (`ui/tekst-formule.ts`):
  after the opening `$` a character that is neither a space nor `$`; no newline and no unescaped `$` inside; the last character
  before the closing `$` is not a space or `\`; no digit right after the closing `$`; `\$` is always a dollar sign; no `$$...$$`.
  **Exception (not pandoc):** a `$` right after a digit does not open a formula, because amounts are likelier (`5$`, `10$-20$`,
  `Košta 5$, a sa popustom 4$.` stay text, so `2$x$` stays text too). "Digit" is the *source* character before the `$`, so
  `**2**$x$`, `2 $x$` and `(2)$x$` are formulas. Formulas are read **only** in the question text (Markdown: a `marked` inline
  extension, `markdownSaFormulama`, so code spans and blocks stay literal; `renderMarkdown` for INFO does not read `$`) and
  in option text (plain text, `podeliFormule`). A formula takes precedence over emphasis and strike-through, as in pandoc:
  `hooks.emStrongMask` (`maskirajFormule`) hides formula ranges from the `*`/`_`/`~` delimiter search, so `*x $a*b$ y*` is
  italic around the whole formula (escaped `\$` and code spans are already masked by `marked` and are not formulas). The mask
  runs on every `inlineTokens`, so it is superlinear around many delimiters and formulas (a stack overflow from ~15 500
  characters): a question text longer than `MAX_TEKST_SA_FORMULAMA` (4000, twice the server limit of 2000) is plain Markdown
  without formulas or mask (`markdown.ts`), and the question form uses the same function, so it warns about nothing the display
  does not draw. If the server limit ever grows, the hook and `start` need a cache or one pass per block. They are **not** read in student answers, acceptable answers, the unit, scale
  labels, INFO slides or notes (an ordinary `$` there would suddenly become a formula). An image `alt` with a formula gets
  the LaTeX source. `app-tekst-formule` (`ui/tekst-formule.component.ts`, `[tekst]`, `[markdown]`; host `[innerHTML]` with
  Angular's sanitizer, **never** `bypassSecurityTrustHtml`, which is the only defence against `[x](javascript:...)`) renders
  every formula as `span.uz-formula` holding the source; after the module (`UCITAJ_FORMULE`, the phase 4 path) and the light
  style (`UCITAJ_STIL_TEKSTA_FORMULE`: the same `mathlive-static.css`, waiting only for `KaTeX_Main` 400 and `KaTeX_Math`
  italic, 3 + 3 s at most; no second `<link>` when the phase 4 one exists) each span gets `latexUMarkup('\textstyle ' + latex)`,
  `uz-formula--spremna`, `role="img"` and `aria-label` = LaTeX. Invalid, forbidden (`\href`, the `\html…` family) or too heavy
  LaTeX, more than `MAX_FORMULA_U_TEKSTU` (50) formulas in one text, or a failed load leave the source (`uz-formula--izvor`),
  never an exception or an error on the projector or phone (one `console.warn` per window, `upozoriFormuleNisuUcitane` in
  `ui/formula-ucitavanje`). A failed `mathlive-static.css` is **not** remembered as success: the light style rejects, removes
  its `<link>` (a failed phase 4 link gets `data-greska` and is not waited for again), the formula stays the source, and the next
  text shown tries again (no loop; a 3 s timeout still draws). Option buttons on the phone get their name
  through `tekstZaCitac` (no `$`). Used by `slajd-prikaz`, `pitanje-plocice`, `rezultat-prikaz` (bars), `izvodjenje-pregled`
  and `javno/` (question text, options, correct answer, "Detalji"). Projector and console preload the module when the current or
  next slide is a question with a formula (`imaFormuluZaCrtanje`); the phone does not know the text in advance, so a student
  may briefly see the source. Anything that appears **live** next to a formula (the "✓ tačno" badge after `TACAN`, the timer
  beside the question text) must sit **outside the formula's block**, so it changes the block's width and the `ResizeObserver`
  re-measures; inside the same block it would only shift the formula and nothing would notice (final review 5a, B I1: up to
  188 px clipped). Results: `.uz-rez-opcija-tekst` is a flex row (badge, then `app-tekst-formule.uz-rez-opcija-formula` with
  `flex: 1 1 0` and the ellipsis); tiles and the question header already were (`flex: 1`). A formula never wraps (the source does, also inside long LaTeX). On teacher views a formula wider than its
  block is scaled down (`--uz-formula-k`, down to 0.5, below that it is clipped at the edge, never a scrollbar): `ui/mera-formule.ts`
  (`meriFormule`, after rendering reads first and writes after, again on `ResizeObserver` of the blocks and `document.fonts`
  `loadingdone`). MathLive's markup width is **not linear** in k, so k is computed only when the formula's **input** changes
  (block content width or font size by >= 0.5 px, or new fonts): from the measure at k = 1 (stays 1 when it does not overflow
  there, so a frame that shrinks to its content cannot spiral), then at most `MAX_KOREKCIJA` (2) steps down while it really
  overflows, all in the **same pass** (writing k does not change the block's size, so no `ResizeObserver` callback would bring
  the next step; when steps waited for the next event, a formula stayed clipped by 17 px after a late KaTeX font), then nothing; the same input (e.g. the `ResizeObserver` callback after its own write) writes nothing. The earlier
  "grow while it fits, shrink when it overflows" rule oscillated ~60 times a second; `uzivo-formule-tekst.spec.ts` counts style
  writes during 1 s of rest after resizing (900-1920 px, tiles and results) and expects 0. `meriFormule` is provided through the
  token `MERA_FORMULE` **only** by `slajd-prikaz`, `pitanje-plocice`,
  `rezultat-prikaz` and `izvodjenje-pregled`; its default is `null`, so the phone has neither the code nor the scaling. On the
  phone (`.uz-st`) a wide formula scrolls inside itself (`max-width: 100%`, `overflow-x: auto`) and `padding-inline-end: 0.15em`
  keeps MathLive's ~2 px overhang inside the box, so a short formula never gets a scrollbar; the document never scrolls
  horizontally (e2e at 360 px; `uzivo-javno-trake.spec.ts` and `uzivo-formule-tekst.spec.ts` run without `--hide-scrollbars`,
  so classic 15 px scrollbars would show). A scrolling formula is a scroll region, so the phone (no `MERA_FORMULE`) watches drawn
  formulas with one `ResizeObserver` and gives `tabindex="0"` only to a formula with `scrollWidth > clientWidth` (removed again
  when it fits, e.g. after rotating); its name stays `role="img"` + `aria-label` (children presentational, nothing read twice),
  focus ring inset (`outline-offset: -3px`, the host clips). Inside an option button (or any `aria-hidden` host) a formula gets
  **no** `role`/`aria-label` (the button is named by `tekstZaCitac`) and, when it overflows, an explicit `tabindex="-1"`, never 0:
  Chromium 130+ puts a scroll container without focusable descendants into the tab order by itself, which made it an empty stop
  in hidden content (re-review B, I1); `-1` takes it out, finger scrolling stays. `pristupacnost.spec.ts` (360 px): axe
  `scrollable-region-focusable`, and a Tab walk through the page that never lands inside `aria-hidden` or on a formula in a
  button, while the wide formula of the question text is a stop. Formulas are `font-weight: 400` (bold KaTeX fonts are not loaded). **The question form** (`pages/pitanje-forma.component.ts`) shows a hint (including the
  digit exception) and, 300 ms after typing, a non-blocking warning in `--warn` (not `--danger`: saving is not blocked, the
  server does not check formulas) for every formula the display would not draw, naming the field ("u tekstu pitanja",
  "u odgovoru B"); it runs exactly the display's check (same parser per field, lazy `latexUMarkup`, same limit of 50), so an
  incomplete `\frac{1}{`, which MathLive draws with an empty box, gets **no** warning (use `\nepostoji{x}` as the invalid
  example in specs and fakes). A failed module load is remembered per form instance (no new `import()` or `console.warn` on
  every pause). **Budgets** (`e2e/lenji-formule.spec.ts`, build only, annotations `velicina`): the student page's own closure
  (file with `NIZ_STUDENTA` minus the initial closure) <= `OSNOVA_STUDENTA` 108 218 + 8 000 B (114 929 B after 5e (+134: warm module cache of `app-tekst-formule`), 114 795 B after 5d, 114 790 B after 5c, whose lazy conversion
  chunk adds one export to the `marked` chunk shared with the phone; 114 615 B after the fix wave of the final review 5a) and without `ML__latex`, editor strings, `tabelaZaglavlje`, `Carlito`
  or `--uz-formula-k` (only in `mera-formule`: the phone has no measuring code; ~2.4 kB, below the reserve, so the byte limit
  alone would not catch it); `mathlive/ssr` only dynamically imported, outside the
  initial and student closure, own closure <= measured + 5 % (348 195 B -> 365 604 B, never above 380 000) and <= 105 000 B
  gzip (102 932); `tekst-formule*.ts` never import `mathlive` nor contain `ML__latex`. Network of one formula on the phone
  (`uzivo-javno.spec.ts`, annotation `mreza-formule`; JS, CSS and woff2 after the question, app fonts from `media/` not
  counted): 404 112 B, limit measured + 10 % and never above 450 000 B; no `KaTeX_AMS*`/`KaTeX_Size*`, nothing off-origin.
  The editor page file stays <= 215 000 B (current value: `velicina` annotation of `e2e/lenji-editor.spec.ts`; the form's formula check, ~1-1.4 kB, is the first candidate for a
  lazy chunk if 5b-5e need room). **Known limitations:** `aria-label` is raw LaTeX (no spoken form); `\color{black}` (the
  sanitizer allows `#hex` colours) is unreadable on a **dark presentation theme** (TAMNA, PONOĆ: `rezim-noc` on the slide) on
  projector, console and editor preview; the app's night mode does not touch it (those views are always `rezim-dan uz-dan`); the
  phone may show the source until the chunk loads; after a rejected `import()` the browser may keep the failure for that URL in
  its module map until reload (browser-dependent), so a retry can fail at once; inside a GFM table a `|` in a formula splits
  the cell (write `\|` there, which the table turns back into `|`, or `\vert` / `\mid`); after `MAX_KOREKCIJA` a formula can
  stay a few tenths of a pixel over its edge (nonlinear width); the slide list label (`oznakaSlajda`) keeps `$...$` of a
  question as written (`_` and `*` inside stay).
