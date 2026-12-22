# GFS-Front

Angular 22 (**zoneless**, standalone components only, OnPush everywhere, signals + NgRx SignalStore, Angular Material 22 M3) frontend za nastavnički alat Građevinskog fakulteta Subotica (predavanja, domaći, testovi, predlozi ocena, banka zadataka, interaktivne prezentacije „uživo“) i javne studentske delove (`upis`, `uzivo`, studentski nalog `/student` u `features/nalog`). Svi UI tekstovi su na srpskoj latinici, a i kodni identifikatori su na srpskom (`predmet`, `grupa`, `predavanje`, `domaci`, `test`, `ocena`). Backend je `Novke/GFSSystem` (Spring Boot), a deploy, staging i pravila grananja žive u wrapper repou `Novke/GFS-deploy`. Ovaj repozitorijum je **javan**: u njemu nikad nema tajni ni stvarnih podataka (studenti, e-mailovi, telefoni, pravi PPTX/PDF uzorci).

## Commands

```bash
npm ci
npx ng lint                                   # ESLint, uklj. gfs/javna-ruta-uvozi i gfs/granice-featurea
npm run test:eslint-pravila                   # node --test za dva projektna ESLint pravila i pravi eslint.config.js
npx ng test --watch=false                     # svi Vitest + jsdom unit testovi (bez pregledača)
npx ng test --watch=false --include src/app/features/testovi/data-access/test.store.spec.ts   # jedan spec
npx ng build                                  # produkcioni build -> dist/gfs-front
npm run e2e                                   # ng build + tsc (e2e) + Playwright nad dist sa mokovanim API-jem
npx playwright test e2e/liste.spec.ts         # jedan e2e spec (traži svež dist; Chromium: npx playwright install chromium)
npx ng serve --host 127.0.0.1                 # angular.json podrazumeva host "sistem.gfs"; port 4200
```

- `ng serve` prosleđuje `/api` na `http://localhost:8080` i skida prefiks (`/api`, `proxy.conf.json`, uklj. `"ws": true`); koristi `--proxy-config` za drugu adresu.
- E2E (`e2e/`, Playwright + `@axe-core/playwright`) služi `dist/gfs-front/browser` sa CSP zaglavljem iz `e2e/csp.ts` i mokovanim API-jem (`e2e/mock-api.ts`): svaki nemokovan zahtev (404) i svaka neuhvaćena greška stranice ruše test, a `pristupacnost.spec.ts` proverava axe WCAG A+AA danju i noću (0 serious/critical). Detalji testova i `javna-mreza.ts` su u `docs/agenti/osnove-i-testovi.md`.

## Branching & CI

- **Tok grana:** `feature/* -> staging -> master`. Pull request-ovi podrazumevano ciljaju **`staging`** (nikad direktno `master`, osim PR-a za izdanje `staging -> master`).
- **Staging:** push na `staging` se automatski deployuje na staging okruženje (sa izmišljenim podacima; commit status `staging-deploy`).
- **CI (`.github/workflows/ci.yml`, job `build`, Node 24):** pokreće se na PR i push na `staging`/`master`, redom: `npm ci`, `npx ng lint`, `npm run test:eslint-pravila`, `npx ng test --watch=false`, `npx ng build --configuration production`, `npx tsc -p e2e/tsconfig.json && npx playwright test` (Chromium), `docker build -t gfs-frontend-ci .`. Nijedan korak nije `continue-on-error`.
- **Never:**
  - Nikad ne stavljaj tajne, lozinke, stvarne studentske podatke ili privatne PPTX/PDF fajlove u repo (ni u test fixture-e).
  - Nikad ne pushuj direktno na `master` i ne spajaj PR bez zahteva; ne preskači niti isključuj axe pravila u pristupačnosti (popravi aplikaciju).
  - Nikad ne piši apsolutne root putanje (`/api/...`, `/assets/...`) — svi URL-ovi su relativni u odnosu na `BASE_HREF`.
  - Nikad ne uvozi nastavnički shell, `core/state`, `core/auth` ili teške editor/import biblioteke (`ZABRANJENI_PAKETI_JAVNO`) u javne rute (`features/upis`, `features/uzivo/javno`, `features/nalog`).

## Rules for every task

- **Zoneless & OnPush:** aplikacija koristi `provideZonelessChangeDetection()` (bez `zone.js`), samo standalone komponente i `ChangeDetectionStrategy.OnPush` svuda. Sve reaktivno stanje ide kroz Angular signale i NgRx SignalStore (`@ngrx/signals`); spoljašnji događaji (STOMP, tajmeri) menjaju signale / `patchState`.
- **Layout i granice (`gfs/granice-featurea`):**
  - `src/app/core/` (singletons: `api/`, `state/`, `layout/`, `search/`, `auth/`, `izdanje/`, `pwa/`), `src/app/shared/` (`ui/`, `store/`, `forms/`, `util/`, `models/`), `src/app/features/<x>/` (`data-access/`, `pages/`, `ui/`, `<x>.routes.ts`).
  - Feature nikad ne uvozi tuđi `data-access/` (ni `import type` — tipove ulaza podeli kroz `ui/`); `core/` i `shared/` nikad ne uvoze `features/`. Deljeni API klijenti i DTO-ovi (nazivi polja tačno kao na backendu) idu u `core/api/`, deljeni store-ovi u `core/state/`. Uvoz tuđeg `ui/` je dozvoljen.
  - Kad folder pomeša više konteksta, podeli ga u podfoldere po kontekstu u zasebnom commitu (`git mv`, samo import linije).
- **Javne rute (`gfs/javna-ruta-uvozi`, fail-closed):** javni feature-i (`features/upis`, `features/uzivo/javno`, `features/nalog`) smeju uvoziti samo sebe i izričito odobrene fajlove u `eslint-rules/javna-ruta-konfig.js` (`JAVNO_DOZVOLJENO` + `DOZVOLJENO_PO_FEATURE`), bez paketa sa `ZABRANJENI_PAKETI_JAVNO`. Pravilo proverava samo direktne uvoze — svako dodavanje moraš pregledati zajedno sa njegovim tranzitivnim uvozima. Javne stranice smeju pozivati samo `assets/*` i `api/public/*`.
- **HTTP opcije (`OpcijeZahteva`):** koristi jedinstveni tip `OpcijeZahteva` (`core/api/opcije-zahteva.ts`), nikad lokalne kopije po klijentu. `{ tiho: true }` postavlja `LOCAL_ERRORS` da globalni interceptor ne prikaže snackbar kad pozivatelj sam prikazuje grešku.
- **Liste i stanje (`withListQuery`):** liste koriste `withListQuery` (`shared/store/list-query.feature.ts`) — **URL je jedini izvor istine** za filtere, sort i stranicu (zaključani filteri hub ruta ne ulaze u URL). Stanja prazno/učitavanje/greška prikazuj kroz `shared/ui/list-states`, destruktivne akcije kroz `ConfirmDialog`, undo kroz 6 s „Poništi“ snackbar (`NotificationStore`), a podatke koji nedostaju kao `"—"` (nikad ne bacaj izuzetak).
- **Ruta i navigacija:** `withComponentInputBinding()` je uključen; breadcrumbs idu preko `data.mrvice` i `mrvica(label, url?)` (`core/layout/mrvica.ts`). Svi URL-ovi moraju biti relativni (`api/...`, `assets/...`, `new URL(..., document.baseURI)`).
- **Inicijalni bundle i lenje rute:** inicijalni bundle stoji tik uz budžet od **800 000 B** — ne ubacuj nove deljene zavisnosti, ikonice (`IKONE`) ili feature kod u `main`; teške ekrane, dijaloge i uvoze učitavaj lenjo (`loadChildren`, `import()`, defer blokovi). Tok koji kreira resurs pre nego što mu zatreba lazy chunk mora prvo učitati chunk (vidi `docs/agenti/dizajn-rute-i-csp.md`).
- **Dizajn i pristupačnost:** tema „Nacrt“ — `src/styles/_tokens.scss` je jedini izvor boja (bez hex vrednosti u komponentama; dan/noć preko `data-mode`, projektori koriste `.rezim-dan`, fokus prsten je `--focus`). Proveri raspored na 390 px (bez horizontalnog skrola od 360 px) i 1280 px, danju i noću. Za nova polja datuma i vremena koristi `MatDatepicker`/`MatTimepicker` sa `provideSrpskiDatum()` (detalji u `docs/agenti/dizajn-rute-i-csp.md`).
- **Čuvanje promena u uputstvima:** kad menjaš postojeću oblast, ažuriraj odgovarajuću temu u `docs/agenti/` (svaka tema mora ostati ≤ 20 000 B, a ovaj `AGENTS.md` ≤ 16 000 B).

## Mapa tema

Otvori relevantnu temu pre nego što menjaš kod u toj oblasti:

| Tema | Kada čitati |
| --- | --- |
| docs/agenti/osnove-i-testovi.md | Pročitaj kad: podešavaš testove (Vitest/jsdom, Playwright, MockApi, axe, `javna-mreza.ts`, `javne-putanje.ts`), menjaš layout/granice/`OpcijeZahteva` ili radiš na Saving stores (`PredavanjeStore`, `DomaciStore`, `TestStore`, `RegistarCuvanja`, `NesacuvaneIzmene`). |
| docs/agenti/dizajn-rute-i-csp.md | Pročitaj kad: menjaš `core/izdanje` (detekcija nove verzije i stale tabs), legacy ili `/nalog` -> `/student` rute i `BASE_HREF`, Markdown slike i nginx CSP (`docker/nginx.conf`, `e2e/csp.ts`), Nacrt tokene ili datum/vreme pickere (`provideSrpskiDatum`). |
| docs/agenti/javne-rute-i-sifra.md | Pročitaj kad: menjaš javne rute (`upis`, `uzivo`, `/student`), `gfs/javna-ruta-uvozi` allow-listu, indeks u tri dela, telefon, WhatsApp link, izvoz studenata ili šifru predmeta u `/student` URL-ovima. |
| docs/agenti/prijava-i-moodle.md | Pročitaj kad: radiš na nastavničkoj sesiji (`SesijaStore`, `nastavnikGuard`, `/prijava`, `nazad`, 401 istek, top bar), kodu za diktiranje ili Moodle LTI integraciji (studentskoj i nastavničkoj). |
| docs/agenti/studentski-nalog-i-portal.md | Pročitaj kad: radiš na `features/nalog` (prijava kodom, tabovi Početna · Čas · Predmeti · Ja, vežbanje, pregled prezentacije) ili na objavi predloga ocena na nastavničkoj strani (`features/ocene`). |
| docs/agenti/cekiranje-i-ekran.md | Pročitaj kad: radiš na QR čekiranju prisustva (student i nastavnik) ili na Ekranu predavanja (jedan projektorski prozor za ceo čas i tabla). |
| docs/agenti/raspored-i-obavestenja.md | Pročitaj kad: menjaš raspored časova, najavu odsustva, PWA instalaciju / service worker / manifest, push obaveštenja, studentsko zvono ili QR skener. |
| docs/agenti/podaci-o-ucenju.md | Pročitaj kad: radiš na praćenju poseta i događaja učenja (`features/nalog/data-access/ucenje/`), obaveštenju „Šta GFS beleži“ ili budžetima studentskih chunkova. |
| docs/agenti/uzivo-osnove-i-formule.md | Pročitaj kad: menjaš pokretanje prezentacija sa predavanja (`features/predavanja`), redosled prezentacija (`vezba`) ili formule `$...$` u tekstovima pitanja i opcija (faza 5a, budžeti javnog chunka). |
| docs/agenti/uzivo-arhitektura-i-platno.md | Pročitaj kad: radiš na `features/uzivo` `data-access`/`ui`/`javno` granicama, prikazivanju rezultata pitanja, `PLATNO` slajdu (faza 1), konzoli i daljinskom (faza 3), moderaciji uživo ili PowerPoint kalibraciji rendera. |
| docs/agenti/uzivo-editor-osnove.md | Pročitaj kad: radiš na editoru platna (faza 4a: slojevi, oblici, slike, osobine, undo), pretvaranju `INFO` slajda u platno (faza 5c) ili sukobima verzija kad Claude MCP menja otvoren slajd. |
| docs/agenti/uzivo-editor-tekst-i-formule.md | Pročitaj kad: radiš na editoru slajdova faza 4b (ProseMirror tekst, tabele, MathLive formule, animacije koraka, pregled i budžeti editor chunka). |
| docs/agenti/uzivo-uvoz-i-prelazi.md | Pročitaj kad: menjaš uvoz iz PowerPointa (faza 2, `uvoz-pptx/`), uvoz iz PDF-a (faza 5d, `pdfjs-dist`) ili prelaze između slajdova (faza 5e). |
| docs/agenti/uzivo-crtanje.md | Pročitaj kad: radiš na vektorskim crtežima (`CRTEZ` sloj, faza 5b) ili crtanju preko slajdova i tabli predavanja tokom izvođenja. |
| docs/agenti/uzivo-zadatak-i-rang.md | Pročitaj kad: radiš na Zadatak slajdu (banka faza 2: dodela varijanti, polja odgovora, rešenje) ili rangu tačnosti (leaderboard). |
| docs/agenti/uzivo-fajlovi-i-materijali.md | Pročitaj kad: radiš na fajlovima/prilozima uz prezentaciju ili studentskim materijalima (Časovi, Ispiti, Vežbanje, HTML materijal). |
| docs/agenti/banka-editor-i-render.md | Pročitaj kad: radiš na `features/banka` rutama, stablu grupa, editoru varijante, live SVG renderu i sanitizaciji (`ocistiSvg`), prilozima, šemi odgovora, čuvanju ili nginx timeout-u. |
| docs/agenti/banka-nacrti-i-nivo.md | Pročitaj kad: radiš na MCP izvoru i serijama (A1), isključenim temama, pregledu nacrta, nivou varijante (`app-nivo`, ★/★★/★★★) ili testovima banke. |
| docs/agenti/brza-anketa.md | Pročitaj kad: radiš na `features/ankete` (panel za nastavnika, prečice, istorija, projektor ankete, studentski pop-up i kartice, e2e anketa). |
| docs/agenti/online-testovi-osnova.md | Pročitaj kad: radiš na online testovima (faze 1 i 2): nastavničke/studentske rute i store-ovi, prekid servera i nadoknada zastoja, budžeti i ugovor. |
| docs/agenti/online-testovi-dorade-i-ucionica.md | Pročitaj kad: radiš na doradama online testova (4.12, 8.12), Učionici uživo (`/testovi/ucionica`, 9.12), režimu računar = samo test, drugom testu na računaru ili e2e testovima. |
| docs/agenti/test-sa-fajlom.md | Pročitaj kad: radiš na testu sa fajlom (Word): preuzimanje, otpremanje i žalba kod studenta, `fajl-zadaci`, pregled po zahtevima, prikaz `.docx`-a u izolovanom okviru. |
| docs/agenti/zakazivanje-ispita.md | Pročitaj kad: radiš na `features/ispiti` (najava, smene, priprema testova, dan ispita), traci „Zahtevi za ulaz”, kartici „Ispiti” i ispitu u kalendaru studenta, ekranu čekanja smene na računaru ili tipu testa uz „Priprema za ispit”. |
