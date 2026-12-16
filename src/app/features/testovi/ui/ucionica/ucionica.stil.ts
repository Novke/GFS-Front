/**
 * Stil mreže prikaza Učionica (podešavanja, traka „Nisu raspoređeni“, tabla, mesta, kartice, režim „Proširi“). Deli ga Učionica
 * jednog testa (`ucionica.ts`) i Učionica uživo (`ucionica-uzivo/mreza-uzivo.ts`), da obe izgledaju i ponašaju se isto. Samo tokeni.
 */
export const STIL_UCIONICE = `
    :host { display: block; }
    .tiho { color: var(--ink-2); }
    .podesavanja { display: flex; flex-wrap: wrap; gap: 16px; margin-bottom: 10px; font-size: 13px; color: var(--ink-2); }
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
    .traka { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; font-size: 14px; }
    .traka .naslov { font-size: 15px; }
    .razmak { flex: 1; }
    .pun .okvir { flex: 1; min-height: 0; }
    .pun .mreza-okvir { overflow: hidden; padding: 0; }
    .pun .mreza { height: 100%; gap: 4px; grid-template-columns: repeat(var(--kolone, 3), minmax(0, 1fr)); grid-template-rows: repeat(var(--redova, 5), minmax(0, 1fr)); }
    .pun .mesto { container-type: size; min-height: 0; min-width: 0; overflow: hidden; gap: 1px; padding: 4px 6px; font-size: clamp(9px, 1.6vmin, 15px); }
    .pun .ime { font-size: clamp(10px, 2vmin, 18px); }
    .pun .tabla { padding-block: 4px; }
    .pun .okvir.o-levo .tabla, .pun .okvir.o-desno .tabla { padding: 8px 4px; }
    @container (max-height: 120px) { .indeks, .chip { display: none; } }
    @container (max-height: 80px) { .kl, .sporedan { display: none; } }
    .mesto { container-type: size; display: flex; flex-direction: column; align-items: flex-start; gap: 3px; min-width: 0; min-height: 0; overflow: hidden;
      padding: 8px 10px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); color: var(--ink); font: inherit;
      font-size: 13px; text-align: left; cursor: pointer; }
    .mesto > * { max-width: 100%; }
    .mesto.prazno { align-items: center; justify-content: center; border-style: dashed; background: transparent; }
    .kl { color: var(--ink-2); font-size: 11.5px; }
    .ime { font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .red, .popuna { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
    .popuna progress { width: 70px; height: 8px; accent-color: var(--ok); }
    .broj { font-family: var(--font-mono); font-size: 12.5px; }
    .znaci { display: flex; flex-wrap: wrap; gap: 4px; }
    .znak, .van-sada { padding: 1px 6px; border-radius: 999px; font-size: 12px; }
    .znak { background: var(--warn-soft); }
    .potvrdjen { color: var(--ok); font-family: var(--font-mono); font-size: 12px; }
    .kartica.predao { border-color: var(--ok); }
    .kartica.nije { opacity: .75; }
    /* ukupno napolju >= PRAG_IZLASKA_S: narandžasta, debeo okvir i traka sa leve strane (ne samo boja) */
    .kartica.napolju { border: 2px solid var(--warn); border-left-width: 8px; background: var(--warn-soft); box-shadow: 0 0 0 2px var(--warn-soft); }
    .kartica.napolju .znak { background: var(--surface); border: 1px solid var(--warn); }
    .kartica.van { border: 3px solid var(--danger); border-left-width: 10px; background: var(--danger-soft); }
    .van-sada { background: var(--danger); color: var(--danger-ink); font-weight: 700; }
    .znak.jak { font-weight: 700; border: 1px solid var(--warn); }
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
