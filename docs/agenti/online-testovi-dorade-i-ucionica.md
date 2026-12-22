# Online testovi: dorade, Učionica uživo i režim računara
Pročitaj kad: radiš na doradama online testova (4.12, 8.12), Učionici uživo (/testovi/ucionica, 9.12), režimu računar = samo test, drugom testu na računaru ili e2e testovima.

- **Dorada 4.12. (spec section 24, plan "Dorada 4.12."):**
  - Student, computer: the header shows name and index in large type during the test. After "Predaj", while `potvrdaIdentiteta && !identitetPotvrdjen`,
    a full-screen card "Predato u HH:MM · Pozovi nastavnika i pokaži indeks" (`data-ceka-potvrdu`, polls every 5 s); then, when
    `rezultatDostupan`, `GET .../rezultat` once and `ui/rezultat-testa.component` (shared with `pages/rezultat-testa.page`: "Osvojio si X od Y",
    "Privremeno: …", "Još N poena čeka pregled", per field ✓ / ✗ / delimično only when `detaljiVidljivi`, correct values only with `tacniPrikazani`).
    With `sledeci`: "Sledi: <naziv>. Sačekaj da nastavnik otvori ulaz." (polls 5 s) and `navigateByUrl('/nalog/test/<id>', replaceUrl)` once
    `ulazOtvoren`; the page resets its local state on `:id` change. Self logout (2 min) never while confirmation or `sledeci` is pending; it starts
    when the result is shown (or the plain "Predato" message without a result).
  - `ui/test-kartica.component`: a `samoRacunar` test that is not PREDATO, on a session that is not RACUNAR (`SesijaStudenta.racunar()`), shows
    "Radi se na računaru: otvori <host>/r i skeniraj kod." (`data-test-racunar`) instead of the entry button. Below it the in-app scanner in mode
    `racunar` (`data-test-skener`, „Skeniraj QR sa računara“). `ui/test-zadatak.component`:
    `PRAVILO_VISE_TACNIH` under every VISE_TACNIH field (`aria-describedby`). `pages/racunar-odobri.page`: "Potvrdi samo ako sediš za tim
    računarom. Nastavnik na kraju proverava indeks." Subject tab "Testovi": unpublished allowed results with "privremeno".
  - Teacher: `ui/online-konzola` column "Indeks" (`Potvrdi` / `✓ HH:MM`, click = `ConfirmDialog` "Povuci"; after the smena closed `UnosDialog`
    for the required note), button "Čekaju potvrdu: N" toggles a filter, "Prijavi računar umesto studenta" = `ui/racunar-dialog` (native select of
    students, 4 digits, "Indeks proveren"; server errors stay in the dialog). Up to 600 px only name, index, state and Potvrdi stay (`.siroko`
    columns hidden) and the other row actions move to a `mat-menu` (`data-meni-reda`). `ui/podesavanja-testa` ("Šta student vidi", "Ko sme da
    radi test") in `ui/novi-online-test` (values from `GET sabloni-testa/{id}`), `pages/sablon-editor` (without "samo na računaru") and on tabs
    Priprema and Uživo of `ui/online-test` (`PATCH .../podesavanja` at once). `ui/online-rezultati`: "Identitet nije potvrđen" and grey points.
  - Budgets: the initial closure is byte-for-byte unchanged (828 260 B of initial files, same as the merge commit; Angular reports 799.90 kB
    after the merge with `staging`); no e2e byte budget was touched.
- **Dorada 8.12.:** test page: „Sledeći“ is the main (blue) button, „Predaj test“ is `dugme glavno opasno` (red, `--danger`), only in the
  bottom bar. After a leave of >= 1 s (`NAJKRACI_IZLAZAK_MS`) a strip „Izašao si sa testa. Nastavnik vidi svaki izlazak i koliko je trajao.“
  (`data-izasao`, in the `role="status"` area, „U redu“, 8 s) without taking focus. Result: the total is a separate card with the percent
  (`procenat`, `zbirSaProcentom`: „20 od 20 · 100 %“, no percent when max is 0), also in the subject's test list; below it `ui/rezultati-dana`
  shows the other online tests of the same day and subject with an available result (`predmetId` of the result, or `GET predmeti` by name from an older backend, `GET predmeti/{id}/testovi`,
  `GET testovi`) and „Ukupno“ only when all are available. Console: row orange from `PRAG_IZLASKA_S` = 10 s total, „⚠ izašao“ bold, counter
  „Izlazili: N“ filters like „Čekaju potvrdu“ (one filter at a time); the „Znaci“ cell stays a table cell (flex on the inner div). Native
  `<option>` colours come from tokens globally (`_base.scss`, form-field tokens in `_theme.scss`); the night token block is one rule for
  `:root[data-mode="noc"]` and `.rezim-noc` to stay inside the 800 000 B initial budget.
- **Učionica uživo (`/testovi/ucionica`, branch `feat/ucionica-uzivo`, front only):** several online tests of one term on one screen (lazy
  `pages/ucionica-uzivo`, links „Učionica uživo“ on the test list and in the online test header, `data-ucionica-uzivo`).
  - **Data:** `GET test/pretraga?pregledan=false&size=100&sort=datum,desc` every 30 s (no new endpoint), filtered on the client
    (`kandidatiIzSpiska`): ONLINE tests in ULAZ or U_TOKU on any date, PRIPREMA and ZAVRSEN only today. Then `GET test/{id}/online/konzola`
    per tracked test every `KONZOLA_MS` (3 s) while visible, one request in flight per test. A test older than the 100 newest unevaluated
    ones is not offered.
  - **Tracking:** a checkbox per test strip, stored in `gfs.ucionica-uzivo.testovi.v1` (`{testId: bool}`, pruned to the offered tests);
    without a choice ULAZ/U_TOKU are tracked and PRIPREMA/ZAVRSEN are not.
  - **One card per `studentId`** (`spojiPoStudentu`), one row per tracked test (`kratkiNazivi`: the part after the last „–“, the whole name or
    the group when two tracked tests collide); the row of the test he is working on is highlighted; orange when the total time outside
    on any test is >= `PRAG_IZLASKA_S`.
  - **Seats are per student**, in `gfs.ucionica-uzivo.v1` (same `Raspored` shape as the single-test key `gfs.ucionica.raspored.v1.<id>`,
    which stays separate); „Isprazni raspored“ asks first.
  - **„Potvrdi indeks“** (`ui/ucionica-uzivo/potvrda-svuda.ts`) calls `identitet` on every tracked test where he entered and is not
    confirmed, **one after another** (`concatMap`: the backend locks the student's primerci on other tests of the day). One note is asked
    once when any of those smene is closed. A partial failure names the test in the snackbar. The other card actions are per test, grouped
    by test in the menu.
  - **Shared with the single-test Učionica** (`ui/ucionica/`): `STIL_UCIONICE` (`ucionica.stil.ts`), `PunEkran` (`pun-ekran.ts`, „Proširi“
    and Esc), `UredjivanjeRasporeda` (dimensions, Rotiraj, place, drag), `celijeMreze`, `…RasporedPoKljucu`. The test dialogs (Produži,
    Vrati, Poništi, Prepisivao, Potvrdi/Povuci indeks, Pokreni, Završi smenu) live in `ui/radnje-testa.ts` (`RadnjeTesta`, root), used by
    `online-konzola`, `online-test` and Učionica uživo.
  - **e2e:** `e2e/online-ucionica-uzivo.spec.ts` (`mock.online.usaoStudent`).
- **Učionica, dorada 9.12. (both views: the console's Učionica and Učionica uživo, branch `fix/ucionica-dorada`, no backend):**
  - **Equal seats:** every seat, empty or taken, has the same fixed size (`.mreza` rows `var(--visina-mesta, 9.5rem)`, equal columns, card
    content clipped). In the normal view a grid that does not fit scrolls; in „Proširi“ everything still fits and the seats stay equal.
    Učionica uživo makes the seat taller per tracked test (`visinaMesta`).
  - **Smooth „Rotiraj“:** `ui/ucionica/flip-rotacija.ts` (`FlipRotacija`, FLIP with Web Animations, 420 ms, seats and board keyed by
    `data-mesto` / `data-tabla`; instant with `prefers-reduced-motion`), passed to `UredjivanjeRasporeda` as the third argument. e2e that
    measure positions after „Rotiraj“ wait until `document.getAnimations()` is empty.
  - **Strip „Nisu raspoređeni“ only for students who entered** (`jeUsao`: CEKA, RADI, PREDAO; `usliBezMesta`); the free-seat menu lists
    the same.
  - **„Gde sedi?“:** `PracenjeUlazaka` (`ulasci.ts`) compares the entered-without-seat set on every refresh; the first refresh is the
    baseline (nobody pops up), new ones queue and are offered one at a time („još N“), „Kasnije“ drops one without a new pop-up, and there is
    no offer without a free seat. Console, view Tabela: `PonudaMesta` (`ponuda-mesta.ts`), a non-modal box in the corner with a small grid in
    the same orientation (`data-ponuda-kutija`, `data-ponuda-mesto`, „Kasnije“, „Otvori Učionicu“); it never takes focus and announces through
    a `role="status"` that is always present. View Učionica and Učionica uživo (also in „Proširi“): `UcionicaPonuda` strip, the new student
    first in the strip with „novo“ (`data-novo`, pulse), free seats become one-click targets (`data-cilj`). Učionica uživo compares only when
    every tracked test has a console (`spremno`) and takes a new set of tracked tests as a new baseline (`osnova`, `upoznaj`).
- **e2e:** `e2e/mock-online-testovi.ts` (`mock.online`, no online tests by default; helpers `napravi(stanje, izmena, podesavanja)` (default
  `KLASICNA_PODESAVANJA` = behaviour before the dorada; `NOVA_PODESAVANJA` = new defaults), `zavrsiTest`, `otvoriUlaz`, `potvrdiIdentitet`,
  `racunarOdNastavnika`, `pokreniTest`,
  `izmenaSaStrane`, `unetoStudenta`, `predaoStudent`, `odobriZahtev`, `drugiUredjaj`), specs `e2e/online-test-student.spec.ts` (network
  guard on `nalog/test/:id`, `nalog/racunar/:token` and `/r`, no answer key in any student response, stale 409, other device, result,
  axe day/night) and `e2e/online-test-nastavnik.spec.ts` (template, generate, flow, console, results, publish, projector, axe day/night).
  The student API regexes of the public-network specs include `testovi` (the card asks on Početna and Čas); unit specs of Početna and
  Čas flush `GET api/public/nalog/testovi` in `afterEach`.
- **Computer = test only (9.12.2026, branch `fix/racunar-samo-test`):** the server answers every `api/public/nalog/**` and `api/public/lti/**`
  call of a RACUNAR session outside its allow-list with 403 `Na računaru je dostupan samo test.` (GFSSystem `PristupMatrica.racunar()`). Front:
  - `nalog/test` (`pages/test-na-racunaru.page`, lazy, in `NALOG_RUTE`) is where `/r` lands after QR approval, "Imam kod" and the teacher's
    "Prijavi računar umesto studenta" (`NA_TEST_RACUNARA`). It reads `GET testovi` and goes to one test: `testNaRacunaru` (`testovi-studenta.pravila`):
    the test already running, else the only unsubmitted one, else the newest submitted (result and self logout); several unsubmitted: the student
    chooses (see "Choosing a test" below). With none:
    `NEMA_OTVORENOG_TESTA` and a poll every `IZBOR_TESTA_MS` (5 s). Only the name and "Odjavi se" (back to `/r`); a phone session goes to Početna.
  - Guard `samoTestNaRacunaru` (`data-access/racunar.guard.ts`, `canActivateChild` on the tab shell, `canActivate` on `moodle`, `racunar/:token`
    and the HTML material): RACUNAR -> `/nalog/test`, **without a request**: `SesijaStudenta.ja` when known, else the browser mark
    `localStorage` `gfs-racunar` that `/r` sets after a computer login (cleared by every computer logout, and by `nalog/test` when `GET ja` says
    the session is not RACUNAR or is gone). Phones never carry the mark, so their network is unchanged (the strict network e2e specs count calls).
    Second line: the tab shell hides tabs, bell, strips and polls on RACUNAR and navigates to `/nalog/test` as soon as `ja` says RACUNAR.
  - `pages/test.page`: on RACUNAR in ULAZ it enters by itself once per test when the test is in `GET testovi` without an entry code
    (`udjiSamNaRacunaru`) and is the only unsubmitted one, so the console sees the student.
    After "Predaj" with `sledeci.ulazOtvoren` the card shows the link "Sledeći test: <naziv>" (`data-sledeci-test`) and the page moves there at once
    (and enters it). Self logout: `samaOdjavaKrece` (never while `sledeci` exists, also before its entry opens, while confirmation is pending or the
    result is loading).
  - `ui/rezultati-dana` takes `RezultatTestaStudenta.predmetId` (new, optional) instead of `GET predmeti`, which RACUNAR may not call.
  - e2e: `mock-api.ts` answers the same 403 for a RACUNAR session (`RACUNAR_SME`); `online-test-student.spec.ts` covers approval -> choice of
    the test, the second test after "Predaj", `nalog/predmeti` back to the test and "Nemaš otvoren test" -> entry when it opens.
- **Second test on the computer (9.12.2026, branch `fix/drugi-test-na-racunaru`):** every computer login (QR or code) is a new device, so a
  test already entered elsewhere answers `GET stanje` 409 `Test je otvoren na drugom uređaju.` Rules:
  - `PolaganjeStore` sets `zakljucano` on that 409 also on the first load (`polaganje` stays null) and in the background refresh; `racunar`
    survives a test switch. `test.page` shows the banner `data-drugi-uredjaj` with „Nastavi na ovom računaru" (`data-nastavi-ovde`, `udji`
    with `preuzmi: true`; the console counts the device change) **before** `@if (!p)`, in ULAZ, CEKANJE and U_TOKU.
  - After „Predaj" (PREDATO/ZAVRSEN with `sledeci` or on a computer) the page also polls `GET testovi` every 5 s and moves to
    `drugiTestZaUlaz` (computer: same rule as the choice page, several left -> back to the choice; phone: entered first, then open entry, smallest
    id, without `samoRacunar`). So a server `sledeci`
    that points at a test without an entry (older backend ordered by id) never hides an entered or open test.
  - „Odjavi se" while `sledeci` exists asks first (`ConfirmDialog` „Imaš još test: <naziv>", `JOS_TEST_TEKST`, „Ipak se odjavi").
  - Bottom bar (`.dno`, grid): „Sve je poslato." left (during an outage see `docs/agenti/online-testovi-osnova.md` ("Server outage during a test")), „Prethodni" / „Sledeći" (blue) in the middle, „Predaj test" (red) far right behind
    a line (`.zavrsi`); on the last task „Sledeći" is disabled, not removed. Up to 720 px the status takes the first row.
  - `ui/test-kartica`: all `samoRacunar` tests that are not PREDATO, on a phone session, are one card `data-test-racunar-kartica`
    („Testovi na računaru", names joined, `li[data-test-stavka]` per test) with one scanner; other tests keep their own cards.
  - The component styles of `test.page` sit right under the 4 kB warning: group shared declarations instead of adding new ones.
- **Choosing a test (22.12.2026, branch `feature/izbor-testa`):** the computer used to enter the waiting room of an old test by itself, and the
  started one could be reached only by typing its address. One rule, `testZaUlazNaRacunaru`: a test **running** for the student always wins; one
  unsubmitted test is entered automatically; several (`IZBOR_TESTA`) are never entered automatically.
  - `ui/izbor-testa.component` (list with `stanjeNaIzboru`, button `dugmeNaIzboru`: „Počni" only when `TestNaNalogu.pokrenut`; an older backend
    without the field gives „Uđi") is used by `student/test` (poll every 5 s) and by `ui/ostali-testovi.component` below the waiting room and the
    entry card of `test.page`. A click enters on the server (which frees the other waiting room), then opens the page; a refused entry shows the
    server's reason and re-reads the list.
  - A session that ends during a test (401): a computer goes to `/r` (QR), and after the new login the choice page leads back to the running test;
    a phone still goes to `student?nazad=…`.
  - On a computer `sledeci` only drives the text and the self logout; where to go next is decided from `GET testovi`.
  - „uređaj N×" (table, Učionica and its aria text) only on a test that may also be taken on a phone: on a computer-only test every new login is a
    new device, so the number says nothing (`samoRacunar` input; the events stay in the primerak's log).
  - Teacher: `StudentKonzole.biraTest` -> „Na računaru, bira test" (`stanjeUKonzoli`) in the console, Učionica and Učionica uživo.
