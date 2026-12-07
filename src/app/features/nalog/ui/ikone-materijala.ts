import { inject } from '@angular/core';
import { MatIconRegistry } from '@angular/material/icon';
import { DomSanitizer } from '@angular/platform-browser';

/**
 * Ikone kartice Materijali koje nisu u `IKONE` (`core/layout/icons`): spajalica uz broj fajlova i meta na dugmetu
 * Vežbanje. SVG su u `src/assets/icons/` kao i ostale (Material Symbols Outlined 400). Početni paket je na granici budžeta
 * (`e2e/lenji-editor.spec.ts`), pa ih registruje tek strana predmeta, kao `registrujIkoneAnkete`.
 */
export const IKONE_MATERIJALA = ['attach_file', 'target'] as const;

/** Poziva se u kontekstu ubrizgavanja (polje ili konstruktor stranice). SVG se preuzima tek kad se ikona prvi put prikaže. */
export function registrujIkoneMaterijala(): void {
  const registry = inject(MatIconRegistry);
  const sanitizer = inject(DomSanitizer);
  for (const ime of IKONE_MATERIJALA) {
    registry.addSvgIcon(ime, sanitizer.bypassSecurityTrustResourceUrl(`assets/icons/${ime}.svg`));
  }
}
