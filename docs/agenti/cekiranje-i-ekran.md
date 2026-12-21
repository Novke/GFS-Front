# Čekiranje prisustva i Ekran predavanja
Pročitaj kad: radiš na QR čekiranju prisustva (student i nastavnik) ili na Ekranu predavanja (projektor za ceo čas i tabla).

## Čekiranje (student portal, phase 1)

Spec `docs/superpowers/specs/2026-10-28-studentski-portal-design.md` in `Novke/GFS-deploy` (sections 4-8), plan next to it. A
student confirms attendance by scanning a QR on the projector; the backend decides who counts (group, account, 20-30 s token,
lecture not finished) and writes the PRISUSTVO activity; the front only shows the QR, routes the phone and polls.
- **Token and link:** `GET api/predavanja/{id}/cekiranje` (teacher, `core/api/cekiranje.api.ts`, always `LOCAL_ERRORS`) returns
  `{token, vaziDoMs, serverVremeMs, datumNijeDanas, cekirani[]}`; the token is `<predavanjeId>.<22 chars>`, changes every 10 s and
  is `null` for a finished lecture. `linkCekiranja(token)` = `new URL('nalog/cas/' + token, document.baseURI)`. The secret never
  reaches the front. `CekiranjeApi` is in `core` because the lecture Ekran, the lecture page and Uživo share it.
- **Teacher screens:** the lecture Ekran in its lecture mode (`predavanja/:id/ekran`, button "Ekran" on the lecture page, see
  "Ekran predavanja"; the component is still `pages/predavanje-projektor.ts`, embedded with `[ugradjen]="true"`) polls every 3 s
  (`CEKIRANJE_MS`, only while the tab is visible, `exhaustMap`, an error keeps the last QR) and shows the QR as large as the screen height allows (right column `min(60vw, 100dvh - 120px)`, canvas 1080 px), and in the left column under the attendance number the
  instruction, "Čekirano: N" (count only, never names on the projector) and the address and, when `datumNijeDanas`, "Ovo predavanje je od … Da li si
  hteo novo predavanje?". The lecture page polls every 5 s (`OSVEZAVANJE_DETALJA_MS`) while live: the "Čekirani" panel
  (`ui/cekirani-panel`: time, "kasnio" after 15 min, "isti telefon kao X") and `PredavanjeStore.osvezi()`, which merges server
  activities only into rows without pending saves (per-student confirmation counters snapshotted at request time), so a check-in
  appears in the grid without overwriting a teacher's click. Uživo: a run that belongs to a lecture has **one QR, the check-in**
  (spec `2026-12-15-ekran-predavanja-design.md`): while the join screen or the Q overlay is shown, `IzvodjenjeStore` polls the same
  endpoint every 3 s (`QR_CEKIRANJE_MS`), `qrLink` is the check-in link (`''` until the first token, the QR then says "Učitavam QR…";
  a failed request keeps the last token) and `cekiranjeQr` (`{broj, datum}`) switches `prijava-ekran` and the Q overlay to the
  check-in look ("Skeniraj QR telefonom da potvrdiš prisustvo", "Čekirano: N", "U prezentaciji: N"), **without the join code or
  link**; a lecture from another day shows the QR with the warning "Ovo predavanje je od … Da li si hteo novo predavanje?" (same as
  the Ekran). The strip "…/uzivo · kod …" on slides (`kodTraka`) is hidden for lecture runs. A run without a lecture keeps the join
  QR and code. Since the backend rule of the same branch (GFSSystem `UcesnikService`) a run of a lecture admits only a signed-in
  student who is "on the class" (check-in in the last 5 h or any activity on the lecture), so a join code alone would not help a
  student anyway. Console and remote show "čekirano N"; the answer count is `N / max(brojOcekivanih ?? ucesnici, brojOdgovora)`.
- **Student `/nalog/cas` and `/nalog/cas/:token`** (`features/nalog/pages/cas.page.ts`, public, `CasApi` = only
  `api/public/nalog/cas`, `/skeniraj`, `/potvrdi`, all `LOCAL_ERRORS`): with a token the address is replaced by `/nalog/cas` at once
  (`Location.replaceState`, the token stays in no history), then `POST skeniraj`. A signed-in student gets the lecture state; a
  student without `gfs_student` gets a one-time key, which goes to `sessionStorage` `gfs-cas-kljuc`, and the page goes to
  `nalog?nazad=nalog/cas` (`javnoNazad` accepts the `nalog` prefix); back on `/nalog/cas` the key goes to `POST potvrdi` and is
  deleted (401 keeps it and returns to the login, network/5xx keep it for "Pokušaj ponovo", other errors delete it). Without a
  token and key: `GET` state (401 = login). While on the lecture it polls every 10 s ± 2 s (`sledeciUpitMs`) and at once on
  `visibilitychange`; a hidden page does not poll; 429 backs off 20, 40, at most 60 s without a message; a network error keeps
  the view (and reschedules the next poll). A 429 on `skeniraj` or `potvrdi` (a classroom behind one NAT scanning at once) repeats the same step after 1-9 s
  (`odlaganjeKoraka429`, short because the token lives 20-30 s) up to 5 times, then shows the message with "Pokušaj ponovo";
  the key stays. The backend accepts a key only from the phone that scanned (same `gfs_uredjaj` cookie). A state with `izvodjenje`
  navigates to `uzivo/<kod>?sa=cas` with `replaceUrl` (Čas does not stay in history under the run, so Back never lands on a page
  that enters again), **unless the student left that run himself**: `features/uzivo/izlaz-iz-izvodjenja` (no imports) keeps the code
  in `sessionStorage` `gfs-uzivo-izasao` when `uzivo/<kod>` is destroyed while the run still goes on (Izađi, Back, another link), and
  opening `uzivo/<kod>` clears it; then Čas shows "Prezentacija je u toku · <naziv>" (`[data-izasao]`) and the link "Uđi u
  prezentaciju" (`[data-udji]`), and keeps polling. Another run (another code) still enters by itself. A finished lecture or removed
  attendance shows a note ("Čas je završen." / "Nisi više na času.") above the not-checked-in view and **keeps polling** (60 s, 30 s
  while `uToku`; only while visible), so a new lecture of the day is noticed. Server texts are shown verbatim (410 "QR je istekao.
  Skeniraj ponovo sa table.", "Čekiranje za ovaj čas je završeno.", "Čekiranje je isteklo. Skeniraj QR ponovo."). `/nalog/cas` is
  the tab Čas inside the account shell, **live only** (no "Naredni časovi" any more): not checked in and the group's lecture runs
  (`CasStanje.uToku = {predmet, tema}`, `opisUToku`) = h2 "Predavanje je u toku" and "Skeniraj QR sa table da te nastavnik vidi na
  času." (`[data-u-toku]`); otherwise "Nisi na času · Skeniraj QR sa table." (`[data-nije-na-casu]`). Both end with an empty
  `[data-skener-mesto]` (hidden while empty) where the in-browser QR scanner of the push work goes.
- **Uživo phone:** `?sa=cas` (`uzivo-student.page.ts`, `saCasa`) returns to `nalog/cas` 3 s after `kraj` or `izbacen`
  (`POVRATAK_NA_CAS_MS`, text "Vraćam te na čas…", `replaceUrl`). The header has **"Izađi"** (`[data-izadji]`): with `?sa=cas` to
  `nalog/cas` (`replaceUrl`), a signed-in student (`prijavljenStudent`) to `nalog/pocetna`, a guest to the code entry `uzivo`; leaving
  a running run records the exit marker above. Under the name the header shows the participant's own accuracy (`[data-tacnost]`,
  `tacnostUcesnika`: "Tačno x od y", x a sum of shares since V30 ("Tačno 3,5 od 5"), plus "N poena · " in takmičenje) and the "Gledaj u tablu" screen repeats it ("Do sada: …",
  `[data-skor]`); both come only from the server (`LicnoStanje.tacnih`/`dugovanih`, the leaderboard rule: owed questions with a
  correct answer, the current round counts only after "Tačno"), and nothing shows while `dugovanih` is 0 or missing (old backend). After "Tačno"
  a VISE_TACNIH question with the participant's own `LicniOdgovor.izabrane` shows "Tačno!" / "Delimično tačno" (`--warn`) /
  "Netačno" by `udeo`, a line "Pogodio si 1 od 2 tačna." and every option with its state (`[data-stanje]` pogodjena, pogresna,
  propustena, ostala; option text only when the snapshot carries it, so DUGMAD mode shows shape and letter only); a reload
  rebuilds it from the server snapshot. A scored run of a lecture requires a check-in: the join 403 with
  `PRVO_CEKIRANJE` ("Prvo se čekiraj: skeniraj QR sa table.") is phase `cekiranje` (message and "Moj nalog", no retry, the
  connection closes); 403 `IZBACEN` is `izbacen` ("Nastavnik te je uklonio iz ovog izvođenja.", for a guest and a student alike: since the
  moderation work there is no "Uđi ponovo" any more, the server refuses the same phone by its `gfs_uzivo` cookie); any other 403 goes to `nalog` as before.
- **Tests:** unit specs next to each file; e2e `e2e/cekiranje.spec.ts` (scan -> wait -> run -> end -> back on the lecture,
  login with a key, server messages, `/nalog` to Početna and the lecture on the tab Čas, no loop on Back, Izađi and "Uđi u
  prezentaciju", the "Predavanje je u toku" strip and Čas view, axe in day mode, projector QR changes and shows no names, a finished
  lecture has no QR and no request). The mock's `cekiranje.uToku` is set by the test. The mock (`MockApi.cekiranje`) returns a new token on every `GET predavanja/:id/cekiranje`
  so the test sees the change without waiting 10 s.

## Ekran predavanja (one projector window for the whole class)

Branch `feature/ekran-predavanja` in GFSSystem and GFS-Front (2026-12-15). Spec `docs/superpowers/specs/2026-12-15-ekran-predavanja-design.md`
in `Novke/GFS-deploy`, plan next to it. Before it a class needed two or three projector windows (the lecture projector with the check-in QR,
the run's `publika`, the board's audience) and the teacher alt-tabbed between them; now the lecture page has one button **"Ekran"**
(`data-ekran`) that opens one window which shows the right thing by itself and never reloads (fullscreen stays).
- **Route and modes:** `predavanja/:id/ekran` (`features/predavanja/pages/ekran-predavanja.ts`, `EkranPredavanja`, `ProjectorLayout` with
  `celaStrana` and `projekcija`, `nastavnikGuard`, title "Ekran"); `predavanja/:id/projektor` only redirects here (old links and open tabs).
  Host attribute `data-rezim` = the mode, priority **run > board > lecture** (`rezimEkrana` in `data-access/ekran.pravila.ts`):
  `izvodjenje` = the embedded `app-publika [izvodjenjeId]` (slides, questions, Home/Q with the check-in QR, polls over the slide);
  `tabla` = `app-tabla-publika [predavanjeId]` plus `app-anketa-projektor` over it; `predavanje` = `app-predavanje-projektor [ugradjen]`
  (title, attendance, check-in QR, poll instead of the QR; embedded = no back link, Esc ignored, toolbar hidden in fullscreen, "Pun ekran").
- **Which run:** `GET izvodjenja?predavanjeId=<id>` (`PrezentacijePredavanjaApi.izvodjenja`) every 3 s (`EKRAN_PROVERA_MS`), one request at
  a time (a request hanging longer than `EKRAN_UPIT_ROK_MS`, 10 s, is dropped at the next tick), only while the window is visible and at once
  on `visibilitychange`; without any hint `aktivnoIzvodjenje` takes the newest `AKTIVNO`. Plus the channel (below): a console of the same
  browser reports its run at once. `posleUpita(lista, nagovestaj, ...)`: the teacher's **choice** (`izbor`: a console that loaded or whose
  window got focus) stays on the Ekran while the query lists it as `AKTIVNO`, even when another, newer run is active (two runs on one lecture:
  click into the console you want); a hint the query does not list yet wins for `NAGOVESTAJ_MS` (8 s), after that the server wins. A mere
  answer to `pitaj` (`odgovor: true`) is not a choice: it switches only to a newer run and never overrides a choice. When the embedded publika sees `ZAVRSENO` it emits `zavrseno({id,
  krajNaPlatnu})`: the Ekran keeps the podium or "Hvala!" on the wall for `KRAJ_NA_EKRANU_MS` (20 s) when the run ended from the end
  screen (`krajNaPlatnu`), otherwise it returns at once, then polls again (a next run may already be running); a new run replaces the end
  screen immediately. Finished runs are remembered (`zavrsena`), so a late query answer or hint never brings one back.
- **Channel** (`core/ekran/kanal-ekrana.ts`, `BroadcastChannel('gfs-ekran-<predavanjeId>')`, `PorukaEkrana` = `{tip: 'izvodjenje', id,
  odgovor?}` | `{tip: 'tabla', prikazana}` | `{tip: 'pitaj'}` | `{tip: 'ima-ekrana'}` | `{tip: 'ekran'}`): the Ekran sends `pitaj` when it
  opens; sources answer it with their current message (a run with `odgovor: true`). Sources use `core/ekran/javljanje-ekranu.ts`
  `javljajEkranu(signal, naOdlasku?)` (injection context): it opens the channel for the signal's lecture, sends on every change, on window
  `focus` and when the tab becomes visible, on a click or key in the window (`pointerdown`/`keydown`, capture, at most once per `RADNJA_MS`
  1 s, also without a focus event: the Chrome probe switched tabs without `focus`/`visibilitychange`, and so may a browser without system
  focus), answers `pitaj`, sends `naOdlasku` on `pagehide`, lecture change and destroy, and resends on a bfcache `pageshow`. `ekranOtvoren(predavanjeId)` asks `ima-ekrana` and waits `EKRAN_ODGOVOR_MS` (250 ms) for the Ekran's `ekran`. The console reports an `AKTIVNO` run that has a lecture (`zaEkran` in `konzola.page.ts`); the board reports
  `{tip: 'tabla', prikazana: naEkranu()}` and `prikazana: false` on leaving. `BroadcastChannel` reaches every same-origin tab, so the
  switch works however the console or board was opened.
- **Opening and focusing:** the Ekran sets `window.name = 'gfs-publika'` (`PROZOR_PUBLIKE`); "Ekran" on the lecture page, "Otvori Ekran"
  in the console (the console's button says "Otvori Ekran" for a lecture run, `nazivPublike`, and "Otvori publiku" otherwise; both use
  `IzvodjenjeStore.publikaLink`, which is the Ekran URL for a lecture run) and on the board (`P`) all call `otvoriIliFokusiraj(url,
  'gfs-publika', 'popup')`, which only focuses a window already at that URL. Finding a window by name works only inside one browsing
  context group, and `target="_blank"` implies `noopener` (a new group): so the lecture page's "Tabla" link, the "Tabla sa ovog časa"
  thumbnail and "Nastavi" carry `rel="opener"` (same origin, no tabnabbing risk), and the console opened by "Pokreni prezentaciju" comes
  from `window.open` of the lecture page. A tab opened any other way (typed address, bookmark) opens a second Ekran window instead of
  focusing the first; both work, because the switch itself goes over the channel and the query. "Otvori na monitoru" (console of a lecture
  run, board) first asks `ekranOtvoren`: an open Ekran is only focused (`otvoriIliFokusiraj`), because `window.open(url, name, ...)` on an
  existing window reloads it and drops fullscreen; only without an answer it picks a monitor as before.
- **Projector inside the Ekran:** `punEkran` starts from `document.fullscreenElement`, so coming back from a run or the board to an Ekran
  that is already fullscreen shows no "Pun ekran" toolbar. A run whose lecture was finished meanwhile gets `token: null`: `cekiranjeQr.zatvoreno`
  then shows "Predavanje je završeno." in the QR's place (`tekstBezQr`) instead of "Učitavam QR…" forever, and "Čekiranje je zatvoreno"
  instead of the call to scan (`pozivCekiranja`), on the join screen and the `Q` overlay alike.
- **Keys:** `F` toggles fullscreen only in the lecture mode; in a run and on the board the embedded pages handle their own keys.
- **Tests:** unit specs next to each file (`ekran.pravila`, `ekran-predavanja` with stubbed children, `LazniKanal` and fake timers,
  `kanal-ekrana` with `ekranOtvoren`, `javljanje-ekranu` (own spec: `odgovor` on `pitaj`, resend on focus, click and key with the 1 s limit), the console's "Otvori na
  monitoru" over an open Ekran, publika input/output, scene check-in QR and the closed check-in); e2e
  `e2e/ekran-predavanja.spec.ts` (button opens and refocuses without reload, old address redirects, run on the lecture with one QR and no
  code strip and the return after the end, console of the same group switches the Ekran over the channel alone and its "Otvori Ekran"
  only focuses, a click or key in the console brings its run back without any focus event, "Nastavi" and "Tabla" focus too, board shown and hidden, run beats board, axe day). `lazniBroker` / `nastavnickiBroker`
  also take a `BrowserContext`, so popups opened by the page get the fake STOMP broker too.
