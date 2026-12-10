import { expect, type Locator, type Page } from '@playwright/test';

/*
 * Prihvatanje kompaktne kartice mesta (spec 8.4 „Prihvatanje“, 11.3) na stvarnoj kartici u pregledaču: prenos provere `PROVERA` iz
 * prototipa (`2026-12-09-ucionica-racunari-prototip/proba.py` uz plan u `Novke/GFS-deploy`), na markup `app-kartica-mesta`
 * (`[data-t]` vidljiv tekst, `[data-ime]`, `[data-red]` red testa, `[data-stanje]`, `[data-sporedno]`, brat `button.potvrdi-indeks`).
 * Tačne vrednosti osnove, koraka S i nivoa N ne poredi (to radi Vitest nad `izgledKartice`): veličine ćelija u aplikaciji mogu da se
 * razlikuju od makete za nekoliko piksela.
 */

/** Ishod provere jedne kartice; `problemi` je prazan kad sve stoji. */
export interface IshodKartice {
  problemi: string[];
  /** veličina slova imena (px) */
  ime: number;
  /** klase kartice, npr. `kartica k0 n2 van` (za poruku greške) */
  klase: string;
  /** ćelija `div.mesto` (px, zaokruženo) */
  visina: number;
  sirina: number;
  /** vidljivih redova testova (`[data-red]`) i „+k“ (redova koji se ne crtaju, korak S6) */
  redova: number;
  skrivenih: number;
  dugme: boolean;
}

/**
 * Proverava karticu u ćeliji `mesto` (`div.mesto[data-mesto]`):
 * - ništa odsečeno: na `.kartica` `scrollHeight ≤ clientHeight + 1` i `scrollWidth ≤ clientWidth + 1`;
 * - svaki vidljiv `[data-t]` je unutar unutrašnjeg okvira kartice (ivica i unutrašnja margina, ± 0,5 px) i nijedna dva (koja nisu
 *   jedan u drugom) se ne preklapaju više od 0,5 px u obe ose;
 * - stanje svakog reda testa nije skraćeno (`scrollWidth ≤ clientWidth + 0,5`) i ceo je u svom redu;
 * - „Potvrdi indeks“, kad se vidi, celo je u ćeliji, ne seče nijedan tekst kartice i slova su mu ≥ 10 px (primarni tekst);
 * - ime ≥ 12 px i visoko bar jednu liniju, primarni tekst (svaki vidljiv `[data-t]` koji nije sporedni) ≥ 10 px, vidljiv sporedni ≥ 9 px;
 * - identitet i stanje svakog testa se ne kriju (spec 8.4): identitet je dugme, oznaka ili prvi čip; redova + „+k“ = `redova`.
 */
export async function proveriKarticu(mesto: Locator, redova: number): Promise<IshodKartice> {
  return mesto.evaluate((m: HTMLElement, n: number) => {
    const P = 0.5;
    const problemi: string[] = [];
    const k = m.querySelector<HTMLElement>('.kartica');
    if (!k) return { problemi: ['nema-kartice'], ime: 0, klase: '', visina: 0, sirina: 0, redova: 0, skrivenih: 0, dugme: false };
    const kr = k.getBoundingClientRect();
    const cs = getComputedStyle(k);
    const fs = (e: Element) => parseFloat(getComputedStyle(e).fontSize);
    const vidljiv = (e: Element) => e.getClientRects().length > 0;
    const naziv = (e: Element) => (e as HTMLElement).className || e.tagName.toLowerCase();

    if (k.scrollHeight > k.clientHeight + 1) problemi.push(`odseceno-visina:${k.scrollHeight - k.clientHeight}`);
    if (k.scrollWidth > k.clientWidth + 1) problemi.push(`odseceno-sirina:${k.scrollWidth - k.clientWidth}`);

    const ime = k.querySelector('[data-ime]');
    const imeFs = ime ? fs(ime) : 0;
    if (!ime || !vidljiv(ime)) problemi.push('nema-imena');
    else {
      if (imeFs < 12 - 0.01) problemi.push(`ime<12:${imeFs}`);
      const lh = parseFloat(getComputedStyle(ime).lineHeight);
      const linija = Number.isFinite(lh) ? lh : imeFs;
      if (ime.getBoundingClientRect().height < linija - P) problemi.push(`ime-visina:${ime.getBoundingClientRect().height.toFixed(1)}<${linija.toFixed(1)}`);
    }

    const redovi = [...k.querySelectorAll('[data-red]')].filter(vidljiv);
    for (const r of redovi) {
      const st = r.querySelector<HTMLElement>('[data-stanje]');
      if (!st || !vidljiv(st) || !(st.textContent?.trim() || st.querySelector('mat-icon'))) {
        problemi.push('stanje-skriveno');
        continue;
      }
      if (st.scrollWidth > st.clientWidth + P) problemi.push('stanje-odseceno');
      const rr = r.getBoundingClientRect();
      const sr = st.getBoundingClientRect();
      if (sr.left < rr.left - P || sr.right > rr.right + P || sr.top < rr.top - P || sr.bottom > rr.bottom + P) problemi.push('stanje-van-reda');
    }
    const ostali = k.querySelector('.ostali');
    const skrivenih = ostali && vidljiv(ostali) ? Number(/\+(\d+)/u.exec(ostali.textContent ?? '')?.[1] ?? 0) : 0;
    if (redovi.length + skrivenih !== n) problemi.push(`redova:${redovi.length}+${skrivenih}≠${n}`);

    for (const e of k.querySelectorAll('[data-sporedno]')) if (vidljiv(e) && fs(e) < 9 - 0.01) problemi.push(`sporedno<9:${fs(e)}`);
    for (const e of k.querySelectorAll('[data-t]')) {
      if (vidljiv(e) && !e.hasAttribute('data-sporedno') && fs(e) < 10 - 0.01) problemi.push(`primarni<10:${naziv(e)}:${fs(e)}`);
    }

    const okvir = {
      l: kr.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft) - P,
      r: kr.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight) + P,
      t: kr.top + parseFloat(cs.borderTopWidth) + parseFloat(cs.paddingTop) - P,
      b: kr.bottom - parseFloat(cs.borderBottomWidth) - parseFloat(cs.paddingBottom) + P,
    };
    const tekstovi = [...k.querySelectorAll('[data-t]')].filter(vidljiv);
    for (const e of tekstovi) {
      const er = e.getBoundingClientRect();
      if (er.left < okvir.l || er.right > okvir.r || er.top < okvir.t || er.bottom > okvir.b) problemi.push(`van-okvira:${naziv(e)}`);
    }
    const preklop = (a: DOMRect, c: DOMRect) =>
      Math.min(a.right, c.right) - Math.max(a.left, c.left) > P && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > P;
    for (let i = 0; i < tekstovi.length; i++) {
      for (let j = i + 1; j < tekstovi.length; j++) {
        if (tekstovi[i].contains(tekstovi[j]) || tekstovi[j].contains(tekstovi[i])) continue;
        if (preklop(tekstovi[i].getBoundingClientRect(), tekstovi[j].getBoundingClientRect())) problemi.push(`preklop:${naziv(tekstovi[i])}/${naziv(tekstovi[j])}`);
      }
    }

    const mr = m.getBoundingClientRect();
    const d = m.querySelector('.potvrdi-indeks');
    const dugme = !!d && vidljiv(d);
    if (d && dugme) {
      // dugme je primarni tekst (spec 8.4), a nije `[data-t]` jer je brat kartice
      if (fs(d) < 10 - 0.01) problemi.push(`dugme<10:${fs(d)}`);
      const dr = d.getBoundingClientRect();
      if (dr.left < mr.left - P || dr.right > mr.right + P || dr.top < mr.top - P || dr.bottom > mr.bottom + P) problemi.push('dugme-van-celije');
      for (const e of tekstovi) if (preklop(dr, e.getBoundingClientRect())) problemi.push(`dugme-preko:${naziv(e)}`);
    }
    const identitet = dugme || [...k.querySelectorAll('.identitet, .cip-identiteta')].some(vidljiv);
    if (!identitet && k.getAttribute('aria-label')?.includes('indeks nije potvrđen')) problemi.push('identitet-skriven');

    return {
      problemi, ime: imeFs, klase: k.className, visina: Math.round(mr.height), sirina: Math.round(mr.width), redova: redovi.length, skrivenih, dugme,
    };
  }, redova);
}

/**
 * Čeka da raspored kartice stane: fontovi učitani (`MeraTeksta` posle `document.fonts.ready` računa ponovo), nema konačnih animacija
 * (FLIP, prelazi) i dva uzastopna čitanja daju iste klase kartice, CSS promenljive izgleda i veličinu ćelije.
 */
export async function sacekajIzgled(page: Page, mesto: Locator): Promise<void> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect
    .poll(() => page.evaluate(() => document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).length), { timeout: 5_000 })
    .toBe(0);
  let prethodno = '';
  await expect
    .poll(async () => {
      const sada = await mesto.evaluate((m: HTMLElement) => {
        const k = m.querySelector('.kartica');
        const r = m.getBoundingClientRect();
        return `${document.fonts.status}|${k?.className}|${m.querySelector('.mesto-sadrzaj')?.getAttribute('style')}|${r.width.toFixed(1)}x${r.height.toFixed(1)}`;
      });
      const isto = sada === prethodno && sada.startsWith('loaded|');
      prethodno = sada;
      return isto;
    }, { intervals: [150], timeout: 7_000 })
    .toBe(true);
}
