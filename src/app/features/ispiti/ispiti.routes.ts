import { Routes } from '@angular/router';

import { mrvica as m } from '../../core/layout/mrvica';
import { putanjaSaId } from '../../core/route-matchers';
import { unsavedChangesGuard } from '../../shared/forms/unsaved-changes.guard';

/** Zakazivanje ispita (nastavnik): spisak, novi ispit i ekran ispita sa karticama (spec `2026-12-17-zakazivanje-ispita-design.md`). */
const ISPITI = m('Ispiti', '/ispiti');

export const ISPITI_RUTE: Routes = [
  {
    path: '',
    title: 'Ispiti',
    data: { mrvice: () => [m('Nastava'), m('Ispiti')] },
    loadComponent: () => import('./pages/ispiti-lista.page').then(x => x.IspitiListaPage),
  },
  {
    path: 'novi',
    title: 'Zakaži ispit',
    data: { mrvice: () => [m('Nastava'), ISPITI, m('Zakaži')] },
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('./pages/ispit-novi.page').then(x => x.IspitNoviPage),
  },
  {
    matcher: putanjaSaId(':id'),
    title: 'Ispit',
    data: { mrvice: () => [m('Nastava'), ISPITI, m('Ispit')] },
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('./pages/ispit.page').then(x => x.IspitPage),
  },
];
