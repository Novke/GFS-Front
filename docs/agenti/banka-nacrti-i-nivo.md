# Banka zadataka: MCP izvor, isključene teme, pregled nacrta i nivo
Pročitaj kad: radiš na izvor/serijama (MCP A1), isključenim temama, pregledu nacrta, nivou varijante (app-nivo, ★/★★/★★★) ili testovima banke.

- **Source and series (MCP A1).** Groups, variants and excluded topics carry `izvor`: `RUCNO` (Novica in the UI) or `CLAUDE` (written
  through MCP); everything Claude writes carries `serija`, the label of one Claude job (`^[a-z0-9-]{3,60}$`, e.g. `uvoz-kol1-2024`; the
  server answers 400 "Serija mora imati 3 do 60 malih slova, cifara ili crtica." otherwise). Claude never changes an approved or a
  manual variant in place: the server makes a copy with `zamenjuje` = the original's id, and approving the copy archives the original
  in the same transaction (the front only reloads). `ikadOdobrena` stays `true` after a variant goes back to draft. UI: chip "Izvor"
  (Svi / Ručno / Claude) next to "Status" in the filter bar of a leaf ("Očisti filter" in the filter bar and in the empty list clears
  both); tree badge `bk-bedz-claude` "Klod: N" (`brojClaudeNacrta`, Claude's drafts, summed over the subtree like the other
  counters; also in the item's name through `opisBrojaca`); label "Claude" next to the status chip in the editor header. Below the
  tree (also below an empty tree: both lists are per subject, not per namena; on a narrow screen after the selected group) two
  sections that render nothing when empty: `app-iskljucene-teme` ("Isključene teme": description, group path or "bez grupe",
  "Uključi") and `app-serije` ("Klodove serije", newest `poslednja` first, counts of drafts, approved, groups and slides, time of the
  last write, link "Pregledaj" -> `/banka/pregled?predmet&serija`).
- **Excluded topics** (topics Claude must not offer): a topic over a group excludes that group **and its whole subtree**; a topic
  without a group is only a text for Claude (a topic the bank does not have yet). `iskljucena` on `GrupaCvor`/`GrupaDetails` means the
  group or an ancestor has a topic, `iskljucenjeId` is the topic of the nearest such node (own before an ancestor's). The tree dims
  such an item (`bk-iskljucen`, badge "Isključeno", "isključeno" in its name), the group page shows "Isključeno" and "Uključi" in its
  header. "Uključi" (list and group page) confirms with `potvrdiUkljucivanje` ("Uključi temu ponovo?" / "Klod je opet može nuditi.")
  and sends `DELETE iskljucene-teme/{id}`; on the group page that is the nearest topic, so a group under another excluded ancestor
  stays excluded, and only `iskljucena`/`iskljucenjeId` are taken from the re-read group (typed edits stay). When that nearest topic
  belongs to an ancestor (the page reads `GET predmeti/{id}/iskljucene-teme` first, `pretakIskljucenja`; a failed read is an error
  toast and no dialog), deleting it re-enables the ancestor's whole subtree, so the dialog names the ancestor ("Uključi celu grupu
  „X“?", "Ova grupa je isključena preko nadređene grupe „X“." and that the exclusion is lifted from X and its whole subtree, button
  "Uključi celu grupu"). In the list `BankaStore.temeUToku` holds the topics whose `DELETE` is in flight: their button waits
  (`disabledInteractive`, no dialog), a second call is ignored, and after success the topic leaves `teme` at once (before the
  reload), so a second `DELETE` (a 404) cannot be sent; after a failure it stays and can be retried. Focus that fell to `<body>`
  goes to the topic now in the removed one's place (or to the tree), on the group page to the name. **There is no form to add a
  topic** (spec decision): Novica tells Claude, which calls the MCP tool `iskljuci_temu`.
- **Draft review** (`pages/pregled.page`, `data-access/pregled-nacrta.store`): one variant at a time, plus "Odobri sve (N)" (below). The
  filter comes from the query (`filterPregleda`: an invalid value means no filter, `status` defaults to `NACRT`, `serija` must match the
  server pattern); the MCP link (`<front>/banka/pregled?serija=<s>`) carries only the series, so without `predmet` the review covers
  every subject. The backend's `predmetId` is optional (`BankaFilter`: `BankaSpecs.predmet(null)` is no subject filter, an unknown id
  is an empty page, not 404), so that is **one** search without `predmetId` (`BankaFilter.predmetId: null`, which `BankaApi.pretraga`
  leaves out): no subject list from `ReferenceStore`, no request per subject. The list is
  `GET banka/pretraga` with `sort=id,asc` (creation order, stable while reviewing: the default `izmenjeno,desc` would move an edited
  variant to the front), pages of 100, at most 10 pages (1 000 variants, `NAJVISE_U_PREGLEDU`) in total, with or without a subject; more
  are not loaded, and when the server has more (`totalElements` of the first page) `skraceno` shows a note above the list
  ("Učitano je najviše 1000 varijanti, pa lista nije cela. ..."; the rest are the newest, they come after a reload). `grupa`
  (a group and its subtree) is filtered on the client by `putanja`. `od` (`pocetakPregleda`) starts at that variant or, when it has
  left the list (approved in the editor, deleted), at the first one created after it, or at the end when none is newer (Nazad returns
  the last). That deliberately departs from the plan's "otherwise from the first": after "Sačuvaj i odobri" in the editor the variant
  is no longer a draft, and starting from the first would bring back the drafts skipped before it. The page shows the
  group path, name (Claude writes the source into it, e.g. "Kol. 1, 2024/25, zad. 3"), status, source, series, task and solution SVG
  (`<img [src]="svgUrl(...)">` on a day canvas, or the LaTeX error with its line), the answers per field (`ui/odgovori-pregled`: BROJ
  "45 ± 0,1 m" or "45 kN ± 10 %", TEKST every accepted answer, JEDAN_TACAN / VISE_TACNIH the option texts), and for a copy the
  original next to it with "Zamenjuje: <name or #id>". Actions and keys: Odobri `O` (render OK and not AKTIVNA), Obriši `Delete`
  (immediately only for a Claude draft that was never approved, otherwise `ConfirmDialog`: deliberately stricter than the plan's
  "confirm only RUCNO", so an active, archived or ever-approved Claude variant asks too), Uredi `U`, Preskoči `→`, Nazad `←`; after
  approve or delete the variant leaves the list and the next one shows (approving a copy also drops its original, `zamenjuje`, which the
  server archived; otherwise `O` on it would approve it next to the copy); one deleted meanwhile (404) is skipped; actions run one at a
  time (`radi`), and an action's response after a new `ucitaj` is ignored. Keys do nothing while focus is in
  `input`/`textarea`/`select`/`[contenteditable]` or inside a CDK overlay (`.cdk-overlay-container`, e.g. the shell's theme
  `mat-menu`: a vertical menu neither handles `←`/`→` nor prevents letters, so they would act on the draft behind it), while any
  `MatDialog` is open (`openDialogs.length`), with Ctrl/Alt/Meta/Shift (Shift+O, Shift+Delete and Shift+arrows are not shortcuts; `O`
  under Caps Lock without Shift is) and on auto-repeat; letters on a Cyrillic layout are read by `e.code`, as in the uživo console. Progress "12 / 48" (`role="progressbar"`;
  a polite status region names the draft now shown). "Odobri sve (N)" (`data-odobri-sve`, only with status NACRT and at least two in the list; also on the end screen while skipped
  drafts remain) asks first, then sends the first 200 loaded ids to `POST banka/varijante/odobri-vise` (the dialog says so above 200 and when the list is `skraceno`). The server
  skips a failed render or incomplete answers with a reason, and those drafts stay for one-by-one review; the list reloads on the draft shown when the server skipped it, otherwise
  on the first one left. The snackbar "Odobreno X, preskočeno Y." has "Poništi" -> `POST banka/varijante/povuci-odobrenje` with `odobrene` (back to NACRT, a replaced original back to
  AKTIVNA), then a reload on the draft shown before. The undo goes straight to the API, not through `akcija`: `exhaustMap` would drop it while busy and `rxMethod` is dead after
  leaving the page, where the `POST` still goes and only the reload is skipped. "Odbaci celu seriju" (only with `serija`) -> `POST banka/serije/{serija}/odbaci`:
  the server deletes the series' never-approved Claude drafts in every subject and group and the Claude groups left empty, approved
  and manual items stay and come back in `preskoceno`, presentations are untouched. The confirmation says exactly that and shows
  **no number** (the plan asked for one): the list is narrowed by `predmet`, `grupa`, `status` and the page limit and does not know
  `ikadOdobrena`, so its count could be far from what an irreversible action deletes, `SerijaInfo.nacrta` is per subject and counts
  ever-approved drafts too, and the dry run (`potvrdjeno: false`) exists only in MCP. Then the snackbar `porukaOdbacivanja`
  ("Obrisano: 2 varijante, 1 grupa." plus " Preskočeno: N.", with Serbian plural forms through `sRecju`: 1 varijanta, 2 varijante,
  5 varijanti; the plan's literal was "X varijanti, Y grupa") and the list again. After the last one:
  "Nema više nacrta." with a link to `/banka` (and "Nazad" while skipped ones remain); focus that fell to `<body>` after an action
  goes to that link. No animations under `prefers-reduced-motion`.
- **Return from the editor**: "Uredi" opens `banka/varijante/:id?povratak=<review URL with od=<id>>`. After a successful save the
  editor goes to `povratak` only when it is a `/banka/pregled` URL (`povratakNaPregled`, `^\/banka\/pregled(?:\?[^\\#]*)?$`; an
  external URL or another page falls back to `/banka`), so "Sačuvaj kao nacrt" returns to the same draft and "Sačuvaj i odobri" to
  the next one (the approved variant left the list, `pocetakPregleda`). A failed render stays in the editor as before.
- **Tests**: Vitest next to each file; subset `npx ng test --watch=false --include 'src/app/features/banka/**/*.spec.ts'`. Playwright
  `e2e/banka.spec.ts` (tree, groups, field schema, preamble, leave guard) and `e2e/banka-varijanta.spec.ts` (editor: live preview,
  save/approve, error line, attachments) run against the in-memory mock `e2e/mock-banka.ts` (routes registered in `e2e/mock-api.ts`,
  data `e2e/fixtures/banka.json`: subject 1, PREDAVANJE "Konverzije brojeva"). The mock renders everything except text containing
  `\foo` (error "Undefined control sequence \foo" on that line) or a subject preamble containing `\foo` (every render of the subject
  fails, without a line); like the server, `renderuj-sve` counts only successful renders in `renderovano`, reports `neuspelo` and
  keeps statuses, render-proba sends the task SVG when only the solution fails, and the default preamble has no `\documentclass`. It
  does not compile LaTeX, so the real renderer never runs in these specs. MCP A1 data in the fixture: group 4 "8 → 2 (Klod)" (CLAUDE,
  series `uvoz-kol1-2024`: 15 an active manual variant, 16-18 Claude drafts of the series, 16 `zamenjuje` 15), group 5 "Razlomljeni
  brojevi (demo)" (no variants, excluded by topic 1), topic 2 without a group; existing rows are `RUCNO` without a series. The mock
  serves `banka/serije`, `banka/serije/:serija/odbaci`, `predmeti/:id/iskljucene-teme` (GET, POST) and `iskljucene-teme/:id` (DELETE),
  answers `banka/serije` for an unknown subject with 404 "Predmet nije pronađen." (as `SerijaService.serije`),
  filters `pretraga` by `izvor` and `serija` (like the server: without `predmetId` over every subject, an unknown subject is an empty
  page, a non-numeric one 400) and sorts it like `PageableUtil` (an unknown `sort` field is 400), archives the original
  when a copy is approved, computes `brojClaudeNacrta`, `iskljucena` and `iskljucenjeId`, and sets a topic's `grupaId` to `null` when
  its group is deleted (`ON DELETE SET NULL`). `e2e/banka.spec.ts` also covers the source chip, "Uključi" and "Pregledaj";
  `e2e/banka-pregled.spec.ts` the review (series link without a subject, copy next to the original, `O` twice, "Uredi" and back to
  the same position, "Uredi" + "Sačuvaj i odobri" to the next one, keys, the end, the confirmation of a manual draft while keys do
  nothing, keys while the theme menu is open, "Odbaci celu seriju"); `pristupacnost.spec.ts` the bank with both sections, the excluded group page and three review
  states, day and night.

### Level of a variant (nivo)

`shared/ui/nivo.component` (`app-nivo`, also exports `NIVOI`, `opisNivoa`, `zvezdiceNivoa`): ★/★★/★★★ as SVG stars (tokens `--star`,
`--warn`, `--muted`; `aria-label` "Nivo N od 3 (lakši|srednji|teži)"; never "zvezdica" in UI text). Display mode is a `role="img"`;
`izbor` makes it a radio group (arrows, Home/End, roving tabindex, `stopPropagation` so page shortcuts do not react), `saSvima` adds
"Svi" (emits `null`), `brojevi` shows a count per level. The picker is controlled: the parent shows what it gets and reverts on error.
- **Where:** variant card (`varijanta-kartica`, output `nivoPromena`; stays above the whole-card link with `z-index: 1`), review
  (`/banka/pregled`: picker for the draft, display for the original, level filter `?nivo=` with `natpisTekst="Prikaži nivo"`), variant
  editor (new variant: default 2, sent in the create command; existing variant: PATCH at once).
- **Saving:** only `BankaApi.promeniNivo` = `PATCH banka/varijante/{id}/nivo` `{nivo}` (never `PUT`, which does not carry it).
  `data-access/promene-nivoa.ts` keeps the last confirmed level and the in-flight count per variant: the request queue is serialized
  (`concatMap`), the screen shows the chosen level at once and returns to the confirmed one after the last failed request (snackbar).
  The stores (`BankaStore`, `PregledNacrtaStore`) do not reload the tree after it. The group label "Težina" is now "Težina tipa" (the
  group's difficulty, not the variant's level).
- **Tests:** `e2e/banka-nivo.spec.ts` (card, review, filter, new and existing variant), `e2e/uzivo-zadatak-konzola.spec.ts` and
  `uzivo-zadatak-editor.spec.ts` (console and slide form); the mocks keep `nivo` per variant (`mock-banka.ts`, `PATCH`, `nivo` filter,
  `brojAktivnihPoNivou`) and the console mock handles `NIVO` (`mock-izvodjenje.ts`).
