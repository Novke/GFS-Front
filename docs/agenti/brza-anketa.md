# Brza anketa
Pročitaj kad: radiš na features/ankete (panel za nastavnika, istorija, projektor ankete, studentski pop-up i kartice, e2e anketa).

## Brza anketa (quick class poll)

Branch `feature/brza-anketa`. Spec: deploy repo `docs/superpowers/specs/2026-11-23-brza-anketa-design.md` (API in section 5, UI in 6),
mockup `mockups/2026-11-23-brza-anketa/` next to it. Anonymous to the teacher: no screen ever shows who voted what, only counts.
- **Teacher (`features/ankete`):** `AnketeApi` = `api/ankete/*` (`sabloni`, `precice`, `folderi`, `folderi/redosled`, `POST ankete`,
  `aktivne?predavanjeId=&grupaId=`, paged history, `{id}/zatvori`, `{id}/rezultat`), every call `tiho` (the panel, console and
  projector show their own errors). `AnketePanelStore` (provided by the dialog) drives the left column (start screen with shortcut
  tiles, folders, history, editing the shortcuts) and the right column (check before launch, then results polled every 2 s while
  open). The panel is opened only through `ui/otvori-anketu.ts` (`otvoriAnketu`, dynamic `import()`, context as a signal); callers in
  other features import nothing else. Two columns from `SIROK_PANEL` (900 px), full screen below it: the dialog sets
  `--mat-dialog-container-shape` on its own overlay pane (no global class). Keys inside the panel: `1`-`9` launch a shortcut, `R`
  shows/hides the result, `Enter` closes the poll, `Esc` the panel.
- **Entry points:** console (button, menu item and key `A`, command `ANKETA`), remote (`data-anketa-otvori`), lecture page
  (`data-anketa`), and the group header (`grupe/pages/grupa-detalj`, same attribute; context = group only, so "Cela grupa" and the group's
  history, no lecture needed). Console and remote build the context in `features/uzivo/pages/anketa-kontekst.ts` (lecture of the run + number of
  checked-in students), the lecture page from its own lecture.
  The icons `how_to_vote` and `folder` are **not** in `IKONE`: these three pages call `registrujIkoneAnkete()` first in their
  constructor. The initial bundle sits at the 800 000 B budget (`e2e/lenji-editor.spec.ts`, ~5 B left after this feature); even a new
  import from `core/layout/icons` in a lazy file adds bytes to `main`, so measure (`ng build --stats-json`) before adding anything shared.
- **History filter (`feature/istorija-anketa`, front only, backend `GET /ankete` already takes `predavanjeId` and `grupaId`):** the Istorija
  screen has three choices, "Ova grupa" (default), "Ovo predavanje", "Sve" (`OpsegIstorije`, store state `istorijaOpseg`, rules
  `opsegDozvoljen` / `podrazumevaniOpseg` / `filterIstorije` in `ankete.pravila.ts`). A choice the context cannot satisfy (no group or no lecture)
  is disabled; the default falls back group -> lecture -> all. Changing it cancels the in-flight request and reloads from page 0. A poll
  of a later-deleted lecture keeps its group, so it stays under "Ova grupa" and "Sve". "Pokreni ponovo" and "Obriši iz istorije" do not
  depend on the filter. **`KontekstAnkete.samoIstorija`** (lecture page of a **finished** lecture, button `data-ankete-istorija` "Ankete"):
  the panel opens straight on Istorija, there is no start screen, no shortcuts and no launching (`mogucnosti` returns nothing and a message,
  "Pokreni ponovo" is hidden, on a phone Back goes only from results to the list).
- **Projectors:** `ui/anketa-projektor.component.ts` (uživo `publika` and the lecture Ekran in its lecture and board modes) polls `aktivne?predavanjeId=` every
  2 s while visible, never shows an error; bars only when `rezultatPrikazan`, otherwise question, options and "N glasova". On `publika`
  it is a window over the slide; the lecture projector uses `[ugradjen]="true"` (host `display: contents`, the card is a grid item) and
  puts it in the right column instead of the check-in QR (`prikazana()` via `viewChild`), which comes back when the poll leaves.
- **Student (`features/nalog`, public route):** `AnketeStudentaApi` = `GET public/nalog/ankete` and `POST public/nalog/ankete/{id}/glas`
  `{opcije}`. Root `AnketeStudentaStore` gets the list from `CasStanje.ankete` (tab shell and tab Čas call `primi`), refreshes on push
  (`naPushPoruku`) and decides which poll pops up (`zaIskakanje`; "Kasnije" hides it until a newer one). `ui/anketa-list.component.ts`
  is the poll pop-up (a modal native `<dialog>` in the middle of the screen over a scrim, "Kasnije" at the bottom; after
  "Kasnije" the unanswered poll keeps a highlighted card and a red strip above the tabs, "Anketa čeka tvoj glas", from the tab
  shell; `izvor="uzivo"` on `/uzivo/<kod>?sa=cas`, behind `@defer`, polls itself every
  10 s ± 2 s and on `visibilitychange`, stops on 401, backs off on 429); `ui/ankete-kartice.component.ts` is the card list on Čas
  (all, shown results first) and Početna (group polls only). Ja → Obaveštenja has an "Ankete" row only when the server sends
  `pushAnkete`. Allow-list additions (`eslint-rules/javna-ruta-konfig.js`): `shared/util/ankete` and `shared/ui/anketa-trake.component`
  for `features/nalog`, the pop-up for `features/uzivo/javno`; keep both files free of other imports.
- **e2e:** `e2e/mock-ankete.ts` (`mock.ankete`, fixture `e2e/fixtures/ankete.json`) mirrors the server rules (eligibility by
  check-in or group, effective close by hand/deadline/finished lecture, results only when shown, a new on-class poll closes the
  previous one). Helpers for specs: `otvori`, `glasajDrugi`, `zatvori`, `prikaziRezultat`, `glasStudenta`, `brojMogucih`. Specs
  `e2e/anketa-nastavnik.spec.ts` and `e2e/anketa-student.spec.ts`; student API regexes in the public-network specs include
  `ankete|ankete/\d+/glas`.
