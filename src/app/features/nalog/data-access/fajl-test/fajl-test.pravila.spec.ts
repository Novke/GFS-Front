import { FajlPolaganja, OtpremljenFajl } from './fajl-test.models';
import { greskaIzbora, novijiFajl, PORUKA_ISTI, PORUKA_STARIJI, razlikaZalbe, tekstPredaje, upozorenjeStarosti } from './fajl-test.pravila';

const fajl = (o: Partial<OtpremljenFajl> = {}): OtpremljenFajl => ({ naziv: 'rad.docx', velicina: 100, otpremljen: '2026-12-22T10:41:00', izmenjenKodStudenta: '2026-12-22T10:40:00', ...o });
const stanje = (o: Partial<FajlPolaganja> = {}): FajlPolaganja => ({ naziv: 'T', uputstvo: '', zahtevi: [], traziPdf: true, maxVelicina: 1000, preuzet: null, docx: null, pdf: null, ...o });

describe('pravila testa sa fajlom (student)', () => {
  it('izbor fajla: pogrešan tip, prazan i prevelik se odbijaju pre slanja', () => {
    const g = (name: string, size = 10, vrsta: 'DOCX' | 'PDF' = 'DOCX') => greskaIzbora({ name, size }, vrsta, 1000);
    expect(g('Rad.DOCX')).toBeNull();
    expect(g('rad.pdf', 10, 'PDF')).toBeNull();
    expect(g('rad.doc')).toContain('stari format');
    expect(g('~$rad.docx')).toContain('privremeni');
    expect(g('rad.odt')).toContain('Word dokument');
    expect(g('rad.docx', 10, 'PDF')).toContain('nije PDF');
    expect(g('rad.docx', 0)).toContain('prazan');
    expect(g('rad.docx', 1001)).toContain('veći od');
  });

  it('stariji i isti fajl dobijaju upozorenje, noviji i prvi ne', () => {
    const t = new Date('2026-12-22T10:40:00').getTime();
    expect(upozorenjeStarosti(null, t, 100)).toBeNull();
    expect(upozorenjeStarosti(fajl(), t - 60_000, 100)).toBe(PORUKA_STARIJI);
    expect(upozorenjeStarosti(fajl(), t + 500, 100)).toBe(PORUKA_ISTI);
    expect(upozorenjeStarosti(fajl(), t + 60_000, 100)).toBeNull();
  });

  it('zakasneli odgovor servera ne vraća stariji fajl', () => {
    const nov = fajl({ otpremljen: '2026-12-22T10:45:00' });
    expect(novijiFajl(stanje({ docx: nov }), stanje({ docx: fajl(), preuzet: '2026-12-22T10:00:00' }))).toMatchObject({ docx: nov, preuzet: '2026-12-22T10:00:00' });
    expect(novijiFajl(stanje({ docx: fajl() }), stanje({ docx: nov }))?.docx).toBe(nov);
    expect(novijiFajl(stanje(), null)).toBeNull();
  });

  it('tekst predaje kaže da PDF nedostaje; razlika usvojene žalbe', () => {
    expect(tekstPredaje(stanje({ docx: fajl() }))).toContain('Nisi otpremio PDF.');
    expect(tekstPredaje(stanje({ docx: fajl(), pdf: fajl() }))).not.toContain('PDF');
    expect(razlikaZalbe({ poeniPre: 7.5, poeniPosle: 9 })).toBe(1.5);
    expect(razlikaZalbe({ poeniPre: null, poeniPosle: 2 })).toBe(2);
  });
});
