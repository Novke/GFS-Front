import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { IspitPodesavanjeComponent, OznakaIspita } from './ispit-podesavanje.component';

/** „Na nalogu studenta” (spec materijala 2026-12-07, odeljak 4): Čas ili Priprema za ispit (naziv obavezan, datum nije). */
describe('IspitPodesavanjeComponent', () => {
  let fixture: ComponentFixture<IspitPodesavanjeComponent>;
  let poslato: OznakaIspita[];

  const el = () => fixture.nativeElement as HTMLElement;
  const radio = (v: 'cas' | 'ispit') => el().querySelector<HTMLInputElement>(`[data-na-nalogu-${v}] input[type="radio"]`)!;
  const naziv = () => el().querySelector<HTMLInputElement>('[data-ispit-naziv]');
  const datum = () => el().querySelector<HTMLInputElement>('[data-ispit-datum]');

  async function stabilno(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function otvori(ispit: string | null | undefined = null, ispitDatum: string | null | undefined = null): Promise<void> {
    fixture = TestBed.createComponent(IspitPodesavanjeComponent);
    fixture.componentRef.setInput('ispit', ispit);
    fixture.componentRef.setInput('ispitDatum', ispitDatum);
    fixture.componentInstance.promena.subscribe(v => poslato.push(v));
    fixture.detectChanges();
    await stabilno();
  }

  function upisi(polje: HTMLInputElement, vrednost: string): void {
    polje.value = vrednost;
    polje.dispatchEvent(new Event('input'));
    polje.dispatchEvent(new Event('change'));
    polje.dispatchEvent(new Event('blur'));
  }

  beforeEach(() => {
    poslato = [];
    TestBed.configureTestingModule({
      providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }, provideHttpClient(), provideHttpClientTesting()],
    });
  });

  afterEach(() => fixture?.destroy());

  it('podrazumevano (i stariji backend bez polja) je „Čas”, bez polja; napomena o tome šta studenti vide', async () => {
    await otvori(undefined, undefined);
    expect(radio('cas').checked).toBe(true);
    expect(naziv()).toBeNull();
    expect(el().textContent).toContain('Fajlovi pripreme se odmah vide svim studentima predmeta. Slajdovi tek');
    expect(el().textContent).toContain('kad prezentaciju pustiš grupi.');
  });

  it('„Priprema za ispit”: bez naziva ništa ne šalje; naziv (trimovan) pa datum šalju oznaku', async () => {
    await otvori();
    radio('ispit').click();
    await stabilno();
    expect(naziv()).not.toBeNull();
    expect(poslato).toEqual([]);

    upisi(naziv()!, '   ');
    await stabilno();
    expect(poslato).toEqual([]);
    expect(el().querySelector('mat-error')?.textContent).toContain('Upiši naziv ispita');

    upisi(naziv()!, ' 1. kolokvijum ');
    await stabilno();
    expect(poslato).toEqual([{ ispit: '1. kolokvijum', datum: null }]);

    upisi(datum()!, '9. 12. 2026.');
    await stabilno();
    expect(poslato.at(-1)).toEqual({ ispit: '1. kolokvijum', datum: '2026-12-09' });

    // neispravan datum se ne šalje
    const pre = poslato.length;
    upisi(datum()!, '31. 2. 2026.');
    await stabilno();
    expect(poslato).toHaveLength(pre);
    expect(el().textContent).toContain('Datum u obliku d. m. gggg.');
  });

  it('sačuvana oznaka popunjava polja; „Čas” je skida (null, null); vraćanje sa servera vraća izbor', async () => {
    await otvori('Teorija', '2026-12-09');
    expect(radio('ispit').checked).toBe(true);
    expect(naziv()!.value).toBe('Teorija');
    expect(datum()!.value).not.toBe('');

    radio('cas').click();
    await stabilno();
    expect(poslato).toEqual([{ ispit: null, datum: null }]);
    expect(naziv()).toBeNull();

    // npr. server odbije, store vrati staru oznaku
    fixture.componentRef.setInput('ispit', null);
    await stabilno();
    fixture.componentRef.setInput('ispit', 'Teorija');
    await stabilno();
    expect(radio('ispit').checked).toBe(true);
    expect(naziv()!.value).toBe('Teorija');
  });

  it('„Čas” bez sačuvane oznake ne šalje ništa', async () => {
    await otvori();
    radio('ispit').click();
    await stabilno();
    radio('cas').click();
    await stabilno();
    expect(poslato).toEqual([]);
  });

  describe('tip testa (zakazivanje ispita, T14)', () => {
    async function saTipom(tip: { id: number; naziv: string } | null, vidljiv: boolean): Promise<void> {
      fixture = TestBed.createComponent(IspitPodesavanjeComponent);
      fixture.componentRef.setInput('ispit', '1. kolokvijum');
      fixture.componentRef.setInput('predmetId', 1);
      fixture.componentRef.setInput('ispitTipTesta', tip);
      fixture.componentRef.setInput('ispitVidljiv', vidljiv);
      fixture.componentInstance.promena.subscribe(v => poslato.push(v));
      fixture.detectChanges();
      TestBed.inject(HttpTestingController).expectOne(r => r.url.endsWith('predmeti/1/tipovi'))
        .flush([{ id: 5, naziv: 'Kolokvijum 1' }, { id: 6, naziv: 'Kolokvijum 2' }]);
      await stabilno();
    }
    const tip = () => el().querySelector<HTMLSelectElement>('[data-ispit-tip]')!;

    it('izbor tipa šalje tipTestaId uz naziv; „bez tipa” šalje null', async () => {
      await saTipom(null, true);
      expect(el().querySelector('[data-ispit-vidljivost]')).toBeNull();
      tip().value = '6';
      tip().dispatchEvent(new Event('change'));
      expect(poslato.at(-1)).toEqual({ ispit: '1. kolokvijum', datum: null, tipTestaId: 6 });

      fixture.componentRef.setInput('ispitTipTesta', { id: 6, naziv: 'Kolokvijum 2' });
      await stabilno();
      tip().value = '';
      tip().dispatchEvent(new Event('change'));
      expect(poslato.at(-1)).toEqual({ ispit: '1. kolokvijum', datum: null, tipTestaId: null });
    });

    it('oznaka: „Vidi se kad zakažeš <tip>” dok nije vidljiva, pa „Vidljivo studentima”', async () => {
      await saTipom({ id: 5, naziv: 'Kolokvijum 1' }, false);
      expect(el().querySelector('[data-ispit-vidljivost]')!.textContent!.trim()).toBe('Vidi se kad zakažeš Kolokvijum 1');
      fixture.componentRef.setInput('ispitVidljiv', true);
      await stabilno();
      expect(el().querySelector('[data-ispit-vidljivost]')!.textContent!.trim()).toBe('Vidljivo studentima');
    });
  });
});
