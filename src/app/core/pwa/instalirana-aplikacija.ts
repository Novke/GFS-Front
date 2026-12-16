/**
 * Strana je otvorena iz instalirane aplikacije: `display-mode: standalone` (Android, računar) ili `navigator.standalone` (iPhone sa
 * početnog ekrana). Jedino mesto ove provere (ponuda instalacije, push na iPhone-u, merač posete i `APLIKACIJA` naloga). **Bez
 * uvoza i bez parametara**: koristi je javni nalog studenta (`gfs/javna-ruta-uvozi`), a kao poseban mali chunk ulazi i u zatvorenje
 * lenjih strana sa meračem, čiji su budžeti skoro puni (`e2e/lenji-pregled.spec.ts`), pa je kod namerno najkraći. Van pregledača ili
 * kad pregledač baci: `false`; bez `matchMedia` (jsdom) odlučuje samo `navigator.standalone`.
 */
export function uInstaliranojAplikaciji(): boolean {
  try {
    return (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches)
      || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
}
