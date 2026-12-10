/*
 * Parametar `nazad` (`/prijava?nazad=…`, `/nalog?nazad=…`): kuda posle prijave. Dolazi iz URL-a, pa ga bilo ko može
 * podmetnuti (link u mejlu, QR): sme biti samo relativna putanja **unutar aplikacije**, nikad spoljni ili apsolutni URL
 * (`//evil.com`, `https://x`, `/\evil`, `javascript:`). Spec prijave 5.1 tačka 6. Bez uvoza: koriste ga i javne rute.
 */

/** Dozvoljeni znaci (query sme zbog filtera lista, npr. `predavanja?grupa=1`); prvi znak slovo ili cifra. */
const DOZVOLJENO = /^[A-Za-z0-9][A-Za-z0-9/_.?=&%-]*$/;

/** Isti skup bez sidra, za kodiranje: sve van njega se kodira kao `%XX`. */
const VAN_SKUPA = /[^A-Za-z0-9/_.?=&%-]/gu;

/**
 * `v` ako je bezbedna relativna putanja aplikacije (uzorak {@link DOZVOLJENO}, bez `//`, `..`, `:` i `\`), inače `null`.
 * Rezultat ide u `router.navigateByUrl`, koji ga tumači od korena aplikacije (`<base href>`).
 */
export function bezbednoNazad(v: string | null | undefined): string | null {
  if (typeof v !== 'string' || !DOZVOLJENO.test(v) || v.includes('//') || v.includes('..') || v.includes(':') || v.includes('\\')) {
    return null;
  }
  return v;
}

/**
 * Vrednost `nazad` za trenutni URL rutera (`/predavanja?grupa=1` -> `predavanja?grupa=1`): bez vodeće `/` i bez fragmenta,
 * a znaci koje {@link bezbednoNazad} ne pušta (zarez iz sorta `datum,desc`, `:`, `@`, ...) se kodiraju, pa ih ruter posle
 * prijave dekodira nazad. `null` za početnu i za putanju koju ni tada ne bi pustio (npr. `a/../b`).
 */
export function nazadIzUrla(url: string): string | null {
  const bezFragmenta = url.split('#', 1)[0];
  const bezKose = bezFragmenta.startsWith('/') ? bezFragmenta.slice(1) : bezFragmenta;
  const kodirano = bezKose.replace(VAN_SKUPA, z => encodeURIComponent(z));
  return bezbednoNazad(kodirano);
}

/** Prvi segment putanje na koju javne strane (`/nalog`, `/nalog/moodle`, veza za studente na `/prijava`) smeju da vode: samo javne rute. */
const JAVNI_PREFIKSI: readonly string[] = ['uzivo', 'upis', 'nalog'];

/**
 * `nazad` za javnu stranicu: {@link bezbednoNazad} i još prvi segment mora biti javna ruta (`uzivo`, `upis`, `nalog`), ili je to
 * tačno strana prijave računara `test` (T21: telefon sa `/test` se posle prijave vraća na skener); `test/3`, `test/new` su stara
 * nastavnička preusmerenja na `/testovi`, pa ne prolaze. Nastavnička ruta (`predavanja/3`) se ignoriše kao da `nazad` ne postoji:
 * student nema sesiju nastavnika, pa bi ga čuvar odveo na `/prijava`. Svaki `%` ne prolazi (`uzivo%2F1`, `nalog/%2e%2e/x`,
 * `uzivo/%2F%2Fevil`): ruter dekodira segmente, pa bi kodirano `..` ili `//` zaobišlo proveru, a javne rute i inače nemaju razlog za
 * kodirane znake.
 */
export function javnoNazad(v: string | null | undefined): string | null {
  const cilj = bezbednoNazad(v);
  if (cilj === null || cilj.includes('%')) {
    return null;
  }
  return JAVNI_PREFIKSI.includes(cilj.split(/[/?]/u, 1)[0]) || /^test(\?|$)/u.test(cilj) ? cilj : null;
}
