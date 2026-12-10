import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatIconRegistry } from '@angular/material/icon';
import { Observable, of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_ERRORS } from '../../../../core/api/api-error';
import type { DetaljiPrimerka, DogadjajTesta, KonzolaTesta, StudentKonzole, UredjajPrimerka } from '../../data-access/online.models';
import { StudentUcionice, spojiPoStudentu } from '../ucionica-uzivo/ucionica-uzivo.model';
import { konzolaTesta, mestoInfo, smena, stKonzole } from '../ucionica-uzivo/ucionica-uzivo.testing';
import { otvoriRasirenuKarticu } from './otvori-rasirenu-karticu';
import {
  NASLOV_KARTICE_ID, PodaciDijaloga, RadnjaKartice, RasirenaKarticaDialog, RasirenaKarticaPodaci, konfiguracijaKartice, polozajPanela,
} from './rasirena-kartica.dialog';

/* Raširena kartica (spec 8.5, 11.2): glava i fokus, pozicija, detalji sa servera, izlasci, blok testa, dugmad, pomeren i nestao student,
   „Na ovom mestu je i“. */

const DAN = '2026-12-09T';
const SADA = new Date(2026, 11, 9, 11, 31, 49).getTime();
const NAPOLJU_OD = new Date(2026, 11, 9, 11, 31, 7).getTime();
const OZNAKE = new Map([[1, 'Teorija 10:10'], [2, 'Zadaci 10:10']]);
const TESTOVI = [{ testId: 1, kratak: 'Teorija' }, { testId: 2, kratak: 'Zadaci' }];
const MESTO = (o: Parameters<typeof mestoInfo>[4] = {}) => mestoInfo(1, 2, 3, `${DAN}10:12:04`, o);

function spoji(redovi: { testId: number; s: StudentKonzole; k?: Partial<KonzolaTesta> }[]): StudentUcionice[] {
  const konzole = new Map<number, KonzolaTesta>();
  for (const r of redovi) {
    const k = konzole.get(r.testId);
    if (k) k.studenti.push(r.s);
    else konzole.set(r.testId, konzolaTesta(r.testId, [r.s], r.k));
  }
  return spojiPoStudentu(TESTOVI, konzole);
}

const sAna = (primerakId: number, o: Partial<StudentKonzole>) =>
  stKonzole(1, { ime: 'Ana', prezime: 'Kiš', indeks: 'GD123', primerakId, mesto: MESTO(), ...o });

/** Ana Kiš (id 1): Teorija (primerak 11) i, po želji, Zadaci (primerak 12). */
function ana(o1: Partial<StudentKonzole> | null = {}, o2: Partial<StudentKonzole> | null = null,
  k1: Partial<KonzolaTesta> = {}, k2: Partial<KonzolaTesta> = {}): StudentUcionice {
  const r: { testId: number; s: StudentKonzole; k?: Partial<KonzolaTesta> }[] = [];
  if (o1) r.push({ testId: 1, s: sAna(11, o1), k: k1 });
  if (o2) r.push({ testId: 2, s: sAna(12, o2), k: k2 });
  return spoji(r).find(x => x.studentId === 1)!;
}

/** Bojan Tomić (id 7): na istom mestu, završena smena Teorije. */
function bojan(): StudentUcionice {
  return spoji([{
    testId: 1,
    s: stKonzole(7, { ime: 'Bojan', prezime: 'Tomić', indeks: 'GD7', primerakId: 71, stanje: 'PREDAO', mesto: MESTO({ postavljeno: `${DAN}10:12:30` }) }),
    k: { stanje: 'ZAVRSEN', smena: smena(1, `${DAN}10:10:00`, `${DAN}11:50:00`) },
  }])[0];
}

function podaci(st: WritableSignal<StudentUcionice | null>, o: Partial<RasirenaKarticaPodaci> = {}): RasirenaKarticaPodaci {
  return {
    studentId: 1, student: st, mesto: { ucionicaId: 1, red: 2, kolona: 3, naziv: 'Glavna učionica' }, ostali: signal([]), oznake: signal(OZNAKE),
    jedanTest: false, izvorFlip: null, sada: () => SADA, ...o,
  };
}

const dog = (vreme: string, vrsta: string, detalj: string | null = null): DogadjajTesta => ({ vreme: `${DAN}${vreme}`, vrsta, detalj });
const RACUNAR: UredjajPrimerka = { nacin: 'RACUNAR', opis: 'Chrome na Windowsu', racunar: { ucionicaId: 1, ucionica: 'Glavna učionica', red: 2, kolona: 3 } };

function det(primerakId: number, o: Partial<DetaljiPrimerka> = {}): DetaljiPrimerka {
  return { primerakId, usao: `${DAN}10:12:04`, predato: null, nacinPredaje: null, uredjaj: RACUNAR, dogadjaji: [], ...o };
}

const tekst = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/gu, ' ').trim();

function provajderi(dodatno: unknown[] = []): void {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(), provideHttpClientTesting(), { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }, ...dodatno,
    ],
  });
  vi.spyOn(TestBed.inject(MatIconRegistry), 'getNamedSvgIcon')
    .mockReturnValue(of(document.createElementNS('http://www.w3.org/2000/svg', 'svg')));
}

interface Postavka {
  fixture: ComponentFixture<RasirenaKarticaDialog>;
  el: HTMLElement;
  http: HttpTestingController;
  ref: { close: ReturnType<typeof vi.fn>; updatePosition: ReturnType<typeof vi.fn>; beforeClosed: () => Observable<unknown> };
  radnje: RadnjaKartice[];
}

/** Dijalog bez MatDialog-a (lažni `MatDialogRef`); detalji se puste kroz `pusti`. */
async function napravi(p: RasirenaKarticaPodaci, dodatno: Partial<PodaciDijaloga> = {}): Promise<Postavka> {
  const ref: Postavka['ref'] = { close: vi.fn(), updatePosition: vi.fn(), beforeClosed: () => of(undefined) };
  const data: PodaciDijaloga = { ...p, okidac: null, donjiList: false, flip: false, ...dodatno };
  provajderi([{ provide: MAT_DIALOG_DATA, useValue: data }, { provide: MatDialogRef, useValue: ref }]);
  const fixture = TestBed.createComponent(RasirenaKarticaDialog);
  const radnje: RadnjaKartice[] = [];
  fixture.componentInstance.radnja.subscribe(r => radnje.push(r));
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement, http: TestBed.inject(HttpTestingController), ref, radnje };
}

/** Odgovori na otvorene zahteve detalja (po id-u primerka); `null` = greška 500. */
async function pusti(p: Postavka, odgovori: Record<number, DetaljiPrimerka | null>): Promise<void> {
  for (const [pid, d] of Object.entries(odgovori)) {
    const req = p.http.expectOne(r => r.url.endsWith(`/primerci/${pid}/detalji`));
    if (d) req.flush(d);
    else req.flush({ reason: 'Greška' }, { status: 500, statusText: 'Server Error' });
  }
  await p.fixture.whenStable();
}

/**
 * Deklaracije pravila iz stila komponente kome je jedan od selektora tačno `selektor` (bez Angular-ovih `[_ngcontent-…]`). Kompajler
 * piše `--%NS%ime` za prilagođena svojstva; bez `provideCssVarNamespacing` renderer `%NS%` zamenjuje praznim nizom, pa i ovde.
 */
function pravilo(selektor: string): string {
  const stil = (RasirenaKarticaDialog as unknown as { ɵcmp: { styles: string[] } }).ɵcmp.styles.join('\n');
  return [...stil.matchAll(/([^{}]+)\{([^{}]*)\}/gu)]
    .filter(m => m[1].split(',').some(s => s.replace(/\[_ng(?:content|host)-[^\]]*\]/gu, '').replace(/\s+/gu, ' ').trim() === selektor))
    .map(m => m[2].replace(/%NS%/gu, '')).join(';');
}

const blok = (el: HTMLElement, testId: number) => el.querySelector<HTMLElement>(`[data-blok-testa="${testId}"]`)!;
const stavka = (el: HTMLElement, testId: number, kljuc: string) => tekst(blok(el, testId).querySelector(`[data-stavka="${kljuc}"]`));
const akcije = (b: HTMLElement) => [...b.querySelectorAll<HTMLElement>('[data-akcija]')].map(x => x.getAttribute('data-akcija'));

afterEach(() => {
  vi.restoreAllMocks();
  document.querySelectorAll('[data-test-mreza]').forEach(e => e.remove());
});

describe('RasirenaKarticaDialog: glava i naslov', () => {
  it('naslov je ime u rečenici (h2, tabindex -1, id iz aria-labelledby); glava ima mesto sa učionicom, indeks i grupu', async () => {
    const p = await napravi(podaci(signal(ana())));
    const h2 = p.el.querySelector('h2')!;
    expect(tekst(h2)).toBe('Ana Kiš');
    expect(h2.id).toBe(NASLOV_KARTICE_ID);
    expect(h2.getAttribute('tabindex')).toBe('-1');
    expect(tekst(p.el.querySelector('[data-mesto-kartice]'))).toBe('Klupa 2 · 3 · Glavna učionica');
    expect(tekst(p.el.querySelector('[data-indeks-grupa]'))).toBe('GD123 · grupa A');
    expect(p.el.querySelector('[data-zatvori-karticu]')?.getAttribute('aria-label')).toBe('Zatvori');
  });

  it('identitet: „Indeks nije potvrđen“, „Indeks potvrđen u 10:14“, ili ništa kad test ne traži potvrdu', async () => {
    const st = signal<StudentUcionice | null>(ana());
    const p = await napravi(podaci(st));
    expect(tekst(p.el.querySelector('[data-identitet]'))).toBe('Indeks nije potvrđen');
    st.set(ana({ identitetPotvrdjen: `${DAN}10:14:00` }));
    await p.fixture.whenStable();
    expect(tekst(p.el.querySelector('[data-identitet]'))).toBe('Indeks potvrđen u 10:14');
    st.set(ana({}, null, { potvrdaIdentiteta: false }));
    await p.fixture.whenStable();
    expect(p.el.querySelector('[data-identitet]')).toBeNull();
  });

  it('X zatvara; dugme je 44 px (sloj stanja ikonice), ne podrazumevanih 40', async () => {
    const p = await napravi(podaci(signal(ana())));
    const x = p.el.querySelector<HTMLElement>('[data-zatvori-karticu]')!;
    expect(x.classList.contains('zatvori')).toBe(true);
    expect(pravilo('.zatvori')).toMatch(/--mat-icon-button-state-layer-size:\s*44px/u);
    x.click();
    expect(p.ref.close).toHaveBeenCalledTimes(1);
  });
});

describe('RasirenaKarticaDialog: konfiguracija i pozicija', () => {
  it('desktop: širina min(480px, 100vw − 32px), najviše 80vh, aria-labelledby, fokus na prvi naslov, restoreFocus na okidač', () => {
    const okidac = document.createElement('div');
    const k = konfiguracijaKartice(podaci(signal(ana())), okidac, false, false);
    expect(k).toMatchObject({
      width: 'min(480px, 100vw - 32px)', maxWidth: 'calc(100vw - 32px)', maxHeight: '80vh', ariaLabelledBy: NASLOV_KARTICE_ID,
      autoFocus: 'first-heading', restoreFocus: okidac,
    });
    expect(k.position).toBeUndefined();
    expect(k.enterAnimationDuration).toBeUndefined();
    expect(konfiguracijaKartice(podaci(signal(ana())), okidac, false, true)).toMatchObject({ enterAnimationDuration: 0, exitAnimationDuration: 200 });
  });

  it('≤ 600 px: donji list (pun po širini, prilepljen za dno, najviše 85vh, klasa panela donjeg lista)', () => {
    const k = konfiguracijaKartice(podaci(signal(ana())), null, true, false);
    expect(k).toMatchObject({ width: '100vw', maxWidth: '100vw', maxHeight: '85vh', position: { bottom: '0' }, panelClass: 'gfs-donji-list' });
  });

  it('polozajPanela: centar što bliže centru mesta, ceo panel bar 16 px od ivica', () => {
    const prozor = { width: 1024, height: 768 };
    const panel = { width: 480, height: 400 };
    expect(polozajPanela({ left: 500, top: 300, width: 120, height: 80 }, panel, prozor)).toEqual({ left: 320, top: 140 });
    expect(polozajPanela({ left: 0, top: 0, width: 100, height: 60 }, panel, prozor)).toEqual({ left: 16, top: 16 });
    expect(polozajPanela({ left: 900, top: 700, width: 120, height: 60 }, panel, prozor)).toEqual({ left: 528, top: 352 });
    // panel veći od prozora: drži levu i gornju ivicu
    expect(polozajPanela({ left: 100, top: 100, width: 10, height: 10 }, { width: 1100, height: 900 }, prozor)).toEqual({ left: 16, top: 16 });
  });
});

describe('RasirenaKarticaDialog: otvaranje kroz MatDialog', () => {
  let okidac: HTMLElement;

  function mreza(): HTMLElement {
    const m = document.createElement('div');
    m.setAttribute('data-test-mreza', '');
    m.innerHTML = '<div data-mesto="2-3"><div class="kartica" role="button" tabindex="0">Kiš Ana</div></div><button type="button">drugo</button>';
    document.body.appendChild(m);
    return m.querySelector<HTMLElement>('.kartica')!;
  }

  async function otvori(p: RasirenaKarticaPodaci): Promise<MatDialogRef<RasirenaKarticaDialog>> {
    okidac = mreza();
    okidac.focus();
    const ref = await otvoriRasirenuKarticu(TestBed.inject(MatDialog), p, okidac);
    expect(ref).not.toBeNull();
    TestBed.tick();
    return ref!;
  }

  const naslov = () => document.querySelector<HTMLElement>(`.cdk-overlay-container h2#${NASLOV_KARTICE_ID}`);
  const lazniAnimate = () =>
    vi.fn<(k: Keyframe[], o?: KeyframeAnimationOptions) => unknown>(() => ({ cancel: vi.fn(), finished: Promise.resolve() }));
  const medija = (pogodi: (q: string) => boolean) =>
    ((q: string) => ({ matches: pogodi(q), media: q, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as never;
  /**
   * Panel ima meru (jsdom daje nule), pa FLIP i pomeranje panela zavise samo od uslova koda, ne od jsdom-a. `okvir` je ono što
   * `getBoundingClientRect` vrati za panel (sa transformacijom, npr. usred FLIP ulaza), a `offsetWidth`/`offsetHeight` su uvek 480 × 400.
   */
  const merePanela = (okvir = { left: 272, top: 184, width: 480, height: 400 }) => {
    const pane = (el: Element) => el.classList.contains('cdk-overlay-pane');
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return pane(this) ? 480 : 0; });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return pane(this) ? 400 : 0; });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return (pane(this)
        ? { ...okvir, right: okvir.left + okvir.width, bottom: okvir.top + okvir.height, x: okvir.left, y: okvir.top }
        : { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0 }) as DOMRect;
    });
  };

  afterEach(() => {
    TestBed.inject(MatDialog).closeAll();
    delete (window as { matchMedia?: unknown }).matchMedia;
    delete (HTMLElement.prototype as { animate?: unknown }).animate;
  });

  it('role dialog sa aria-labelledby na naslov; fokus na naslovu; Esc zatvara i vraća fokus na karticu (restoreFocusNaKarticu)', async () => {
    provajderi();
    const ref = await otvori(podaci(signal(ana())));
    const kontejner = document.querySelector('.cdk-overlay-container [role="dialog"]')!;
    expect(kontejner.getAttribute('aria-labelledby')).toBe(NASLOV_KARTICE_ID);
    await vi.waitFor(() => expect(document.activeElement).toBe(naslov()));
    const zatvoren = vi.fn();
    ref.afterClosed().subscribe(zatvoren);
    naslov()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(zatvoren).toHaveBeenCalled());
    expect(naslov()).toBeNull();
    expect(document.activeElement).toBe(okidac);
  });

  it('klik na pozadinu zatvara', async () => {
    provajderi();
    const ref = await otvori(podaci(signal(ana())));
    const zatvoren = vi.fn();
    ref.afterClosed().subscribe(zatvoren);
    document.querySelector<HTMLElement>('.cdk-overlay-backdrop')!.click();
    await vi.waitFor(() => expect(zatvoren).toHaveBeenCalled());
  });

  it('okidač je u međuvremenu nacrtan ponovo: fokus ide na .kartica istog mesta', async () => {
    provajderi();
    const ref = await otvori(podaci(signal(ana())));
    await vi.waitFor(() => expect(document.activeElement).toBe(naslov()));
    okidac.closest('[data-test-mreza]')!.remove();
    const nova = mreza();
    ref.close();
    await vi.waitFor(() => expect(document.activeElement).toBe(nova));
  });

  it('dok se otvara ili je otvoren drugi dijalog, ne otvara još jednu karticu (null)', async () => {
    provajderi();
    const dialog = TestBed.inject(MatDialog);
    okidac = mreza();
    const prvi = otvoriRasirenuKarticu(dialog, podaci(signal(ana())), okidac);
    expect(await otvoriRasirenuKarticu(dialog, podaci(signal(ana())), okidac)).toBeNull();
    expect(await prvi).not.toBeNull();
    expect(await otvoriRasirenuKarticu(dialog, podaci(signal(ana())), okidac)).toBeNull();
    expect(dialog.openDialogs.length).toBe(1);
  });

  it('desktop: posle otvaranja panel se pomeri nad mesto (updatePosition), FLIP 200 ms iz pravougaonika mesta i nazad pri zatvaranju', async () => {
    provajderi();
    const animate = lazniAnimate();
    Object.defineProperty(HTMLElement.prototype, 'animate', { value: animate, configurable: true, writable: true });
    merePanela();
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open');
    const ref = await otvori(podaci(signal(ana()), { izvorFlip: { left: 500, top: 300, width: 120, height: 80 } }));
    expect(open.mock.calls[0][1]).toMatchObject({ enterAnimationDuration: 0, exitAnimationDuration: 200 });
    const pane = document.querySelector<HTMLElement>('.cdk-overlay-pane')!;
    await vi.waitFor(() => expect(pane.style.marginLeft).toBe('320px'));
    expect(pane.style.marginTop).toBe('140px');
    await vi.waitFor(() => expect(animate).toHaveBeenCalled());
    expect(animate.mock.contexts[0]).toBe(pane);
    expect(animate.mock.calls[0][1]).toMatchObject({ duration: 200 });
    expect(animate.mock.calls[0][0].at(0)).toMatchObject({ opacity: 0 });

    ref.close();
    await vi.waitFor(() => expect(animate).toHaveBeenCalledTimes(2));
    expect(animate.mock.contexts[1]).toBe(pane);
    // izlaz: panel se vrati u mesto i ostane tamo dok ga Material drži (`exitAnimationDuration`)
    expect(animate.mock.calls[1][1]).toMatchObject({ duration: 200, fill: 'forwards' });
    expect(animate.mock.calls[1][0].at(0)).toMatchObject({ transform: 'none', opacity: 1 });
    expect(animate.mock.calls[1][0].at(-1)).toMatchObject({ opacity: 0 });
  });

  it('položaj računa iz mere panela bez transformacije: usred FLIP ulaza (panel umanjen na mesto) ne ostaje u uglu mesta', async () => {
    provajderi();
    const animate = lazniAnimate();
    Object.defineProperty(HTMLElement.prototype, 'animate', { value: animate, configurable: true, writable: true });
    // FLIP ulaz: panel je skaliran na pravougaonik mesta, a prva mera ResizeObserver-a stiže baš tada
    merePanela({ left: 500, top: 300, width: 120, height: 80 });
    await otvori(podaci(signal(ana()), { izvorFlip: { left: 500, top: 300, width: 120, height: 80 } }));
    const pane = document.querySelector<HTMLElement>('.cdk-overlay-pane')!;
    await vi.waitFor(() => expect(pane.style.marginLeft).toBe('320px'));
    expect(pane.style.marginTop).toBe('140px');
  });

  it('uz smanjeno kretanje nema FLIP-a', async () => {
    provajderi();
    const animate = lazniAnimate();
    Object.defineProperty(HTMLElement.prototype, 'animate', { value: animate, configurable: true, writable: true });
    merePanela();
    window.matchMedia = medija(q => q.includes('reduce'));
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open');
    const ref = await otvori(podaci(signal(ana()), { izvorFlip: { left: 500, top: 300, width: 120, height: 80 } }));
    expect(open.mock.calls[0][1]?.enterAnimationDuration).toBeUndefined();
    expect((open.mock.calls[0][1]?.data as PodaciDijaloga | undefined)?.flip).toBe(false);
    TestBed.tick();
    await new Promise(r => setTimeout(r, 20));
    ref.close();
    await new Promise(r => setTimeout(r, 20));
    expect(animate).not.toHaveBeenCalled();
  });

  it('≤ 600 px: donji list, bez pomeranja i bez FLIP-a (i kad pregledač ima Element.animate)', async () => {
    provajderi();
    const animate = lazniAnimate();
    Object.defineProperty(HTMLElement.prototype, 'animate', { value: animate, configurable: true, writable: true });
    merePanela();
    window.matchMedia = medija(q => q === '(max-width: 600px)');
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open');
    const pomeri = vi.spyOn(MatDialogRef.prototype, 'updatePosition');
    const ref = await otvori(podaci(signal(ana()), { izvorFlip: { left: 500, top: 300, width: 120, height: 80 } }));
    expect(open.mock.calls[0][1]).toMatchObject({ position: { bottom: '0' }, width: '100vw', maxHeight: '85vh', panelClass: 'gfs-donji-list' });
    expect(open.mock.calls[0][1]?.enterAnimationDuration).toBeUndefined();
    expect((open.mock.calls[0][1]?.data as PodaciDijaloga | undefined)?.flip).toBe(false);
    const pane = document.querySelector<HTMLElement>('.cdk-overlay-pane')!;
    expect(pane.classList.contains('gfs-donji-list')).toBe(true);
    TestBed.tick();
    await new Promise(r => setTimeout(r, 20));
    // Material sam postavi `position: {bottom: '0'}`; kartica ne pomera panel nad mesto
    expect(pomeri).not.toHaveBeenCalledWith(expect.objectContaining({ left: expect.anything() }));
    expect(pomeri).not.toHaveBeenCalledWith(expect.objectContaining({ top: expect.anything() }));
    ref.close();
    await new Promise(r => setTimeout(r, 20));
    expect(animate).not.toHaveBeenCalled();
  });

  it('host je `display: contents` (Material), pa su glava i telo deca površine dijaloga i skroluje se samo telo', async () => {
    provajderi();
    await otvori(podaci(signal(ana())));
    const host = document.querySelector<HTMLElement>('.cdk-overlay-container app-rasirena-kartica')!;
    expect(host.classList.contains('mat-mdc-dialog-component-host')).toBe(true);
    expect(host.parentElement?.classList.contains('mat-mdc-dialog-surface')).toBe(true);
    // kartica ne postavlja `display` hosta (to bi pregazilo Material-ov `display: contents`)
    const stil = (RasirenaKarticaDialog as unknown as { ɵcmp: { styles: string[] } }).ɵcmp.styles.join('\n');
    expect(stil).not.toMatch(/(?:_nghost-|:host)[^{}]*\{[^}]*display/u);
    expect(pravilo('.telo')).toMatch(/overflow-y:\s*auto/u);
    expect(pravilo('.telo')).toMatch(/min-height:\s*0/u);
  });
});

describe('RasirenaKarticaDialog: detalji sa servera', () => {
  it('pri otvaranju jedan GET …/detalji po testu, tiho', async () => {
    const p = await napravi(podaci(signal(ana({}, {}))));
    const zahtevi = p.http.match(r => r.url.includes('/detalji'));
    expect(zahtevi.map(r => r.request.url)).toEqual(['api/test/1/online/primerci/11/detalji', 'api/test/2/online/primerci/12/detalji']);
    expect(zahtevi.every(r => r.request.context.get(LOCAL_ERRORS))).toBe(true);
  });

  it('ponovo samo za test čiji se potpis promeni, ne na svako osvežavanje', async () => {
    const st = signal<StudentUcionice | null>(ana({}, {}));
    const p = await napravi(podaci(st));
    await pusti(p, { 11: det(11), 12: det(12) });

    st.set(ana({ popunjeno: 4 }, { popunjeno: 3 }));
    await p.fixture.whenStable();
    expect(p.http.match(() => true)).toHaveLength(0);

    for (const izmena of [
      { napustanja: 1 }, { napoljuOdMs: NAPOLJU_OD }, { stanje: 'PREDAO' as const }, { promenaUredjaja: 1 }, { identitetPotvrdjen: `${DAN}10:14:00` },
      { predato: `${DAN}11:00:00` }, { mesto: MESTO({ red: 3 }) },
    ]) {
      st.set(ana({ ...izmena }, {}));
      await p.fixture.whenStable();
      const r = p.http.match(() => true);
      expect(r.map(x => x.request.url), JSON.stringify(izmena)).toEqual(['api/test/1/online/primerci/11/detalji']);
      r[0].flush(det(11));
      st.set(ana({}, {}));
      await p.fixture.whenStable();
      p.http.match(() => true).forEach(x => x.flush(det(11)));
    }
  });

  it('greška jednog testa: „Detalji nisu učitani.“ i „Pokušaj ponovo“, a ostalo se vidi', async () => {
    const p = await napravi(podaci(signal(ana({}, {}))));
    await pusti(p, { 11: null, 12: det(12) });
    expect(tekst(blok(p.el, 1).querySelector('[data-greska-detalja]'))).toContain('Detalji nisu učitani.');
    expect(blok(p.el, 1).querySelector('[data-stavka="usao"]')).toBeNull();
    expect(stavka(p.el, 1, 'popunjeno')).toBe('Popunjeno 2 od 5');
    expect(stavka(p.el, 2, 'usao')).toBe('Ušao u 10:12:04');
    const ponovo = blok(p.el, 1).querySelector<HTMLButtonElement>('[data-pokusaj-ponovo]')!;
    expect(tekst(ponovo)).toBe('Pokušaj ponovo');
    ponovo.focus();
    ponovo.click();
    await pusti(p, { 11: det(11) });
    expect(blok(p.el, 1).querySelector('[data-greska-detalja]')).toBeNull();
    expect(stavka(p.el, 1, 'usao')).toBe('Ušao u 10:12:04');
    // dugme je nestalo sa greškom: fokus je na naslovu bloka, ne na body
    expect(document.activeElement).toBe(blok(p.el, 1).querySelector('h3'));
  });
});

describe('RasirenaKarticaDialog: izlasci iz prozora', () => {
  it('„Napolju je sada od …“, zbir i niz najnoviji prvi preko svih testova', async () => {
    const p = await napravi(podaci(signal(ana(
      { stanje: 'RADI', napoljuOdMs: NAPOLJU_OD, napustanja: 2, napustanjaSekundi: 50 },
      { stanje: 'PREDAO', predato: `${DAN}11:40:30`, nacinPredaje: 'STUDENT', napustanja: 10, napustanjaSekundi: 75 },
    ))));
    await pusti(p, {
      11: det(11, { dogadjaji: [dog('11:02:10', 'NAPUSTIO'), dog('11:03:25', 'USAO'), dog('11:31:07', 'NAPUSTIO')] }),
      12: det(12, { dogadjaji: [
        dog('10:40:02', 'NAPUSTIO'), dog('11:24:51', 'NAPUSTIO'), dog('11:24:59', 'VRATIO', '8000'), dog('11:40:00', 'NAPUSTIO'), dog('11:40:30', 'PREDAO'),
      ] }),
    });
    const sekcija = p.el.querySelector('[data-izlasci]')!;
    expect(tekst(sekcija.querySelector('h3'))).toBe('Izlasci iz prozora');
    expect([...sekcija.querySelectorAll('[data-napolju-sada]')].map(tekst)).toEqual(['Napolju je sada od 11:31:07 (0:42) · Teorija 10:10']);
    expect(tekst(sekcija.querySelector('[data-zbir-izlazaka]'))).toBe('12 izlazaka · 125 s');
    const redovi = [...sekcija.querySelectorAll('ol > li[data-izlazak]')];
    expect(redovi.map(tekst)).toEqual([
      '11:40:00 · Zadaci 10:10 · 0:30 · test je završen',
      '11:31:07 · Teorija 10:10 · napolju 0:42 (sada) još je napolju',
      '11:24:51 · Zadaci 10:10 · 0:08',
      '11:02:10 · Teorija 10:10 · 1:15 · prešao na drugi uređaj',
      '10:40:02 · Zadaci 10:10 · kraj nije zabeležen',
    ]);
    expect(redovi[1].classList.contains('sada')).toBe(true);
    expect(tekst(redovi[1].querySelector('.sr-only'))).toBe('još je napolju');
  });

  it('zbir: 1 izlazak, 3 izlaska', async () => {
    const st = signal<StudentUcionice | null>(ana({ napustanja: 1, napustanjaSekundi: 4 }));
    const p = await napravi(podaci(st));
    expect(tekst(p.el.querySelector('[data-zbir-izlazaka]'))).toBe('1 izlazak · 4 s');
    st.set(ana({ napustanja: 3, napustanjaSekundi: 9 }));
    await p.fixture.whenStable();
    expect(tekst(p.el.querySelector('[data-zbir-izlazaka]'))).toBe('3 izlaska · 9 s');
  });

  it('prikazuje 50 najnovijih, „Prikaži sve (60)“ otkriva ostale', async () => {
    const dogadjaji: DogadjajTesta[] = [];
    for (let i = 0; i < 60; i++) {
      const t = 10 * 3600 + i * 30;
      const v = (s: number) => [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(x => String(x).padStart(2, '0')).join(':');
      dogadjaji.push(dog(v(t), 'NAPUSTIO'), dog(v(t + 5), 'VRATIO', '5000'));
    }
    const p = await napravi(podaci(signal(ana({ napustanja: 60, napustanjaSekundi: 300 }))));
    await pusti(p, { 11: det(11, { dogadjaji }) });
    const lista = () => [...p.el.querySelectorAll('[data-izlasci] ol > li')];
    expect(lista()).toHaveLength(50);
    expect(tekst(lista()[0])).toBe('10:29:30 · Teorija 10:10 · 0:05');
    const sve = p.el.querySelector<HTMLButtonElement>('[data-prikazi-sve]')!;
    expect(tekst(sve)).toBe('Prikaži sve (60)');
    expect(sve.classList.contains('prikazi-sve')).toBe(true);
    expect(pravilo('.prikazi-sve')).toMatch(/min-height:\s*44px/u);
    sve.focus();
    sve.click();
    await p.fixture.whenStable();
    expect(lista()).toHaveLength(60);
    expect(p.el.querySelector('[data-prikazi-sve]')).toBeNull();
    expect(document.activeElement).toBe(p.el.querySelector('[data-izlasci] h3'));
  });

  it('bez izlazaka: „Nije izlazio iz prozora.“', async () => {
    const p = await napravi(podaci(signal(ana())));
    await pusti(p, { 11: det(11) });
    expect(tekst(p.el.querySelector('[data-nije-izlazio]'))).toBe('Nije izlazio iz prozora.');
    expect(p.el.querySelector('[data-zbir-izlazaka]')).toBeNull();
    expect(p.el.querySelector('[data-izlasci] ol')).toBeNull();
  });
});

describe('RasirenaKarticaDialog: blok testa', () => {
  it('naslov je puna oznaka (h3); stanje i preostalo, ušao, produženo, popunjeno, grupa, indeks, promena, mreža, prepisivao, mesto', async () => {
    const p = await napravi(podaci(signal(ana({
      stanje: 'RADI', popunjeno: 7, ukupnoPolja: 13, rokMs: SADA + (23 * 60 + 10) * 1000, produzenjeMin: 5, promenaUredjaja: 2, drugaMreza: true,
      prepisivao: true,
    }))));
    await pusti(p, { 11: det(11) });
    const b = blok(p.el, 1);
    expect(tekst(b.querySelector('h3'))).toBe('Teorija 10:10');
    expect(tekst(b.querySelector('[data-stanje-testa]'))).toBe('7/13 · 23:10');
    expect(stavka(p.el, 1, 'preostalo')).toBe('Preostalo 23:10');
    expect(stavka(p.el, 1, 'usao')).toBe('Ušao u 10:12:04');
    expect(b.querySelector('[data-stavka="predaja"]')).toBeNull();
    expect(stavka(p.el, 1, 'produzeno')).toBe('Produženo +5 min');
    expect(stavka(p.el, 1, 'popunjeno')).toBe('Popunjeno 7 od 13');
    expect(b.querySelector('[data-stavka="poeni"]')).toBeNull();
    expect(stavka(p.el, 1, 'grupa')).toBe('Grupa A');
    expect(stavka(p.el, 1, 'indeks')).toBe('Indeks: Nije potvrđen');
    expect(stavka(p.el, 1, 'promena')).toBe('Promenio uređaj 2×');
    expect(stavka(p.el, 1, 'mreza')).toBe('Druga mreža');
    expect(stavka(p.el, 1, 'prepisivao')).toBe('Prepisivao');
    expect(stavka(p.el, 1, 'mesto')).toBe('Mesto: Klupa 2 · 3 · postavio nastavnik u 10:12:04');
  });

  it('posle predaje: način predaje, poeni, potvrđen indeks sa napomenom; bez potvrde na testu nema reda indeksa', async () => {
    const st = signal<StudentUcionice | null>(ana(
      { stanje: 'PREDAO', predato: `${DAN}11:42:30`, nacinPredaje: 'STUDENT', poeni: 18.5, popunjeno: 13, ukupnoPolja: 13,
        identitetPotvrdjen: `${DAN}10:14:00`, mesto: MESTO({ postavio: 'RACUNAR' }) },
      { stanje: 'PREDAO', predato: `${DAN}11:45:00`, nacinPredaje: 'ISTEK', poeni: null },
      {}, { potvrdaIdentiteta: false },
    ));
    const p = await napravi(podaci(st));
    await pusti(p, {
      11: det(11, { dogadjaji: [dog('10:14:00', 'IDENTITET_POTVRDJEN', 'lično poznat')] }),
      12: det(12),
    });
    expect(stavka(p.el, 1, 'predaja')).toBe('Predao u 11:42:30');
    expect(stavka(p.el, 1, 'poeni')).toBe('Poeni 18,5 od 20');
    expect(stavka(p.el, 1, 'indeks')).toBe('Indeks: Potvrđen u 10:14 · lično poznat');
    expect(stavka(p.el, 1, 'mesto')).toBe('Mesto: Klupa 2 · 3 · smestio računar u 10:12:04');
    expect(stavka(p.el, 2, 'predaja')).toBe('Isteklo u 11:45:00');
    expect(blok(p.el, 2).querySelector('[data-stavka="poeni"]')).toBeNull();
    expect(blok(p.el, 2).querySelector('[data-stavka="indeks"]')).toBeNull();

    st.set(ana({ stanje: 'PREDAO', predato: `${DAN}11:50:12`, nacinPredaje: 'NASTAVNIK', mesto: null }));
    await p.fixture.whenStable();
    p.http.match(() => true).forEach(r => r.flush(det(11)));
    await p.fixture.whenStable();
    expect(stavka(p.el, 1, 'predaja')).toBe('Zatvorio nastavnik u 11:50:12');
    expect(stavka(p.el, 1, 'mesto')).toBe('Na ovom testu bez mesta');
  });

  it.each<[string, UredjajPrimerka | null, string]>([
    ['računar sa naučenim mestom', RACUNAR, 'Računar: Chrome na Windowsu · Klupa 2 · 3 (Glavna učionica)'],
    ['računar bez mesta', { nacin: 'RACUNAR', opis: 'Chrome na Windowsu', racunar: null }, 'Računar: Chrome na Windowsu · mesto nije naučeno'],
    ['kod, stariji server bez „kratka“', { nacin: 'KOD', opis: 'Safari na iPhone-u', racunar: null }, 'Uređaj: Telefon ili lični uređaj (kod)'],
    ['kod, duga sesija („Zapamti me“)', { nacin: 'KOD', opis: 'Safari na iPhone-u', racunar: null, kratka: false },
      'Uređaj: Telefon ili lični uređaj (kod)'],
    ['kod, kratka sesija (računar bez „Zapamti me“)', { nacin: 'KOD', opis: 'Chrome na Windowsu', racunar: null, kratka: true },
      'Uređaj: prijava kodom, kratka sesija (verovatno računar)'],
    ['računar, „kratka“ se ne gleda', { ...RACUNAR, kratka: false }, 'Računar: Chrome na Windowsu · Klupa 2 · 3 (Glavna učionica)'],
    ['Moodle, „kratka“ se ne gleda', { nacin: 'LTI', opis: null, racunar: null, kratka: true }, 'Uređaj: Moodle'],
    ['Moodle', { nacin: 'LTI', opis: null, racunar: null }, 'Uređaj: Moodle'],
    ['bez aktivnog uređaja', null, 'Uređaj: —'],
  ])('uređaj: %s', async (_opis, uredjaj, ocekivano) => {
    const p = await napravi(podaci(signal(ana())));
    await pusti(p, { 11: det(11, { uredjaj }) });
    expect(stavka(p.el, 1, 'uredjaj')).toBe(ocekivano);
  });
});

describe('RasirenaKarticaDialog: radnje', () => {
  it('radnje za studenta: „Potvrdi indeks (na 2 testa)“ prvo, „Premesti…“, „Ukloni sa mesta“; u Učionici jednog testa bez broja', async () => {
    const p = await napravi(podaci(signal(ana({}, {}))));
    const dugmad = [...p.el.querySelectorAll<HTMLElement>('[data-radnja]')];
    expect(dugmad.map(d => d.getAttribute('data-radnja'))).toEqual(['potvrdi', 'premesti', 'ukloni-mesto']);
    expect(dugmad.map(tekst)).toEqual(['Potvrdi indeks (na 2 testa)', 'Premesti…', 'Ukloni sa mesta']);
    TestBed.resetTestingModule();
    const q = await napravi(podaci(signal(ana({}, {})), { jedanTest: true }));
    expect(tekst(q.el.querySelector('[data-radnja="potvrdi"]'))).toBe('Potvrdi indeks');
  });

  it('bez indeksa koji čeka, bez ulaska i bez mesta: nema tih radnji', async () => {
    const p = await napravi(podaci(signal(ana({ stanje: 'NIJE_USAO', mesto: null }))));
    expect(p.el.querySelector('[data-radnja]')).toBeNull();
  });

  it('dugmad testa po stanju, kao današnji meni; „Pogledaj rad“; poništen i neušao bez dugmadi', async () => {
    const st = signal<StudentUcionice | null>(ana({ stanje: 'RADI' }, { stanje: 'PREDAO', identitetPotvrdjen: `${DAN}10:14:00`, prepisivao: true }));
    const p = await napravi(podaci(st));
    expect(akcije(blok(p.el, 1))).toEqual(['pogledaj', 'produzi', 'prepisivao', 'ponisti']);
    expect(tekst(blok(p.el, 1).querySelector('[data-akcija="prepisivao"]'))).toBe('Označi „prepisivao“');
    expect(tekst(blok(p.el, 1).querySelector('[data-akcija="pogledaj"]'))).toBe('Pogledaj rad');
    expect(blok(p.el, 1).querySelector('[data-akcija="ponisti"]')!.classList.contains('opasno')).toBe(true);
    expect(akcije(blok(p.el, 2))).toEqual(['pogledaj', 'povuci', 'vrati', 'prepisivao', 'ponisti']);
    expect(tekst(blok(p.el, 2).querySelector('[data-akcija="povuci"]'))).toBe('Povuci potvrdu indeksa');
    expect(tekst(blok(p.el, 2).querySelector('[data-akcija="vrati"]'))).toBe('Vrati u rad');
    expect(tekst(blok(p.el, 2).querySelector('[data-akcija="prepisivao"]'))).toBe('Skini „prepisivao“');

    st.set(ana({ stanje: 'NIJE_USAO' }, { stanje: 'PONISTEN' }));
    await p.fixture.whenStable();
    expect(akcije(blok(p.el, 1))).toEqual([]);
    expect(akcije(blok(p.el, 2))).toEqual([]);

    st.set(ana({ stanje: 'CEKA' }, { stanje: 'PREDAO' }, {}, { stanje: 'ZAVRSEN' }));
    await p.fixture.whenStable();
    expect(akcije(blok(p.el, 1))).toEqual(['pogledaj', 'produzi', 'prepisivao', 'ponisti']);
    expect(akcije(blok(p.el, 2))).toEqual(['pogledaj', 'prepisivao', 'ponisti']);
  });

  it('radnja ide strani i kartica ostaje otvorena; „Premesti…“ i „Ukloni sa mesta“ je zatvaraju', async () => {
    const st = signal<StudentUcionice | null>(ana({}, {}));
    const p = await napravi(podaci(st));
    p.el.querySelector<HTMLElement>('[data-radnja="potvrdi"]')!.click();
    blok(p.el, 2).querySelector<HTMLElement>('[data-akcija="produzi"]')!.click();
    blok(p.el, 1).querySelector<HTMLElement>('[data-akcija="pogledaj"]')!.click();
    expect(p.ref.close).not.toHaveBeenCalled();
    expect(p.radnje.map(r => r.vrsta)).toEqual(['potvrdi', 'produzi', 'pogledaj']);
    expect(p.radnje[0].student.studentId).toBe(1);
    expect(p.radnje[1]).toMatchObject({ vrsta: 'produzi', red: { testId: 2, primerakId: 12 } });

    p.el.querySelector<HTMLElement>('[data-radnja="premesti"]')!.click();
    expect(p.radnje.at(-1)?.vrsta).toBe('premesti');
    expect(p.ref.close).toHaveBeenCalledTimes(1);
    p.el.querySelector<HTMLElement>('[data-radnja="ukloni-mesto"]')!.click();
    expect(p.radnje.at(-1)?.vrsta).toBe('ukloni-mesto');
    expect(p.ref.close).toHaveBeenCalledTimes(2);
  });

  it('dugmad su bar 44 px, „Potvrdi indeks“ bar 48 px (tačna pravila stila komponente)', async () => {
    expect(pravilo('.dugmad button')).toMatch(/min-height:\s*44px/u);
    expect(pravilo('.greska button')).toMatch(/min-height:\s*44px/u);
    expect(pravilo('.dugmad .potvrdi')).toMatch(/min-height:\s*48px/u);
    expect(pravilo('.jos')).toMatch(/min-height:\s*44px/u);
    expect(pravilo('.jos')).toMatch(/min-width:\s*44px/u);
    const p = await napravi(podaci(signal(ana({}, {}))));
    const potvrdi = p.el.querySelector('[data-radnja="potvrdi"]')!;
    expect(potvrdi.classList.contains('potvrdi')).toBe(true);
    expect(potvrdi.parentElement?.classList.contains('dugmad')).toBe(true);
    expect([...p.el.querySelectorAll('[data-radnja], [data-akcija]')].every(b => b.tagName === 'BUTTON' && b.closest('.dugmad'))).toBe(true);
  });
});

describe('RasirenaKarticaDialog: fokus kad radnja ukloni dugme', () => {
  it('posle „Potvrdi indeks“ dugme nestane, a fokus ide na naslov (h2), ne na body', async () => {
    const st = signal<StudentUcionice | null>(ana());
    const p = await napravi(podaci(st));
    const dugme = p.el.querySelector<HTMLElement>('[data-radnja="potvrdi"]')!;
    dugme.focus();
    dugme.click();
    expect(p.radnje.map(r => r.vrsta)).toEqual(['potvrdi']);
    st.set(ana({ identitetPotvrdjen: `${DAN}10:14:00` }));
    await p.fixture.whenStable();
    expect(p.el.querySelector('[data-radnja="potvrdi"]')).toBeNull();
    expect(document.activeElement).toBe(p.el.querySelector('h2'));
  });

  it.each<[string, Partial<StudentKonzole>, Partial<StudentKonzole>]>([
    ['vrati', { stanje: 'PREDAO' }, { stanje: 'RADI' }],
    ['povuci', { identitetPotvrdjen: `${DAN}10:14:00` }, { identitetPotvrdjen: null }],
    ['ponisti', { stanje: 'RADI' }, { stanje: 'PONISTEN' }],
  ])('„%s“ u bloku testa: dugme nestane, fokus ide na naslov tog bloka (h3)', async (vrsta, pre, posle) => {
    const st = signal<StudentUcionice | null>(ana({}, pre));
    const p = await napravi(podaci(st));
    const dugme = blok(p.el, 2).querySelector<HTMLElement>(`[data-akcija="${vrsta}"]`)!;
    dugme.focus();
    dugme.click();
    st.set(ana({}, posle));
    await p.fixture.whenStable();
    expect(blok(p.el, 2).querySelector(`[data-akcija="${vrsta}"]`)).toBeNull();
    const h3 = blok(p.el, 2).querySelector<HTMLElement>('h3')!;
    expect(h3.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(h3);
  });

  it('dugme koje ostane (Produži) zadržava fokus', async () => {
    const st = signal<StudentUcionice | null>(ana({ stanje: 'RADI' }));
    const p = await napravi(podaci(st));
    const dugme = blok(p.el, 1).querySelector<HTMLElement>('[data-akcija="produzi"]')!;
    dugme.focus();
    dugme.click();
    st.set(ana({ stanje: 'RADI', produzenjeMin: 5 }));
    await p.fixture.whenStable();
    expect(document.activeElement).toBe(dugme);
  });

  it('kad je fokus u međuvremenu otišao van kartice (drugi dijalog), ne vraća ga', async () => {
    const st = signal<StudentUcionice | null>(ana());
    const p = await napravi(podaci(st));
    p.el.querySelector<HTMLElement>('[data-radnja="potvrdi"]')!.focus();
    const drugo = document.createElement('button');
    drugo.setAttribute('data-test-mreza', '');
    document.body.appendChild(drugo);
    drugo.focus();
    st.set(ana({ identitetPotvrdjen: `${DAN}10:14:00` }));
    await p.fixture.whenStable();
    expect(document.activeElement).toBe(drugo);
  });
});

describe('RasirenaKarticaDialog: pomeren i nestao student', () => {
  it('pomeren: „Sada: Klupa 3 · 1“, druga učionica sa nazivom, bez mesta „Sada bez mesta“', async () => {
    const st = signal<StudentUcionice | null>(ana());
    const p = await napravi(podaci(st));
    expect(p.el.querySelector('[data-sada]')).toBeNull();
    st.set(ana({ mesto: MESTO({ red: 3, kolona: 1 }) }));
    await p.fixture.whenStable();
    expect(tekst(p.el.querySelector('[data-sada]'))).toBe('Sada: Klupa 3 · 1');
    st.set(ana({ mesto: mestoInfo(2, 1, 1, `${DAN}11:00:00`) }));
    await p.fixture.whenStable();
    expect(tekst(p.el.querySelector('[data-sada]'))).toBe('Sada: Klupa 1 · 1 · Učionica 2');
    st.set(ana({ mesto: null }));
    await p.fixture.whenStable();
    expect(tekst(p.el.querySelector('[data-sada]'))).toBe('Sada bez mesta');
    expect(tekst(p.el.querySelector('h2'))).toBe('Ana Kiš');
  });

  it('nestao iz konzola: poslednji poznat sadržaj, bez dugmadi, poruka', async () => {
    const st = signal<StudentUcionice | null>(ana({ popunjeno: 4 }));
    const p = await napravi(podaci(st));
    await pusti(p, { 11: det(11) });
    st.set(null);
    await p.fixture.whenStable();
    expect(tekst(p.el.querySelector('h2'))).toBe('Ana Kiš');
    expect(tekst(p.el.querySelector('[data-nestao]'))).toBe('Student više nije na praćenim testovima.');
    expect(stavka(p.el, 1, 'popunjeno')).toBe('Popunjeno 4 od 5');
    expect(p.el.querySelector('[data-radnja], [data-akcija]')).toBeNull();
    expect(p.el.querySelector('[data-sada]')).toBeNull();
    expect(p.http.match(() => true)).toHaveLength(0);
  });
});

describe('RasirenaKarticaDialog: „Na ovom mestu je i“', () => {
  it('red po drugom studentu; tap prikaže njega u istom dijalogu sa fokusom na naslovu, a njegov odeljak nudi prethodnog; „+N“ vodi na odeljak', async () => {
    const p = await napravi(podaci(signal(ana()), { ostali: signal([bojan()]) }));
    expect(tekst(p.el.querySelector('[data-jos]'))).toBe('+1');
    const odeljak = p.el.querySelector<HTMLElement>('[data-ostali]')!;
    expect(tekst(odeljak.querySelector('h3'))).toBe('Na ovom mestu je i');
    const red = odeljak.querySelector<HTMLElement>('[data-na-mestu="7"]')!;
    expect(tekst(red.querySelector('[data-ime]'))).toBe('Tomić Bojan · GD7');
    expect(tekst(red.querySelector('[data-opis]'))).toBe('termin 10:10 · test završen · postavljen u 10:12');

    p.el.querySelector<HTMLElement>('[data-jos]')!.click();
    await p.fixture.whenStable();
    expect(document.activeElement).toBe(odeljak.querySelector('h3'));

    red.click();
    await p.fixture.whenStable();
    expect(tekst(p.el.querySelector('h2'))).toBe('Bojan Tomić');
    expect(document.activeElement).toBe(p.el.querySelector('h2'));
    expect(p.http.match(r => r.url.endsWith('/primerci/71/detalji'))).toHaveLength(1);
    const nazad = p.el.querySelector<HTMLElement>('[data-ostali] [data-na-mestu="1"]')!;
    expect(tekst(nazad.querySelector('[data-ime]'))).toBe('Kiš Ana · GD123');
    expect(tekst(nazad.querySelector('[data-opis]'))).toBe('u toku · postavljen u 10:12');

    nazad.click();
    await p.fixture.whenStable();
    expect(tekst(p.el.querySelector('h2'))).toBe('Ana Kiš');
  });

  it('dva testa završena: „oba testa završena“; bez sukoba nema odeljka ni „+N“', async () => {
    const dva = spoji([
      { testId: 1, s: stKonzole(7, { ime: 'Bojan', prezime: 'Tomić', indeks: 'GD7', primerakId: 71, mesto: MESTO() }), k: { stanje: 'ZAVRSEN' } },
      { testId: 2, s: stKonzole(7, { ime: 'Bojan', prezime: 'Tomić', indeks: 'GD7', primerakId: 72, mesto: MESTO() }), k: { stanje: 'ZAVRSEN' } },
    ])[0];
    const ostali = signal<StudentUcionice[]>([dva]);
    const p = await napravi(podaci(signal(ana()), { ostali }));
    expect(tekst(p.el.querySelector('[data-na-mestu="7"] [data-opis]'))).toBe('oba testa završena · postavljen u 10:12');
    ostali.set([]);
    await p.fixture.whenStable();
    expect(p.el.querySelector('[data-ostali]')).toBeNull();
    expect(p.el.querySelector('[data-jos]')).toBeNull();
  });
});
