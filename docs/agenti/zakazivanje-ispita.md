# Zakazivanje ispita, smene i ulaz samo u svoju smenu
Pročitaj kad: radiš na `features/ispiti`, traci „Zahtevi za ulaz”, kartici „Ispiti” i ispitu u kalendaru studenta, ekranu čekanja smene na računaru ili na tipu testa uz „Priprema za ispit” u uredniku prezentacije. Spec i ugovor: `docs/superpowers/specs/2026-12-17-zakazivanje-ispita-design.md` i istoimeni plan u deploy repou.

## Nastavnik: `features/ispiti`

- Rute `ispiti`, `ispiti/novi`, `ispiti/:id?k=podaci|studenti|testovi|dan` (`ISPITI_RUTE`, iza prijave). Bez `k` karticu bira `karticaIzUpita` po stanju i datumu ispita.
- `IspitStore` živi na `ispit.page` i drži ispit, spisak i dan. Sve odluke su čiste funkcije u `ispiti.pravila.ts` (`cmdIspita`, `razlogBezObjave`, `zakljucanoPosleTestova`, `uticajIzmene`).
- Stanje računa server (`NACRT`, `NAJAVLJEN`, `RASPORED_OBJAVLJEN`, `TESTOVI_PRIPREMLJENI`, `ODRZAN`, `OTKAZAN`); front ga samo prikazuje.
- **Tekst greške 400/409 je uvek tekst servera**: u formi stoji iznad dugmadi (`greskaForme`), na ostalim karticama je snackbar. Ne prevodi ga i ne pretpostavljaj razlog.
- **Mejl se uvek pita** (`PotvrdaMejlaDialog`, vraća `{posaljiMejl}`): najava, objava rasporeda, otkazivanje, i čuvanje koje menja nešto što student već zna. `uticajIzmene` prati pravilo servera (`IspitService.izmeni`): datum ili mesto najavljenog ispita = `SVI`, vreme ili mesto smene posle objave = `SMENA`. Kad se pravilo na serveru promeni, menja se i ovde.
- Forma: `prijava` se zaključava posle najave, testovi i smene posle pripreme testova (kapacitet ostaje), otkazan ispit je samo za čitanje. Mesto smene je opciono; prazno znači mesto ispita.
- „Dan ispita” se osvežava na 10 s (`DAN_ISPITA_MS`); greška pozadinskog čitanja je tiha dok je dan već prikazan.

## Traka „Zahtevi za ulaz”

- `shared/ui/zahtevi-ulaza` (+ `izbor-testova-ulaza.dialog`) i `core/api/zahtevi-ulaza.api`, jer je koriste tri mesta iz dva feature-a: konzola online testa, Učionica uživo i „Dan ispita” (`ispitId` sužava spisak na jedan ispit). Konzola i Učionica pokazuju sve današnje zahteve: zahtev ne nosi test.
- Pita `GET ispiti/zahtevi` na 3 s dok je strana vidljiva i **ceo spisak zameni svežim**: `trenutnaSmena` može da se promeni dok student čeka, pa se red ne sme čuvati iz prvog čitanja.
- „Pusti”: student sa spiska ide bez tela; van spiska (`naSpisku: false`) prvo bira testove, pa `{testIds}`. Posle 409 poruka servera stoji u traci i spisak se odmah čita ponovo.
- Zvono nastavnika: `ULAZ_VAN_SMENE` vodi na `/ispiti/:id?k=dan`.

## Student: `features/nalog`

- `IspitiStudenta` (root store, `data-access/ispiti/`) je jedan spisak za karticu „Ispiti” i kalendar „Naredni časovi”. Briše se na 401 i pri odjavi (`zaboravi()`): više studenata koristi isti telefon ili računar.
- Kartica: prijava sa izborom testova, izmena i odjava dok je `prijava.otvorena`, `napomenaPrijave` ispod dugmeta. Smena se vidi tek posle objave.
- Kalendar: ispit je okvir u boji naglaska i prvi red dana. Čas istog predmeta tog dana se ne prikazuje; poredi se **naziv predmeta**, jer `IspitStudenta` nema id.
- Računar (`student/test`, `test-na-racunaru.page`): prvo `GET ispiti/ulaz`. Telo = ekran „Tvoja smena je u …” i novi upit na `ULAZ_MS` (odbijen pita samo na „Pokušaj ponovo”, inače bi nastavniku stizali zahtevi bez kraja); 204 = spisak testova kao pre. Greška tog upita (osim 401) **ne zaustavlja test**.
- Zvono: `ISPIT_NAJAVA`, `ISPIT_PROMENA`, `ISPIT_SMENA`, `ISPIT_OTKAZAN`; push prekidač `pushIspiti` u podešavanjima.
- Sve ide kroz `api/public/nalog/ispiti*` (pravilo `gfs/javna-ruta-uvozi`).

## Početna i urednik prezentacije

- Kontrolna tabla: `raspored.ispiti` (narednih 7 dana) na vrhu kartice rasporeda.
- `ispit-podesavanje.component`: tip testa se bira samo uz „Priprema za ispit”. Oznaka je „Vidi se kad zakažeš <tip>” dok `ispitVidljiv` nije tačno, inače „Vidljivo studentima”. Vidljivost računa server.

## Testovi

- `e2e/mock-ispiti.ts` ogleda pravila servera, i tekstove 409. Kad se DTO ili poruka na serveru promeni, menja se zajedno sa `ispiti.models.ts`.
- `e2e/ispiti-nastavnik.spec.ts` i `e2e/ispiti-student.spec.ts` prolaze ceo tok, 390 px i axe kroz `pristupacnoIUEkranu` (`e2e/pristup.ts`: sačeka animacije, axe WCAG A i AA, bez vodoravnog skrola).
- Playwright služi gotov `dist/`: posle izmene u `src/` prvo `npx ng build --configuration production`.
