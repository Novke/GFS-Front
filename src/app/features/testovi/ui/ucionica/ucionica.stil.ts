/**
 * Stil mreže prikaza Učionica (podešavanja, traka „Nisu raspoređeni“, tabla, ćelije mesta, prazno mesto, režim „Proširi“). Deli ga
 * Učionica jednog testa (`ucionica.ts`) i Učionica uživo (`ucionica-uzivo/mreza-uzivo.ts`), da obe izgledaju i ponašaju se isto. Samo
 * tokeni. Kartica zauzetog mesta i dugme „Potvrdi indeks“ imaju svoj stil u `kartica-mesta/kartica-mesta.ts` (enkapsulacija).
 */
export const STIL_UCIONICE = `
    :host { display: block; }
    .tiho { color: var(--ink-2); }
    .podesavanja { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin-bottom: 10px; font-size: 13px; color: var(--ink-2); }
    .podesavanja label { display: flex; align-items: center; gap: 6px; }
    .podesavanja input { width: 56px; padding: 4px 6px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--surface); color: var(--ink); font: inherit; }
    .nerasp { margin-bottom: 12px; padding: 8px 12px; border: 1px dashed var(--line); border-radius: var(--radius); background: var(--surface); }
    .nerasp h3 { margin: 0 0 6px; font-size: 13px; color: var(--ink-2); }
    .nerasp p { margin: 0; font-size: 13px; }
    .nerasp ul { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
    .nerasp li { padding: 3px 10px; border: 1px solid var(--line); border-radius: 999px; font-size: 13px; cursor: grab; }
    .nerasp li.van { border: 2px solid var(--danger); background: var(--danger-soft); font-weight: 600; }
    .indeks { color: var(--ink-2); font-family: var(--font-mono); font-size: 12px; }
    .dugme { padding: 4px 12px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--surface); color: var(--ink); font: inherit; font-size: 13px; cursor: pointer; }
    .okvir { display: flex; gap: 10px; }
    .okvir.o-dole, .okvir.o-gore { flex-direction: column; }
    .okvir.o-levo .tabla, .okvir.o-gore .tabla { order: -1; }
    .okvir.o-levo .tabla, .okvir.o-desno .tabla { writing-mode: vertical-rl; padding: 8px 10px; }
    .mreza-okvir { flex: 1; min-width: 0; min-height: 0; overflow-x: auto; padding-bottom: 4px; }
    /* sva mesta iste, fiksne veličine (prazna i zauzeta): jednake kolone, fiksna visina reda; ako ne staje, strana se skroluje */
    .mreza { display: grid; grid-template-columns: repeat(var(--kolone, 3), minmax(160px, 1fr));
      grid-template-rows: repeat(var(--redova, 5), var(--visina-mesta, 9.5rem)); gap: 8px; }
    /* preko celog ekrana (fixed, iznad shell-a; CDK overlay je na 1000): sva mesta staju bez skrolovanja */
    .koren.pun { position: fixed; inset: 0; z-index: 500; display: flex; flex-direction: column; gap: 8px; padding: 8px; background: var(--bg); color: var(--ink); }
    .pun .okvir { flex: 1; min-height: 0; }
    .pun .mreza-okvir { overflow: hidden; padding: 0; }
    .pun .mreza { height: 100%; gap: 4px; grid-template-columns: repeat(var(--kolone, 3), minmax(0, 1fr)); grid-template-rows: repeat(var(--redova, 5), minmax(0, 1fr)); }
    .pun .mesto.prazno { padding: 4px 6px; font-size: clamp(9px, 1.6vmin, 15px); }
    .pun .tabla { padding-block: 4px; }
    .pun .okvir.o-levo .tabla, .pun .okvir.o-desno .tabla { padding: 8px 4px; }
    /* ćelija mreže; zauzeto mesto crta app-kartica-mesta (domaćin .mesto-sadrzaj ispunjava ćeliju, pa ćelija mora biti position: relative) */
    .mesto { position: relative; min-width: 0; min-height: 0; }
    .mesto.prazno { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; overflow: hidden; padding: 8px 10px;
      border: 1px dashed var(--line); border-radius: var(--radius); background: transparent; color: var(--ink); font: inherit; font-size: 13px; cursor: pointer; }
    .mesto.prazno > * { max-width: 100%; }
    .kl { color: var(--ink-2); font-size: 11.5px; }
    .van-sada { padding: 1px 6px; border-radius: 999px; font-size: 12px; background: var(--danger); color: var(--danger-ink); font-weight: 700; }
    .tabla { padding: 8px; border-radius: var(--radius-sm); background: var(--ink); color: var(--surface); text-align: center;
      font-size: 13px; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; }
    @media (max-width: 600px) { .koren:not(.pun) .mreza { grid-template-columns: repeat(var(--kolone, 3), minmax(140px, 1fr)); } }
`;

/**
 * Ponuda „Gde sedi?“ u mreži (oba prikaza): novi ušli student na vrhu trake i prazna mesta kao cilj za jedan klik. Poseban stil, da
 * svaki ostane ispod budžeta stila komponente (4 kB).
 */
export const STIL_PONUDE = `
    /* „Gde sedi?“: novi ušli student na vrhu trake (oznaka „novo“, puls), prazna mesta naglašena za jedan klik */
    .nerasp li.novo { border: 2px solid var(--primary); background: var(--primary-soft); color: var(--primary-soft-ink); font-weight: 600;
      animation: puls 1.6s ease-in-out infinite; }
    .oznaka-novo { margin-right: 4px; padding: 0 6px; border-radius: 999px; background: var(--primary); color: var(--primary-ink);
      font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; }
    @keyframes puls { 0%, 100% { box-shadow: 0 0 0 0 var(--primary-soft); } 50% { box-shadow: 0 0 0 5px var(--primary-soft); } }
    .mesto.prazno.cilj { border: 2px dashed var(--primary); background: var(--primary-soft); color: var(--primary-soft-ink); }
    .mesto.prazno.cilj .tiho { color: var(--primary-soft-ink); font-weight: 600; }
    @media (prefers-reduced-motion: reduce) { .nerasp li.novo { animation: none; } }
`;

/**
 * Traka punog ekrana, napomena uz polja veličine i red „U učionici „…“: N“ ispod trake „Nisu raspoređeni“. Poseban stil zbog budžeta stila
 * komponente (4 kB). Traka je od `PRELOM_TRAKE_PX` naviše jedan red (spec 8.1, i na 1280 px): naslov (pun naziv sa predmetom i grupom,
 * najviše 40 %) i zbirovi se skraćuju sa „…“ (pun tekst u `title`), dugmad se ne skupljaju. Uže (telefon, tablet) se prelama, a zbirovi
 * idu u svoj red na kraju, da „Zatvori“ uvek ostane u prozoru: pun ekran je `position: fixed`, pa se do dugmeta van prozora ne može
 * doći skrolovanjem, a telefon nema Esc.
 */
export const PRELOM_TRAKE_PX = 1100;
export const STIL_TRAKE = `
    .traka { display: flex; flex-wrap: nowrap; align-items: center; gap: 6px 12px; font-size: 14px; }
    .traka > * { flex-shrink: 0; }
    .traka .naslov { flex-shrink: 1; min-width: 0; max-width: 40%; font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .traka .zbirovi { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    @media (max-width: ${PRELOM_TRAKE_PX}px) {
      .traka { flex-wrap: wrap; }
      .traka > * { max-width: 100%; }
      .traka .naslov { max-width: 100%; }
      .traka .zbirovi { flex-basis: 100%; order: 1; }
    }
    .napomena { flex-basis: 100%; margin: 0; font-size: 12px; }
    .druga { display: flex; align-items: center; gap: 8px; margin: -4px 0 12px; font-size: 13px; }
`;
