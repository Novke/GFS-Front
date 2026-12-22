# Studentski nalog, portal (tabovi) i objava ocena
Pročitaj kad: radiš na features/nalog (prijava kodom, tabovi Početna · Čas · Predmeti · Ja, vežbanje, pregled prezentacije) ili objavi predloga ocena na nastavničkoj strani.

- **Student account `nalog`** (`features/nalog/`, a `JAVNI_FEATURE`): route `nalog` in `PublicLayout` whose children
  `NALOG_RUTE` come through `loadChildren` (the route table itself is lazy, like `banka`, so the initial bundle carries only the
  entry; the public 404 under `/nalog` is appended in `app.routes.ts` because `NotFound` lives in `core/layout`). Allow-list: `JAVNO_DOZVOLJENO` plus `DOZVOLJENO_PO_FEATURE['features/nalog']` = `shared/ui/confirm-dialog`
  (Angular Material dialog/button and rxjs only), `shared/util/datum.pipe` (`@angular/core` only) and `shared/util/termin`
  (no imports; a rule test keeps it import-free); never `core/state`,
  `core/auth`, teacher API clients or `features/studenti`. `data-access/`: `nalog.api.ts` (only `api/public/nalog/*`, all
  `LOCAL_ERRORS`; bodies carry `{indeks, godina}`), `nalog.models.ts` (DTOs as on the server), `nalog.pravila.ts` (code digits,
  `porukaGreske`; `javnoNazad` now lives in `shared/util/nazad.ts`). `ui/`: presentational steps with inputs/outputs and no HTTP, reused by `nalog/moodle` (F5):
  `IndeksKorak` (`posaljiKod`, `imamKod`: "Imam kod od nastavnika" goes to the code step **without** sending a mail, plan C), `KodKorak`
  (`odNastavnika` = dictated code: label "Kod od nastavnika", no mask, no "Ne stiže mi kod", the resend button is "Pošalji kod na mejl";
  `prijavi`, `posaljiPonovo`, `neStize`, `promeniIndeks`; `slanjeBroj` restarts the
  60 s wait of "Pošalji ponovo", `CEKANJE_PONOVO_S`; the field has `inputmode="numeric"`, `autocomplete="one-time-code"`,
  `maxlength="6"`, and a pasted code with spaces or a dash is reduced to its 6 digits before `maxlength` cuts it),
  `NalogPregled` (index, name, masked e-mail, Moodle, devices, "Odjavi se", "Odjavi sve uređaje"). `pages/nalog.page.ts`: step
  signal `'ucitavanje' | 'greska' | 'indeks' | 'kod' | 'prijavljen'`; first load `GET stanje` (+ `GET ja` when signed in;
  `ja` 401 = index step); after a successful code `navigateByUrl(javnoNazad(nazad))`, otherwise the account screen; an
  already signed-in student with a safe `nazad` gets a "Nastavi" button, never an automatic jump (no loop). `javnoNazad`
  (`shared/util/nazad.ts`, re-exported by `nalog.pravila.ts`, also used by `/prijava`) is `bezbednoNazad` plus a public first segment (`uzivo`, `upis`, `nalog`): a teacher route
  (`predavanja/3`) is ignored as if absent (the student has no teacher session), and a `nazad` to the same page
  (`nalog`, `nalog?...`) shows the account screen instead of navigating (the reused component would stay on the code step). Server texts are
  shown verbatim ("Ako nalog postoji, kod je poslat.", 401 "Kod nije ispravan ili je istekao.", 429, 503, "Javili smo
  nastavniku."); "Odjavi sve uređaje" confirms with `ConfirmDialog`. Focus moves to the step heading (`h2`) after each step change.
  **Since phases 2-3 (below):** after a successful code without `nazad` (or with a `nazad` to `nalog` itself) and for an already
  signed-in student opening `/nalog` without `nazad`, the page goes to the tab Početna (`NALOG_POCETNA = 'nalog/pocetna'`, `replaceUrl`); the
  `prijavljen` step with "Nastavi" exists only for a safe `nazad` elsewhere. Devices and logout live on the tab Ja.
- **Account tabs Početna · Čas · Predmeti · Ja (student portal phases 2 and 3; spec `2026-10-28-studentski-portal-design.md` section 12 in
  `Novke/GFS-deploy`; Početna since `feature/portal-pocetna`):** `nalog.routes.ts` keeps `''` (login, `NalogPage`) and `moodle` outside, and
  puts `pocetna`, `cas`, `cas/:token`, `predmeti`, `predmet/:id`, `predmet/:id/vezbanje/:tipId` (`?nivo=`), `prezentacija/:id` and `ja`
  under the lazy shell `pages/tabovi.page.ts` (`NalogTabovi`: bottom nav `aria-label="Nalog"`, four columns, `data-tab`,
  `aria-current="page"`). Every page is lazy; nothing of it is in the initial bundle. Outside the Čas tab the shell polls
  `GET api/public/nalog/cas` (`sledeciUpitTrakeMs`: ~10 s on a lecture, 30 s while the group's lecture runs without the student
  (`uToku`), else 60 s; at once on `visibilitychange`, a hidden page does not poll, 429 backs off to 120 s) and shows one strip:
  "Prezentacija je počela · Uđi" (`[data-traka]`, link `uzivo/<kod>?sa=cas`) while a run of the lecture the student is checked in on
  runs, else "Predavanje je u toku · <predmet · tema> · Čekiraj se" (`[data-traka-u-toku]`, link to the tab Čas, warn colours) when
  `CasStanje.uToku` says today's lecture of his group runs and he is not checked in; either one also puts a red dot on the Čas tab
  (`[data-tacka]` plus a visually hidden "(čas je u toku)"). Only the Čas tab enters the run by itself. Any 401 of a tab page or the shell goes to
  `putanjaPrijave(router.url)` = `nalog?nazad=<this tab>`. **Teacher session in the same browser:** the server always takes it before
  the student cookie, so every student path answers 403 „Nemaš pristup.“ (`sesijaNastavnika`); pages treat it like a 401
  (`trebaPrijava(e)`, then `naPrijavu(router, e)` in `data-access/na-prijavu.ts`), and the redirect carries the history state
  `{ nastavnik: true }`. The login page then shows the step `nastavnik` ("Prijavljen si kao nastavnik", `[data-sesija-nastavnika]`: private
  window or teacher logout, "Nastavi" back to the form, "Nastavnički deo" = `/`) instead of the form; a 409 „Odjavi se kao nastavnik.“ on
  "Pošalji kod" or "Prijavi se" shows the same step. After the teacher logs out, the code login returns to `nazad` as usual. `data-access/portal.api.ts` calls only `api/public/nalog/{predmeti,
  predmeti/{id}/{prisustvo,vezbanje,moji-zadaci,prezentacije,ocena}, prezentacije/{id}, vezbanje, vezbanje/{id}/{provera,resenje},
  podesavanja}`, all
  `LOCAL_ERRORS`; `portal.models.ts` mirrors `dto/portal`; `portal.pravila.ts` holds the pure rules (`putanjaPrijave`, `jeTabCas`,
  `ucinak`, `opisPredmeta`, `idIzRute`, `nivoIzUpita`, `zvezdice`, `status`). Students never see the word "banka": the practice part is
  "Zadaci za vežbanje".
  - **Početna** (`pages/pocetna.page`, the default tab after login): "Zdravo, <ime>!", a welcome line, "Grupa X · generacija Y"
    (`GET api/public/nalog/ja`), the button **"WhatsApp grupa"** (`[data-wa-grupa]`, `target="_blank"`, `rel="noopener noreferrer"`)
    when `StudentJa.waLink` passes `waLinkZaPrikaz` (it stays after joining, as a shortcut), the self-contained card "Naredni časovi"
    (moved here from the tab Čas) and `[data-instalacija-mesto]` with the app install card (`InstalacijaKartica mesto="pocetna"`, see
    `docs/agenti/raspored-i-obavestenja.md`). 401 goes to the login with a return here; other errors show the text and "Pokušaj ponovo".
  - **Predmeti** (`pages/predmeti.page`): subjects from the student's groups (own group plus lectures attended with another group),
    "Prisutan na x od y · n tipova za vežbanje", chip "Ocena objavljena".
  - **Predmet** (`pages/predmet.page`, `/student/<sifra>[/istorija|ocena|testovi]`, `replaceUrl`; until "Šifra predmeta" `?k=`): Materijali has three parts Časovi · Ispiti · Vežbanje
    (`/student/<sifra>[/ispiti|vezbanje]`, until then `?deo=`, see `docs/agenti/uzivo-fajlovi-i-materijali.md`): presentations shown in finished runs (`[data-prezentacija]` -> review)
    with their files, exam preparations, and the open practice types per topic (`[data-tip]`); Istorija = attendance list and "Moji zadaci sa
    časa" (`ui/moj-zadatak.component`: own variant, what was entered, "Prikaži rešenje" toggles the correct values and the solution
    image, "Vežbaj ovaj tip"); Ocena = "Ocena još nije objavljena." until the teacher publishes, then the published snapshot. Each card
    loads once, lazily.
  - **Vežbanje** (`pages/vezbanje.page`, `ui/vezbanje-unos.component`): `POST vezbanje {tipId, nivo}` draws a variant (no correct
    values in it), "Proveri" shows per-field Tačno/Netačno only (editing a field clears its result), "Prikaži rešenje" fetches the correct
    values and the solution image, "Sledeći zadatak", level buttons ★/★★/★★★ with counts (a level with 0 is disabled; `?nivo=`).
    Opening the page or changing the level sends `{tipId, nivo}`, so the server hands back the student's untouched attempt of that type
    and level from the last 10 min (a reload is not a new draw); only "Sledeći zadatak" / "Novi zadatak" send `novi: true`
    (`PortalApi.noviZadatak(tipId, nivo, novi, razlog)`, `razlog` required: `PRVI` | `NIVO` | `NOVI`, see `docs/agenti/podaci-o-ucenju.md`; 60 new
    draws per hour, then 429 with the server text). 409 "Ovaj zadatak je upravo na
    času; pokušaj posle." on "Proveri"/"Prikaži rešenje" keeps the task and shows the text (a variant drawn in an active run is never
    drawn for practice). A check after "Prikaži rešenje" still shows the per-field result, but counts neither on the server nor in the
    session's "Tvoj učinak". Field rules are shared with the phone in class through `features/uzivo/ui/polja-zadatka` (pure functions).
    No points.
  - **Pregled prezentacije** (`pages/pregled-prezentacije.page`): only slides the group saw in a finished run, rendered by the projector
    renderer `features/uzivo/ui/slajd-prikaz.component` inside `@defer (on viewport)` in their final state (all PLATNO steps), no notes.
    The renderer's input type is the narrow `SlajdZaPrikaz` (`features/uzivo/ui/slajd-za-prikaz.ts`, types only), so the page never
    imports `uzivo/data-access`. PITANJE: "Tvoj odgovor" and a "Prikaži tačan odgovor" toggle, only when `SlajdPregleda.tacanPoznat`
    (the question comes from the group's own round snapshot; without one the server sends no correct values and the page shows no
    toggle); ZADATAK: own tasks and "Vežbaj". The page is its own lazy chunk: `e2e/lenji-pregled.spec.ts` (build only, spec 6.2) checks
    it is only `import()`ed, outside the initial closure, own closure <= measured 89 772 B + 10 % (gzip too), and without editor,
    ProseMirror, formula editor or full `mathlive`.
    `ui/slika-zadatka.component` shows task SVGs (`api/public/mediji/<uuid>` as `<img>`) with "Uvećaj".
  - **Ja** (`pages/ja.page`, `ui/nalog-pregled.component`): name, index, group and generation, masked e-mail, Moodle status, devices,
    "Odjavi se" / "Odjavi sve uređaje" (logout returns to `nalog` with the message in history state). `nalog/moodle` "Otvori nalog"
    links here. Below it the self-contained card "Obaveštenja" (`ui/podesavanja-obavestenja.component`, `[data-podesavanja]`; push
    device state, switches per kind and the mail checkbox, see `docs/agenti/raspored-i-obavestenja.md`), the install card and, last, the notice
    "Šta GFS beleži" (`ui/sta-gfs-belezi.component`, see `docs/agenti/podaci-o-ucenju.md`).
  - **Allow-list** (`DOZVOLJENO_PO_FEATURE['features/nalog']` in `eslint-rules/javna-ruta-konfig.js`, each entry read with its own
    imports): `features/uzivo/ui/{polja-zadatka,tekst-formule.component,tekst-formule,format}`, the slide renderer
    `ui/slajd-prikaz.component`, `ui/slajd-za-prikaz` and `features/uzivo/izlaz-iz-izvodjenja` (no imports; also on the
    `features/uzivo/javno` list), and the PWA modules `core/pwa/{instalacija.pravila,instalacija,instalirana-aplikacija,uputstvo-instalacije.component,
    service-worker,manifest,push-uredjaj}` (none of them imports `core/api`, `core/state` or a store). Types of a ui component's inputs are re-exported from that ui file
    (`slajd-za-prikaz.ts`, `polja-zadatka.ts`), because `gfs/granice-featurea` also forbids `import type` from another feature's
    `data-access`.

## Grade publication (student portal phases 2-3, teacher side)

`features/ocene/ui/objava-ocena.ts` (`app-objava-ocena`, rendered by `OcenePregled` when the group has students, so on `/ocene`
and on the subject hub's Ocene tab): `OceneApi.objava/objavi/povuci` = `GET ocenjivanje/predmet/{p}/objava?grupa=`, `PUT|DELETE
ocenjivanje/predmet/{p}/objava/{grupa}` (all `tiho`). Until "Objavi predloge" students see nothing of the grade (not even test or
homework points); publishing stores a snapshot per student, "Objavi ponovo" replaces it, "Povuci" removes it; each with a confirmation.
Attendance and tasks from class are visible to students regardless.
