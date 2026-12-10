import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * „Šta GFS beleži” na tabu Ja (spec podataka o učenju 4.5): tačan tekst obaveštenja, a ispod, na rasklapanje
 * (`<details>`), spisak običnim rečima: šta se beleži u nalogu, šta van njega (samo ono sa časa, osim fajla sa linka na tabli
 * dok je student prijavljen: `FAJL_KOD` iz 4.1, ista stavka kao u spisku), šta se u ovim podacima ne čuva (4.7; samo u
 * njima, ne „nikad“: GFS drugde ima IP u brojačima pokušaja i pregledač u spisku uređaja na istom tabu), i koliko dugo se
 * čuva sa imenom (4.6). Samo tekst, bez zahteva. Tekst menjati zajedno sa specom (i sa onim što server stvarno beleži).
 */
@Component({
  selector: 'app-sta-gfs-belezi',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="kartica" aria-labelledby="naslov-belezenja" data-belezenje>
      <h3 id="naslov-belezenja">Šta GFS beleži</h3>
      <p class="tekst" data-belezenje-tekst>
        GFS beleži dolaske, odgovore na času, vežbanje i korišćenje materijala. Nastavnik to koristi da popravi nastavu i za
        zbirne preglede bez imena.
      </p>
      <details>
        <summary>Šta tačno?</summary>
        <div class="detalji">
          <p>U nalogu GFS beleži:</p>
          <ul>
            <li>Kad ulaziš u nalog.</li>
            <li>Šta otvaraš (predmete, prezentacije sa časa, pripreme za ispit, svoje zadatke sa časa, HTML materijale, rezultate
              testova i ocene) i koliko dugo.</li>
            <li>Koje slajdove vidiš i da li otvaraš tačan odgovor.</li>
            <li>Kako vežbaš: koliko dugo, koji nivo biraš, kad proveravaš, da li otvaraš rešenje, šta uneseš pri prvoj proveri i
              koje zadatke preskačeš.</li>
            <li>Koje fajlove preuzimaš ili šalješ sebi na mejl, i kad fajl preuzmeš sa linka na tabli dok si prijavljen.</li>
            <li>Da li koristiš instaliranu aplikaciju, da li uključuješ obaveštenja i da li ih dodiruješ.</li>
          </ul>
          <p>Van naloga (osim fajla sa linka na tabli dok si prijavljen) GFS beleži samo ono što već čuva sa časa: dolazak i
            odgovore.</p>
          <p>U ovim podacima GFS ne čuva tvoju IP adresu, pregledač ni tekst koji ukucaš van odgovora na zadatke; za uređaj
            samo da li je telefon ili računar.</p>
          <p>Podaci sa tvojim imenom čuvaju se do kraja školske godine posle poslednje godine u kojoj si koristio GFS. Posle
            toga se tvoje ime zamenjuje brojem.</p>
        </div>
      </details>
    </section>
  `,
  styles: `
    :host { display: block; }
    .kartica { margin: 16px 0 0; padding: 12px 16px; border: 1px solid var(--line); border-radius: var(--radius-sm);
      background: var(--surface); }
    h3 { margin: 0 0 8px; font-size: 16px; }
    .tekst { margin: 0; }
    details { margin: 8px 0 0; }
    /* podrazumevani prikaz (list-item) zadržava trouglić za rasklapanje */
    summary { box-sizing: border-box; min-height: 44px; padding: 10px 0; border-radius: var(--radius-sm); color: var(--primary);
      font-weight: 600; cursor: pointer; }
    summary:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    .detalji { color: var(--ink-2); font-size: 14px; }
    .detalji p { margin: 0 0 8px; }
    .detalji ul { margin: 0 0 8px; padding-left: 20px; }
    .detalji li { margin: 0 0 4px; }
    .detalji p:last-child { margin: 0; }
  `,
})
export class StaGfsBelezi {}
