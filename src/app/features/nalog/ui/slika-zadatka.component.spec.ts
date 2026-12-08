import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { SlikaZadatka } from './slika-zadatka.component';

/** Online test daje sliku preuzetu unapred (`izvor`, `blob:`); bez nje (svi ostali) mrežna adresa kao i do sada. */
describe('SlikaZadatka: izvor', () => {
  let fixture: ComponentFixture<SlikaZadatka>;
  const slike = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll('img')].map(i => i.getAttribute('src'));

  beforeEach(() => {
    fixture = TestBed.createComponent(SlikaZadatka);
    fixture.componentRef.setInput('svgId', 'svg-1');
    fixture.detectChanges();
  });

  it('bez izvora mrežna adresa; izvor ima prednost i u uvećanom prikazu; posle njega opet mreža', () => {
    expect(slike()).toEqual(['api/public/mediji/svg-1']);
    fixture.componentRef.setInput('izvor', 'blob:x');
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button.uvecaj')!.click();
    fixture.detectChanges();
    expect(slike()).toEqual(['blob:x', 'blob:x']);
    fixture.componentRef.setInput('izvor', null);
    fixture.detectChanges();
    expect(slike()).toEqual(['api/public/mediji/svg-1', 'api/public/mediji/svg-1']);
  });
});
