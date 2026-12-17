import { describe, expect, it } from 'vitest';

import { jeJavnaRuta } from './istek-sesije';

/** Javne rute studenta: nastavnički 401 tu ne vodi na `/prijava` (spec šifre predmeta 4.5: i novi `student` i stari `nalog`). */
describe('jeJavnaRuta', () => {
  it.each([
    '/student', '/student?nazad=uzivo%2FAB12', '/student/cas', '/student/uupr/ispiti', '/student/1', '/student/test/5',
    '/nalog', '/nalog/cas/x', '/nalog?nazad=uzivo/AB12', '/upis/abc', '/uzivo', '/uzivo/123456', '/f', '/f/1234', '/r', '/student#x',
  ])('javna: %s', url => {
    expect(jeJavnaRuta(url)).toBe(true);
  });

  it.each(['/', '/studenti', '/studenti/4', '/nalozi', '/predavanja', '/prijava', '/ra', '/studentx', '/nalogx'])('nastavnička: %s', url => {
    expect(jeJavnaRuta(url)).toBe(false);
  });
});
