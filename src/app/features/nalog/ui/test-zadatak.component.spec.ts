import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { PoljeTesta, ZadatakTesta } from '../data-access/testovi-studenta.models';
import { PRAVILO_VISE_TACNIH, TestZadatak } from './test-zadatak.component';

function polje(p: Partial<PoljeTesta>): PoljeTesta {
  return {
    kljuc: 'a', oznaka: 'a', tip: 'BROJ', odstupanje: null, odstupanjeTip: null, jedinica: null, zanemariVelicinu: null,
    zanemariRazmake: null, opcije: null, poeniPolja: 2, ...p,
  };
}

function zadatak(polja: PoljeTesta[]): ZadatakTesta {
  return { zadatakId: 1, rb: 1, naziv: 'Teorija', maxPoena: 4, svgId: 'svg-1', rucno: false, polja, uneto: null, rev: 0, sacuvano: null };
}

const OPCIJE = [{ id: 1, tekst: 'A' }, { id: 2, tekst: 'B' }, { id: 3, tekst: 'C' }];

/** Natpis uz „više tačnih“ na testu (spec 24.5): pravilo oduzimanja se zna pre odgovora; uz ostala polja ga nema. */
describe('TestZadatak: pravilo „više tačnih“', () => {
  let fixture: ComponentFixture<TestZadatak>;
  const el = () => fixture.nativeElement as HTMLElement;

  function prikazi(z: ZadatakTesta): void {
    fixture = TestBed.createComponent(TestZadatak);
    fixture.componentRef.setInput('zadatak', z);
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });

  it('uz VISE_TACNIH piše pravilo i grupa ga opisuje (aria-describedby)', () => {
    prikazi(zadatak([polje({ kljuc: 'v', tip: 'VISE_TACNIH', opcije: OPCIJE })]));
    const natpis = el().querySelector('[data-pravilo-vise]')!;
    expect(natpis.textContent!.trim()).toBe(PRAVILO_VISE_TACNIH);
    expect(PRAVILO_VISE_TACNIH).toBe('Može biti više tačnih. Pogrešno izabran odgovor poništava jedan tačan.');
    expect(el().querySelector('[role="group"]')!.getAttribute('aria-describedby')).toBe(natpis.id);
  });

  it('uz JEDAN_TACAN i BROJ nema natpisa', () => {
    prikazi(zadatak([polje({ kljuc: 'j', tip: 'JEDAN_TACAN', opcije: OPCIJE }), polje({ kljuc: 'b' })]));
    expect(el().querySelector('[data-pravilo-vise]')).toBeNull();
  });

  it('slika: dok nije stigla mirno „učitava se“ bez <img> (nijedan mrežni zahtev), posle samo blob', () => {
    prikazi(zadatak([polje({ kljuc: 'a' })]));
    expect(el().querySelector('img')).toBeNull();
    expect(el().querySelector('[data-slika-ceka]')!.textContent!.trim()).toBe('Slika zadatka se učitava…');
    fixture.componentRef.setInput('slika', 'blob:x');
    fixture.detectChanges();
    expect(el().querySelector('[data-slika-ceka]')).toBeNull();
    expect(el().querySelector('img[data-svg="zadatak"]')!.getAttribute('src')).toBe('blob:x');
  });

  it('slika dok server ne odgovara: ne tvrdi da se učitava, nego da stiže kad se veza vrati', () => {
    prikazi(zadatak([polje({ kljuc: 'a' })]));
    fixture.componentRef.setInput('nedostupan', true);
    fixture.detectChanges();
    expect(el().querySelector('[data-slika-ceka]')!.textContent!.trim()).toBe('Slika zadatka će se učitati kad se veza vrati.');
  });
});
