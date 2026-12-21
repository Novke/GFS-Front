# Uživo: fajlovi uz prezentaciju i materijali studenta
Pročitaj kad: radiš na prilozima/fajlovima uz prezentaciju ili studentskim materijalima (Časovi, Ispiti, Vežbanje, HTML materijal).

### Fajlovi uz prezentaciju (files for students)

Spec `docs/superpowers/specs/2026-11-20-fajlovi-uz-prezentaciju-design.md` (deploy repo); backend V26. Types and pure helpers for every side are in
`shared/util/fajlovi.ts` (`FajlKratko`, `FajloviSlajda`, `FajlPrezentacijeInfo`, `velicinaFajla`, `ispravanKod`, `urlFajlaCasa`, `urlFajlaNaloga`;
no imports, on the public allow-list). `NastavnickoStanje.fajlovi` and `JavnoStanje.fajlovi` are optional (an older backend sends neither).
- **Editor (teacher):** `pages/fajlovi-panel.component.ts` ("Fajlovi za studente": add with `accept=PRIHVACENI_FAJLOVI` and a 10 MB check, slide or
  "Cela prezentacija", rename, up/down, delete through `ConfirmDialog`, download `api/fajlovi-prezentacije/<id>/sadrzaj`), state in
  `data-access/fajlovi-editor.store.ts`, API `data-access/fajlovi-prezentacije.api.ts`; the slide list shows a file mark and count. Files may change
  while the presentation runs (a file hung up mid-class shows at once).
- **Projector, console, remote:** `ui/fajlovi-izvodjenja.component.ts` renders `stanje.fajlovi.link` (e.g. `gfs.trif.rs/f/1234`, host from the backend)
  big in a bar **below** the slide or the join screen on the projector (never over the slide footer with the join code and answer count: the scene host
  gets `uz-scena--fajlovi`, the bar is 5.4 % of the scene width high and the projector narrows the scene so slide plus bar fit; e2e checks 1920 x 1080
  and 1280 x 720), and the link plus file names in the console and the remote. Nothing without `fajlovi`.
- **Where the bar shows (`NastavnickoStanje.fajloviNaTabli`, server rule):** on a slide with its own files, and for files of the whole presentation only on
  PRIJAVA and the first slide; `PublikaScenaComponent.trakaFajlova` follows the flag (an older backend without it: every slide with `fajlovi`, as before).
  `fajlovi` itself is there on every slide and on PRIJAVA once the presentation has a file (the list may be empty), so key **`K`** (`FAJLOVI`, `tastatura.ts`,
  allowed only with `fajlovi` in `dozvoljeneKomande`) can show the bar for latecomers; it switches off by itself on the next slide. The console has the
  button "Link za fajlove" (K) in "Ekran i telefoni" and the card line "Link je / nije na tabli" (`FajloviKarticaComponent.naTabli`), the remote a toggle
  "Link na tablu" / "Skloni link" next to the compact card (styles in the component, not in the global CSS: initial budget). The Q overlay
  (`uz-scena-qr-info`) adds "Fajlovi za vežbu: <link>" under the join code whenever `fajlovi` is set.
- **Public `/f` and `/f/:kod`** (`features/fajlovi/`, one lazy `loadChildren` entry in `app.routes.ts` because the initial bundle sits at the
  800 kB warning, `PublicLayout`): code field, then subject, topic and download links `api/public/fajlovi/<kod>/<id>`; polls every 20 s while the tab is
  visible; 404 "Kod ne važi…", 429 from the server. Calls only `api/public/fajlovi/*`. `features/fajlovi` is in `JAVNI_FEATURE`; `core/auth/istek-sesije`
  treats `/f` as public; `e2e/javne-putanje.ts` mirrors the staging regex with `f(/|$)`.
- **Account:** `shared/ui/fajlovi-spisak.component.ts` (presentational list: optional "Preuzmi" href builder, "Pošalji mi na mejl", per-file message,
  optional sign-in link) and `shared/util/fajlovi-mejl.ts` (`MejlFajlova`: message state per file, 401/403 -> `trebaPrijava` on the phone); both on the
  public allow-list. Subject page Materijali: files inside each row of Časovi or each card of Ispiti (`PortalApi.fajlovi`, a 404 = empty; see
  "Materijali studenta" below); presentation review: the list on top. `PortalApi.posaljiFajlMejlom` = `POST api/public/nalog/fajlovi/<id>/mejl` (202 `{poslatoNa}`; 409/429/503 show `reason`).
- **Phone live:** `javno/fajlovi-telefon.component.ts` inside `@defer (on immediate)` in `uzivo-student.page.ts` when `javno.fajlovi` is not empty: only
  "Pošalji mi na mejl" (no download on the phone); a guest gets "Prijavi se da ti pošaljemo fajl" -> `nalog?nazad=uzivo/<kod>`. The initial phone
  closure does not grow (`e2e/lenji-formule.spec.ts`).
- **E2E:** `e2e/fajlovi-cas.spec.ts` (`/f`, projector link, `fajloviNaTabli`, K and the Q overlay, PRIJAVA geometry, console button; network: nothing outside `/api/public/`), remote toggle in `e2e/uzivo-daljinski.spec.ts`, `e2e/fajlovi-nalog.spec.ts` (Materijali, review,
  phone, axe day/night).
- **HTML materials (branch `feature/html-materijali`, spec `docs/superpowers/specs/2026-12-05-html-materijali-design.md`):** `VrstaFajla` has `HTML`
  (label `HTML`), `PRIHVACENI_FAJLOVI` takes `.html,.htm`; helpers `jeHtml`, `nazivBezHtml`, `urlPrikazaNaloga` in `shared/util/fajlovi.ts`.
  `FajloviSpisakComponent` gets the optional input `otvoriZa` (route builder): only an HTML file then gets the main button **"Otvori"** (`[data-otvori]`,
  "Preuzmi" becomes secondary). Only the account passes it (subject page and presentation review); the phone live and `/f` never do, so there HTML is
  only downloaded. "Otvori" goes to the lazy public route `nalog/predmet/:predmetId/materijal/:fajlId` (`pages/materijal.page.ts`, declared **before**
  the tab shell, so it is full screen without tabs): thin bar ("← Nazad na predmet", name without `.html`) and the material in an iframe built in code
  with exactly `sandbox="allow-scripts"`, `referrerpolicy="no-referrer"`, `title`, `data-materijal` and `src` = `api/public/nalog/fajlovi/<id>/prikaz`
  (`SANDBOX_MATERIJALA`, the spec asserts the attribute list). The name comes from `PortalApi.fajlovi(predmetId)` (no new endpoint; not in the list or
  not HTML -> "Materijal nije pronađen.", 401 -> sign-in with `nazad`). A second `load` of the frame (the material navigated away) closes it with "Otvori
  ponovo". **Never add `allow-same-origin`** to the frame (the backend's CSP `sandbox` is the real guard, the frame attribute is the second one).
  Teacher: `fajlovi-panel` shows an eye icon "Pogledaj" (`[data-pogledaj]`, new tab, `rel="noopener noreferrer"`) for HTML, URL
  `urlPrikazaFajlaPrezentacije` (`api/fajlovi-prezentacije/<id>/prikaz`). E2E in `e2e/fajlovi-nalog.spec.ts` (mock `prikaz` with the real headers
  plus the host's `X-Frame-Options: SAMEORIGIN`: opaque origin, no cookies or storage, `fetch` blocked, steps on click, guest, axe 360 px) and
  `e2e/lenji-pregled.spec.ts` (the material page is a lazy chunk with its own budget; the account closure budget got a documented 300 B gzip reserve,
  `REZERVA_2026_12_05_GZIP`).

### Materijali studenta: Časovi, Ispiti, Vežbanje (exam preparation)

Spec `docs/superpowers/specs/2026-12-07-materijali-ispiti-design.md` (deploy repo, sections 4, 6, 7); backend V31 (`prezentacije.ispit`,
`ispit_datum`). A presentation can be marked "Priprema za ispit" (exam name, optional date); its files are on every student account of the
subject at once, its slides only after a finished run with the student's group (the server decides both). The front only splits and sorts.
- **Student (`pages/predmet.page`, card Materijali):** three buttons in `nav.deo-dugmad` (`aria-label="Delovi materijala"`, `[data-deo]`,
  `aria-current`): "Časovi · N", "Ispiti" with an amber dot (`[data-tacka-ispita]`, visually hidden "(ima predstojeći)") while an upcoming
  exam exists, "Vežbanje · N" (N = number of types, as "n tipova za vežbanje" on Predmeti). The choice is `?deo=casovi|ispiti|vezbanje`
  (`casovi` = no parameter; `routerLink` with `queryParamsHandling="merge"` and `replaceUrl`, so Back never walks the parts); an unknown value
  is Časovi and the URL is not corrected. The main card links (Materijali / Istorija / Ocena) replace all query params, so `deo` resets there.
  Pure rules in `data-access/materijali.pravila.ts` (no Angular, own spec): `deoIzUpita`; `spojiMaterijale` = union of `prezentacije` and
  `fajlovi` by id (the presentation list wins for name, date, vežba; `ispit` from either, trimmed, blank = `null`; `ispitDatum` only with
  `ispit` and only a real date; `pregled` = in the presentation list, i.e. "Pogledaj prezentaciju" exists); `casovi` (no `ispit`, newest held
  first, unheld last, then id); `ispiti`/`karticeIspita` (upcoming = date today or later or no date, by date then id; past newest first; HTML
  files split from the rest; `prviProsli` puts h3 "Prošli ispiti" before the first past card); `kadaJeIspit` ("sreda 9. 12. · za 2 dana",
  `shared/util/termin`); `brojTipova`, `slajdova`, `fajlova` (Serbian plural forms). Missing new fields (older backend) are `null` everywhere,
  so everything is a Čas. UI in `features/nalog/ui/`: `plocica-materijala` (vežba number, `co_present` without one, `school` on `--side-bg`
  for an exam), `cas-materijala` (`<details>` row `[data-cas]`, the newest open, paperclip count `[data-broj-fajlova]`, body with "Pogledaj
  prezentaciju" and `app-fajlovi-spisak`), `ispit-kartica` (host `[data-ispit]`, `.prosao` for past exams with an h4 title, `[data-kada]`,
  HTML files as big links `[data-otvori-veliko]` to the material page with `?deo=ispiti`, other files in `app-fajlovi-spisak`). Icons
  `attach_file` and `target` are registered locally (`ui/ikone-materijala.ts`, SVGs in `src/assets/icons/`), not in the global `IKONE`
  (initial budget). Empty Ispiti: "Ovde će biti priprema za kolokvijume i ispite kad je nastavnik objavi." No public allow-list change.
- **Material page:** `pages/materijal.page.ts` takes `deo` and its "← Nazad na predmet" keeps `?deo=ispiti|vezbanje`, so an exam HTML
  returns to Ispiti; from Časovi there is no parameter.
- **Teacher:** the editor's Podešavanja has "Na nalogu studenta" (`pages/ispit-podesavanje.component.ts`, under "Broj vežbe"): radio "Čas" /
  "Priprema za ispit", then "Naziv ispita" (required, `MAX_NAZIV_ISPITA` 80) and "Datum ispita" (`MatDatepicker` with `provideSrpskiDatum`, not
  required) and the note about what students see. It saves on field change (blur, Enter, date pick) with `PATCH prezentacije/{id}/ispit`
  (`PrezentacijeApi.postaviIspit`, `EditorStore.postaviIspit`: optimistic, nothing sent when nothing changed, revert with the server text);
  "Priprema za ispit" without a name sends nothing, "Čas" sends `{ispit: null, datum: null}` only when a label was saved. The panel
  description shows "Ispit: <naziv>", the presentation list a chip `[data-ispit]` "Ispit: <naziv>". `PrezentacijaInfo`/`Details` carry
  optional `ispit`, `ispitDatum`.
- **E2E:** `e2e/materijali-ispiti.spec.ts` (three buttons and `replaceUrl`, Ispiti order, unheld preparation without review, big "Otvori" and
  back to Ispiti, axe day/night at 360 px; teacher PATCH, list chip, axe); mock `e2e/mock-portal.ts` (`PRIPREMA` 8 dated today + 2,
  `PROSLI_ISPIT` 9) and `e2e/mock-api.ts` (`PATCH prezentacije/:id/ispit` with the server's validation, `ispit`/`ispitDatum` in
  `PrezentacijaInfo`). `fajlovi-nalog` and `nalog-portal` use `[data-cas]` and `?deo=vezbanje`.
