import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import type { StudentJa, UredjajInfo } from '../data-access/nalog.models';
import { NalogPregled } from './nalog-pregled.component';

const uredjaj = (id: number, u: Partial<UredjajInfo>): UredjajInfo => ({
  id, opis: `Uređaj ${id}`, nacin: 'KOD', prviUlaz: '2026-12-09T10:40:00', poslednjiUlaz: '2026-12-09T10:41:00', trenutni: false, ...u,
});

/** Tab Ja, spisak uređaja (T21, spec 5.8): oznaka iz `oznakaUredjaja` (Moodle, računar u učionici, kratka i obična KOD prijava). */
describe('NalogPregled', () => {
  it('oznaka uređaja: Moodle, Računar u učionici, kratak kod sa vremenom isteka i kod na mejl', () => {
    const ja: StudentJa = {
      indeks: 'GD5', ime: 'Ana', prezime: 'Kovač', maskaMejla: null, moodlePovezan: false,
      uredjaji: [
        uredjaj(1, { nacin: 'LTI' }),
        uredjaj(2, { nacin: 'RACUNAR' }),
        uredjaj(3, { kratka: true, istice: '2026-12-09T22:40:00' }),
        uredjaj(4, {}),
      ],
    };
    const f = TestBed.createComponent(NalogPregled);
    f.componentRef.setInput('ja', ja);
    f.detectChanges();
    const detalji = [...(f.nativeElement as HTMLElement).querySelectorAll('.uredjaji .detalj')].map(d => d.textContent!.trim());
    expect(detalji).toHaveLength(4);
    expect(detalji[0]).toMatch(/^Moodle · prvi put /u);
    expect(detalji[1]).toMatch(/^Računar u učionici · prvi put /u);
    expect(detalji[2]).toMatch(/^Kod · do zatvaranja pregledača, najkasnije do 22:40 · prvi put /u);
    expect(detalji[3]).toMatch(/^Kod na mejl · prvi put /u);
  });
});
