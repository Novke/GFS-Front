# Uživo: arhitektura, PLATNO slajd, konzola, daljinski i moderacija
Pročitaj kad: radiš na features/uzivo data-access/ui/javno granicama, prikazivanju rezultata, PLATNO slajdu (faza 1), konzoli, daljinskom, moderaciji ili PowerPoint kalibraciji rendera.

- `data-access/`: `uzivo.models.ts` (mirrors the backend DTOs), `prezentacije.api.ts`, `izvodjenja.api.ts` (teacher;
  every request is `LOCAL_ERRORS`, because every uživo caller shows its own error), `stomp.ts`, `sat.ts` (server clock
  offset), `editor.store.ts`, `izvodjenje.store.ts`, rules (`slajd-pravila`, `izvodjenje-pravila`). Only uživo uses them.
- **Question results** (`ui/rezultat-prikaz.component`, the same component on the projector (`javniRezultat`), in the console
  (teacher `rezultat`, `kompaktno`) and in the run overview): options (A/B/C/D) are bars with count and percent; free entry is shown
  as **chips of the entered answers** like the Zadatak slide (`ui/cipovi-odgovora.component`, shared with `zadatak-rezultat`): BROJ
  always (no median since 2026-10-28; every distinct value with all decimals through `tacanBroj` plus the unit, because the server
  groups exactly equal values and rounding would show two different answers as one) and KRATAK_TEKST when the question has accepted
  answers (`prihvatljiviOdgovori`, whatever `tekstPrikaz` says). Open KRATAK_TEKST (no accepted answers) keeps the word cloud or the
  list (`tekstPrikaz`, `vrstaRezultata`); BROJ without a correct value (estimate) shows neutral chips. Chips are neutral until
  correctness is visible (`Rezultat.tacnih !== null`, server rule: public result only after `TACAN` on a closed question); then the
  correct ones come first with ✓, the wrong ones with ✗, and a chip "niko" with the correct value from the question when answers exist
  but nobody had it (`cipoviRezultata`). At most `MAKS_CIPOVA` = 30 chips plus "+N drugih (M)", correct ones are never cut
  (`ograniciCipove`); on the projector the font follows `data-gustina` (`gustinaCipova`, `min(cqw, cqh)` in `uzivo-tokeni.css`).
  Whenever `tacnih` is set and there are answers, a line "✓ Tačno x od y · N %" (`tacnihTekst`) sits above every result type (options
  included); the overview turns it off (`[prikaziTacnih]="false"`, its round header already says "tačnih N %"). Inputs: `rezultat`
  and `pitanje` (`OpisPitanja` = `tekstPrikaz`, `jedinica`, `prihvatljiviOdgovori`, `brojTacno`; `PitanjeDetails` and
  `PitanjeSnimak` both fit). Chip styles live in the lazy chip component, not in the global CSS; a parent enlarges the correct chip
  with `--uz-co-tacno-f` and centers with `--uz-co-poravnanje`. The question form notes under "Rezultati na projektoru" that cloud and
  list apply only without accepted answers.
- `ui/`: shared views (slide, options, results, ranking, timer, QR); `pages/`: list, editor, runs, overview, audience
  (`publika`), console (`konzola`); `javno/`: the student pages (`uzivo-kod.page`, `uzivo-student.page`, `student.store`,
  `javno.api`); `uzivo-putanje.ts`: the only path builders; `uzivo.routes.ts`: route children.
- Layouts (paths unchanged since the first release, they may be printed as QR codes): `prezentacije`, `prezentacije/:id`,
  `prezentacije/:id/izvodjenja` and `izvodjenja/:id/pregled` in the shell; `izvodjenja/:id/publika|konzola|daljinski` and the
  lecture board `predavanja/:id/tabla` and `predavanja/:id/tabla/publika` (see `docs/agenti/uzivo-crtanje.md`) and the lecture Ekran
  `predavanja/:id/ekran` (see `docs/agenti/cekiranje-i-ekran.md`) in `ProjectorLayout`;
  `uzivo`, `uzivo/:kod` in `PublicLayout`. The last two layouts get `data: { celaStrana: true }` (no
  content frame), because these pages draw the whole screen themselves. `daljinski` also gets `pratiRezim: true`
  (`ProjectorLayout` then drops `.rezim-dan`, so the phone follows day/night); projector and console stay day.
- `javno/` may import exactly: `uzivo-putanje`, `data-access/uzivo.models`, `data-access/stomp`, `data-access/sat`,
  `data-access/razlog-greske`, `ui/format`, `ui/markdown`, `ui/opcija-oblik`, `ui/rang-lista.component`,
  `ui/tajmer.component`, `ui/tekst-formule.component`, `ui/tekst-formule` (and `lazni-sat.testing` in specs). Never `prezentacije.api`, `izvodjenja.api`, the stores,
  `pages/` or `core/state`. After touching `javno/` or the routes, check that `uzivo/<kod>` makes no `/api/` call outside
  `/api/public/` (`e2e/uzivo-javno.spec.ts` checks it with a fake STOMP broker; the wrapper's `staging/e2e/uzivo_e2e.py`
  against a real backend).
- **PLATNO slide (phase 1 of the slide builder):** a slide of type `PLATNO` carries a layer document `platno`
  (`data-access/platno.models.ts`, mirrors the backend; fonts from the same catalogue as `PlatnoPP.FONTOVI`).
  `data-access/platno-koraci.ts` holds the pure step logic: `stanjeSlojeva` (visibility of every layer at step k),
  `grupaZaKorak`, `animacijaPrelaza` (which animations play for a transition; only `k-1 -> k` on the same slide and
  entering forward, group 0; anything else draws the exact state without animation). `ui/platno-prikaz.component.ts`
  is a DOM renderer (`data-sloj`/`data-pasus` attributes, `platno.css`, text through `ui/platno-tekst.ts`), animations
  through the Web Animations API; a new instance per slide, and a fast second click cancels the running animations and
  jumps the previous group to its end state, so no layer stays hidden or transparent. Keyframes never animate `visibility`:
  each target gets inline `visibility: visible` while its group runs and has it reset explicitly after `cancel()` (Chromium
  can otherwise keep a stale inherited `visibility` after fast steps; e2e `uzivo-platno.spec.ts` "brzi koraci"). `ui/teme.ts`: 6 themes (the sixth, FAKULTET, has a left strip with the faculty mark and a title rule for INFO, PITANJE and ZADATAK slides, never PLATNO; the strip rules live in the `styles` of `slajd-prikaz`, not in the global `uzivo-tokeni.css`, which is part of the initial bundle; `TemaOpis.traka`/`linijaNaslova` are optional and `promenljiveTeme` emits them only when present; mark `assets/images/gfs-znak-beli.png`); an
  unknown or missing `tema` means NACRT; the NACRT title is ink, and `teme.spec.ts` checks WCAG AA contrast of every
  theme. Fonts of the canvas: `ui/platno-fontovi.ts` plus `src/styles/_fontovi-platna.scss` (fontsource, OFL: Carlito,
  Caladea, Arimo, Tinos, Cousine, IBM Plex Sans/Mono, Atkinson Hyperlegible; `font-display: block`). `ui/preducitavanje.ts`
  waits for the fonts of the first snapshot (3 s at most) and preloads the images of the next slide (failed loads are
  not cached). `publika-scena` counts reconnect epochs: no animation right after a reconnect or a late-opened window; it records every
  snapshot as "previous" (PRIJAVA and KRAJ too, through an effect), so → from PRIJAVA to the first slide plays group 0.
  Editor: a PLATNO slide has no side preview any more; steps and animations are watched in the editor's "Pregled" mode
  (part 4b). The form of a PLATNO slide edits only the notes; the theme is a presentation setting in the page's settings panel
  (`podesi({ tema })`, radio; a note below it says that changing the theme does not recolour existing layers).
  **`PUT /slajdovi/{id}` of a PLATNO slide must send `platno` back unchanged** (the page always sends the store's
  `platno`, never the form's (`izmenaForme`), and `slajdUCmd` copies it from the slide; omitting it wipes the layers). **`javno/` imports none of this** (no `platno.*`, `teme`, `platno-*`, `preducitavanje`; `uzivo.models`, which `javno/` may import, only `import type`s `platno.models`, erased at compile time, so no platno runtime code reaches public routes): the
  phone never gets the canvas and loads no canvas fonts (`e2e/uzivo-javno.spec.ts` checks it); e2e `uzivo-platno.spec.ts`.
  - **Question with an image: large layout (`slikaVelika` in `slajd-prikaz`).** A PITANJE slide with an image and no shown result gets the image over most of the slide (grid: image row, then a compact row) when the question is BROJ, KRATAK_TEKST or SKALA (the input description shrinks to a small pill in the corner, `PitanjePlociceComponent` input `sazeto`, the correct answer sits in the same row), or has 1-6 options each of at most 16 characters (all tiles in one row under the image, `--uz-n` columns). Anything else keeps the old two-column layout (image left, tiles right). The phone never shows this. The rules live in component `styles`, not in the global CSS (initial bundle budget). e2e `uzivo-platno.spec.ts` "slika preko većeg dela slajda".
- **Console and remote (phase 3 of the slide builder):** the console (`konzola`) shows the position with the step ("korak k/n"
  from the server's `korak`/`brojStavki`, never from `brojKoraka`), `sledece-panel` (state after the next click; on a
  question in CEKA/OTVORENO the action plus "Zatim:", pure function `sledeciKlik` in `izvodjenje-pravila`),
  `beleske-panel` (notes with A-/A+, `pre-wrap`, long words break, scroll back to top on a new slide) and
  `vreme-izvodjenja` (stopwatch and clock). The size of the notes is one `PreferencesStore` setting `velicinaBeleski`
  (14-40 px, default 18), shared by console and remote. `data-access/stoperica.ts`: pure stopwatch from the server's
  `NastavnickoStanje.pocetakMs` (needs backend `pocetakMs`) on server time (`sat.sada()`), pause/reset local to the
  window but kept in `sessionStorage` (`gfs.uzivo.stoperica.<id>`), reset undone through "Poništi". The console's
  "Telefon" dialog shows the QR of the remote (toggle "Cela konzola").
  `izvodjenja/:id/daljinski` (`daljinski.page`): Nazad/Napred (each half the width, at least 25% of the screen height),
  notes, question controls, no `ZAVRSI` and no keyboard shortcuts. `data-access/dodir.ts`: a second tap of the same button
  within 300 ms is dropped (`performance.now()`), plus `vibriraj`. `data-access/budan-ekran.ts`: Screen Wake Lock,
  requested again on every return to the page, released on end/destroy; a visible warning when missing or refused. A
  command error shows in a `role="alert"` bar on the phone; 410 shows "Izvođenje je završeno.". Waking up:
  `data-access/povratak.ts` `pratiPovratak` calls the store's `posleVracanja` (always `GET stanje`, after >= 5 s hidden
  or `online` also `ponovoPovezi`, which drops a half-dead socket at once); while STOMP is not connected the remote polls
  `GET stanje` every 5 s (page visible only). Console and audience wake up the same way.
  **The remote is not a public route:** it stays behind basic-auth (the phone asks for user and password once, in the
  browser); it uses only the existing teacher API and STOMP `/api/ws`, and `javne-putanje.spec.ts` checks that the public
  regex does not cover it. E2E: `e2e/mock-izvodjenje.ts` (state machine of run 7, fixture `uzivo-izvodjenje.json`, routes
  `GET stanje`, `POST komande` and `GET slajdovi/:id/potezi` in `MockApi`), `e2e/lazni-stomp.ts` (fake STOMP broker over `page.routeWebSocket`, also
  used by `uzivo-javno`), `e2e/uzivo-nastavnik.ts` (teacher broker, Wake Lock stub), specs `uzivo-konzola` and
  `uzivo-daljinski` (360 x 740 long notes, double tap, 409/410/aborted command, sleep and wake).
- **The canvas renderer intentionally follows PowerPoint** (calibrated in F19 against PowerPoint's PDF export; measured on
  Linux Chromium), not CSS defaults. A future slide editor must not "fix" these back: `ui/platno-metrika.ts` (`METRIKA`, the
  only place for these values) has no space-before on the first paragraph of a text box (`razmakPrePrvogPasusa: false`) and
  puts the whole extra line spacing above the baseline (`razlikaProredaIznad: 1`; measured for 85-100%, spacing above 100% is
  extrapolated); `platno.css` sets `text-rendering: geometricPrecision` on the whole canvas (exact glyph widths, otherwise
  lines wrap differently than in the PDF); `roundRect` radius is 16.667% of the shorter side; the arrowhead size comes from
  LibreOffice oox (`VRH_STRELICE` in `platno-prikaz.component.ts`), not measured; a highlighter drawing (`rasterOp` `maskPen`,
  `uvoz-pptx/crtez.ts`) gets 50% opacity like PowerPoint's PDF export. `ui/platno-tabovi.ts` measures every paragraph with a
  tab after drawing (tab stops as in PowerPoint; CSS `tab-size` differs), so tab paragraphs use `uz-pl-tab` spans.
- Styles are global (`uzivo-tokeni.css`, `pages/uzivo-editor.css`, `pages/uzivo-izvodjenje.css`, `javno/uzivo-javno.css`,
  `@use`d from `src/styles.scss`; class prefix `uz-`), so components stay under the style budget. Exception: rules only a lazy
  teacher screen needs (the transition wrappers of `publika-scena` and the preview dialog) go into that component's `styles`, so
  the initial bundle (and the phone, which loads the global stylesheet) does not carry them. Colours only through
  tokens; projector, console, editor preview and student pages are always day (`rezim-dan uz-dan`: `uz-dan` re-sets the
  text colour, which is inherited as a computed value). The black/white screens (keys B/W) are deliberately pure black and
  white (W is also the white board for drawing, see `docs/agenti/uzivo-crtanje.md`). Destructive Material buttons use `.uz-opasno` (M3 ignores `color="warn"`); confirmations use the shared
  `ConfirmDialog`, and the editor's leave guard is the shared `unsavedChangesGuard` (`tekstNapustanja` gives its text).
- Zoneless: all state is signals (STOMP messages go through `patchState`, the timer interval sets a signal). Component
  specs that render Material form fields under `saLaznimSatom` provide `MATERIAL_ANIMATIONS` with
  `animationsDisabled: true`, otherwise MatFormField leaves 300 ms timers behind.

### Moderacija uživo (console menu, phone mute, card flags)

Spec `docs/superpowers/specs/2026-11-18-moderacija-uzivo-design.md` (deploy repo); backend V25.
- **Console:** every row of `UcesniciPanelComponent` has a menu button `[data-moderacija]` (more_vert, `MatMenu` with `matMenuContent`):
  "Sakrij odgovor" / "Vrati odgovor" (only when the round is KRATAK_TEKST, `tekstRunda` from `RangKonzolaComponent`, and the row has an answer),
  "Utišaj pitalice", "Utišaj pitalice i zadatke", "Ukloni utišavanje", "Izbaci…". The panel emits one `moderacija` output (`Moderacija` union in
  `pages/ucesnici-panel.component.ts`), the card passes it on and `KonzolaPage.moderisi` calls the store (`izbaci(id, predavanje)`, `utisaj`,
  `sakrijUcesnika`). `IzbaciDialog` (alertdialog) offers "Samo iz ove prezentacije" and, only for a run with a lecture, "Do kraja predavanja";
  for a student it adds "Na kartonu studenta ostaje oznaka." (`UcesnikStanje.student`). A row with `oznacen` is orange (`uz-kon-ucesnik--oznacen`,
  `color-mix` of `--warn`), `brojOznaka > 0` shows "⚑ n" (`[data-oznake]`) and a muted participant a chip (`[data-utisan]`). Icons reuse existing
  ones (`pause`, `play_arrow`, `visibility_off`, `visibility`, `person_remove`) so the initial bundle does not grow.
- **Phone:** `javno/utisanje.ts` `porukaUtisanja(utisan, zadatak)`: `SVE` -> "…na pitalice i zadatke.", `PITALICE` -> "…na pitalice." only on a
  question. The question input is replaced by that message (`[data-utisan]`, `role="status"`); on a Zadatak screen with `SVE` the task stays visible
  and the input is locked. `StudentStore.ponovoUdji` is gone.
- **Student card:** `features/studenti/ui/student-ponasanje.component.ts` (`app-student-ponasanje`, after `app-student-nalog` on the profile):
  section "Ponašanje na času", hidden when the student has no flags, list `[data-oznaka]` with kind, date, subject · presentation and the hidden
  text, delete `[data-obrisi]` through `ConfirmDialog` (a 404 also removes the row). API `data-access/oznake-ponasanja.api.ts`. Specs that render the
  profile flush `api/studenti/{id}/oznake-ponasanja`; the e2e mock answers it with `[]`.
