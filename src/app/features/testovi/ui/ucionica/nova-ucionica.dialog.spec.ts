import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable, Subject, of, throwError } from 'rxjs';
import { Mock, afterEach, describe, expect, it, vi } from 'vitest';

import type { UcionicaCmd, UcionicaInfo } from '../../../../core/api/ucionice.models';
import { NotificationStore } from '../../../../core/state/notification.store';
import { ucionicaInfo } from '../ucionica-uzivo/ucionica-uzivo.testing';
import { NAZIV_OBAVEZAN, NovaUcionicaDialog, VELICINA_VAN_OPSEGA } from './nova-ucionica.dialog';

/* „Nova učionica“ (spec 8.7): greške polja pre slanja, jedan poziv `napravi`, greška servera u traci forme, uspeh sa porukom i zatvaranjem. */

type Napravi = (cmd: UcionicaCmd) => Observable<UcionicaInfo>;

interface Postavka {
  fixture: ComponentFixture<NovaUcionicaDialog>;
  el: HTMLElement;
  napravi: Mock<Napravi>;
  close: Mock<(u?: UcionicaInfo) => void>;
  uspeh: ReturnType<typeof vi.spyOn>;
}

const tekst = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/gu, ' ').trim();

/** Dijalog bez MatDialog-a (lažni `MatDialogRef`). */
async function napravi(odgovor: Napravi): Promise<Postavka> {
  const close = vi.fn<(u?: UcionicaInfo) => void>();
  const napraviFn = vi.fn<Napravi>(odgovor);
  TestBed.configureTestingModule({
    providers: [
      { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      { provide: MAT_DIALOG_DATA, useValue: { napravi: napraviFn } },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const uspeh = vi.spyOn(TestBed.inject(NotificationStore), 'uspeh');
  const fixture = TestBed.createComponent(NovaUcionicaDialog);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement, napravi: napraviFn, close, uspeh };
}

async function upisi(p: Postavka, polje: 'naziv' | 'nova-redovi' | 'nova-kolone', vrednost: string): Promise<void> {
  const input = p.el.querySelector<HTMLInputElement>(`input[data-${polje}]`)!;
  input.value = vrednost;
  input.dispatchEvent(new Event('input'));
  await p.fixture.whenStable();
}

async function posalji(p: Postavka): Promise<void> {
  p.el.querySelector<HTMLButtonElement>('[data-napravi]')!.click();
  await p.fixture.whenStable();
}

afterEach(() => vi.restoreAllMocks());

describe('NovaUcionicaDialog', () => {
  it('početne vrednosti 5 × 3; prazan naziv i veličina van 1-10 su greške u polju, bez poziva servera', async () => {
    const p = await napravi(() => of(ucionicaInfo(3, 5, 3)));
    expect(tekst(p.el.querySelector('h2'))).toBe('Nova učionica');
    expect(p.el.querySelector<HTMLInputElement>('[data-nova-redovi]')!.value).toBe('5');
    expect(p.el.querySelector<HTMLInputElement>('[data-nova-kolone]')!.value).toBe('3');

    await upisi(p, 'naziv', '   ');
    await upisi(p, 'nova-redovi', '0');
    await upisi(p, 'nova-kolone', '11');
    await posalji(p);
    expect(p.napravi).not.toHaveBeenCalled();
    expect(tekst(p.el.querySelector('[data-greska-naziv]'))).toBe(NAZIV_OBAVEZAN);
    expect(tekst(p.el.querySelector('[data-greska-redovi]'))).toBe(VELICINA_VAN_OPSEGA);
    expect(tekst(p.el.querySelector('[data-greska-kolone]'))).toBe(VELICINA_VAN_OPSEGA);
    expect(p.el.querySelector('[data-naziv]')!.getAttribute('aria-invalid')).toBe('true');
    expect(p.el.querySelector('[data-greska-naziv]')!.getAttribute('role')).toBe('alert');

    // kucanje briše greške; decimalan broj nije veličina
    await upisi(p, 'naziv', 'Lab 2');
    expect(p.el.querySelector('[data-greska-naziv]')).toBeNull();
    await upisi(p, 'nova-redovi', '2.5');
    await upisi(p, 'nova-kolone', '4');
    await posalji(p);
    expect(p.napravi).not.toHaveBeenCalled();
    expect(p.el.querySelector('[data-greska-naziv]')).toBeNull();
    expect(tekst(p.el.querySelector('[data-greska-redovi]'))).toBe(VELICINA_VAN_OPSEGA);
    expect(p.el.querySelector('[data-greska-kolone]')).toBeNull();
  });

  it('uspeh: jedan poziv sa skraćenim nazivom i brojevima, poruka „Napravljena je učionica „…“.“ i zatvaranje sa novom učionicom', async () => {
    const nova = { ...ucionicaInfo(3, 4, 6), naziv: 'Lab 2' };
    const odgovor = new Subject<UcionicaInfo>();
    const p = await napravi(() => odgovor);
    await upisi(p, 'naziv', '  Lab 2 ');
    await upisi(p, 'nova-redovi', '4');
    await upisi(p, 'nova-kolone', '6');
    await posalji(p);
    expect(p.napravi).toHaveBeenCalledExactlyOnceWith({ naziv: 'Lab 2', redovi: 4, kolone: 6 });
    // dok zahtev traje, „Napravi“ je onemogućeno i drugi submit ne šalje ništa
    expect(p.el.querySelector<HTMLButtonElement>('[data-napravi]')!.disabled).toBe(true);
    p.el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(p.napravi).toHaveBeenCalledOnce();
    odgovor.next(nova);
    await p.fixture.whenStable();
    expect(p.uspeh).toHaveBeenCalledWith('Napravljena je učionica „Lab 2“.');
    expect(p.close).toHaveBeenCalledExactlyOnceWith(nova);
  });

  it('greška servera (409): poruka u traci forme, dijalog ostaje otvoren, „Napravi“ ponovo radi', async () => {
    let pokusaj = 0;
    const p = await napravi(() => (++pokusaj === 1
      ? throwError(() => new HttpErrorResponse({ status: 409, statusText: 'Conflict', error: { reason: 'Učionica „Lab 2“ već postoji.' } }))
      : of({ ...ucionicaInfo(3, 5, 3), naziv: 'Lab 3' })));
    await upisi(p, 'naziv', 'Lab 2');
    await posalji(p);
    expect(tekst(p.el.querySelector('app-form-error-banner'))).toBe('Učionica „Lab 2“ već postoji.');
    expect(p.close).not.toHaveBeenCalled();
    expect(p.uspeh).not.toHaveBeenCalled();
    expect(p.el.querySelector<HTMLButtonElement>('[data-napravi]')!.disabled).toBe(false);

    await upisi(p, 'naziv', 'Lab 3');
    await posalji(p);
    expect(p.napravi).toHaveBeenCalledTimes(2);
    expect(p.el.querySelector('app-form-error-banner [role="alert"]')).toBeNull();
    expect(p.close).toHaveBeenCalledOnce();
  });

  it('greška bez odgovora servera (ne HTTP): opšta poruka u traci forme', async () => {
    const p = await napravi(() => throwError(() => new Error('x')));
    await upisi(p, 'naziv', 'Lab 2');
    await posalji(p);
    expect(tekst(p.el.querySelector('app-form-error-banner'))).toBe('Učionica nije napravljena.');
  });

  it('otvori: širina 30rem i fokus na nazivu; zatvaranje vraća novu učionicu', async () => {
    TestBed.configureTestingModule({ providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }] });
    const dialog = TestBed.inject(MatDialog);
    const otvori = vi.spyOn(dialog, 'open');
    const rezultati: (UcionicaInfo | undefined)[] = [];
    NovaUcionicaDialog.otvori(dialog, { napravi: () => of(ucionicaInfo(3, 5, 3)) }).subscribe(u => rezultati.push(u));
    expect(otvori.mock.calls[0][1]).toMatchObject({ width: '30rem', autoFocus: 'input[data-naziv]' });
    const ref = dialog.openDialogs[0];
    ref.close(ucionicaInfo(3, 5, 3));
    await vi.waitFor(() => expect(rezultati).toEqual([ucionicaInfo(3, 5, 3)]));
  });
});
