import type { HttpErrorResponse, HttpResponse } from '@angular/common/http';

/*
 * Preuzimanje fajla kroz `HttpClient` (`responseType: 'blob'`): ime iz `Content-Disposition`, čuvanje na disk i čitanje poruke servera iz
 * tela greške (koje je tada `Blob`, a ne JSON). Bez HTTP poziva.
 */

export interface PreuzetFajl { blob: Blob; naziv: string; }

/** `filename*=UTF-8''…` pre običnog `filename="…"`; bez imena (ili sa putanjom) zamena. */
export function imeIzZaglavlja(zaglavlje: string | null, zamena: string): string {
  const kodirano = /filename\*=UTF-8''([^;]+)/iu.exec(zaglavlje ?? '')?.[1];
  let ime = /filename="([^"]+)"/iu.exec(zaglavlje ?? '')?.[1] ?? '';
  if (kodirano) {
    try {
      ime = decodeURIComponent(kodirano.trim());
    } catch {
      // neispravno kodirano: ostaje obično ime
    }
  }
  return ime.replace(/[\\/]/gu, '-').trim() || zamena;
}

export function preuzetFajl(o: HttpResponse<Blob>, zamena: string): PreuzetFajl {
  return { blob: o.body ?? new Blob(), naziv: imeIzZaglavlja(o.headers.get('Content-Disposition'), zamena) };
}

/** Ponudi fajl na čuvanje. Adresa se oslobađa kasnije: pregledač je čita posle klika. */
export function sacuvajNaDisk(dokument: Document, f: PreuzetFajl): void {
  const url = URL.createObjectURL(f.blob);
  const a = dokument.createElement('a');
  a.href = url;
  a.download = f.naziv;
  a.style.display = 'none';
  dokument.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Greška čije je telo `Blob` pretvorena u oblik sa JSON telom, da `reason` servera radi kao kod ostalih zahteva. */
export async function razlogIzBloba(e: HttpErrorResponse): Promise<string | null> {
  try {
    const telo: unknown = e.error instanceof Blob ? JSON.parse(await e.error.text()) : e.error;
    const r = (telo as { reason?: unknown } | null)?.reason;
    return typeof r === 'string' && r.trim() ? r : null;
  } catch {
    return null;
  }
}
