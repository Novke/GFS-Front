import { describe, expect, it } from 'vitest';

import { adresaStavke, kadaStiglo } from './obavestenja.pravila';

describe('adresaStavke', () => {
  it.each([
    ['student', '/student'],
    ['student/cas', '/student/cas'],
    ['student/pocetna', '/student/pocetna'],
    ['student/predmet/7', '/student/predmet/7'],
    // stari redovi zvona u bazi (pre `/student`): ista strana pod novim prefiksom
    ['nalog', '/student'],
    ['nalog/cas', '/student/cas'],
    ['nalog/predmet/7', '/student/predmet/7'],
    ['nalog/predmet/7?tab=materijali', '/student/predmet/7?tab=materijali'],
    ['raspored/termini?od=2026-11-03', '/student'],
    ['?obavestenja=otvori', '/student'],
    ['https://evil.example/student', '/student'],
    ['//evil.example/nalog', '/student'],
    ['nalog/../raspored', '/student'],
    ['student/../raspored', '/student'],
    ['nalogx', '/student'],
    ['studenti/4', '/student'],
    ['', '/student'],
  ])('%s', (putanja, adresa) => {
    expect(adresaStavke(putanja)).toBe(adresa);
  });
});

describe('kadaStiglo', () => {
  const sada = new Date(2026, 10, 5, 12, 0);
  it('danas, juče, ranije', () => {
    expect(kadaStiglo('2026-11-05T09:05:00', sada)).toBe('danas 9:05');
    expect(kadaStiglo('2026-11-04T18:30:00', sada)).toBe('juče 18:30');
    expect(kadaStiglo('2026-10-28T07:00:00', sada)).toBe('28. 10. 7:00');
    expect(kadaStiglo('nije datum', sada)).toBe('');
  });
});
