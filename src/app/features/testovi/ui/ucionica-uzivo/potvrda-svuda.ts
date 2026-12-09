import { HttpErrorResponse } from '@angular/common/http';
import { Observable, catchError, concatMap, from, map, of, toArray } from 'rxjs';

import { toApiError } from '../../../../core/api/api-error';
import { OnlineTestoviApi } from '../../data-access/online-testovi.api';
import { KonzolaTesta } from '../../data-access/online.models';
import { IshodPotvrde, RedTesta } from './ucionica-uzivo.model';

/** Ishod jednog poziva: konzola posle potvrde (kad je uspelo) i ishod za poruku. */
export interface PotvrdaTesta {
  ishod: IshodPotvrde;
  konzola: KonzolaTesta | null;
}

/**
 * „Potvrdi indeks“ sa spojene kartice: isti poziv kao „Potvrdi“ u konzoli (`POST test/{id}/online/primerci/{pid}/identitet`) za
 * svaki test iz `ciljevi`, **jedan po jedan** (server zaključava povezane primerke istog studenta na drugim testovima, pa bi
 * istovremeni pozivi mogli da se sudare). Greška jednog testa ne prekida ostale; svaki ishod nosi poruku servera. Napomena ide
 * samo testovima čija je smena zatvorena (tamo je obavezna), kao u konzoli.
 */
export function potvrdiNaSvim(api: OnlineTestoviApi, ciljevi: readonly RedTesta[], napomena: string | null): Observable<PotvrdaTesta[]> {
  return from(ciljevi).pipe(
    concatMap(r => api.identitet(r.testId, r.s.primerakId, { potvrdjen: true, napomena: r.smenaZatvorena ? napomena : null }, { tiho: true })
      .pipe(
        map((k): PotvrdaTesta => ({ ishod: { testId: r.testId, kratak: r.kratak, greska: null }, konzola: k })),
        catchError((e: unknown) => of<PotvrdaTesta>({
          ishod: { testId: r.testId, kratak: r.kratak, greska: e instanceof HttpErrorResponse ? toApiError(e).reason : 'Zahtev nije uspeo.' },
          konzola: null,
        })),
      )),
    toArray(),
  );
}
