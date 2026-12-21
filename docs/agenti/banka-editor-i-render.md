# Banka zadataka: rute, editor, live SVG render i čuvanje
Pročitaj kad: radiš na features/banka rutama, stablu, editoru varijante, live SVG renderu i sanitizaciji, prilozima, šemi odgovora, čuvanju ili nginx timeout-u.

## Banka zadataka (`features/banka`)

Bank of tasks (zadaci) per subject, written in LaTeX and rendered to SVG by the backend; teacher only, **nothing in it is public**
(no `javno/`, no public route, no backend endpoint under `/public` of its own; the only `api/public/` URL it reads is the existing
`api/public/mediji/{uuid}` for the rendered SVGs, unguessable UUIDs like the Uživo media, see `svgUrl`). Backend detail: `GFSSystem/CLAUDE.md`.
Since MCP A1 (spec `docs/superpowers/specs/2026-10-18-mcp-nastava-design.md` in `Novke/GFS-deploy`, sections 6.1-6.3) Claude fills
the bank with drafts through the backend's MCP server (`/mcp`, no front code); the front shows who made what, the excluded topics
and Claude's series, and reviews the drafts one by one (below).

- **Routes** (`banka.routes.ts`, loaded with `loadChildren` under the shell route `banka`, side nav entry "Banka zadataka",
  breadcrumbs "Nastava > Banka zadataka"; lazy on purpose, outside FE-4's file list: a static route table pushed the initial
  closure over the budget of `e2e/lenji-editor.spec.ts` (then 785 000 B; 790 000 B since the teacher session, see `docs/agenti/prijava-i-moodle.md`; after
  merging MCP and the Zadatak slide into prijava the initial closure is 789 083 B; 800 000 B since release tracking, 796 491 B), so nothing new goes into the initial chunk): `banka?predmet&namena&grupa` (tree + variants), `banka/pregled?predmet&izvor&serija&grupa&status&od`
  (draft review, title and last breadcrumb "Pregled nacrta"; declared before `grupe/:id`), `banka/grupe/:id` (group detail),
  `banka/varijante/nova?grupa=` and `banka/varijante/:id` (the same `VarijantaEditorPage`, optional `?povratak`). Ids must be numeric
  (`putanjaSaId`, otherwise 404 without an API call); the last two routes and `grupe/:id` carry `unsavedChangesGuard`.
- **Zadaci za vežbanje (student portal phases 2-3, teacher side):** a PREDAVANJE node's detail page has the panel "Za vežbanje"
  (`ui/za-vezbanje.component`, `BankaApi.otvoreno/otvori/zatvori` = `GET|PUT|DELETE banka/grupe/{id}/otvoreno[/{grupaStudenataId}]`,
  all `tiho`): per student group the state `OTVORENO` (after class `CAS` or by hand `RUCNO`, with date), `PREKO_TEME` (an ancestor
  is open: no button, close it on that topic), `DELIMICNO` ("x od y tipa"), `ZATVORENO`; "Otvori" opens the node with its subtree,
  "Zatvori" removes the node's and subtree's records for that group whatever their source (nothing reopens it except a new class
  that draws it), both with `ConfirmDialog`. The lazy page `banka/vezbanje?predmet&grupa&od&do` (`pages/statistika-vezbanja.page`,
  `BankaApi.statistikaVezbanja` = `GET predmeti/{id}/vezbanje/statistika`) shows per type how many students practised, drawn,
  checked, correct on the first check (with %) and solutions opened without a correct check; aggregates only, never names. Links:
  the panel and the `/banka` header ("Statistika vežbanja", PREDAVANJE only).
- **`data-access/`**: `banka.models.ts` mirrors the backend `dto/banka/*` (same keys; commands are full-replacement `PUT`s, so nullable
  fields are always sent; the MCP fields `izvor` on groups, search rows and topics (variants have had it since phase 1), `serija`,
  `ikadOdobrena`, `zamenjuje`, `brojClaudeNacrta`, `iskljucena`, `iskljucenjeId` and the types `SerijaInfo`, `PonistavanjeInfo`/`StavkaPonistavanja`, `IskljucenaTemaCmd`/`IskljucenaTemaInfo` are the
  A1 contract, new backend fields are always appended at the end of the record); `banka.api.ts` (`BankaApi`, all calls accept
  `{ tiho: true }`; `pretraga` also sends `izvor` and `serija` and leaves out `predmetId` when it is `null` (every subject), plus `serije`, `odbaciSeriju` (series `encodeURIComponent`-ed), `odobriVise`, `povuciOdobrenje`,
  `iskljuceneTeme`, `iskljuciTemu` (no UI uses it) and `ukljuciTemu`); `banka.store.ts` (`BankaStore`, NgRx
  SignalStore provided by the `banka` page: tree, selected group, its variants, status and source filters (`filterStatusa`,
  `filterIzvora`; `imaFiltera`, `ocisti()` resets both), the subject's series and excluded topics (`serije`, `teme`: per subject, not
  per namena, loaded on a subject change and on a retry after an error; a failure empties the list, and both share one snackbar
  group); every change reloads the tree and the group, the series too when the subject has any, the topics after `ukljuciTemu` and,
  when the subject has topics, after deleting, renaming or moving a group (a topic's `putanja` or `grupaId` changes); while a create,
  duplicate or delete is in flight `zauzeto` disables those buttons); `pregled-nacrta.store.ts` (`PregledNacrtaStore`, draft review,
  below); `polja.ts` (pure field-schema and answer rules,
  mirror of the server `BankaPP`: same messages, same order; `prekrsajiPolja` lists every broken rule with its field and input,
  `prekrsajPolja` is the first); `greske.ts` (`TIHO` and `razlogBanke`, the one error-to-text mapping of the feature: 503 = the
  server's render-service message; 504 of a write (`razlogBanke(e, UPIS)`: create, save, status change, duplicate, delete, preamble
  `PUT`) = "Zahtev je istekao. Proveri u banci da li je sačuvano pre ponovnog pokušaja." because create and duplicate are not
  idempotent, 504 of a load or a re-render = "Zahtev je istekao, pokušaj ponovo."; anything else as `toApiError`); `render-proba.ts` (live preview, below); `poruka-posle-cuvanja.ts`
  (`PorukaPosleCuvanja`: one-shot, in-memory message a new variant leaves for its own edit page, keyed by variant id; not in
  `history.state`, which would resurface on reload and Back/Forward).
- **Pages**: `banka.page` (subject + Predavanja/Testovi toggle, `PreferencesStore` key `banka` remembers the choice; left tree, right
  variant cards; "Nova varijanta" only for a leaf with a difficulty `tezina`), `grupa-detalj.page` (name, description, difficulty,
  instructions and the **field schema** editor; a type of a field stays locked while the group has active variants, adding a field to such
  a group warns first and turns them into drafts), `varijanta-editor.page` (a 2 x 2 grid and a mode switch **Pregled | Uredi LaTeX**:
  "Pregled" = rendered Zadatak | Rešenje, the default for a saved variant with a good render; "Uredi LaTeX" = editor (tabs Tekst / Rešenje) |
  live preview of the active tab, the default for a new variant, a failed render and `?povratak` (Uredi from the draft review); the bottom row is
  always Tačni odgovori | Prilozi. The mode is not stored; the preview size (`telefon` 84 mm / `vece` 126 mm, default / `cela`) is a browser
  preference in its own localStorage key (`VelicinaPregledaPostavka`, not `PreferencesStore`: the initial bundle has no room). Keys `E` / `Esc`
  only outside inputs and with no overlay open. The header ⋮ menu has Dupliraj, Arhiviraj / Vrati u nacrt and Obriši like the group card;
  Dupliraj waits while there are unsaved edits), `pregled.page` (draft review, below). Both editing pages also ask on tab close and reload
  (`(window:beforeunload)` with the same condition as `unsavedChangesGuard`). A dialog opened from a ⋮ menu (tree or card) would
  restore focus to the removed menu item, so the pages put it back on that ⋮ button (cancel) or on the new/moved tree item
  (success), only when focus fell to `<body>`.
- **`ui/`**: `stablo-grupa` (WAI-ARIA tree, roving tabindex, F2 rename, context menu), `varijanta-kartica`, `polja-editor`,
  `odgovori-forma`, `latex-editor` (soft-wrapping textarea over a mirror of rows, so a line number sits at its logical line, error line highlight, Tab = two spaces,
  Ctrl+Enter = preview now), `svg-pregled` (width from the `velicina` input), `prilozi`, the sections `iskljucene-teme` and `serije` (shared `sekcije-stabla.css`), `odgovori-pregled` (read-only
  answers of the review), and the dialogs `grupa-dialog`, `premesti-dialog`, `preambula-dialog` (per-subject LaTeX preamble; after
  saving it calls `renderuj-sve` until `preostalo` is 0, at most 10 rounds, then offers "Nastavi renderovanje", as after an error;
  `renderovano` and `neuspelo` are summed over the rounds). `renderuj-sve` never demotes: a failed variant keeps its status and its last
  good SVG (the phone keeps using it), only `renderStatus` becomes `GRESKA`. So the dialog closes itself only when nothing failed;
  with `neuspelo > 0` it stays open with a warning ("N varijanti nije renderovano (greška u preambuli ili u samoj varijanti) ...")
  and focus moves to the preamble text, "Sačuvaj" saves a corrected preamble again (after a save it waits for a text change),
  and on close the page shows an error toast instead of success. The server counts each failed variant once per flow (it
  retries failed ones only when nothing is stale), so the dialog sums the rounds; there is no "Nastavi" after a complete round
  with failures. A preamble that does not compile is refused by `PUT` itself (400 "Preambula se ne kompajlira (linija N): ...",
  nothing saved, shown in the dialog's error strip).
  Field-schema errors in `polja-editor` sit in a polite live region (`role="status"`, always in the DOM): the first violation among
  the inputs the user has left (blur), and after a save attempt (click or focus on the `disabledInteractive` "Sačuvaj" of
  `grupa-detalj`, `otkrijGreske`) the first of all; the input it names gets `aria-invalid` and `aria-describedby` (through
  `MatInput`, not `attr.`).
- **Live preview**: `pregledUzivo` turns the form content into `POST api/banka/render-proba` (always `tiho`, errors are a state, never a
  snackbar). 800 ms of quiet before a request (`KASNJENJE_PREGLEDA`), the same content (JSON key) is not sent again, new content
  cancels both the wait and the request in flight (`switchMap` over `timer`). States `prazno | ceka | ok | greska | zauzet | nedostupan`;
  429 (busy: at most 3 at once per backend, `MAX_PROBA`, shared with MCP) is `zauzet` ("Render servis je zauzet, pokušaj za koji
  trenutak"), 503, 504 and no connection are `nedostupan` ("trenutno nije dostupan"), never a toast; any other error (e.g. 400 for a denied LaTeX command) is
  `greska` **without a line**; a real LaTeX error carries `linija` (relative to the part) and `deo` (`tekst | resenje`). When only the
  solution fails, the task SVG stays (the server sends it in `svg`; without it the last one shown is kept). **A saved variant does not
  spend a probe on open**: while text, solution and attachments equal the saved ones, the preview is the saved render
  (`SadrzajPregleda.sacuvan`: `svgId`/`resenjeSvgId` fetched as text through `BankaApi.svg`, i.e. `api/public/mediji/{id}`, falling back
  to a probe if that fails; a saved error in the text shows that error without a probe, while an error only in the solution still
  probes, so the task preview stays visible). The first edit (or Ctrl+Enter) starts probing.
  `vazecaGreska` gives the saved render error until the live one arrives, `panelZadatka`/`panelResenja` pick what each panel shows.
  The frame is 84 mm wide at most; in a narrower column (about 1100-1410 px viewports) the caption says "Umanjeno" instead of
  claiming phone width (a `ResizeObserver` on the frame).
- **SVG preview is never HTML.** `ocistiSvg` (in `svg-pregled.component.ts`) parses the server SVG with `DOMParser` and keeps only
  the elements and attributes `pdftocairo` emits (element allow-list, **attribute allow-list** `ATRIBUTI` plus `xlink:href`,
  `xmlns`/`xmlns:xlink`, `xml:space`, so `class`, `cursor`, `tabindex`, `data-*` and foreign namespaces are dropped: `class` plus the
  global CSS of `ViewEncapsulation.None` could stretch the SVG over the page; `style` property allow-list, `href` only `#id` or raster
  `data:image/*`, `url(#id)` / `rgb()` / transform functions only, no comments, PI or CDATA, no `on*`). The lists were checked
  against full real output of cairo 1.16 (render container) and 1.18 (TikZ automata, opacity, shadings, fadings, transparency
  groups, PNG: `mask`, `filter` + `feColorMatrix`, `radialGradient`); ids and their references
  get a per-panel prefix (text and solution share glyph ids). The result goes in with `importNode`; **never `innerHTML` or
  `bypassSecurityTrustHtml`**. Keep new SVG elements/properties out unless the render really needs them.
- **Attachments**: PNG, JPEG or PDF up to 10 MB through `POST api/banka/prilozi` (multipart `fajl`); the name LaTeX uses matches
  `^[a-z0-9_-]{1,60}$`, is not `dokument` and unique; "Ubaci u tekst" inserts `\includegraphics[width=\linewidth]{ime}` at the cursor of
  the active tab (the wrapper is `varwidth=84mm`, a bare image would overflow the phone). A PDF attachment is not served publicly.
- **Answers follow the group schema** (`odgovori`, one entry per field key, only the property of the field's type is set, the rest
  `null`): BROJ `{broj}` (decimal comma or point accepted, an invalid entry is `NaN` and counts as missing), TEKST `{prihvatljivi[]}`
  (1-10 answers of 1-200 chars; a chip is added by Enter or leaving the input, **never by a comma**: `(1,0)` or `q0, q1` are one
  answer; the TEKST field's checkbox "Zanemari vodeće nule" (`Polje.zanemariVodeceNule`, sent only when on, like the server stores
  it) makes `01111111` equal `1111111`: only where a leading zero does not change the result, never for complement or fixed width), JEDAN_TACAN `{tacna}` (option id), VISE_TACNIH `{tacne[]}`. Option ids are stable and **never
  reused**: a new option gets an id above every option the field has or had when saved (the server matches options by id, so a reused
  id would silently become another answer); a new field's key likewise never equals a key of a saved field, even one removed in the form.
- **Save semantics** (`VarijantaEditorPage.sacuvaj`): `POST`/`PUT` render synchronously (up to 2 x 30 s), so the form is disabled with
  a progress bar meanwhile. Only `renderStatus === 'OK'` (and, for "Sačuvaj i odobri", a successful `odobri`) navigates back to
  `/banka?predmet&namena&grupa` (or to the draft review in `?povratak`, below); anything else **stays on the page**, shows the
  message in the error strip and highlights the line of the part with the error (`renderGreska` + `renderDeo`). A new variant that
  fails to render already exists as a draft, so the page moves to `banka/varijante/:id` with `replaceUrl` (message via
  `PorukaPosleCuvanja`); a new variant that succeeds goes back to `/banka` with `replaceUrl` too, so Back does not reopen an empty
  "Nova varijanta" form. Buttons by status: NACRT "Sačuvaj kao nacrt"
  + "Sačuvaj i odobri", ARHIVIRANA "Sačuvaj" + "Sačuvaj i odobri", AKTIVNA only "Sačuvaj" (the server turns an active variant with
  a failed render back into a draft and the message says so; only `renderuj-sve` keeps the status). 503 on save = the server's
  "Render servis nije dostupan." plus "Varijanta nije sačuvana, pokušaj ponovo za koji minut."; 504 = the `razlogBanke` timeout text.
- **Proxy timeout**: `docker/nginx.conf` `location ^~ /api/` sets `proxy_read_timeout` / `proxy_send_timeout` to **120s** (default
  60 s would cut a save of two slow renders plus upload). Create and duplicate are not idempotent, so a 504 followed by a retry would
  duplicate the variant. The WebSocket locations keep 3600s; the host nginx snippet has 300s.
