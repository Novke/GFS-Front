import { Route } from '@angular/router';

import { samoTestNaRacunaru } from './data-access/racunar.guard';

/**
 * Deca rute `nalog` (u `PublicLayout`-u, `app.routes.ts`; student na telefonu, bez sesije nastavnika). I sam niz je lenj
 * (`loadChildren`), pa početni bundle nosi samo ulaz. Javni 404 za pogrešan link pod `/nalog` dodaje `app.routes.ts`
 * (`NotFound` je u `core/layout`, van allow-liste javnog feature-a).
 *
 * Prijavljen student (spec studentskog dela 12.1) je u ljusci tabova Početna · Čas · Predmeti · Ja (`NalogTabovi`, lenja);
 * strana prijave (`''`), `moodle`, `dobrodoslica`, `racunar/:token` i HTML materijal (`predmet/:predmetId/materijal/:fajlId`, ceo ekran)
 * su van nje. Polaganje testa (`nalog/test/:id`, cela širina) je ruta u `app.routes.ts` (svoj `PublicLayout` sa
 * `celaStrana`). Pregled prezentacije je zaseban lenji chunk (projektorski renderer slajda).
 *
 * **Računar u učionici** (sesija RACUNAR, 9.12.2026) vidi samo test: `test` bira test i ulazi u njega, a čuvar
 * `samoTestNaRacunaru` vraća na `test` sa svake strane ljuske tabova, HTML materijala, Moodle-a i odobravanja računara. Strana
 * prijave (`''`) ga ne treba: prijavljenog šalje na Početnu, a nju čuva ljuska.
 */
export const NALOG_RUTE: Route[] = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Nalog',
    loadComponent: () => import('./pages/nalog.page').then(x => x.NalogPage),
  },
  {
    // link iz mejla dobrodošlice (`nalog/dobrodoslica#<token>`): token u fragmentu, troši ga tek klik na dugme
    path: 'dobrodoslica',
    title: 'Dobrodošlica',
    canActivate: [samoTestNaRacunaru],
    loadComponent: () => import('./pages/dobrodoslica.page').then(x => x.DobrodoslicaPage),
  },
  {
    // računar u učionici (sesija RACUNAR): izbor testa, pa pravo u test (`nalog/test/:id` je u `app.routes.ts`)
    path: 'test',
    pathMatch: 'full',
    title: 'Test',
    loadComponent: () => import('./pages/test-na-racunaru.page').then(x => x.TestNaRacunaruPage),
  },
  {
    // posle ulaska iz Moodle-a (backend preusmerava): uparivanje, `?uloga=nastavnik`, `?greska=<kod>` (spec prijave 8.3)
    path: 'moodle',
    title: 'Moodle',
    canActivate: [samoTestNaRacunaru],
    loadComponent: () => import('./pages/moodle.page').then(x => x.MoodlePage),
  },
  {
    // telefon odobrava prijavu računara (QR sa `/r`); neprijavljen ide na `nalog?nazad=nalog/racunar/<token>`
    path: 'racunar/:token',
    title: 'Prijava računara',
    canActivate: [samoTestNaRacunaru],
    loadComponent: () => import('./pages/racunar-odobri.page').then(x => x.RacunarOdobriPage),
  },
  {
    // HTML materijal uz prezentaciju (spec HTML materijala 2026-12-05): ceo ekran, van ljuske tabova, `iframe` u sandbox-u
    path: 'predmet/:predmetId/materijal/:fajlId',
    title: 'Materijal',
    canActivate: [samoTestNaRacunaru],
    loadComponent: () => import('./pages/materijal.page').then(x => x.MaterijalPage),
  },
  {
    path: '',
    // svaka strana ljuske (i prelaz između tabova): jedan `GET ja` po tabu pregledača, posle iz `SesijaStudenta`
    canActivateChild: [samoTestNaRacunaru],
    loadComponent: () => import('./pages/tabovi.page').then(x => x.NalogTabovi),
    children: [
      {
        // prvi tab posle prijave: pozdrav, WhatsApp grupa, naredni časovi
        path: 'pocetna',
        title: 'Početna',
        loadComponent: () => import('./pages/pocetna.page').then(x => x.PocetnaPage),
      },
      {
        // QR za čekiranje sa table ili projektora (studentski portal, faza 1): token se odmah briše iz adrese
        path: 'cas/:token',
        title: 'Čas',
        loadComponent: () => import('./pages/cas.page').then(x => x.CasPage),
      },
      {
        // tab Čas (samo čas uživo): posle ključa čekanja i posle kraja Uživo izvođenja (`?sa=cas`)
        path: 'cas',
        title: 'Čas',
        loadComponent: () => import('./pages/cas.page').then(x => x.CasPage),
      },
      {
        path: 'predmeti',
        title: 'Predmeti',
        loadComponent: () => import('./pages/predmeti.page').then(x => x.PredmetiPage),
      },
      {
        // `?k=materijali|istorija|ocena`
        path: 'predmet/:id',
        title: 'Predmet',
        loadComponent: () => import('./pages/predmet.page').then(x => x.PredmetPage),
      },
      {
        // `?nivo=1-3`
        path: 'predmet/:id/vezbanje/:tipId',
        title: 'Vežbanje',
        loadComponent: () => import('./pages/vezbanje.page').then(x => x.VezbanjePage),
      },
      {
        path: 'prezentacija/:id',
        title: 'Prezentacija',
        loadComponent: () => import('./pages/pregled-prezentacije.page').then(x => x.PregledPrezentacijePage),
      },
      {
        // objavljen rezultat testa (link iz taba Testovi na strani predmeta)
        path: 'test/:id/rezultat',
        title: 'Rezultat testa',
        loadComponent: () => import('./pages/rezultat-testa.page').then(x => x.RezultatTestaPage),
      },
      {
        path: 'ja',
        title: 'Ja',
        loadComponent: () => import('./pages/ja.page').then(x => x.JaPage),
      },
    ],
  },
];
