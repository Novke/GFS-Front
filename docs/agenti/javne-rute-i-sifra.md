# Javne rute, upis i šifra predmeta (/student)
Pročitaj kad: menjaš javne rute (upis, uzivo, /student), gfs/javna-ruta-uvozi allow-listu, indeks u tri dela, telefon, WA link, izvoz studenata ili šifru predmeta u /student URL-ovima.

## Public routes

`upis/:token`, `uzivo`, `uzivo/:kod`, `student`, `student/moodle`, `student/dobrodoslica` (link from the welcome mail, `#<token>` in the URL fragment; opening it spends nothing, only the button sends `POST api/public/nalog/poziv`; `NalogApi` only, no allow-list change); the student's vocative (`vokativ`, optional field in both student dialogs) greets on Početna as `ja.vokativ || ja.ime`, so an older backend keeps working), `student/cas`, `student/cas/:token` and the account tabs (`student/pocetna`, `student/predmeti`,
`student/<sifra>[/ispiti|vezbanje|istorija|ocena|testovi]`, `student/<sifra>/vezbanje/:tipId`, `student/<sifra>/materijal/:fajlId`, `student/prezentacija/:id`,
`student/ja`; plus the online-test pages `student/test...`, `student/racunar/:token` and `r`) are opened by students on a phone **without basic-auth**
(since "Šifra predmeta i `/student`" every old `nalog/...` URL redirects to the same `student/...` URL; most text below still says `nalog/...`
for these pages: read it as `student/...`)
and without a teacher session, so they may only request `assets/*` and `api/public/*` (`upis`: `api/public/upis/*`; uživo:
`api/public/uzivo/*`, `api/public/mediji/*` (for a Zadatak slide only the participant's own variant and, after `RESENJE`, its
solution), `api/public/ws`; nalog: `api/public/nalog/*`, and `nalog/moodle` also `api/public/lti/povezi` and `api/public/lti/povezivanje`); any other `/api/*`
call returns 401 and pops the browser's password dialog. All live in `PublicLayout` (no shell; a wrong link under `/upis`,
`/uzivo` or `/nalog` stays a public 404). `gfs/javna-ruta-uvozi` enforces this fail-closed: a public feature (`features/upis`,
`features/uzivo/javno`, `features/nalog`) may import only itself plus
`dozvoljenoZa(feature)` in `eslint-rules/javna-ruta-konfig.js` = the shared list (`JAVNO_DOZVOLJENO`) plus a per-feature
addition (`DOZVOLJENO_PO_FEATURE`). The rule checks direct imports only, so every addition must be read together with its
own imports (the comment next to each entry says why it is safe). `JAVNO_DOZVOLJENO` today also holds `shared/util/nazad`,
`shared/util/indeks` and `shared/forms/indeks-polja` (three-part index, see below) and `shared/util/wa-link` (no imports; the
canonical WhatsApp link check of `upis` and the tab Početna). Never add teacher-shell code (stores, `core/state`,
shell, teacher API clients) to it. npm packages are free for public features except `ZABRANJENI_PAKETI_JAVNO` in the same
file (heavy slide-builder editor/import libraries, today `fflate`, the seven `prosemirror-*` packages, `mathlive` (with
`mathlive/ssr`) and `pdfjs-dist`; subpaths such as `fflate/esm` count too): the rule reports them as `zabranjenPaket`. The
public part imports nothing of the slide editor, the canvas, the PDF or the PPTX import. **Formulas on the phone (phase 5a):**
the only entry is `DOZVOLJENO_PO_FEATURE['features/uzivo/javno']` += `ui/tekst-formule.component` and `ui/tekst-formule`
(not `ui/formula-prikaz.component`, `ui/formula-ucitavanje` or `ui/formula-markup`: the public files never import them
directly, the rule tests keep it). Transitively the component statically reaches `ui/markdown`, `ui/tekst-formule` and
`ui/formula-ucitavanje` -> `ui/cekanje-fontova` (no imports, `document.fonts`), **never** `ui/preducitavanje`, `ui/teme` or
`ui/platno-*` (canvas data and fonts; once they did arrive through a static import and cost ~5 kB on the phone). The
`mathlive/ssr` chunk may reach a public route **only through the dynamic `import()`** in `ui/formula-ucitavanje` and only when
the text has a formula; its CSS and the KaTeX fonts come from `assets/mathlive/`, so nginx and the public regex need no change.
The rule sees direct imports only, so `e2e/lenji-formule.spec.ts` guards the graph over the build (see `docs/agenti/uzivo-osnove-i-formule.md`). On the backend, anything mapped under `/public/**` is reachable from the internet
without auth.

**Index in three parts and phone (`upis`, `nalog`, `nalog/moodle`; branch `feature/prijava-indeks-mejl`):** both forms use
`shared/forms/indeks-polja` (`IndeksPolja`, `indeksKontrole`, `vrednostIndeksa`) and `shared/util/indeks` (no imports): the study
programme `GD` is fixed and shown as the prefix of the number field (`SMEROVI` = `{sifra, naziv}[]`, today only `{GD, Geodezija}`, same codes and order as the backend enum `utility/Smer`; no picker until there is a second programme), the number is
1-3 digits (`inputmode="numeric"`, letters dropped, `05` = `5`), the year is a separate 4-digit field (2000 to current school year + 1),
**proposed but editable**, errors directly under each field and a live line "Indeks: GD5/2026"; a pasted full index (`GD05/2026`) fills
both fields. Both files are on `JAVNO_DOZVOLJENO` (they import only Angular, Material and each other). The request is
`{indeks: 'GD5', godina: 2026}`. Year proposal: `upis` = the session group's year; `nalog` = `?godina=` when it is a valid 4-digit year
(the Uživo phone adds it from `JavnoIzvodjenjeInfo.godinaUpisa`, `nalogUrl` in `student.store.ts`), otherwise the start year of the
current school year (`tekucaSkolska`); an invalid `?godina=` is ignored. **Phone on `upis`** (`features/upis/telefon.ts`, pure functions,
own small list instead of `libphonenumber-js`, which would put tens of kB of metadata into the public chunk): a native
`<select matNativeControl>` with Srbija +381 (default), BiH +387, Crna Gora +382, Hrvatska +385, Mađarska +36 (prefix `06`), Severna
Makedonija +389, Slovenija +386 and "Druga zemlja" (manual 1-3 digit code), plus the number field; `uE164` strips spaces, dashes, dots,
slashes and parentheses, drops the national prefix (`0`) and adds the code, keeps `+...`/`00...` as international, and on blur or paste a
full international number of a listed country selects the country itself (`razdvojiMedjunarodni`). The form sends E.164 and shows "Biće
sačuvan kao +381 64 1234567"; the server applies the same rule (`Telefon.uE164`).

After a successful submit `upis` shows "Pridruži se WhatsApp grupi" when the `POST` response carries `waLink`; it renders
only a canonical `https://chat.whatsapp.com/<code>` (`waLinkZaPrikaz` in `shared/util/wa-link`, re-exported by `upis.pravila`; the server enforces the same), so
the `href` is never an arbitrary URL. The teacher side lives on the group's Studenti tab: "Kontakti za telefon" is a plain
`<a download>` to `api/grupe/{id}/kontakti.vcf` (vCard; the phone offers the import into Contacts), "Pošalji WA link" is a
`mailto:` built by `mailtoWaLinka` (`core/api/grupe.models.ts`: shown students' addresses in BCC, RFC 6068 encoding) that
opens the teacher's own mail app, and `ui/wa-link-dialog` sets the link (`PATCH grupe/{id}/wa-link`).
"Izvezi studente" on the same tab (`ui/izvoz-studenata-dialog`, rules in `data-access/izvoz-studenata.ts`) exports the rows the tab shows
(search and sort applied) in the browser only, no request: format CSV (separator `;` default, `,` or tab; the saved file gets a UTF-8 BOM
for Excel; a cell starting with `=`, `+`, `-`, `@`, tab or CR gets a leading `'`, so a name from the public form cannot be a formula and
`+381...` stays text), JSON or XML, fields from `POLJA_IZVOZA` always in that order, then "Kopiraj u clipboard" (`kopirajTekst`) or
"Sačuvaj fajl" (`studenti-<grupa>-<datum>.<ext>`). The last choice lives in `localStorage` `gfs.izvoz-studenata.v1` (outside
`PreferencesStore`, like `gfs.rang-na-tabli.v1`, to stay out of the initial bundle).

## Šifra predmeta i `/student` (subject code in the student URL)

Branch `feature/sifra-predmeta-student` in GFSSystem and GFS-Front (plan `T15`). Spec `docs/superpowers/specs/2026-12-07-sifra-predmeta-student-design.md`
in `Novke/GFS-deploy` (3.3 teacher side, 4.1-4.5 addresses, 6 tests), plan next to it. The backend API is unchanged for students
(`api/public/nalog/*`, by subject **id**); only the browser addresses change.
- **Rule** (`shared/util/sifra-predmeta.ts`, no imports, on the `features/nalog` allow-list): a code is 2-6 chars `A-Z0-9` with at least one
  letter, canonical upper case (`kanonskaSifra`), not reserved (`REZERVISANE_SIFRE`: `CAS JA MOODLE NALOG UPIS UZIVO POMOC ODJAVA TEST`, the
  same list as the server); `greskaSifre` gives the server's messages, `predlogSifre(naziv)` proposes initials ("Uvod u primenu računara" ->
  `UUPR`, one word -> first 4 letters), `uAdresu(sifra, id)` = the URL segment (code lower case, else the id), `adresaZaStudente(baseUri, ...)`.
- **Student routes** (`features/nalog/nalog.routes.ts`; the folder and class names stay `nalog`): `student/<predmet>[/<odeljak>]` (`predmetMatcher`),
  `student/<predmet>/vezbanje/:tipId` (`vezbanjeMatcher`, inside the tabs shell) and `student/<predmet>/materijal/:fajlId` (`materijalMatcher`,
  outside it), in `data-access/rute-predmeta.ts` (**no imports** besides router types: whatever the lazy route table imports lands in
  its chunk, and a page importing that module would pull the whole table with its guards; so the segment check and the reserved list are
  copies there, pinned equal by `adresa-predmeta.spec`). The pure address functions (`jeSegmentPredmeta`, `nadjiPredmet`, `adresaPredmeta`,
  `novaAdresa`, ...) are in `data-access/adresa-predmeta.ts`. `<predmet>` is `[A-Za-z0-9]{1,6}` and not reserved, and the
  matchers sit **after** the fixed routes (`pocetna`, `cas`, `predmeti`, `ja`, `test`, `moodle`, ...). `<odeljak>` is one of `ODELJCI_PREDMETA`
  (`casovi`, `ispiti`, `vezbanje`, `istorija`, `ocena`, `testovi`); anything else is the public 404. `?k=` and `?deo=` of the old page became
  these path segments; `casovi` is the default and is dropped from the canonical URL.
- **Resolving** (`data-access/predmeti-studenta.ts`, `PredmetiStudenta`, root): keeps the list of `GET api/public/nalog/predmeti` in memory
  (`PredmetStudenta.sifra`, optional: an older backend has no field) and turns a code (case-insensitive) or an id into the subject; when the
  remembered list lacks it (a code just added or changed) it asks once more; still nothing = "Predmet nije pronađen." (same as a foreign id). The
  tab Predmeti always refreshes it, logout (`JaPage`) forgets it. `kanonizuj(putanja)` replaces the URL (`replaceUrl`, query and fragment kept)
  when it differs: lower case, id -> code, no `/casovi`. Pages reuse the same component after that navigation and reload nothing for the same id.
- **Old subject URLs** (`student/predmet/:id`, `.../vezbanje/:tipId`, `.../materijal/:fajlId`, with `?k=`, `?deo=`, `?nivo=`; also what `/nalog/predmet/...`
  redirects to and what the server sends in bell items, pushes and mails, because the id is stable when a code changes) go through
  `pages/stara-adresa-predmeta.page.ts` (`novaAdresa`): resolves the subject and navigates with `replaceUrl`, so Back never returns there.
- **Both prefixes, one output:** every place that recognises the account by path text accepts `student` and `nalog` and produces only
  `student`: `shared/util/nazad` (`JAVNI_PREFIKSI`, `javnoNazad` rewrites `nalog...` to `student...` through `noviPrefiksNaloga`),
  `core/auth/istek-sesije` (`jeJavnaRuta`, also `/r`), `obavestenja.pravila.adresaStavke`, `skener.pravila` (QR of an old projector), `portal.pravila.jeTabCas`,
  `sw.js` (default `putanja` `student`, `OBAVESTENJE_DODIR` for both prefixes) and the student manifest (`start_url` `../../student`, `id` stays `/`).
- **Presentation review links by id:** `pregled-prezentacije.page` links to `/student/<id>...` without `PredmetiStudenta` (its lazy chunk has
  ~75 B gzip left, see `docs/agenti/podaci-o-ucenju.md` ("Budgets")); the target page canonicalises to the code. The HTML material page does use the store:
  `e2e/lenji-pregled.spec.ts` adds `RAST_SIFRE_MATERIJALA` (3 800 B, 1 850 B gzip; measured 2026-12-16: 19 623 -> 23 385 B, 8 606 -> 10 376 B
  gzip), again a measured growth, not a reserve. The initial bundle stays under 800 000 B (799.4 kB).
- **Teacher side** (`features/predmeti`): `PredmetInfo.sifra` (optional, nested subjects in other DTOs lack it), `CreatePredmetCmd.sifra`
  (required), `PredmetiApi.sifra` = `PATCH api/predmeti/{id}/sifra`. "Nov predmet" (`ui/predmet-dialog`) has the required field Šifra
  (`data-sifra`, suggestion from the name until edited by hand, shown upper case, hint "Adresa za studente: …/student/uupr", errors under
  the field incl. the server's 400/409 `Šifra …` texts via `data-access/sifra-forma.ts`). The hub header (`pages/predmet-hub`) shows
  `[data-sifra-nema]` "Predmet nema šifru. Studenti vide adresu sa brojem (/student/<id>)." with "Dodaj šifru", or the code with "Promeni"
  and the student link with a copy button; both open `ui/sifra-dialog` (`SifraDialog.otvori`, warning on change: "Linkovi sa starom šifrom
  (/student/<stara>) prestaju da rade. Linkovi iz obaveštenja i mejlova rade i dalje."), and `PredmetStore.postaviPredmet` shows the result.
- **Public regex:** `JAVNI_IZRAZ` (`e2e/javne-putanje.ts`) has `student(/|$)` right after `nalog(/|$)` (same as the wrapper templates and the
  staging map; `/nalog/...` stays public because it only redirects).
- **Tests:** unit `sifra-predmeta.spec`, `adresa-predmeta.spec` (matchers, translation table), `predmeti-studenta.spec`,
  `stara-adresa-predmeta.page.spec`, `nazad.spec`, `istek-sesije.spec`, `app.routes.spec` (`/nalog` redirect with query and fragment),
  `sifra-dialozi.spec`, the hub spec; e2e `nalog-portal.spec.ts` ("stari linkovi": `/nalog/predmet/1?deo=ispiti` -> `/student/pug/ispiti`,
  a subject without code at `/student/2`). The mock (`e2e/mock-portal.ts`) gives `PREDMET` the code `PUG` (`SIFRA`, `ADRESA_PREDMETA`) and leaves
  `PREDMET_OCENA` without one; one bell item still carries the old `nalog/predmet/1`.
