/*
 * Širine tekstova najgore kartice (spec 8.4) u em: „IBM Plex Sans“ 400/600/700 (latin i latin-ext iz `@fontsource/ibm-plex-sans`, isti
 * fajlovi kao `src/styles/_fonts.scss`) na 100 px, canvas `measureText(t).width / 100` u headless Chromium-u (1179 i 1248 daju iste
 * vrednosti), 4 decimale; ključ `težina|tekst`, stanje sa ciframa u nulama. Znakovi kojih nema u fontu („✓“, „●“) dolaze iz
 * sistemskog rezervnog fonta, kao u aplikaciji. Tačno parovi koje traži referentna tabela iz `izgled-kartice.spec.ts`; kad se
 * font, tekstovi kartice ili `izgledKartice` promene, meri se ponovo (plan, FE3 korak 2). Nijedan deo aplikacije ovo ne uvozi.
 */
export const MERE_PLEX: Readonly<Record<string, number>> = {
  '400|0/00 · 00:00': 5.68,
  '400|00:00': 2.69,
  '400|10 · 10': 3.21,
  '400|12×': 1.8,
  '400|Klupa 10 · 10': 6.03,
  '400|P': 0.61,
  '400|isteklo 00:00': 5.92,
  '400|isteklo 00:00 · 00/00': 9.51,
  '400|izašao 12×': 4.86,
  '400|izašao 12× (125 s)': 8.31,
  '400|predao 00:00': 6.1,
  '400|predao 00:00 · 00,0/00': 10.56,
  '400|prepisivao': 4.64,
  '400|zatvoren 00:00': 6.8,
  '400|zatvoren 00:00 · 00/00': 10.39,
  '400|✓ ': 1.08,
  '600|+2 !': 1.75,
  '600|Potvrdi': 3.34,
  '600|Potvrdi indeks': 6.66,
  '600|T1': 1.18,
  '600|T2': 1.18,
  '600|Teorija 10:10': 6.11,
  '600|Teorija 11:40': 6.11,
  '600|Z1': 1.2,
  '600|Z2': 1.2,
  '600|Zadaci 10:10': 6.07,
  '600|Zadaci 11:40': 6.07,
  '600|nije potvrđen': 6.14,
  '700|+1': 1.2,
  '700|+2': 1.2,
  '700|+3': 1.2,
  '700|+4': 1.2,
  '700|12×': 1.8,
  '700|P': 0.66,
  '700|prepisivao': 4.92,
  '700|● 0:42': 2.974,
  '700|● 0:42 · 12×': 5.614,
  '700|● napolju 0:42 · 12×': 9.384,
};
