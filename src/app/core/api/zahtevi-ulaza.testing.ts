import { Provider } from '@angular/core';
import { of } from 'rxjs';

import { ZahteviUlazaApi } from './zahtevi-ulaza.api';

/**
 * Za specove strana sa trakom „Zahtevi za ulaz” (konzola online testa, Učionica uživo) koji ne proveravaju traku: API bez zahteva,
 * pa `HttpTestingController.verify()` ne vidi `GET ispiti/zahtevi`.
 */
export const BEZ_ZAHTEVA_ULAZA: Provider = {
  provide: ZahteviUlazaApi,
  useValue: { zahtevi: () => of([]), pusti: () => of(null), odbij: () => of(null), testoviIspita: () => of([]) },
};
