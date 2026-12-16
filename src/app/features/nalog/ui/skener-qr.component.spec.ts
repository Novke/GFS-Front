import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SkenerQr } from './skener-qr.component';

/** Skener QR-a na tabu Čas (spec „Aplikacija i obaveštenja“ 4.5): putevi bez kamere; čitanje QR-a proverava `skener.pravila`. */
describe('SkenerQr', () => {
  const izvorno = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');

  afterEach(() => {
    if (izvorno) {
      Object.defineProperty(navigator, 'mediaDevices', izvorno);
    } else {
      delete (navigator as unknown as Record<string, unknown>)['mediaDevices'];
    }
  });

  function napravi(rezim?: 'cas' | 'racunar') {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const f = TestBed.createComponent(SkenerQr);
    if (rezim) {
      f.componentRef.setInput('rezim', rezim);
    }
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement };
  }

  it('browser bez kamere: odmah „Slikaj tablu“, bez prijateljske poruke o dozvoli', async () => {
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
    const { f, el } = napravi();
    el.querySelector<HTMLButtonElement>('[data-skeniraj]')!.click();
    await f.whenStable();
    expect(el.querySelector('[data-kamera-odbijena]')?.textContent).toContain('Slikaj tablu');
    expect(el.textContent).not.toContain('Bez brige');
  });

  it('pre dozvole kratko objašnjenje; odbijena kamera: „Bez brige: dozvoli kameru ovde“, uputstvo i „Slikaj tablu“', async () => {
    const getUserMedia = vi.fn(async () => {
      throw Object.assign(new Error('odbijeno'), { name: 'NotAllowedError' });
    });
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
    const { f, el } = napravi();
    el.querySelector<HTMLButtonElement>('[data-skeniraj]')!.click();
    await f.whenStable();
    expect(el.querySelector('[data-pre-dozvole]')?.textContent).toContain('Treba nam kamera samo za QR sa table. Slobodno dozvoli.');
    expect(getUserMedia).not.toHaveBeenCalled();
    el.querySelector<HTMLButtonElement>('[data-ukljuci-kameru]')!.click();
    await f.whenStable();
    expect(getUserMedia).toHaveBeenCalled();
    const odbijeno = el.querySelector('[data-kamera-odbijena]')!;
    expect(odbijeno.textContent).toContain('Bez brige: dozvoli kameru ovde.');
    expect(odbijeno.querySelector('[data-slikaj]')).not.toBeNull();
    const fajl = el.querySelector<HTMLInputElement>('[data-fajl]')!;
    expect(fajl.getAttribute('capture')).toBe('environment');
    expect(fajl.getAttribute('accept')).toBe('image/*');
  });

  /** Pogodak je privatan; ovde ga zovemo direktno sa pročitanim tekstovima (čitanje kadra i slike je isti put). */
  function pogodi(f: { componentInstance: SkenerQr }, tekstovi: string[]): boolean {
    return (f.componentInstance as unknown as { pogodak(t: string[]): boolean }).pogodak(tekstovi);
  }
  const osnova = () => new URL('./', document.baseURI).href;

  it('tab Čas (podrazumevano): dugme „Skeniraj QR sa table“, prihvata samo QR čekiranja', async () => {
    const { f, el } = napravi();
    const ruter = TestBed.inject(Router);
    const idi = vi.spyOn(ruter, 'navigateByUrl').mockResolvedValue(true);
    expect(el.querySelector('[data-skeniraj]')?.textContent?.trim()).toBe('Skeniraj QR sa table');
    expect(pogodi(f, [`${osnova()}nalog/racunar/abc`])).toBe(false);
    f.detectChanges();
    expect(el.querySelector('[data-poruka-skenera]')?.textContent).toBe('Ovo nije QR za čekiranje.');
    expect(idi).not.toHaveBeenCalled();
    expect(pogodi(f, [`${osnova()}nalog/cas/17.abc`])).toBe(true);
    expect(idi).toHaveBeenCalledWith('/student/cas/17.abc');
  });

  it('režim računar: dugme „Skeniraj QR sa računara“, QR čekiranja odbija, QR sa /r vodi na odobrenje u aplikaciji', async () => {
    const { f, el } = napravi('racunar');
    const ruter = TestBed.inject(Router);
    const idi = vi.spyOn(ruter, 'navigateByUrl').mockResolvedValue(true);
    expect(el.querySelector('[data-skeniraj]')?.textContent?.trim()).toBe('Skeniraj QR sa računara');
    expect(pogodi(f, [`${osnova()}nalog/cas/17.abc`, 'https://evil.example/nalog/racunar/abc'])).toBe(false);
    f.detectChanges();
    expect(el.querySelector('[data-poruka-skenera]')?.textContent).toBe('Ovo nije QR sa računara.');
    expect(idi).not.toHaveBeenCalled();
    expect(pogodi(f, ['nešto drugo', `${osnova()}nalog/racunar/RacunarToken0123?x=1`])).toBe(true);
    f.detectChanges();
    expect(idi).toHaveBeenCalledWith('/student/racunar/RacunarToken0123');
    expect(el.querySelector('[data-poruka-skenera]')).toBeNull();
  });

  it('režim računar bez kamere: „Slikaj ekran“ i tekst o ekranu računara', async () => {
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
    const { f, el } = napravi('racunar');
    el.querySelector<HTMLButtonElement>('[data-skeniraj]')!.click();
    await f.whenStable();
    const odbijeno = el.querySelector('[data-kamera-odbijena]')!;
    expect(odbijeno.querySelector('[data-slikaj]')?.textContent?.trim()).toBe('Slikaj ekran');
    expect(odbijeno.textContent).toContain('Slikaj ekran računara, pa ćemo pročitati QR sa slike.');
  });
});
