import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CEKANJE_PONOVO_S, KodKorak } from './kod-korak.component';

/** Korak "kod" (spec prijave 5.1 tačke 2 i 4): prezentaciona komponenta, F5 (`nalog/moodle`) je koristi isto. */
describe('KodKorak', () => {
  let fixture: ComponentFixture<KodKorak>;
  const el = () => fixture.nativeElement as HTMLElement;
  const polje = () => el().querySelector<HTMLInputElement>('input[name="kod"]')!;
  const dugme = (tekst: string) =>
    [...el().querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent?.trim().startsWith(tekst))!;

  function napravi(): void {
    fixture = TestBed.createComponent(KodKorak);
    fixture.componentRef.setInput('indeks', 'GD12');
    fixture.componentRef.setInput('maska', 'n***@example.test');
    fixture.componentRef.setInput('poruka', 'Ako nalog postoji, kod je poslat.');
    fixture.componentRef.setInput('slanjeBroj', 1);
    fixture.detectChanges();
  }

  function upisi(vrednost: string): void {
    polje().value = vrednost;
    polje().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    napravi();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  it('polje koda: numerička tastatura, autofill jednokratnog koda, 6 cifara', () => {
    const p = polje();
    expect(p.getAttribute('inputmode')).toBe('numeric');
    expect(p.getAttribute('autocomplete')).toBe('one-time-code');
    expect(p.getAttribute('maxlength')).toBe('6');
    expect(el().textContent).toContain('Ako nalog postoji, kod je poslat.');
    expect(el().textContent).toContain('n***@example.test');
    expect(el().textContent).toContain('Ako mejl ne stiže, nastavnik može da ti izdiktira kod.');
  });

  it('nalepljen kod sa razmacima (i crticom) postaje 6 cifara', () => {
    // jsdom nema ClipboardEvent/DataTransfer: isti oblik koji komponenta čita (`clipboardData.getData('text')`)
    const dogadjaj = new Event('paste', { cancelable: true, bubbles: true });
    Object.defineProperty(dogadjaj, 'clipboardData', { value: { getData: () => ' 123 456 ' } });
    polje().dispatchEvent(dogadjaj);
    fixture.detectChanges();
    expect(dogadjaj.defaultPrevented).toBe(true);
    expect(polje().value).toBe('123456');

    upisi('12-34 5');
    expect(polje().value).toBe('12345');
  });

  it('"Prijavi se" šalje tačno 6 cifara; manje cifara: poruka, bez izlaza', () => {
    const prijavi = vi.fn();
    fixture.componentInstance.prijavi.subscribe(prijavi);
    upisi('12345');
    dugme('Prijavi se').click();
    fixture.detectChanges();
    expect(prijavi).not.toHaveBeenCalled();
    expect(el().textContent).toContain('Kod ima 6 cifara.');

    upisi('123456');
    dugme('Prijavi se').click();
    expect(prijavi).toHaveBeenCalledExactlyOnceWith('123456');
  });

  it(`"Pošalji ponovo" tek posle ${CEKANJE_PONOVO_S} s; novo slanje ponovo čeka`, async () => {
    const ponovo = vi.fn();
    fixture.componentInstance.posaljiPonovo.subscribe(ponovo);
    expect(dugme('Pošalji ponovo').disabled).toBe(true);
    expect(dugme('Pošalji ponovo').textContent).toContain('60 s');

    await vi.advanceTimersByTimeAsync(59_000);
    fixture.detectChanges();
    expect(dugme('Pošalji ponovo').disabled).toBe(true);
    expect(dugme('Pošalji ponovo').textContent).toContain('1 s');
    dugme('Pošalji ponovo').click();
    expect(ponovo).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1_000);
    fixture.detectChanges();
    expect(dugme('Pošalji ponovo').disabled).toBe(false);
    dugme('Pošalji ponovo').click();
    expect(ponovo).toHaveBeenCalledOnce();

    // roditelj javi novo slanje: tajmer kreće ispočetka
    fixture.componentRef.setInput('slanjeBroj', 2);
    fixture.detectChanges();
    expect(dugme('Pošalji ponovo').disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(CEKANJE_PONOVO_S * 1000);
    fixture.detectChanges();
    expect(dugme('Pošalji ponovo').disabled).toBe(false);
  });

  /** Roditelj kao `/nalog`: "Prijavi se" -> `salje` dok zahtev traje, pa greška servera i `salje` false. */
  function greskaRoditelja(poruka: string): void {
    fixture.componentRef.setInput('salje', true);
    fixture.componentRef.setInput('greska', null);
    fixture.detectChanges();
    fixture.componentRef.setInput('salje', false);
    fixture.componentRef.setInput('greska', poruka);
    fixture.detectChanges();
  }

  it('greška servera posle slanja koda: polje se prazni (fokus ostaje na traci greške)', async () => {
    upisi('111111');
    expect(polje().value).toBe('111111');
    dugme('Prijavi se').click();
    greskaRoditelja('Kod nije ispravan ili je istekao.');
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(polje().value).toBe('');
    expect(el().querySelector('[role="alert"]')?.textContent).toContain('Kod nije ispravan ili je istekao.');
  });

  it('greška posle "Ne stiže mi kod" ne briše upisane cifre', async () => {
    upisi('1234');
    dugme('Ne stiže mi kod').click();
    fixture.componentRef.setInput('pomocSalje', true);
    fixture.detectChanges();
    fixture.componentRef.setInput('pomocSalje', false);
    fixture.componentRef.setInput('greska', 'Servis je trenutno nedostupan.');
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(polje().value).toBe('1234');
    expect(el().querySelector('[role="alert"]')?.textContent).toContain('Servis je trenutno nedostupan.');
  });

  it('greška posle "Pošalji ponovo" ne briše upisane cifre', async () => {
    await vi.advanceTimersByTimeAsync(CEKANJE_PONOVO_S * 1000);
    fixture.detectChanges();
    upisi('1234');
    const ponovo = vi.fn();
    fixture.componentInstance.posaljiPonovo.subscribe(ponovo);
    dugme('Pošalji ponovo').click();
    expect(ponovo).toHaveBeenCalledOnce();
    greskaRoditelja('Previše pokušaja. Pokušaj ponovo kasnije.');
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(polje().value).toBe('1234');
  });

  it('posle greške sopstvene prijave (polje prazno) tuđa greška ne briše nove cifre', async () => {
    upisi('111111');
    dugme('Prijavi se').click();
    greskaRoditelja('Kod nije ispravan ili je istekao.');
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(polje().value).toBe('');
    upisi('12');
    fixture.componentRef.setInput('greska', null);
    fixture.detectChanges();
    dugme('Ne stiže mi kod').click();
    fixture.componentRef.setInput('greska', 'Servis je trenutno nedostupan.');
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(polje().value).toBe('12');
  });

  it('dok se kod šalje (salje=true) greška ne briše upisane cifre', async () => {
    upisi('111111');
    fixture.componentRef.setInput('salje', true);
    fixture.componentRef.setInput('greska', 'Neka greška.');
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    expect(polje().value).toBe('111111');
  });

  /** Kvačica „Zapamti me na ovom uređaju” (spec „Prijava na računaru” 5.6): samo kad roditelj uključi `pamcenje`. */
  describe('kvačica „Zapamti me”', () => {
    const UKLJUCENA = 'Ostaješ prijavljen na ovom uređaju. Samo na svom telefonu ili računaru.';
    const ISKLJUCENA = 'Kad zatvoriš pregledač, odjavljen si (najkasnije za 12 sati). Za računar u učionici.';
    const kvacica = () => el().querySelector<HTMLInputElement>('input[data-zapamti]');
    const pomocKvacice = () => {
      const id = kvacica()!.getAttribute('aria-describedby')!;
      return el().querySelector(`#${id}`)?.textContent?.trim();
    };

    function saPamcenjem(zapamti: boolean): void {
      fixture.componentRef.setInput('pamcenje', true);
      fixture.componentRef.setInput('zapamti', zapamti);
      fixture.detectChanges();
    }

    it('bezPamcenjaNemaKvacice', () => {
      expect(el().querySelector('[data-zapamti]')).toBeNull();
      expect(el().textContent).not.toContain('Zapamti me');
    });

    it('saPamcenjemIZapamtiFalse: polje nije čekirano, pomoć je tekst „isključena”', () => {
      saPamcenjem(false);
      const k = kvacica()!;
      expect(k).not.toBeNull();
      expect(k.type).toBe('checkbox');
      expect(k.checked).toBe(false);
      expect(k.closest('label')?.textContent).toContain('Zapamti me na ovom uređaju');
      // naziv je samo naslov kvačice, pomoć je opis
      const naziv = el().querySelector(`#${k.getAttribute('aria-labelledby')}`)?.textContent?.trim();
      expect(naziv).toBe('Zapamti me na ovom uređaju');
      expect(pomocKvacice()).toBe(ISKLJUCENA);
    });

    it('klik na polje: zapamti emituje true, pomoć je tekst „uključena”', () => {
      saPamcenjem(false);
      const promene: boolean[] = [];
      fixture.componentInstance.zapamti.subscribe(v => promene.push(v));
      kvacica()!.click();
      fixture.detectChanges();
      expect(promene).toEqual([true]);
      expect(kvacica()!.checked).toBe(true);
      expect(pomocKvacice()).toBe(UKLJUCENA);
    });

    it('zapamti=true: čekirano i tekst „uključena”; klik na tekst labele odčekira (cela labela je meta)', () => {
      saPamcenjem(true);
      expect(kvacica()!.checked).toBe(true);
      expect(pomocKvacice()).toBe(UKLJUCENA);
      const promene: boolean[] = [];
      fixture.componentInstance.zapamti.subscribe(v => promene.push(v));
      el().querySelector<HTMLElement>(`#${kvacica()!.getAttribute('aria-labelledby')}`)!.click();
      fixture.detectChanges();
      expect(promene).toEqual([false]);
      expect(kvacica()!.checked).toBe(false);
      expect(pomocKvacice()).toBe(ISKLJUCENA);
    });

    it('kvačica je iznad dugmeta „Prijavi se” (redosled u DOM-u), a ispod polja koda', () => {
      saPamcenjem(false);
      expect(kvacica()!.compareDocumentPosition(dugme('Prijavi se')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(polje().compareDocumentPosition(kvacica()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('kvačica ne šalje formu i ne menja kod', () => {
      saPamcenjem(false);
      const prijavi = vi.fn();
      fixture.componentInstance.prijavi.subscribe(prijavi);
      upisi('123456');
      kvacica()!.click();
      fixture.detectChanges();
      expect(prijavi).not.toHaveBeenCalled();
      expect(polje().value).toBe('123456');
    });
  });

  it('"Ne stiže mi kod" i "Drugi indeks" su izlazi; odgovor pomoći je status', () => {
    const neStize = vi.fn();
    const drugi = vi.fn();
    fixture.componentInstance.neStize.subscribe(neStize);
    fixture.componentInstance.promeniIndeks.subscribe(drugi);
    dugme('Ne stiže mi kod').click();
    dugme('Drugi indeks').click();
    expect(neStize).toHaveBeenCalledOnce();
    expect(drugi).toHaveBeenCalledOnce();

    fixture.componentRef.setInput('pomoc', 'Javili smo nastavniku.');
    fixture.detectChanges();
    expect(el().querySelector('[role="status"]')?.textContent).toContain('Javili smo nastavniku.');
  });
});
