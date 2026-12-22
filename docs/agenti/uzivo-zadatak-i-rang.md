# Uživo: Zadatak slajd i rang tačnosti
Pročitaj kad: radiš na Zadatak slajdu (banka faza 2, dodela varijanti, polja odgovora, rešenje) ili rangu tačnosti (leaderboard).

### Zadatak slide (banka phase 2)

Slide type `ZADATAK`: every phone gets its own random variant of a bank task, the console and projector show results per variant.
- **Editor:** `pages/zadatak-forma.component` + `pages/izbor-grupe.dialog` choose a node of the subject's PREDAVANJE bank through
  `core/api/banka-izbor.api.ts` (`CvorIzbora` over `GET banka/stablo`; `features/uzivo` never imports `features/banka/data-access`,
  `gfs/granice-featurea`), with timer and "broj različitih" (empty = all active). Warnings come from the server
  (`ZadatakSlajdaInfo.upozorenja`), the editor only shows them.
  The side preview and the slide list thumbnails show **one example variant** (`ZadatakSlajdaInfo.primerSvgId`, the SVG of the first
  candidate in draw order at the slide's level) instead of the plain description: `app-slajd-prikaz [primerZadatka]` ->
  `app-zadatak-prikaz [primer]`, only without run state. Only the editor sets it; the console's "Sledeće" panel never does (its
  screen is often mirrored to the projector), and the projector and phones never get the id (backend `ZadatakStanjeTest`).
- **Console / remote:** `pages/zadatak-panel.component` (count for the next opening, `BROJ_VARIJANTI` in CEKA, drawn variants with
  assigned/answered/correct), `Shift+R` = `RESENJE` (`tastatura.ts`; plain `r`/`R` stays `PONOVI`, so Caps Lock never shows the
  solution), the remote has the same toggle. A scored run (`PokreniCmd.boduje`) works with student login (the backend's
  `NalogIdentitet`): a phone without a student session goes to `nalog?nazad=uzivo/<kod>` and comes back; activities from a scored
  run (backend BE-8) are not recorded yet, so do not rely on it for grades.
- **Projector:** renders only `NastavnickiZadatak.javniRezultat` (`ui/zadatak-rezultat.component`, `ui/zadatak-prikaz.component`), whose
  numbers, correctness and solution follow three independent switches on the server; the console's `rezultat` is never on the
  projector. Two separate use cases (`PrikazZadatka`, chosen by `zadatak-prikaz.prikazRezultata`): results on (Space) and solution off
  = `odgovori`: no images, per variant only its name and per field the entered values as big chips (`app-cipovi-odgovora`, the same
  component as free-entry question results) in one wrapping row, most frequent
  first (`198 · 199 (2) · 51`, the count in parentheses only above 1), neutral until `TACAN`; then the correct value comes first, larger,
  with ✓ (a synthetic chip "niko" when nobody had it, so it is never lost behind wrong ones) and the wrong ones with ✗; variants nobody
  answered and paper variants are left out (one "Još nema odgovora." when none remain). Solution on (Shift+R), or only `TACAN` = `resenje`:
  task and solution images, the counters line and "✓ tačno: …", no chips; with both results and solution on the solution wins, and
  switching it off returns to the chips. Sizes are in `cqw` per column count (`kolone`). A field label is shown only when the variant
  has more than one field (`oznakaVidljiva`; old schemas and round snapshots carry "a) …" on single fields).
- **Phone:** `javno/zadatak-ekran` + `javno/zadatak-unos` (lazy, `@defer`) show the participant's own variant (`LicnoStanje.zadatak`:
  field labels through `oznakaNaTelefonu`: on a one-field schema a leading list marker `a) `, `(b) `, `1) ` is stripped, nothing else;
  SVG through `api/public/mediji/<own id>`, the fields of its schema), the outcome after closing, correct values only with `TACAN`
  and the solution only with `RESENJE`. They import only modules already allowed for `features/uzivo/javno` (the allow-list did not
  change). A scored run without a signed-in student (`prijavaObavezna && !prijavljenStudent`, or 403 on join) goes to
  `nalog?nazad=uzivo/<kod>`; after the code login `/nalog` returns to `uzivo/<kod>` (`javnoNazad`) and the phone joins under the
  student's own name without the name form (`e2e/nalog.spec.ts`, "bodovan uživo run").
- **Overview** (`pages/izvodjenje-pregled.page`): a ZADATAK round (`RezultatPitanja.zadatak`, `pitanje`/`rezultat` null) shows the group
  path, `app-zadatak-rezultat` (prikaz `sve`: images, solution, "tačno" line and the same compact chips, no bars) and the participants
  table (variant, column "Uneto" = what was entered per field from `UcesnikZadatka.uneto`, green with ✓ when correct and red with ✗ when
  not, `label: value` only for multi-field variants, `unetoUcesnika`; total). Round cards are
  keyed by slide id (`slajdId`, else the snapshot's `pitanje.slajdId` or `zadatak.slajdId`), never by group id.
- **Level (nivo, 1-3):** the slide form (`zadatak-forma.component`, `ZadatakSlajda.nivo`, `null` = all) has the shared `app-nivo` picker with
  "Svi" and the candidate count of every level (`ZadatakSlajdaInfo.brojAktivnihPoNivou`, also in the option's aria-label); the console
  panel (`zadatak-panel.component`, only in `CEKA`) picks the level for the next opening with `{tip:'NIVO', vrednost}` (`0` = all, `1..3`,
  `null` = as on the slide through the "Kao na slajdu (...)" button; the picker shows `nivoZaOtvaranje` from the server, so a 409 does not
  move it), and each drawn variant card shows its `nivo`; the overview shows the round level (`PregledZadatka.nivo`, only when `nivoi`
  is not empty, so a round from before levels shows none) and a level next to the participant's variant (`nivoi[varijantaId]`). No
  shortcut key: arrows on the radios are handled by the component (`SVOJA_TASTATURA` already skips `role=radio`). Phone and projector do not
  change (no level there).
- **Bundle budget exception:** the student page's static part grew by ~1.9 kB for the task (student login redirect, task screens in
  the store, the `@defer` entry must work before the lazy chunk), so `e2e/lenji-formule.spec.ts` allows `RAST_ZADATKA = 1 300` B on
  top of the old reserve; the task screen itself is a lazy chunk with its own budget. Accepted deliberately (plan FE-5). On
  2026-10-28 Novica approved another `REZERVA_2026_10_28 = 4 000` B of headroom (the closure was 117 512 of 117 518 B; the
  free-entry chips did not change the student page, results are drawn only by teacher views). After `feature/portal-pocetna`
  (Izađi, own accuracy, exit marker) the closure is 120 983 of 121 518 B: the next growth of the phone page needs a lazy chunk or
  a new decision. Since `feature/delimicno-tacno` the post-"Tačno" outcome screen of **every** question type
  (`javno/ishod-ekran.component`, `app-ishod-ekran`: outcome title, the VISE_TACNIH per-option list, otherwise the correct answer,
  place; pure VISE_TACNIH rules in `javno/ishod-vise-tacnih.ts`) is a lazy chunk like the task screen, for the budget (own budget
  5 942 B + 10 %; closure 121 495 -> 120 855 B, initial unchanged). Its `@defer` has a placeholder "Učitavanje…" and an error
  text; a second `@defer (on idle) { @if (false) { … } }` right after joining loads the chunk ahead, so a classroom does not fetch
  it at "Tačno" (`prefetch on idle` / `when` would add ~350 B of Angular instructions to the initial bundle). The VISE_TACNIH
  check box of the answer buttons (`.uz-st-opcija-kvacica`, mockup: empty translucent with a white border, selected white with ✓;
  in "celo pitanje" mode it sits in the button's row after the text, so it never covers it) lives in the `styles` of
  `javno/odgovor-unos.component`, not in the global `uzivo-javno.css`: that freed 243 B of the initial bundle (799 723 of 800 000 B)
  and costs the student closure, then 121 460 of 121 518 B. After the merge with "fajlovi uz prezentaciju" (2026-11-20) the closure was
  121 706 B (over): `naslovIshoda` moved from `student.store.ts` to `javno/naslov-ishoda.ts`, imported only by the lazy
  `ishod-ekran` and `zadatak-ekran`, so the closure is now **121 481 of 121 518 B** (37 B left; initial 799 906 of 800 000 B). The
  account's presentation review (`e2e/lenji-pregled.spec.ts`) got `REZERVA_2026_11_20_GZIP = 100` B: both features together are
  34 161 B gzip against 34 062 (raw 96 819 B stays under its old limit); Novica's decision pending.
  Brza anketa (2026-11-23): the sheet over the slide is a lazy chunk, but its `@defer` entry costs +231 B on the
  page (121 385 -> 121 616 B), so `RAST_ANKETE = 300` B was added (pending Novica's review; cheaper entries cost initial bytes).

### Rang tačnosti (leaderboard)

Spec `docs/superpowers/specs/2026-10-28-rang-tacnosti-design.md` (deploy repo); backend rules in `GFSSystem/CLAUDE.md`, "Rang tačnosti". Order
(revision 2026-10-29): more ★ (question 1, task the variant's level), then shorter average answer time, then name; accuracy (an unanswered question
is wrong) is shown, never ranked. Teacher only, nothing public.
- **API:** `core/api/rang.api.ts` (`RangApi`: `izvodjenje`, `predavanje`, `student`, `grupa`; `prikazVremena` = "3,2 s"), in `core/api` because
  uživo, predavanja, studenti and grupe use it; `nivoTacnosti` (1 red < 40 %, 2 orange < 60 %, 3 yellow < 80 %, 4 green) and `kratakIndeks` (`GD5`,
  drops an old `/YYYY`). Table: `shared/ui/rang-tacnosti-tabela.ts` (`RangTacnostiTabela`: `# | Indeks | Ime | ★ | ✓ | ⏱` plus optional columns
  `poeni`/`izvodjenja` ("Prezentacije")/`casova`; the Indeks column only when some row has one; accuracy is a pill coloured from existing tokens
  (`--danger`, `--danger`/`--warn` mix, `--warn`, `--ok`; background `color-mix` 14 % with `--surface`; no new global token: the initial-bundle
  budget in `e2e/lenji-editor.spec.ts` has almost no headroom and every token is emitted four times) with "2/3"; the ★, ✓ and ⏱ headers are sort buttons (`aria-sort`; ★ = server order,
  ✓ desc, ⏱ asc first, a second click flips; equal values keep server order, rows without a place stay last, the place never changes).
- **Console:** the card "Učesnici i rang" (`pages/rang-konzola.component.ts`) has tabs "Ovo pitanje" (`UcesniciPanelComponent`: who answered the
  current round, fastest first (`redosledOdgovora`), with time, ✓/✗ and the short answer; the rest below in join order), "Prezentacija" (`GET
  izvodjenja/{id}/rang`) and "Predavanje" (only when the run has a lecture). A rank tab loads only while it is open, on a change of round, phase,
  answer count, `TACAN` or participant count, at most once per 2 s (`RANG_OSVEZAVANJE_MS`, `throttleTime` leading + trailing). Under a rank tab
  "Na tabli: Svi / Prvih 10 / Prvih 5" is the teacher's browser preference (`features/uzivo/data-access/rang-na-tabli.ts`, own localStorage key `gfs.rang-na-tabli.v1`, kept out of
  `PreferencesStore` so it stays out of the initial bundle, budget in `e2e/lenji-editor.spec.ts`; same for every run):
  the card emits `rangBroj` and the console sends `RANG_BROJ` whenever the server's `rangBroj` differs (console open, change, backend restart),
  once per state `verzija`; an old backend without `rangBroj` gets nothing.
  The tabs are plain ARIA tabs (`role="tab"`, arrows/Home/End) in the card's title row, **not `MatTabGroup`**: the card must not make the console
  taller than 768 px at 1366 x 768, or a page scrollbar narrows the mini projector and `e2e/uzivo-formule-tekst.spec.ts` (visible scrollbars) fails.
- **Projector:** `L` = `RANG_LISTA` (run rank, always allowed), `Shift+L` = `RANG_PREDAVANJA` (allowed when `imaRangPredavanja`); console buttons
  "Rang-lista" and "Rang predavanja". `PublikaScenaComponent` draws `javniRangTacnosti` with `ui/rang-tacnosti-projektor.component.ts` (title
  "Rang predavanja" for the lecture rank, the corner label `.uz-scena-ugao` "Prezentacija: <naziv>" or "Predavanje N. <tema> · sve prezentacije";
  it stays at KRAJ over "Hvala!"); in takmičenje `L` keeps the points list (`javnaRangLista`) and the podium. Projector rows: place, short name from
  the server ("Ana K."), ✓ correct, ✗ wrong, accuracy pill, ⏱, ★, always in server order. Everything fits the 16:9 slide: the font (cqw, inline on
  the host) shrinks with the row count (`velicinaSlova`), and the rows split into two columns when that gives a larger font (from 9 rows).
- **Pages:** run overview (`izvodjenje-pregled`) has "Rang tačnosti" on top; the lecture page (`predavanja/ui/prezentacije-na-predavanju.ts`,
  store `PrezentacijePredavanjaStore.rang`) shows one report for one run with questions, the lecture aggregate (column "Prezentacije") for more, and
  polls every 10 s (`RANG_PREDAVANJA_OSVEZAVANJE_MS`, plain `setInterval`) while a run is in progress and the tab is visible; student links only on
  a finished lecture. Student profile tab `/studenti/:id/uzivo` (`StudentUzivoTab`: totals and one row per class with "2 od 4") and group tab
  `/grupe/:id/uzivo` (`GrupaUzivoTab`, roster rank with "Časova"); both filter by subject and school year locally (not in the URL).
- e2e: `e2e/mock-api.ts` answers the four endpoints with empty ranks (an unknown route fails a test).
- **Partial credit in teacher views (VISE_TACNIH, V30; every field optional, an old backend renders exactly as before):** `tacnihTekst`
  gives "Tačno 2 · ◐ delimično 7 od 9 · 61 %" when `Rezultat.delimicnih > 0` (percentage from `zbirUdela`, else from `tacnih`; `RezultatPrikazComponent` renders the ◐ in its own `aria-hidden` span, the string stays whole for tests). The console
  participants panel shows `◐ delimično 0,5` (`--warn`, `UcesnikStanje.udeo` strictly between 0 and 1, with `tacno=false`) instead of ✗; the
  student review shows "◐ Delimično tačno 0,5" (`OdgovorPregleda.udeo`), and the run overview's round header "Odgovora 23 · tačnih 61 % ·
  ◐ delimično 3" (`delimicnihRunde`, only when `rezultat.delimicnih > 0`). On the projector the board cue "Može biti više tačnih" sits above
  the tile grid: `pitanje-plocice` makes its host a flex column (host class `uz-plocice--natpis`, not in the large-image `sazeto` layout) so
  the grid shares the height instead of `height: 100%` (`e2e/uzivo-plocice.spec.ts` checks that no tile leaves the host). ◐ is always a text glyph with `aria-hidden` next to the word, never an
  icon (`icons.ts` and the initial bundle budget stay untouched). Rank `tacnih` and `zvezdice` are decimals: every decimal goes through
  `decimalni` (Serbian comma, 2 places; lives in `shared/util/broj.ts`, re-exported by `features/uzivo/ui/format`), the projector's "netačnih" is
  `dugovanih - tacnih` rounded to 0.01 (its number columns are 3.6em, sized for 5 characters like "12,67"; `RED_EM` in the component follows; `e2e/uzivo-rang-ime.spec.ts` checks no cell overflows) (never a float tail or -0). The board shows nothing partial before TACAN: it only reads `javniRezultat`.
- **Skipped and excluded rounds (backend V29, spec `2026-12-02-runda-ne-racuna-se-design.md` in the deploy repo):** `Shift+→` is `PRESKOCI`
  (`tastatura.ts`; `Shift+PageDown`/`Shift+Enter` stay `SLEDECI` for clickers), offered by `dozvoljeneKomande` only on a round slide in `CEKA`; the
  console has a short "Preskoči" as the 8th button of "Pitanje" (a new row or a two-line label makes the console taller than 768 px at 1366
  and breaks `e2e/uzivo-formule-tekst.spec.ts`), the remote a "Preskoči" button in the question row (only while allowed). The run overview
  shows "Ne računaj" / "Vrati u računanje" (`[data-prekidac-racunanja]`, `aria-pressed`) only on `RezultatPitanja.poslednjaRunda` rounds that would
  count (`rundaSeRacuna`: zadatak, or a question with a correct answer) or are already excluded (`imaPrekidacRacunanja`), plus the chip
  `[data-ne-racuna-se]`; `IzvodjenjaApi.neRacunaSe` answers the whole overview and the page reloads the rank. Styles are in the page's own `styles`.
- **Zadatak level (same revision):** every student of a round gets the same level; without a level on the slide or in the console the server
  draws one per opening. The level picker's `null` option is "Nasumično" (`app-nivo ... saSvima nasumicno`, no total count) on the Zadatak form and
  the console panel; the counts with no level are the largest per-level count (as the server's `brojZaOtvaranje`). The form shows the server text
  `ZadaciSlajdova.NIVO_NIJE_IZABRAN` itself (`nivoNijeIzabran`), from the form's current level rather than the saved slide, and hides the server's
  copy. The e2e mock (`e2e/mock-izvodjenje.ts`) draws the first variant's level when none is chosen.
