# Uživo editor: slojevi, oblici, slike, pretvaranje u platno i MCP verzije
Pročitaj kad: radiš na editoru platna (faza 4a: slojevi, oblici, slike, osobine, undo), pretvaranju INFO slajda u platno (5c) ili sukobima verzija kad Claude menja otvoren slajd.

- **Slide editor, part 4a (phase 4: layers, shapes, images, properties, undo):** `editor-platna/` is the canvas editor
  of a PLATNO slide. The editor page renders it only inside `@defer (on immediate)` (one instance per slide, `@for ... track
  kljuc` (since 5c `kljuc:tip`, later plus `obnova`)), so it is a lazy chunk: nothing outside `editor-platna/` imports it statically, and the host attribute
  `data-oznaka="gfs-editor-platna"` (`OZNAKA_EDITORA_PLATNA` in `oznake.ts`) marks the chunk. `e2e/lenji-editor.spec.ts`
  (no browser, over `dist/`) checks it with the helpers of `e2e/chunkovi.ts` and records sizes as test annotations
  (`velicina`): the initial closure (scripts and `modulepreload` of `index.html`, everything they import statically, plus
  the global stylesheet once) has no editor string from `e2e/nizovi-editora.ts` and stays <= 800 000 B (`BUDZET_POCETNO`,
raised by 5 kB for the teacher session, see `docs/agenti/prijava-i-moodle.md`, and to 800 000 B for release tracking, see `docs/agenti/dizajn-rute-i-csp.md`); the editor page
  file (contains `uz-ed-zaglavlje`) <= 215 000 B; the editor's own closure (its closure minus initial and page closure)
  <= 450 000 B and <= 140 000 B gzip since 4b (it carries ProseMirror, the text editor of F12; 4a alone was
  <= 160 000 B). Public routes load none of it (`e2e/javna-mreza.ts` also checks every JS body for those strings).
  `PlatnoEditorStore` (per editor instance) holds the document, selection, hidden-in-editor layers, the active panel and
  the undo history (`Istorija`, 100 steps, same-key edits within 1 s merge; the history dies with the instance, so it is
  per slide and survives a draft getting its real id). A mouse gesture changes the document at most once per frame
  (`PoKadru`) and is one step on `pointerup`; Esc cancels it. After every recorded change the store calls its output
  **synchronously** (`postaviIzlaz` -> `EditorStore.izmeniPlatno(id, platno)`, which keeps the notes of the slide's last
  local command); the open gesture is flushed into the document through `EditorStore.registrujPraznjenje` before every
  save (`sacuvajOdmah`, `sacuvajSve`, `sacuvajPreIzlaska`, page `beforeunload`), on destroy, and (since 4b) in
  `EditorStore.izaberi` before `posaljiOdmah` of the slide being left. The PLATNO slide form only
  edits notes: the page always takes `platno` from the store (`izmenaForme`), never from the form. A new PLATNO slide is a
  front-end document (`data-access/platno-novo.ts`: empty, or title and body from the theme) and is sent at once.
  `data-access/platno-provera.ts` mirrors the server's `PlatnoPP` (limits, rounding, 1 MB): `greskeSlajda` checks only
  the cheap counts (the slide list runs it on every change), `greskeSlajdaZaSlanje` is the full check, called only right
  before a request. `EditorStore` registers in `RegistarCuvanja` as `prezentacija-<id>` with its **own** request counter
  (decremented unconditionally in `finalize`); writes after leaving the editor (including a draft edit that arrived while
  its POST was running) go through the closed session, and a failure off screen is a global message with group
  `'uzivo-cuvanje-pri-izlasku'`. Shortcuts (`tastatura-platna.ts`) work only while focus is on the canvas frame
  `.uz-ep-platno` (`role="group"`), never in inputs, tabs, menus or overlays; the exception is undo/redo (Ctrl+Z,
  Ctrl+Shift+Z, Ctrl+Y): the editor root (`app-platno-editor` host `keydown`) handles them anywhere in the editor (panels,
  toolbar, after a colour or switch change) with the same `uPoljuZaUnos` filter, and the frame leaves them to the root (no double undo); the only
  exception is a closed `mat-select` (`zatvorenIzbornik`): the root takes undo/redo there in the **capture** phase and
  stops propagation, because a closed select sends Shift+letter (also with Ctrl/Meta) to its typeahead, so Ctrl+Shift+Z
  would pick an option starting with "Z". Ctrl+S is handled before that
  check and still reaches the page; letters come from `key`, `[`/`]` from `code`. Inserting a layer focuses the frame. The
  keyboard path: select in the "Slojevi" panel, Shift+Tab to the frame, arrows; exact values in the "Svojstva" number
  fields. Row buttons of "Slojevi" keep fixed labels with `aria-pressed` and get the layer name through
  `aria-describedby`. Buttons that keep focus while disabled use `disabledInteractive`, which does **not** block the click on
  a `<button>` (Material blocks only `<a>`): every such handler checks the same condition as its `[disabled]` first and does
  nothing (toolbar, table panel, Pregled, animation list, page actions, import dialog; e.g. "Obriši red" over all rows must not
  report the 2880 limit, a grey "Poništi" must not end a text session); `disabledInteractive` without `[disabled]` is
  pointless. Locked layers can be selected (click, panel) and reordered but not moved, resized or deleted, and
  Ctrl+A skips them (and hidden ones); hiding is editor-only (not saved). Layout: the panels (280 px) sit right of the canvas
  when the editor is at least 760 px wide (container query `uz-ep`); then the canvas and the tab header are sticky at
  64 px (below the shell's 56 px sticky top bar; the header rule is global in `uzivo-editor.css`), so scrolling through a
  long panel keeps both on screen. For a PLATNO slide the slide list is 200 px, so this holds from a 1366 px window with
  the side nav (1366: canvas ~526 px, 1440: ~600 px); at 1280 the editor is 736 px and the panels go below a full-width
  canvas, as on a phone. `platno-prikaz`
  caches the prepared view per (layer object, index) in a `WeakMap`, so moving one layer rebuilds only that layer. Slide
  list thumbnails are `@defer (on viewport)` and `inert`. Two tabs editing the same slide: the last `PUT` wins (`verzija`
  catches only Claude's writes, see "Claude changed an open slide"). E2E: `e2e/uzivo-editor-platna.spec.ts` (mouse, keyboard only, image upload, undo per
  instance and from a panel, last `PUT` after Ctrl+S carries both canvas and notes with the page clock paused so the
  debounce cannot send it, layout at 1280/1366/1440/390 px), editor panels and the colour popover in `pristupacnost.spec.ts`.
- **Convert to canvas (phase 5c; backend unchanged).** The INFO form has "Pretvori u platno" (`SlajdFormaComponent.pretvori`)
  and the page's `pretvoriUPlatno` turns the slide into PLATNO with **one** `izmeniSlajd` (`PUT` after 800 ms or Ctrl+S). The
  conversion is the pure function `data-access/pretvori-u-platno.ts` (`infoUPlatno`, plan decisions 20-21: `marked` lexer plus the
  phase 4 factories), loaded only through a dynamic `import()` on click (its own lazy chunk, 7 173 B / 3 288 B gzip on 2026-10-15, including the loss texts
  `OPISI_GUBITAKA`; the page file did not grow, `platno-novo` moved into a chunk shared by both; `lenji-editor.spec.ts` checks
  that the chunk is only imported dynamically and is outside the initial and page closures). Title -> TEXT `s1` (40 pt bold like the INFO title, theme title font and colour, same scale rule as the body), Markdown -> TEXT `s2` (lists
  with levels, markers in the theme's first accent like `li::marker`, numbering from `start` clamped to the server's 1-9999; a
  numbered list gets a hanging indent from its widest number (`visecaZaBroj`: 36 for one digit, 54 for two) instead of the editor's
  18, otherwise the number touches the text; bullets keep the phase 4 rule `18 + 36 * level` / -18; bold, italic, strike, code in Cousine, headings, line breaks; `okvir.skala` 0.25-1 for long
  text), image -> SLIKA `s3` (right column of 320 next to text, otherwise the whole area, contain; natural size through the token
  `ui/dimenzije-slike.ts` `DIMENZIJE_SLIKE`, waited for 3 s at most, 1600 x 900 when it cannot be measured), notes stay, `postepeno` -> one KLIK FADE per
  top-level list item (so the step count equals the INFO slide's), `$` stays text (INFO reads no formulas). **Lost** (`Gubitak`,
  texts `OPISI_GUBITAKA`): link addresses, images inside the text, tables (rows with tabs), horizontal rules, quotes (indented
  italic), and very long text (letters shrunk). Colours and fonts are resolved at conversion (phase 4 factories), so a later theme
  change no longer recolours the slide (an INFO slide follows the theme); the full list of known limitations is in the PR of 5c. **`ConfirmDialog` only when something is lost** (list of losses); a document
  `greskePlatna` (= `proveriKaoServer`) would reject (e.g. more than 400 list items with "Otkrivaj stavke") is not applied:
  a message with the server's reason, the INFO slide stays; an exception (or a chunk that does not load) goes to `ErrorHandler`
  with a message. After every conversion the 6 s snackbar "Slajd je pretvoren u platno." (group `uzivo-pretvori`) has
  **"Poništi pretvaranje"** (not "Poništi", which is the canvas toolbar's undo): `isprazni()` first (an open text session or
  gesture of the canvas editor goes into the document), then a second `izmeniSlajd` with the INFO command from the moment of
  conversion (title, text, image, `postepeno`, unsaved form edits) plus the notes as they are now; the image keeps its real name
  in the local view (`izmeniSlajd(id, cmd, slika)`). Canvas edits made in those 6 s are lost by design. One conversion per slide
  at a time (`pretvaranja`, from the click to confirm, cancel or error), so a double click never opens a second dialog; after the
  chunk wait the handler reads the slide again from the store (edits typed meanwhile, a draft that got its real id) and does
  nothing if it is no longer INFO or the editor was left; "Poništi pretvaranje" after leaving the editor only says that it is too
  late (the store is destroyed and no longer saves). Focus never falls to `body`: after the conversion it goes to the selected
  slide in the list (as after the PPTX import), after undo to "Pretvori u platno" of the new form (only while that slide is
  still selected). The middle column uses `@for ... track kljuc(id) + ':' + tip + ':' + obnova`, so a type change or a read from the server
  builds a new form and canvas editor (the form builds its controls once). `obnova` must stay a field of the `izabraniNiz` item: `@for` computes
  the key of the old item only while comparing, so a global signal in the track expression gives both items the same key and reuses the view.
  E2E `uzivo-pretvori.spec.ts` (list with steps by keyboard, link with
  Odustani/Pretvori, focus after both, exact `PUT` counts), form and dialog in `pristupacnost.spec.ts`.
- **Claude changed an open slide (`SlajdDetails.verzija`).** Only Claude's MCP writes raise `verzija`, never the teacher's `PUT`, so the save pipeline stays
  `switchMap` and there is no polling. Every `PUT slajdovi/{id}` carries the `verzija` of the slide in the store (`saVerzijom` at the `PUT` boundary, missing = `null` = no check);
  `slajdUCmd` stays without it, so `POST`, import and duplicate cannot send it. A difference is 409 with `reason` exactly `Slajd je u međuvremenu izmenjen.` (`jeSukob`):
  the slide goes to `EditorStore.sukobi` (separate from `greska`, which the next successful save of another slide clears; `zavrsi` restores `porukaSukoba`) and is never sent
  again, not on an edit, not on leaving; other slides keep saving. The page shows the strip `[data-sukob]` with "Učitaj ponovo": `sacuvajOstale()` saves the other
  slides first (a new conflict or an invalid slide stops it and discards nothing), then `ucitaj` drops the local edits of the conflicted slides only and raises `obnova`, which
  rebuilds the form and canvas of the selected slide, conflicted or not (a stale form with the new `verzija` would overwrite Claude's edit). `sacuvajSve()` fails with the conflict
  text instead of hanging, so Pokreni, Dupliraj and the imports stop. Leaving is not blocked: the guard asks with the conflict text and `sacuvajPreIzlaska` skips the slide.
  Known narrow race: edits to other slides typed while the reload `GET` runs are lost with it. E2E `uzivo-editor-sukob.spec.ts`.
