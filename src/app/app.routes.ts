import { inject } from '@angular/core';
import { RedirectFunction, Route, Router, Routes } from '@angular/router';

import { nastavnikGuard } from './core/auth/nastavnik.guard';
import { Mrvica, MrviceFn } from './core/layout/breadcrumbs';
import { mrvica as m } from './core/layout/mrvica';
import { NotFound } from './core/layout/not-found';
import { ProjectorLayout } from './core/layout/projector-layout';
import { PublicLayout } from './core/layout/public-layout';
import { Shell } from './core/layout/shell';
import { neprazanParametar, prviSegment, putanjaSaId } from './core/route-matchers';
import { DOMACI_RUTE } from './features/domaci/domaci.routes';
import { GRUPE_RUTE } from './features/grupe/grupe.routes';
import { legacyRedirects } from './features/legacy-redirects';
import { OCENE_RUTE } from './features/ocene/ocene.routes';
import { PREDAVANJA_RUTE } from './features/predavanja/predavanja.routes';
import { PREDMETI_RUTE } from './features/predmeti/predmeti.routes';
import { STUDENTI_RUTE } from './features/studenti/studenti.routes';
import { IZVODJENJA_RUTE, PREZENTACIJE_RUTE, UZIVO_JAVNE_RUTE } from './features/uzivo/uzivo.routes';

/*
 * Stablo ruta (spec, sekcija 2). Putanje su relativne na <base href>; filteri lista su query parametri.
 * Svaki feature daje svoje rute (`*_RUTE`) kao decu bloka ispod.
 * Svaka ruta ima `title` (TitleStrategy: "<naslov> · GFS") i `data.mrvice`; detalj sam postavlja svoju labelu
 * (`BreadcrumbService.postavi`). Id u putanji mora biti broj (`putanjaSaId`), inače 404.
 */

/**
 * Stari studentski deo `/nalog/...` (do 2026-12, spec šifre predmeta i adrese `/student`, 4.3): **zauvek** preusmerava na
 * `/student/...` sa istim ostatkom putanje, upitom i hešom (`/nalog/cas` -> `/student/cas`, `/nalog?nazad=uzivo/AB12` ->
 * `/student?nazad=uzivo/AB12`). Na stare adrese vode instalirane aplikacije sa keširanom ljuskom, poslata push obaveštenja, redovi
 * zvona u bazi, mejlovi, odštampani i stari QR-ovi i obeleživači, pa se ovo nikad ne briše.
 */
export const naStudenta: RedirectFunction = ({ url, queryParams, fragment }) =>
  inject(Router).createUrlTree(['/student', ...url.slice(1).map(s => s.path)], { queryParams, fragment: fragment ?? undefined });

const mrvice = (fn: MrviceFn): Route['data'] => ({ mrvice: fn });
const stalne = (...lista: Mrvica[]): Route['data'] => mrvice(() => lista);

const nastavnickeRute: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Početna',
    data: stalne(m('Početna')),
    loadComponent: () => import('./features/pocetna/pages/pocetna').then(x => x.Pocetna),
  },

  // Predavanja (Task 18: lista i novo; Task 19: detalj; Ekran predavanja je niže, u projektorskom layoutu)
  {
    path: 'predavanja',
    title: 'Predavanja',
    data: stalne(m('Nastava'), m('Predavanja')),
    children: [
      ...PREDAVANJA_RUTE,
      {
        // dok nije završeno beleženje uživo, posle toga pregled (isti ekran)
        matcher: putanjaSaId(':id'),
        title: 'Predavanje',
        data: stalne(m('Predavanja', '/predavanja'), m('Predavanje')),
        loadComponent: () => import('./features/predavanja/pages/predavanje-detalj').then(x => x.PredavanjeDetalj),
      },
    ],
  },

  // Domaći (Task 20: lista, nov i detalj sa evidentiranjem)
  {
    path: 'domaci',
    title: 'Domaći',
    data: stalne(m('Nastava'), m('Domaći')),
    children: DOMACI_RUTE,
  },

  // Testovi (Task 21: lista, nov, detalj sa unosom poena, statistika; online testovi: šabloni, test, konzola). Deca su
  // lenja (`loadChildren`), da tabela ruta testova ne ide u početni paket (budžet 800 000 B, `e2e/lenji-editor.spec.ts`).
  {
    path: 'testovi',
    title: 'Testovi',
    data: stalne(m('Nastava'), m('Testovi')),
    loadChildren: () => import('./features/testovi/testovi.routes').then(x => x.TESTOVI_RUTE),
  },

  // Zakazivanje ispita (smene, raspored, testovi po smeni); deca su lenja
  {
    path: 'ispiti',
    title: 'Ispiti',
    loadChildren: () => import('./features/ispiti/ispiti.routes').then(x => x.ISPITI_RUTE),
  },

  // Ocene (Task 24: predlog ocena; koeficijenti su u hubu predmeta)
  {
    path: 'ocene',
    title: 'Ocene',
    data: stalne(m('Nastava'), m('Ocene')),
    children: OCENE_RUTE,
  },

  // Prezentacije uživo (Task 30): lista, editor, izvođenja; pregled izvođenja je pod `izvodjenja`, publika i konzola su
  // ispod u ProjectorLayout-u, studentske stranice u javnom layoutu (`uzivo`).
  {
    path: 'prezentacije',
    title: 'Prezentacije',
    data: stalne(m('Nastava'), m('Prezentacije')),
    children: PREZENTACIJE_RUTE,
  },
  // Banka zadataka: stablo grupa, varijante (LaTeX), detalj grupe, editor varijante i pregled nacrta. Rute dece su lenje
  // (`loadChildren`), da tabela ruta banke ne ide u početni paket (budžet 800 000 B, `e2e/lenji-editor.spec.ts`).
  {
    path: 'banka',
    title: 'Banka zadataka',
    data: stalne(m('Nastava'), m('Banka zadataka')),
    loadChildren: () => import('./features/banka/banka.routes').then(x => x.BANKA_RUTE),
  },
  {
    path: 'izvodjenja',
    title: 'Izvođenja',
    data: stalne(m('Nastava'), m('Prezentacije', '/prezentacije'), m('Izvođenja')),
    children: IZVODJENJA_RUTE,
  },

  // Grupe i onboarding (Task 22: lista, detalj sa tabovima, prijave; QR je ispod, u ProjectorLayout-u)
  {
    path: 'grupe',
    title: 'Grupe',
    data: stalne(m('Ljudi'), m('Grupe')),
    children: GRUPE_RUTE,
  },

  // Studenti (Task 23: lista, profil sa tabovima, student na predmetu)
  {
    path: 'studenti',
    title: 'Studenti',
    data: stalne(m('Ljudi'), m('Studenti')),
    children: STUDENTI_RUTE,
  },

  // Predmeti (Task 24: lista i hub sa tabovima)
  {
    path: 'predmeti',
    title: 'Predmeti',
    data: stalne(m('Predmeti'), m('Svi predmeti')),
    children: PREDMETI_RUTE,
  },

  // Raspored časova, termini i najave odsustva (spec najave odsustva, odeljak 7); deca su lenja
  {
    path: 'raspored',
    title: 'Raspored časova',
    data: stalne(m('Nastava'), m('Raspored časova')),
    loadChildren: () => import('./features/raspored/raspored.routes').then(x => x.RASPORED_RUTE),
  },

  // Podešavanja (prijava, Moodle LTI): registracije alata i vrednosti za Moodle formu; deca su lenja
  {
    path: 'podesavanja',
    title: 'Podešavanja',
    loadChildren: () => import('./features/podesavanja/podesavanja.routes').then(x => x.PODESAVANJA_RUTE),
  },

  { path: '**', title: 'Stranica nije pronađena', data: stalne(m('Stranica nije pronađena')), component: NotFound },
];

export const routes: Routes = [
  ...legacyRedirects,

  // Javno (student na telefonu, bez basic-auth-a): samo assets/env.json i api/public/upis/*.
  // Layouti su roditelji sa nepraznom putanjom: prazan roditelj sa decom bi prihvatio i `/` (bez deteta).
  {
    path: 'upis',
    component: PublicLayout,
    children: [
      {
        matcher: neprazanParametar('token'),
        title: 'Prijava za grupu',
        loadComponent: () => import('./features/upis/pages/javni-upis').then(x => x.JavniUpis),
      },
      // Pogrešan link pod /upis ostaje u javnom layoutu: 404 u ljusci bi zvao zaključan API (dijalog za lozinku).
      { path: '**', title: 'Stranica nije pronađena', data: { javna: true }, component: NotFound },
    ],
  },

  // Uživo za studente (telefon, bez basic-auth-a): samo assets/*, api/public/uzivo/*, api/public/mediji/* i api/public/ws.
  // Strane uživo crtaju ceo ekran same (`celaStrana`: layout bez okvira sadržaja).
  {
    path: 'uzivo',
    component: PublicLayout,
    data: { celaStrana: true },
    children: UZIVO_JAVNE_RUTE,
  },

  // Stari `/nalog/...`: zauvek na `/student/...` (vidi `naStudenta`).
  { matcher: prviSegment('nalog'), redirectTo: naStudenta },

  // Online test studenta (`student/test/:id`): ista pravila kao nalog (samo api/public/nalog/* i api/public/mediji/*), ali cela
  // širina ekrana (spisak zadataka levo, zadatak desno), pa svoj `PublicLayout` sa `celaStrana`. Nebrojni id pada u nalog (404).
  {
    matcher: putanjaSaId('student/test/:id'),
    component: PublicLayout,
    data: { celaStrana: true },
    children: [{ path: '', title: 'Test', loadComponent: () => import('./features/nalog/pages/test.page').then(x => x.TestPage) }],
  },

  // Prijava računara u laboratoriji (`/r`, online testovi faza 2): QR + broj, anonimno; samo api/public/nalog/*.
  {
    path: 'r',
    component: PublicLayout,
    children: [
      { path: '', title: 'Prijava na računaru', loadComponent: () => import('./features/nalog/pages/racunar.page').then(x => x.RacunarPage) },
      { path: '**', title: 'Stranica nije pronađena', data: { javna: true }, component: NotFound },
    ],
  },

  // Nalog studenta (`/student`, do 2026-12 `/nalog`; telefon, bez sesije nastavnika i bez čuvara): samo assets/*,
  // api/public/nalog/* i (student/moodle) api/public/lti/povezi i api/public/lti/povezivanje. Pogrešan link pod /student
  // ostaje javni 404 u javnom layoutu (kao /upis). Tabela ruta je lenja (`loadChildren`, kao banka), da ne ide u početni
  // paket (budžet 800 000 B, `e2e/lenji-editor.spec.ts`). API putanje ostaju `api/public/nalog/*`.
  {
    path: 'student',
    component: PublicLayout,
    loadChildren: () => import('./features/nalog/nalog.routes').then(x => [
      ...x.NALOG_RUTE,
      { path: '**', title: 'Stranica nije pronađena', data: { javna: true }, component: NotFound },
    ]),
  },

  // Fajlovi sa časa (računar u učionici, bez sesije i bez basic-auth-a): samo assets/* i api/public/fajlovi/*. Kod sa table
  // (4 cifre) je u putanji (`/f/1234`) ili se ukuca na `/f`. Pogrešan link pod /f ostaje javni 404 (kao /upis).
  {
    path: 'f',
    component: PublicLayout,
    loadChildren: () => import('./features/fajlovi/fajlovi.routes').then(x => [
      ...x.FAJLOVI_RUTE,
      { path: '**', title: 'Stranica nije pronađena', data: { javna: true }, component: NotFound },
    ]),
  },

  // Prijava nastavnika (bez ljuske, svetlo, bez čuvara): jedini zahtev je `POST api/auth/prijava`.
  {
    path: 'prijava',
    component: PublicLayout,
    children: [
      {
        path: '',
        title: 'Prijava',
        loadComponent: () => import('./features/prijava/pages/prijava.page').then(x => x.PrijavaPage),
      },
    ],
  },

  // Nastavničke rute (ljuska i ProjectorLayout ispod) imaju `canMatch: [nastavnikGuard]`, svaka posebno: bez sesije vode na
  // `/prijava?nazad=...`. Javne rute (`upis`, `uzivo`, `student`, `f`, `prijava`; kasnije `render/slajd`) su bez njega.

  // Ekran predavanja (spec ekrana predavanja): jedan prozor na projektoru za ceo čas (naslov i QR za čekiranje, prezentacija
  // sa predavanja, tabla), bez ljuske, uvek svetao. `projekcija`: gleda se sa platna, bez trake novog izdanja (`IzdanjeTraka`).
  {
    matcher: putanjaSaId('predavanja/:id/ekran'),
    canMatch: [nastavnikGuard],
    component: ProjectorLayout,
    data: { celaStrana: true, projekcija: true },
    children: [
      {
        path: '',
        title: 'Ekran',
        loadComponent: () => import('./features/predavanja/pages/ekran-predavanja').then(x => x.EkranPredavanja),
      },
    ],
  },
  // Stari projektor predavanja (QR za čekiranje) je deo Ekrana.
  {
    matcher: putanjaSaId('predavanja/:id/projektor'),
    redirectTo: ({ params }) => `/predavanja/${params['id']}/ekran`,
  },
  // Projektor online testa: sat, adresa za prijavu računara, ulazni kod, „predalo 9 od 14“, bez imena.
  {
    matcher: putanjaSaId('testovi/:id/projektor'),
    canMatch: [nastavnikGuard],
    component: ProjectorLayout,
    data: { projekcija: true },
    children: [{ path: '', title: 'Projektor testa', loadComponent: () => import('./features/testovi/pages/test-projektor').then(x => x.TestProjektor) }],
  },
  // Tabla sa predavanja (spec crtanja 5.7) i njena publika: bez ljuske, uvek svetlo; deca su lenja (`TABLA_RUTE`), da ne
  // opterete početni paket (budžet 800 000 B, `e2e/lenji-editor.spec.ts`).
  {
    matcher: putanjaSaId('predavanja/:id/tabla'),
    canMatch: [nastavnikGuard],
    component: ProjectorLayout,
    data: { celaStrana: true },
    loadChildren: () => import('./features/predavanja/tabla.routes').then(x => x.TABLA_RUTE),
  },
  {
    matcher: putanjaSaId('grupe/:id/onboarding/:sid/qr'),
    canMatch: [nastavnikGuard],
    component: ProjectorLayout,
    data: { projekcija: true },
    children: [
      {
        path: '',
        title: 'QR za upis',
        loadComponent: () => import('./features/onboarding/pages/onboarding-qr').then(x => x.OnboardingQr),
      },
    ],
  },

  // Izvođenje uživo na projektoru, konzola (desktop i telefon) i daljinski: bez ljuske, ceo ekran; uvek svetlo osim daljinskog.
  {
    matcher: putanjaSaId('izvodjenja/:id/publika'),
    canMatch: [nastavnikGuard],
    component: ProjectorLayout,
    data: { celaStrana: true, projekcija: true },
    children: [
      { path: '', title: 'Publika', loadComponent: () => import('./features/uzivo/pages/publika.page').then(x => x.PublikaPage) },
    ],
  },
  {
    matcher: putanjaSaId('izvodjenja/:id/konzola'),
    canMatch: [nastavnikGuard],
    component: ProjectorLayout,
    data: { celaStrana: true },
    children: [
      { path: '', title: 'Konzola', loadComponent: () => import('./features/uzivo/pages/konzola.page').then(x => x.KonzolaPage) },
    ],
  },
  {
    matcher: putanjaSaId('izvodjenja/:id/daljinski'),
    canMatch: [nastavnikGuard],
    component: ProjectorLayout,
    data: { celaStrana: true, pratiRezim: true },
    children: [
      { path: '', title: 'Daljinski', loadComponent: () => import('./features/uzivo/pages/daljinski.page').then(x => x.DaljinskiPage) },
    ],
  },

  { path: '', component: Shell, canMatch: [nastavnikGuard], children: nastavnickeRute },
];
