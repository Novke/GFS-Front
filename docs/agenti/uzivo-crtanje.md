# Uživo: vektorski crteži i crtanje u izvođenju
Pročitaj kad: radiš na CRTEZ vektor sloju (faza 5b) ili crtanju preko slajdova i tabli predavanja tokom izvođenja.

- **Drawings as vectors (phase 5b; backend GFSSystem B1).** A CRTEZ layer that has `potezi` is drawn as SVG
  (`ui/crtez-potezi.ts`; in `platno-prikaz` a `[data-crtez="vektor"]` box with one `<path data-potez pathLength="1">` per stroke,
  `putanjaPoteza`) on the projector, the console and in the editor (Uređivanje, Pregled and the slide list thumbnails, which get
  the whole document through `slicica()`, `@defer (on viewport)` and the same path cache, so they never ask for strokes). The image (`medijId`, still required by the server) is the fallback (`[data-crtez="slika"]`) by **one rule:
  there is no drawable stroke** (`putanjeCrteza` is empty): `potezi` `null` or `[]`, only empty `tacke`, or only invalid strokes
  (`nacrtivPotez`: a coordinate not finite or beyond `MAX_KOORDINATA` 1e6, e.g. ±1e308 which the server accepts, thickness not finite
  or <= 0, colour not `#RRGGBB`); invalid strokes among valid ones are skipped. On the projector the image also shows until the
  strokes arrive. Paths are cached per `Potez[]` array (`putanjeCrteza`, `WeakMap`), so a new layer object with the same strokes
  (every snapshot, moving in the editor) does not rebuild `d` (~5 ms for 20 000 points); `PoteziCrteza` keeps the scaled array per
  entry and layer size for the same reason. **`CRTEZ_KAO_VEKTOR`** is the switch of the W1 gate (plan
  decision 7): `false` draws the image everywhere and ISCRTAJ as BRISANJE again (phases 1-4); it is set to `false` only if the
  visual check against PowerPoint's PDF gets worse with vectors. The whole gate (wrapper `staging/pptx-provera`, run locally with
  B1 in the stack): (a) and (b) pass as in phase 2, (c) >= 98.5 %, and CRTEZ layers out of tolerance < 7 (goal <= 2); a line
  "UPOZORENJE vektorski crteži" on stderr or in `izvestaj.txt` means a drawing was measured as the image, so that run does not
  count. **ISCRTAJ** over a
  vector draws stroke by stroke (`planIscrtavanja`, `kadroviPoteza`): strokes in record order (IZLAZ in reverse), each a
  `stroke-dasharray: 1 1` animation of `stroke-dashoffset` 1 -> 0 that starts when the previous one ends, `trajanjeMs` split in
  proportion to stroke length with at least `NAJKRACI_POTEZ_MS` (16) each (an infinite or NaN length or duration never reaches
  `animate`, which would throw in the middle of `pusti`; a second animation of the same layer in the group, e.g. ISCRTAJ IZLAZ after
  ISCRTAJ ULAZ, gets `fill: forwards` like every other branch), `opacity: 0` before its part (the round cap would leave a
  dot), `smer` ignored, `prefers-reduced-motion` 0 ms; `.uz-pl-sadrzaj` itself is not animated then. The InkML times are not used
  (the `Potez` model has no time and the phase 2 import does not keep it). A drawing shown as the image (no drawable stroke, the
  rule above) keeps BRISANJE through `clipPath`.
  **Why the snapshot has no strokes:** a drawing may hold 20 000 points and the snapshot goes out up to 4 times a second with the
  current and the next slide (phase 1 decision 6), so the server sends every CRTEZ with `potezi: null` (`SlajdMapper.bezPoteza`).
  `data-access/potezi-crteza.ts` `PoteziCrteza` (root, so one cache per window) fetches them with `GET api/slajdovi/{id}/potezi`
  (`PrezentacijeApi.potezi`, behind basic-auth, never under `/public`): `publika-scena` calls `ucitaj` for the current and the next
  slide (once per slide), `sledece-panel` only reads the cache (`saPotezima`). The key is `slojId|medijId` (a drawing pasted onto the
  same id never gets the old strokes), stored strokes are scaled to the layer size of the snapshot (`skalirajPoteze`, linear like
  `postaviKutiju`), and an error (404/500) keeps the image, warns once per failed request and asks again after `PONOVI_POSLE_MS` (10 s) **by itself**: the pause timer
  raises a signal that `ucitaj` reads, so the scene's effect runs once more even when no snapshot arrives (a quiet classroom still
  gets the vector); at most one attempt per pause, a new error starts a new pause, and after success nothing repeats (no loop). The cache has no bound (the slides this window has seen).
  **The phone gets none of it:** `javno/` does not import `potezi-crteza`, `uzivo.models` only `import type`s `Potez`, and
  `NIZOVI_CRTEZA` (`e2e/nizovi-editora.ts`) is checked in `lenji-formule.spec.ts` (build) and `uzivo-javno.spec.ts` (network).
  **Known limitations:** an ISCRTAJ that started over the image before the strokes arrived (group 0 of a slide whose strokes were
  not prefetched, e.g. a late-opened window or a GET slower than → after PRIJAVA, which otherwise prefetches the first slide; or a
  click right after entering) finishes as BRISANJE over the vector: the content stays the same element on purpose, so the running
  animation is neither cut nor restarted; the next run draws stroke by stroke. Within one group the content box and the stroke
  paths of the same layer are separate targets and are not chained: a FADE IZLAZ (the layer's first animation, `fill: both`)
  keeps the content at `opacity: 0` until the group ends, so a following ISCRTAJ ULAZ of the same layer in the same group is
  invisible and the whole drawing appears only at the end of the group (`cancel`); the other way round, after an ISCRTAJ IZLAZ
  (paths held at `opacity: 0`) an ULAZ of the same layer in the same group shows nothing until the group ends. The combination
  is rare, and phase 4 already had the same pattern (two animations of different properties on one target, e.g. FADE IZLAZ then
  BRISANJE ULAZ).
  E2E: slide 105 of run 7 (`uzivo-izvodjenje.json`) and slide 53 of presentation 5 (`prezentacije.json`) carry CRTEZ `crtez2` with 2
  invented strokes and one ISCRTAJ KLIK of 3000 ms; `MockIzvodjenje` strips strokes from the snapshot like the server,
  `GET slajdovi/:id/potezi` answers from the fixture, `MockApi.brojZahtevaPoteza` counts requests; `uzivo-platno.spec.ts` (block
  "5b": vector from exactly one GET, second stroke's delay = first's delay + duration; 500 -> image and no second request within
  the pause, waited on the 500 response itself (the image is also shown while the request runs); after the pause the request
  repeats by itself, with no new snapshot (`page.clock.fastForward`), and the vector appears; editor without any GET).

### Crtanje u izvođenju (drawing over slides, lecture board)

Spec `docs/superpowers/specs/2026-11-23-crtanje-uzivo-design.md` and plan `docs/superpowers/plans/2026-11-23-crtanje-uzivo.md`
(deploy repo; the plan's "Dopune" and contract win over the spec). Code in `features/uzivo/crtanje/` (no `data-access/`, so
`features/predavanja` and `features/podesavanja` may import it under `gfs/granice-featurea`); **`javno/` imports none of it**.
- **Model** (`crtanje.models.ts`): a drawing belongs to a page = slide + background (`KljucStrane {slajdId, pozadina: SLAJD | BELA}`;
  the lecture board is `{null, BELA}`), elements `{tip, boja, debljina, tacke}` in scene units 960 x 540, 7 tools (`ALATI`, keys
  `1`-`7`), 6 colours, 3 widths. `geometrija.ts`: SVG paths of every type (pencil as midpoint quadratics, arrow = shaft + filled head,
  Shift = square/circle/45°), normalisation to one decimal and the server limits (2000 elements, 1 MB, pencil split above 5000
  points); `istorija.ts`: undo/redo per page (100 steps, "Obriši sve" is one undoable step).
- **Console side** (`crtac.ts`, `Crtac`): pages in memory, `upis-strana.ts` writes the whole page (`PUT izvodjenja/{id}/crtezi/strana`)
  one request at a time, only the latest per page (400/404/410 final, others retried after 3 s; "Nije sačuvano" while pending).
  `NastavnickoStanje.crtez` (`{slajdId, pozadina, verzija}`, optional, last field) says which page is on the projector: a new page
  is loaded once (no drawing until it arrives), a higher server `verzija` without own pending write means another console (phone)
  drew, so the page is reloaded and its history reset.
- **Channel between windows** (`kanal-crtanja.ts`, `BroadcastChannel('gfs-crtanje-<id>')`, board `gfs-tabla-<id>`): console sends
  `puls` every 2 s, `strana` (whole page + confirmed `verzija`), `uToku` (stroke in progress, once per frame), `alati`; audience
  sends `trazi`. Audience side `gledalac.ts` (`Gledalac`): while a pulse arrived in the last 5 s the drawing comes only from the
  channel (no flicker back while a PUT is in flight); without it from the server (snapshot `crtez` change, reconnect, return
  from sleep); an older `verzija` never replaces a newer one.
- **Scene** (`pages/publika-scena.component.ts`, inputs `crtez`, `alatiCrtanja`): `crtanje/sloj-crteza.component.ts` (SVG
  over the slide wrapper, below the QR/rank layer and the B/W screens) only on `NORMALAN` + `SLAJD` for the current slide, and inside
  the white screen for the `BELA` page (the "Beo ekran" label hides when the white page has a drawing); the outgoing slide of a
  transition keeps its drawing. The audience tools strip (`[data-crt-pub-alati]`) shows only while the console draws and the
  teacher turned on "Publika vidi alate" (eye; default off).
- **Console** (`pages/konzola.page.ts`): header buttons "Bela pozadina" (`W`, `EKRAN_BEO`) and "Crtaj" (`D`; X while drawing).
  Drawing replaces the body with `crtanje/raspored-crtanja.component.ts` (tools column, colours/undo/redo/clear/eye bar, the
  largest 16:9 scene with `povrsina-crtanja.component.ts`: pointer events with coalesced points, one pointer, palm rejection,
  pointer capture; "Ranije ovde" on the right); the header stays. Exit: `D`, `Esc` (first cancels a stroke in progress) or X.
  No drawing on PRIJAVA/KRAJ (button `aria-disabled`; a console already drawing keeps the layout with an inactive surface and a
  note); entering drawing or the first touch on a black screen turns `CRN` off. Narrow console (< 600 px): bar, scene, tools in a
  row below it, then the usual bottom nav. Default colour red, width 6.
- **Earlier drawings** (`ranije.ts`, `GET izvodjenja/{id}/crtezi/ranije?slajdId=`, once per slide): chip "Ranije si na ovom slajdu
  crtao" under the console preview enters drawing; `ranije-panel.component.ts` thumbnails ("grupa · datum") add the old elements
  to the current page as one undoable step. Settings → Uživo (`/podesavanja/uzivo`, `features/podesavanja/pages/uzivo-podesavanja.page.ts`)
  switches it per browser (`ranije-podesavanje.ts`, `localStorage` `gfs.ranije-crteze.v1`, default on); off = no chip, no request.
- **Run overview** (`/izvodjenja/:id/pregled`): card "Crteži" (`crtezi-izvodjenja.component.ts`, also when results were not kept)
  with thumbnails of non-empty pages (`slicica-crteza.component.ts`: slide with all steps revealed, or white) in slide order,
  "Slajd N" / "Slajd N, bela pozadina" / "Obrisan slajd"; click opens a large view dialog. No card without drawings.
- **Lecture board** (`features/predavanja`): "Tabla" next to "Pokreni prezentaciju" on a live lecture opens `predavanja/:id/tabla` in a
  new tab (`pages/tabla-predavanja.ts`, one lazy `loadChildren` entry `tabla.routes.ts` because of the initial budget): header
  "Tabla · <predmet>, predavanje <datum>" (`ui/tabla.ts`), "Otvori Ekran" (`P`, `data-otvori-ekran`: opens or only focuses the
  lecture Ekran in window `gfs-publika`), "Skloni sa Ekrana" / "Prikaži na Ekranu" (`data-na-ekranu`, `aria-pressed`; the board
  reports `{tip: 'tabla', prikazana}` on the Ekran channel through `core/ekran/javljanje-ekranu`, `prikazana: false` on `pagehide`
  and destroy), "Otvori na monitoru", "Ceo ekran" (`F`); white page and drawing at once, keys `1`-`7`, `Ctrl+Z`/`Ctrl+Y`, `Esc`
  cancels a stroke. No STOMP: `GET/PUT predavanja/{id}/tabla`. The audience `predavanja/:id/tabla/publika` (`pages/tabla-publika.ts`,
  reads `:id` from the parent route, or the input `predavanjeId` inside the Ekran; the route stays for an old open window) uses the
  channel while the board's pulse arrives, otherwise asks `GET ?posle=<verzija>` every
  3 s while visible (204 = unchanged) and at once after sleep. The lecture page shows "Tabla sa ovog časa" (`ui/tabla-casa.ts`) when the
  saved board is not empty (re-read when the tab is shown again); its link reopens the board, also on a finished lecture.
- **Keys** (`tastatura.ts`, help `pages/pomoc-precice.dialog.ts`): `D` = drawing (console only; the audience ignores it),
  `Shift+D` = Detalji (was `D`), `Shift+M` = phone view (was `M`; plain `M` does nothing), `R` = repeat question only when pressed
  twice within 2 s, in the console too (`DvaputR`; a hint "Pritisni R ponovo…"); the console's "Ponovi" button keeps its confirm.
  Console buttons with a long key (`Space`, `Shift+…`) show it as `⇧R` (`prikazTastera`; `aria-keyshortcuts` keeps the full name)
  floated in the label's top-right corner, so it never covers the label and buttons do not grow: the console at 1366x768 must not
  scroll, otherwise the classic scrollbar narrows the columns and `e2e/uzivo-formule-tekst.spec.ts` (konzola 1366) fails.
  While drawing, `tasterCrtanja` (after the `G` mode) takes `1`-`7`, `Ctrl+Z`, `Ctrl+Y`/`Ctrl+Shift+Z` and `Esc`; other shortcuts work as before.
- **Budgets:** new CSS lives in component styles (the `.uz-pomoc*`, phone-dialog and screen-choice rules moved out of the global
  `uzivo-izvodjenje.css` to make room); initial closure 799 497 B after this feature (`e2e/lenji-editor.spec.ts`, limit 800 000).
- **Tests:** Vitest for geometry, history, writer, `Crtac`, `Gledalac`, earlier drawings, scene, console, keys, board pages and the
  setting; e2e `e2e/uzivo-crtanje.spec.ts` (console + audience in one context through the real `BroadcastChannel`, W and back,
  chip and panel, setting, overview card, lecture board in a new tab with its audience popup and the 3 s poll). The mock keeps pages
  in `MockIzvodjenje.crtezi`, the board in `MockApi.table`, earlier drawings in `MockApi.ranijiCrtezi`, and now supports
  `EKRAN_BEO`/`EKRAN_CRN` with `bela_slajd_id`; `mock.instaliraj(page.context())` covers tabs and popups the page opens.
  `pristupacnost.spec.ts` checks the drawing console, board, board audience, lecture thumbnail, overview card/dialog and Settings → Uživo.
