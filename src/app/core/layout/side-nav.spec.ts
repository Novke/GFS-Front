import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatIconRegistry } from '@angular/material/icon';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { PODESAVANJA, SideNav } from './side-nav';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Prazno {}

describe('SideNav: istaknuta stavka', () => {
  async function na(url: string) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'prezentacije', component: Prazno },
          { path: 'izvodjenja/:id/pregled', component: Prazno },
          { path: 'predavanja', component: Prazno },
          { path: 'podesavanja/moodle', component: Prazno },
          { path: 'podesavanja/uzivo', component: Prazno },
          { path: 'podesavanja/ucionice', component: Prazno },
        ]),
      ],
    });
    // ikone se ne preuzimaju (nema HTTP-a u testu)
    vi.spyOn(TestBed.inject(MatIconRegistry), 'getNamedSvgIcon').mockReturnValue(of(document.createElementNS('http://www.w3.org/2000/svg', 'svg')));
    const f = TestBed.createComponent(SideNav);
    await TestBed.inject(Router).navigateByUrl(url);
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const stavka = (tekst: string) => [...el.querySelectorAll('a.stavka')].find(a => a.textContent?.includes(tekst))!;
    return { el, stavka };
  }

  it('pregled izvođenja (izvodjenja/:id/pregled) ističe "Prezentacije"', async () => {
    const { stavka } = await na('/izvodjenja/5/pregled');
    expect(stavka('Prezentacije').classList).toContain('aktivna');
    expect(stavka('Prezentacije').getAttribute('aria-current')).toBe('page');
    expect(stavka('Predavanja').classList).not.toContain('aktivna');
  });

  it('na prezentacijama ističe "Prezentacije", na predavanjima samo "Predavanja"', async () => {
    const { stavka } = await na('/predavanja');
    expect(stavka('Predavanja').classList).toContain('aktivna');
    expect(stavka('Prezentacije').classList).not.toContain('aktivna');
    expect(stavka('Prezentacije').getAttribute('aria-current')).toBeNull();
  });

  it('sekcija "Podešavanja" sa stavkom "Moodle" (/podesavanja/moodle), istaknuta na toj stranici', async () => {
    const { stavka } = await na('/podesavanja/moodle');
    const nav = document.querySelector('app-side-nav') ?? stavka('Moodle').closest('nav')!;
    expect([...nav.querySelectorAll('h2')].map(h => h.textContent?.trim())).toContain('Podešavanja');
    expect(stavka('Moodle').getAttribute('href')).toBe('/podesavanja/moodle');
    expect(stavka('Moodle').classList).toContain('aktivna');
    expect(stavka('Moodle').getAttribute('aria-current')).toBe('page');
    expect(stavka('Predavanja').classList).not.toContain('aktivna');
  });

  it('Podešavanja -> "Uživo" (/podesavanja/uzivo), istaknuta na toj stranici', async () => {
    const { stavka } = await na('/podesavanja/uzivo');
    expect(stavka('Uživo').getAttribute('href')).toBe('/podesavanja/uzivo');
    expect(stavka('Uživo').classList).toContain('aktivna');
    expect(stavka('Moodle').classList).not.toContain('aktivna');
  });

  it('Podešavanja -> "Učionice" (/podesavanja/ucionice) sa ikonom computer, poslednja u sekciji, istaknuta na toj stranici', async () => {
    expect(PODESAVANJA.at(-1)).toEqual({ label: 'Učionice', url: '/podesavanja/ucionice', ikona: 'computer' });
    const { el, stavka } = await na('/podesavanja/ucionice');
    const sekcija = el.querySelector('ul[aria-labelledby="nav-podesavanja"]')!;
    const poslednja = [...sekcija.querySelectorAll('a.stavka')].at(-1)!;
    expect(poslednja).toBe(stavka('Učionice'));
    expect(poslednja.getAttribute('href')).toBe('/podesavanja/ucionice');
    expect(poslednja.querySelector('mat-icon')!.getAttribute('data-mat-icon-name')).toBe('computer');
    expect(poslednja.classList).toContain('aktivna');
    expect(poslednja.getAttribute('aria-current')).toBe('page');
    expect(stavka('Moodle').classList).not.toContain('aktivna');
  });
});
