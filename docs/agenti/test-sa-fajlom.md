# Test sa fajlom (Word)
Pročitaj kad: radiš na testu u kome student preuzme `.docx`, uredi ga u Wordu, otpremi i preda, a server pregleda zahteve.

Spec i ugovor: `docs/superpowers/specs/2026-12-21-word-test-design.md` u `Novke/GFS-deploy` (7 student, 8 nastavnik, 9 API). To je online test sa
poljem `fajl` (`PolaganjeStudenta`, `OnlineTest`, `StudentKonzole`, `RezultatTestaStudenta`; `null` ili bez polja = običan online test), pa ulaz,
smena, rokovi, identitet, računar i objava rade postojećim kodom.

## Gde je šta
- **Zajedničko** (`shared/ui/fajl-test/`, na spisku dozvoljenih za `features/nalog`): `fajl-nalaz` (oblik nalaza i čista pravila: ručni poeni
  pobeđuju automatske, `null` = čeka pregled), `zahtevi-izvestaj` (izveštaj; `dodatak` = mesto za žalbu ili ocenu), `rad-studenta` (jezičci
  Dokument / PDF; dugme „Preuzmi“ samo uz `[preuzimanje]="true"`, dakle kod nastavnika), `dokument-prikaz`. `shared/util/preuzimanje`: blob, ime iz `Content-Disposition`, `reason` iz blob greške.
- **Student** (`features/nalog/{data-access,ui}/fajl-test/`): `RadSaFajlomStore` preuzima i otprema; važeće stanje fajla drži `PolaganjeStore`
  (`primiFajl`, zakasneli odgovor ne vraća stariji fajl). `pages/test.page` i `pages/rezultat-testa.page` granaju se po `fajl`.
- **Nastavnik** (`features/testovi/{data-access,ui,pages}/fajl-test/`): `FajlTestApi`, `fajl-test.pravila`; strane `/testovi/fajl-zadaci`,
  `/novo`, `/:id` (sa probom provere); forma `/testovi/novo?nacin=fajl`; tab **Pregled** (`pregled-fajl-testa`, `?rad=<primerak>` i
  `?zahtev=<rb>`); `RadnjeFajla` = „Otpremi umesto studenta“ i „Dozvoli bez pečata“ za konzolu i pregled.
- Razmena fajla ima smer: `otpremioTudji` je crvena oznaka, `njegovFajlKodDrugog` (vlasnik) neutralna; oznake pravi samo `oznakeFajla`, crta
  `ui/fajl-test/oznake-fajla`. Polje `pokusajTudjeg` je zastarelo, ne koristi ga.

## Pravila
- **Tuđ dokument se crta samo u izolovanom okviru:** `<iframe sandbox="allow-scripts" srcdoc>` bez `allow-same-origin`, sa svojim CSP-om;
  unutra `src/assets/docx/prikaz.js` i `docx-preview`, a `.docx` stiže kroz `postMessage`. Nikad ga ne crtaj u DOM-u aplikacije.
- `docx-preview` i `jszip` su gotovi fajlovi u `assets/docx/` (`angular.json`), ne `import()`: uvoz je početni paket prebacio preko 800 000 B.
- Fajl se čita u memoriju pre slanja (Word sme da ga menja); prekid veze nudi „Pošalji ponovo“ istog sadržaja. Tekst odbijenog (tuđ pečat) je
  uvek serverov.
- Izlazak iz prozora se kod ovog testa ne meri: student mora u Word. Kvačice zahteva su u `localStorage` po testu i studentu, brišu se predajom.
- Ručni poeni se čuvaju dugmetom; nesačuvan unos živi dok je tab Pregled otvoren, i preko prelaska na drugog studenta.
- „Po zahtevu“ čita primerak svakog studenta (po četiri odjednom), jer `pregled` nema udele stavki.
- Zahtev zadatka ima `delovi` (provera, težina, stavke, važeći parametri); u nalazu ključ stavke tada počinje rednim brojem dela (`2.centrirana`). Student
  o delovima, težinama i parametrima ne dobija ništa: vidi samo stavke nalaza.
- „Oceni ponovo“ uvek prvo šalje `proba: true`; upis tek posle potvrde sa brojkama.

## Testovi
Unit uz fajlove; e2e `fajl-test-student.spec.ts` i `fajl-test-nastavnik.spec.ts` nad `mock-fajl-test.ts` (sloj preko `mock-online-testovi`; nalaz je
izmišljen, pravila provere testira backend). `SNIMCI=<folder>` čuva snimke ekrana.
