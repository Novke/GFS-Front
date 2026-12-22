import { HttpErrorResponse } from '@angular/common/http';

import { imeIzZaglavlja, razlogIzBloba } from './preuzimanje';

describe('preuzimanje', () => {
  it('ime iz zaglavlja: UTF-8 pre običnog, bez putanje, zamena kad ga nema', () => {
    expect(imeIzZaglavlja(`attachment; filename="rad.docx"; filename*=UTF-8''ve%C5%BEba.docx`, 'x')).toBe('vežba.docx');
    expect(imeIzZaglavlja('attachment; filename="rad.docx"', 'x')).toBe('rad.docx');
    expect(imeIzZaglavlja('attachment; filename="../a/rad.docx"', 'x')).toBe('..-a-rad.docx');
    expect(imeIzZaglavlja(`attachment; filename="rad.docx"; filename*=UTF-8''%E0%A4%A`, 'x')).toBe('rad.docx');
    expect(imeIzZaglavlja(null, 'zamena.docx')).toBe('zamena.docx');
  });

  it('razlog servera iz Blob tela greške', async () => {
    const e = (error: unknown) => new HttpErrorResponse({ status: 409, error });
    expect(await razlogIzBloba(e(new Blob(['{"reason":"Test je završen."}'])))).toBe('Test je završen.');
    expect(await razlogIzBloba(e(new Blob(['<html>'])))).toBeNull();
    expect(await razlogIzBloba(e(null))).toBeNull();
  });
});
