# Raspored, najava odsustva, PWA i obaveštenja
Pročitaj kad: menjaš raspored časova, najavu odsustva, PWA instalaciju/service worker, push obaveštenja, studentsko zvono ili QR skener.

## Raspored i najava odsustva (timetable, absence announcements)

Spec `docs/superpowers/specs/2026-10-29-najava-odsustva-design.md` in `Novke/GFS-deploy` (decisions in section 11), plan next
to it; backend in `GFSSystem/CLAUDE.md`. A timetable period (`naziv`, `vaziOd`/`vaziDo`, threshold `pragNajava`, lines =
subject, group, ISO weekday, start, end) generates weekly termini; only cancellations and announcements are stored. Termini are
computed on the server; the front never builds dates of termini itself.
- **Shared util `shared/util/termin.ts`** (no imports, so it is on the `features/nalog` allow-list): `DANI`/`DANI_KRATKO`
  (index = ISO weekday), `lokalniDatum`, `danUNedelji`, `isoDatum`, `dodajDane`, `hhmm` (server `HH:mm:ss` -> `HH:mm`),
  `blokVremena` ("10:00–13:00"), `danIDatum` ("sreda 4. 11."), `relativniDan` ("danas"/"sutra"). Use it for every termin label.
- **Student card "Naredni časovi"** (`features/nalog/ui/naredni-casovi.component.ts`, mounted on the tab Početna
  (`pages/pocetna.page`; before `feature/portal-pocetna` on the tab Čas); a signed-in `/nalog` goes there): **self-contained** (provides its
  own `CasoviStore`, loads in its constructor, no inputs or outputs). `CasoviApi` = only `api/public/nalog/casovi`, `/najavi`, `/povuci`,
  all `LOCAL_ERRORS`; the student comes from the cookie. Hidden while loading and when the student has no termini; an error shows
  "Pokušaj ponovo". Layout (mockup A, 2026-11-04): the box "Sledeći čas" (first termin that is neither cancelled nor announced),
  a month calendar (`ui/kalendar-casova.component`, pure functions in `ui/kalendar-casova.ts`) and below it the termini of the chosen day. Only days with a termin are
  buttons (`[data-dan]`); the chosen day starts as the first termin, so a cancelled class next in line shows at once; the month always
  follows the chosen day and the arrows walk only months that have termini. A cell has one stripe per termin, the subject colour
  (`--predmet-1..5` in `_tokens.scss`, by alphabet, never red, amber or green), red when the whole day is cancelled, hatched amber
  when the student skips every class of the day that is held. Per termin: "Neću doći" (one tap, no reason), then "Dodaj/Izmeni razlog" (textarea, 200 chars) and "Ipak
  dolazim"; a cancelled termin shows "Nema časa." plus the teacher's note and no buttons. 404/409 from the server (not your line,
  started, cancelled meanwhile) show the server text next to that termin and reload the list silently. The response never
  carries counts or other students' names, and the card shows none.
- **Teacher `features/raspored`** (lazy `RASPORED_RUTE` under `raspored`, side nav "Raspored", icon `event`): `/raspored`
  redirects to the termini page (the everyday view; its header button "Uredi raspored" leads to the periods), `/raspored/periodi`
  list of periods (newest first, "Važi danas", Izmeni, "Kopiraj u novi" = `/raspored/novi?kopija=<id>`, Obriši with `ConfirmDialog`),
  `/raspored/novi` and `/raspored/:id` (`RasporedFormaPage`, typed form with a `FormArray` of lines, `unsavedChangesGuard`;
  dates through `MatDatepicker` (opens on a click in the field too, "Važi do" starts at the month of "Važi od") and times through
  `MatTimepicker` (list 07:00-21:45 every 15 min, any other time can be typed), see `docs/agenti/dizajn-rute-i-csp.md` ("Date and time fields"); a new
  line copies subject, group and times of the last one; the copy keeps lines and threshold, drops ids and dates; the server
  re-checks everything and its 400 text goes to the banner, including the overlap rule: the same subject, group, weekday and
  start in another period with overlapping dates is a 400, so "Kopiraj u novi" with overlapping dates fails there). Editing a
  period warns before saving which cancelled termini the save drops (`izgubljenaOtkazivanja(original, form)` in
  `raspored.pravila.ts` from `StavkaInfo.otkazani`, the future cancellations that are still termini: a line removed, with another
  subject, group or weekday, or a date outside the new period; same rule as the server, live `role="status"` box
  `[data-izgubljena-otkazivanja]`), and the save snackbar reports `RasporedDetails.izgubljenaOtkazivanja` ("Ukinuto otkazanih
  časova: N."). `/raspored/termini?od=<datum>` (`TerminiPage`; the URL stays, the bell
  link and the teacher mail point to it: 28 days from `od`, one card per day with a date block on the left (`danas`/`sutra`/weekday,
  big day number, short month from `MESECI_KRATKO`; the `h2` text for screen readers is the full "Danas, sreda 6. 11.", the visual
  parts are `aria-hidden`; today's block is `--primary-soft`), one row per termin: time in its corner, subject (`h3`) and group,
  a big count with the `person_remove` icon and "ne dolazi" (muted `0` as plain text; with announcements a button with
  `aria-expanded`/`aria-controls` that unfolds the names with card links and reasons, warn background and "iznad praga N" above the
  threshold), link to the lecture of that day, and on the right "Otkaži čas" (`OtkazivanjeDialog`, optional note; for an already cancelled termin the
  same dialog only edits the note) and "Vrati čas" (`VracanjeDialog`, `role: 'alertdialog'`), both hidden once the termin started.
  Both dialogs carry the checkbox "Pošalji mejl studentima" (checked by default, `TerminCmd.posaljiMejl`; the note-only edit sends
  `false`). `tekstMejla` builds the snackbar: "Mejl je poslat: N" counts mails actually queued (`obavesteno`); `neposlato > 0`
  (queue full or no SMTP) turns it into an error snackbar telling the teacher whom to reach another way; an unchecked box says
  "Mejl studentima nije slat."). Both counts leave out students who turned off "Javi mi mejlom kad je čas otkazan" on their tab Ja
  (the server filters them before the address dedupe), so N is the number of students who really get the mail. Names and reasons exist
  only in `api/rasporedi/termini`. Rules (copy, cmd, window, threshold,
  lost cancellations) are pure functions in `data-access/raspored.pravila.ts`.
- **Notifications:** `VrstaObavestenja` has `MNOGO_NAJAVA` (`podaci`: `stavkaId`, `datum`, `pocetak`, `kraj`, `predmet`,
  `grupa`, `broj`, `prag`; never names or reasons). `tekstObavestenja` -> "Mnogo najava odsustva: predmet · grupa · sreda 4. 11.
  (6)"; `vezaObavestenja(o)` gives the link for both the bell list and the Home card (`/raspored/termini?od=<datum>` here, the
  student card for the account kinds, `null` without a student).
- **Home:** `KontrolnaTablaInfo.raspored` (optional, older backend: no field) feeds the card "Raspored, narednih 7 dana"
  (`features/pocetna/ui/raspored-kartica`, shown when a period covers today or there are termini; counts only, link "ne dolazi: N"
  to the termini page) and "Otkazano danas" rows in the hero. `SledecePredavanjeInfo.termin` and `izvor` (both optional):
  `RASPORED_DANAS` adds the time block and "najavljeno odsustvo: N" to "danas"; `RASPORED_SLEDECI` turns the eyebrow into
  "Danas nema časa po rasporedu", shows "Sledeći: <dan>, <vreme>" and the button "Ipak započni danas" (it still starts today's
  lecture for that subject and group).
- **Tests:** unit specs next to each file; e2e `e2e/najava-odsustva.spec.ts` (phone, public network, axe: own group only,
  announce, reason, withdraw, threshold notification, no counts in the student response, cancelled termin, 409 while open),
  `e2e/raspored.spec.ts` (nav, copy with the overlap 400, new form with server error, termini with names/reasons, cancel with
  mail and restore without, lost-cancellation warning on edit, bell link, Home),
  and a raspored block in `e2e/pristupacnost.spec.ts` (day and night). Mock: `e2e/mock-raspored.ts` (empty by default, so old
  specs are unchanged; `mock.raspored.primer()` fills one period around today with prag 2 and lines tomorrow and the day after;
  it mirrors the server's overlap check, lost cancellations, `posaljiMejl` and the next-4 announce window).
  `nalog.spec.ts` and `cekiranje.spec.ts` allow `GET /api/public/nalog/casovi`, because the card asks on every signed-in `/nalog`
  (Početna); the check-in flow on the tab Čas never asks for it.

## Aplikacija i obaveštenja (PWA, push, student bell, QR scanner; studentski deo faza 4)

Branch `feature/aplikacija-push` in all three repos. Spec: deploy repo `docs/superpowers/specs/2026-10-29-aplikacija-i-obavestenja-design.md`,
plan next to it; backend in `GFSSystem/CLAUDE.md` ("Aplikacija i obaveštenja"). No Angular service worker package, no caching: the app stays
online-only, the SW exists only for install and push.
- **Static files (`src/assets/pwa/`):** icons, `manifest-student.webmanifest` (start `../../nalog`) and `manifest-nastavnik.webmanifest` (start
  `../../`), both `id: "/"`, scope `../../` (relative, so any base href works), and `sw.js` (plain JS, **no `fetch` handler**:
  `skipWaiting` + `clients.claim`, `push` shows `{naslov, tekst, putanja, oznaka, vrsta?}` with the icon and badge (`vrsta` goes into the
  notification data), `notificationclick` focuses or opens `putanja` resolved against the scope and only inside it, else `nalog`, and for a
  student notification also reports `OBAVESTENJE_DODIR` (see `docs/agenti/podaci-o-ucenju.md`); every push also posts `{tip: 'gfs-obavestenje'}` to the open
  windows). The container `docker/nginx.conf` serves `sw.js` from its own `location = /assets/pwa/sw.js` with `Service-Worker-Allowed: /`,
  `no-store` and the same CSP line (so `e2e/csp.spec.ts` counts three CSP lines), the manifests through `location /` with the http-level
  `types { application/manifest+json webmanifest; }` (no extra regex location: `e2e/javne-putanje.spec.ts` allows only the long-cache regex);
  the e2e static server mirrors both. `e2e/javni-upis.spec.ts` and `e2e/uzivo-javno.spec.ts` check that public routes have neither a manifest nor a SW. Host nginx does not change (`assets/` is public).
- **`core/pwa/`** (no `core/api`, no store; all on the `features/nalog` allow-list): `instalacija.pravila` (pure detection from
  `userAgent`/`maxTouchPoints`/standalone: `instalirano | ponuda | ios-safari | ios-drugi | android | racunar`, table spec),
  `instalacija` (`PonudaInstalacije`: the `beforeinstallprompt` event is caught already in `index.html`, `window.__gfsPonudaInstalacije`,
  because it fires before Angular starts), `instalirana-aplikacija` (`uInstaliranojAplikaciji()`, the only standalone check, no imports,
  also used by the learning-data code, see `docs/agenti/podaci-o-ucenju.md`), `uputstvo-instalacije.component` (button or the iPhone three-step visual guide, manual "Nije tvoj
  telefon?"), `manifest` (`postaviManifest(document, 'student'|'nastavnik')`, sets `link#gfs-manifest`), `service-worker` (register once with
  scope = base href, `naPushPoruku`), `push-uredjaj` (`PushUredjaj` over a `PushApi`: state `ucitavanje | nepodrzano | samo-iz-aplikacije |
  blokirano | iskljuceno | ukljuceno | greska`; on load it re-syncs browser and server subscription silently and drops one made with an old
  VAPID key, and that silent `PUT`/`DELETE` carries `?sinhronizacija=1` (`PushApi.pretplati(cmd, true)` / `odjavi(true)`) so the server
  does not count it as the student's own `PUSH_UKLJUCEN`/`PUSH_ISKLJUCEN`; `ukljuci()`/`iskljuci()` send no flag; `ukljuci()` asks for permission **before any await** (Safari gesture rule); iPhone outside the home-screen app is
  `samo-iz-aplikacije`).
- **Initial bundle:** nothing PWA is in the initial closure (budget 800 000 B, `e2e/lenji-editor.spec.ts`). The student manifest is set by the
  lazy tabs shell (`NalogTabovi`), the teacher manifest and the SW registration by the deferred teacher bell (`ObavestenjaMeni`), so `upis`,
  `uzivo`, `nalog` (login) and `/prijava` have neither. The student SW is registered after the first successful bell load (signed in).
- **Student bell (`features/nalog/ui/zvono-naloga.component`, own `ZvonoStore`, never `NotificationStore`):** in the corner of the account
  card header on every tab (absolute in `NalogTabovi`, the header reserves `--nalog-zaglavlje-desno`), hidden until the first `GET
  api/public/nalog/obavestenja` succeeds (a 401 before the redirect to login stays silent). Red dot while `novo`; opening posts `obavestenja/otvoreno`
  (per student, all devices); items newest first, a click goes to `adresaStavke(putanja)` (only `nalog...` paths, else `/nalog`). Refresh on
  open, on `visibilitychange`, every 2 min and on the SW message.
- **Settings card (`ui/podesavanja-obavestenja.component`, tab Ja):** "Na ovom uređaju" (`PushUredjaj` over `ObavestenjaApi`: enable, test push,
  disable) and "Šta mi javljaš" (per kind a "Telefon" and a "Zvono" checkbox, accessible names `Telefon: <kind>` / `Zvono: <kind>`; the
  cancellation is "Zvono: uvek", the reminder has no bell), then "Javi mi mejlom kad je čas otkazan". `PUT api/public/nalog/podesavanja` sends
  the whole object; an older backend without the push fields shows only the mail checkbox.
- **Install card (`ui/instalacija-kartica.component`, `mesto` = `pocetna` | `ja`):** only inside the signed-in account. On the tab Početna
  (`[data-instalacija-mesto]`, below "Naredni časovi") only on a phone without the installed app and until "Ne sada" (`localStorage` `gfs.instalacija.skrivena`); the tab Ja always shows the item
  "Aplikacija na telefonu" (computer included, no "Ne sada").
- **QR scanner (`ui/skener-qr.component`, tab Čas `[data-skener-mesto]`):** text before the permission ("Slobodno dozvoli."), then
  `getUserMedia` with `BarcodeDetector` or the lazy `jsqr` chunk (`data-access/citac-qr.ts`, in `allowedCommonJsDependencies`); denied or
  no camera: "Slikaj tablu" (`<input type=file accept=image/* capture=environment>`, decoded the same way), then spoken instructions per OS.
  `tokenIzQr` accepts only `nalog/cas/<token>` on the same origin and base (`Ovo nije QR za čekiranje.`).
  Mode `rezim="racunar"` (test card of a „samo na računaru“ test, button „Skeniraj QR sa računara“): `racunarTokenIzQr` accepts only
  `nalog/racunar/<token>` (`Ovo nije QR sa računara.`) and navigates to the existing approve page; texts per mode in `TEKSTOVI_SKENERA`.
- **Teacher:** user menu "Instaliraj na telefon" -> `/podesavanja/obavestenja` (`features/podesavanja/pages/obavestenja-telefona.page.ts`:
  install guide, this device via `NastavnikPushApi` = `api/push`, kinds via `GET|PUT api/push/podesavanja`). A push opens
  `?obavestenja=otvori`: `ObavestenjaMeni` removes the parameter (`replaceUrl`) and opens the list. Timetable form: checkbox "Podsetnik
  studentima dan pre časa" + time 06:00-21:30 (`opcijeVremena(6, 21.75, 15)`, default 18:00; `RasporedCmd.podsetnik`/`podsetnikVreme`).
  Termini page: after a cancel/restore the snackbar offers "WhatsApp" and the row keeps "Pošalji u WhatsApp" until the page is left
  (`WhatsAppDialog`: editable text from `tekstZaWhatsApp`, then `https://wa.me/?text=`; the app sends nothing itself).
- **Tests:** unit specs next to each file (UA table, QR parsing, camera fallbacks, bell, push state machine, settings); e2e
  `nalog-portal.spec.ts` (bell dot/list/opened/navigation with axe, switches and full-object `PUT`, student manifest and SW scope `/`), mock
  routes in `e2e/mock-portal.ts` (`zvono`, `pushPretplacen`, `podesavanja`). Specs that list account requests allow `GET obavestenja` (and
  `push` on the tab Ja); headless Chromium reports notifications as `blokirano`.
