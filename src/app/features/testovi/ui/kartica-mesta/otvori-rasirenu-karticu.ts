import type { MatDialog, MatDialogRef } from '@angular/material/dialog';

import type { RasirenaKarticaDialog, RasirenaKarticaPodaci } from './rasirena-kartica.dialog';

/** Tipovi za strane (mreže): uvoz tipova ne vuče kod dijaloga u njihov chunk. */
export type { RadnjaKartice, RasirenaKarticaPodaci, VrstaStudenta, VrstaTesta } from './rasirena-kartica.dialog';

let otvara = false;

/**
 * Otvara raširenu karticu (spec 8.5). Kod dijaloga se učitava tek ovde (`import()`), pa mreže ne nose njegov kod. Dok se kartica
 * otvara ili je otvoren bilo koji dijalog: ništa (`null`), pa dupli klik ne otvara dve. Neuspelo učitavanje chunk-a odbija obećanje;
 * pozivalac javlja grešku.
 */
export async function otvoriRasirenuKarticu(dialog: MatDialog, podaci: RasirenaKarticaPodaci, okidac: HTMLElement):
  Promise<MatDialogRef<RasirenaKarticaDialog> | null> {
  if (otvara || dialog.openDialogs.length) return null;
  otvara = true;
  try {
    const m = await import('./rasirena-kartica.dialog');
    if (dialog.openDialogs.length) return null;
    return m.otvoriKarticu(dialog, podaci, okidac);
  } finally {
    otvara = false;
  }
}
