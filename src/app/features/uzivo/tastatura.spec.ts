import { GotoBafer, TasterAkcija, kljucPrecice, tasterCrtanja, tasterUAkciju, uPoljuZaUnos } from './tastatura';

const taster = (key: string, mod: { ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean } = {}) =>
  ({ key, ctrlKey: false, metaKey: false, altKey: false, ...mod });

describe('tasterUAkciju (mapa iz spec-a 6.4)', () => {
  const tabela: [string[], TasterAkcija][] = [
    [['ArrowRight', 'PageDown', 'Enter'], { komanda: 'SLEDECI' }],
    [['ArrowLeft', 'PageUp'], { komanda: 'PRETHODNI' }],
    [['Home'], { komanda: 'IDI_NA', vrednost: -1 }],
    [[' '], { komanda: 'REZULTATI' }],
    [['c', 'C'], { komanda: 'TACAN' }],
    [['l', 'L'], { komanda: 'RANG_LISTA' }],
    [['o', 'O'], { komanda: 'OTVORI_ZATVORI' }],
    [['r', 'R'], { komanda: 'PONOVI' }],
    [['t', 'T'], { komanda: 'TAJMER' }],
    [['+', '='], { komanda: 'TAJMER_PLUS' }],
    [['-'], { komanda: 'TAJMER_MINUS' }],
    [['d', 'D'], { lokalno: 'CRTANJE' }],
    [['q', 'Q'], { komanda: 'QR' }],
    [['k', 'K'], { komanda: 'FAJLOVI' }],
    [['b', 'B', '.'], { komanda: 'EKRAN_CRN' }],
    [['w', 'W'], { komanda: 'EKRAN_BEO' }],
    [['f', 'F'], { lokalno: 'CEO_EKRAN' }],
    [['p', 'P'], { lokalno: 'KONZOLA' }],
    [['a', 'A'], { lokalno: 'ANKETA' }],
    [['?'], { lokalno: 'POMOC' }],
  ];

  for (const [tasteri, akcija] of tabela) {
    for (const key of tasteri) {
      it(`'${key}' -> ${JSON.stringify(akcija)}`, () => {
        expect(tasterUAkciju(taster(key), 10)).toEqual(akcija);
      });
    }
  }

  it('Shift+→ preskače (PRESKOCI); Shift+PageDown i Shift+Enter ostaju SLEDECI (klikeri)', () => {
    expect(tasterUAkciju({ ...taster('ArrowRight'), shiftKey: true }, 5)).toEqual({ komanda: 'PRESKOCI' });
    expect(tasterUAkciju({ ...taster('PageDown'), shiftKey: true }, 5)).toEqual({ komanda: 'SLEDECI' });
    expect(tasterUAkciju({ ...taster('Enter'), shiftKey: true }, 5)).toEqual({ komanda: 'SLEDECI' });
  });

  it('End sa 5 slajdova -> IDI_NA 4', () => {
    expect(tasterUAkciju(taster('End'), 5)).toEqual({ komanda: 'IDI_NA', vrednost: 4 });
  });

  it('End bez slajdova -> IDI_NA -1', () => {
    expect(tasterUAkciju(taster('End'), 0)).toEqual({ komanda: 'IDI_NA', vrednost: -1 });
  });

  it('Ctrl, Meta i Alt kombinacije se ne hvataju', () => {
    expect(tasterUAkciju(taster('c', { ctrlKey: true }), 5)).toBeNull();
    expect(tasterUAkciju(taster('ArrowRight', { metaKey: true }), 5)).toBeNull();
    expect(tasterUAkciju(taster('ArrowLeft', { altKey: true }), 5)).toBeNull();
  });

  it('nepoznat taster -> null (i samo M, posle dopuna plana crtanja)', () => {
    expect(tasterUAkciju(taster('m'), 5)).toBeNull();
    expect(tasterUAkciju(taster('M'), 5)).toBeNull();
    expect(tasterUAkciju(taster('x'), 5)).toBeNull();
    expect(tasterUAkciju(taster('Escape'), 5)).toBeNull();
    expect(tasterUAkciju(taster('g'), 5)).toBeNull();
  });
});

describe('Shift+R = RESENJE (rešenje zadatka), R bez Shift-a = PONOVI', () => {
  const sa = (key: string, shiftKey: boolean, code?: string) => ({ ...taster(key), shiftKey, ...(code ? { code } : {}) });

  it('Shift+R (i Shift sa malim r, Caps Lock uključen) -> RESENJE', () => {
    expect(tasterUAkciju(sa('R', true), 10)).toEqual({ komanda: 'RESENJE' });
    expect(tasterUAkciju(sa('r', true), 10)).toEqual({ komanda: 'RESENJE' });
  });

  it('R bez Shift-a (Caps Lock) i r -> PONOVI', () => {
    expect(tasterUAkciju(sa('R', false), 10)).toEqual({ komanda: 'PONOVI' });
    expect(tasterUAkciju(taster('r'), 10)).toEqual({ komanda: 'PONOVI' });
  });

  it('ćirilica: Shift+Р (KeyR) -> RESENJE, р -> PONOVI', () => {
    expect(tasterUAkciju(sa('Р', true, 'KeyR'), 10)).toEqual({ komanda: 'RESENJE' });
    expect(tasterUAkciju(sa('р', true, 'KeyR'), 10)).toEqual({ komanda: 'RESENJE' });
    expect(tasterUAkciju(sa('р', false, 'KeyR'), 10)).toEqual({ komanda: 'PONOVI' });
  });

  it('Shift ne menja druge prečice (Shift+O je i dalje OTVORI_ZATVORI)', () => {
    expect(tasterUAkciju(sa('O', true), 10)).toEqual({ komanda: 'OTVORI_ZATVORI' });
    expect(tasterUAkciju(sa('?', true), 10)).toEqual({ lokalno: 'POMOC' });
  });

  it('Shift+L -> RANG_PREDAVANJA, L bez Shift-a (i pod Caps Lock-om) -> RANG_LISTA', () => {
    expect(tasterUAkciju(sa('L', true), 10)).toEqual({ komanda: 'RANG_PREDAVANJA' });
    expect(tasterUAkciju(sa('л', true, 'KeyL'), 10)).toEqual({ komanda: 'RANG_PREDAVANJA' });
    expect(tasterUAkciju(sa('L', false), 10)).toEqual({ komanda: 'RANG_LISTA' });
  });

  it('Shift+M -> TELEFON_PRIKAZ, Shift+D -> DETALJI (i pod Caps Lock-om i na ćirilici)', () => {
    expect(tasterUAkciju(sa('M', true), 10)).toEqual({ komanda: 'TELEFON_PRIKAZ' });
    expect(tasterUAkciju(sa('m', true), 10)).toEqual({ komanda: 'TELEFON_PRIKAZ' });
    expect(tasterUAkciju(sa('М', true, 'KeyM'), 10)).toEqual({ komanda: 'TELEFON_PRIKAZ' });
    expect(tasterUAkciju(sa('D', true), 10)).toEqual({ komanda: 'DETALJI' });
    expect(tasterUAkciju(sa('d', true), 10)).toEqual({ komanda: 'DETALJI' });
    expect(tasterUAkciju(sa('Д', true, 'KeyD'), 10)).toEqual({ komanda: 'DETALJI' });
    expect(tasterUAkciju(sa('D', false), 10)).toEqual({ lokalno: 'CRTANJE' });
  });

  it('Ctrl+Shift+R se ne hvata (osvežavanje stranice)', () => {
    expect(tasterUAkciju({ ...sa('R', true), ctrlKey: true }, 10)).toBeNull();
  });
});

describe('prečice na srpskoj ćirilici (e.key ćirilično, e.code latinični taster)', () => {
  const cir = (key: string, code: string, mod: { ctrlKey?: boolean } = {}) => ({ ...taster(key, mod), code });
  // srpski ćirilični raspored: C=ц, L=л, O=о, R=р, T=т, M=м, D=д, Q=љ, B=б, W=њ, F=ф, P=п
  const tabela: [string, string, TasterAkcija][] = [
    ['ц', 'KeyC', { komanda: 'TACAN' }],
    ['Ц', 'KeyC', { komanda: 'TACAN' }],
    ['л', 'KeyL', { komanda: 'RANG_LISTA' }],
    ['о', 'KeyO', { komanda: 'OTVORI_ZATVORI' }],
    ['р', 'KeyR', { komanda: 'PONOVI' }],
    ['т', 'KeyT', { komanda: 'TAJMER' }],
    ['д', 'KeyD', { lokalno: 'CRTANJE' }],
    ['љ', 'KeyQ', { komanda: 'QR' }],
    ['к', 'KeyK', { komanda: 'FAJLOVI' }],
    ['б', 'KeyB', { komanda: 'EKRAN_CRN' }],
    ['њ', 'KeyW', { komanda: 'EKRAN_BEO' }],
    ['ф', 'KeyF', { lokalno: 'CEO_EKRAN' }],
    ['п', 'KeyP', { lokalno: 'KONZOLA' }],
    ['а', 'KeyA', { lokalno: 'ANKETA' }],
  ];
  for (const [key, code, akcija] of tabela) {
    it(`'${key}' (${code}) -> ${JSON.stringify(akcija)}`, () => {
      expect(tasterUAkciju(cir(key, code), 10)).toEqual(akcija);
    });
  }

  it('Ctrl sa ćiriličnim slovom se ne hvata', () => {
    expect(tasterUAkciju(cir('ц', 'KeyC', { ctrlKey: true }), 5)).toBeNull();
  });

  it('kljucPrecice: ASCII i tasteri van Key* ostaju po e.key', () => {
    expect(kljucPrecice({ key: 'г', code: 'KeyG' })).toBe('g');
    expect(kljucPrecice({ key: 'Г', code: 'KeyG' })).toBe('G');
    // Dvorak: fizički KeyC daje 'j' (ASCII), to nije C
    expect(kljucPrecice({ key: 'j', code: 'KeyC' })).toBe('j');
    // srpska latinica: š je na BracketLeft, ne preslikava se
    expect(kljucPrecice({ key: 'š', code: 'BracketLeft' })).toBe('š');
    expect(kljucPrecice({ key: 'ArrowRight', code: 'ArrowRight' })).toBe('ArrowRight');
    expect(kljucPrecice({ key: 'ц' })).toBe('ц');
  });
});

describe('tasterCrtanja (režim crtanja u konzoli)', () => {
  const sa = (key: string, mod: { ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean } = {}, code?: string) =>
    ({ ...taster(key, mod), shiftKey: mod.shiftKey ?? false, ...(code ? { code } : {}) });

  it('1–7 biraju alat (indeks 0–6), 0, 8 i 9 ne', () => {
    for (let i = 1; i <= 7; i++) expect(tasterCrtanja(sa(String(i)))).toEqual({ lokalno: 'ALAT', vrednost: i - 1 });
    expect(tasterCrtanja(sa('0'))).toBeNull();
    expect(tasterCrtanja(sa('8'))).toBeNull();
    expect(tasterCrtanja(sa('9'))).toBeNull();
  });

  it('Ctrl+Z poništi, Ctrl+Y i Ctrl+Shift+Z vrate (i Cmd na Mac-u, i na ćirilici)', () => {
    expect(tasterCrtanja(sa('z', { ctrlKey: true }))).toEqual({ lokalno: 'PONISTI' });
    expect(tasterCrtanja(sa('z', { metaKey: true }))).toEqual({ lokalno: 'PONISTI' });
    expect(tasterCrtanja(sa('Z', { ctrlKey: true, shiftKey: true }))).toEqual({ lokalno: 'VRATI' });
    expect(tasterCrtanja(sa('y', { ctrlKey: true }))).toEqual({ lokalno: 'VRATI' });
    expect(tasterCrtanja(sa('з', { ctrlKey: true }, 'KeyZ'))).toEqual({ lokalno: 'PONISTI' });
  });

  it('Esc javlja ESC; ostali tasteri (i Alt kombinacije) nisu crtanje', () => {
    expect(tasterCrtanja(sa('Escape'))).toEqual({ lokalno: 'ESC' });
    expect(tasterCrtanja(sa('ArrowRight'))).toBeNull();
    expect(tasterCrtanja(sa('d'))).toBeNull();
    expect(tasterCrtanja(sa('c', { ctrlKey: true }))).toBeNull();
    expect(tasterCrtanja(sa('1', { altKey: true }))).toBeNull();
  });
});

describe('uPoljuZaUnos', () => {
  // jsdom nema isContentEditable (ni contentEditable); u pregledaču se izvodi iz contentEditable. Emulacija važi samo
  // u ovom describe-u i samo kad je okruženje nema, da uPoljuZaUnos dobije boolean kao u Chrome-u.
  let emulirano = false;
  beforeAll(() => {
    if (!('isContentEditable' in HTMLElement.prototype)) {
      Object.defineProperty(HTMLElement.prototype, 'isContentEditable', {
        configurable: true,
        get(this: HTMLElement & { contentEditable?: string }) { return this.contentEditable === 'true'; },
      });
      emulirano = true;
    }
  });
  afterAll(() => {
    if (emulirano) delete (HTMLElement.prototype as { isContentEditable?: boolean }).isContentEditable;
  });

  it('input, textarea i select jesu polja za unos', () => {
    expect(uPoljuZaUnos(document.createElement('input'))).toBe(true);
    expect(uPoljuZaUnos(document.createElement('textarea'))).toBe(true);
    expect(uPoljuZaUnos(document.createElement('select'))).toBe(true);
  });

  it('contenteditable je polje za unos', () => {
    // isContentEditable se izvodi iz contentEditable; ovde ga postavljamo direktno kao u pregledaču.
    const el = document.createElement('div');
    el.contentEditable = 'true';
    document.body.appendChild(el);
    try {
      expect(uPoljuZaUnos(el)).toBe(true);
    } finally {
      el.remove();
    }
  });

  it('običan element i null nisu polja za unos', () => {
    expect(uPoljuZaUnos(document.createElement('div'))).toBe(false);
    expect(uPoljuZaUnos(document.createElement('button'))).toBe(false);
    expect(uPoljuZaUnos(null)).toBe(false);
    expect(uPoljuZaUnos(window)).toBe(false);
  });
});

describe('GotoBafer', () => {
  it("g, 1, 2, Enter -> IDI_NA 11", () => {
    const b = new GotoBafer(() => 0);
    expect(b.obradi('g')).toBe('progutao');
    expect(b.unos).toBe('');
    expect(b.obradi('1')).toBe('progutao');
    expect(b.obradi('2')).toBe('progutao');
    expect(b.unos).toBe('12');
    expect(b.obradi('Enter')).toEqual({ komanda: 'IDI_NA', vrednost: 11 });
    expect(b.unos).toBeNull();
  });

  it('taster van G režima nije progutan', () => {
    const b = new GotoBafer(() => 0);
    expect(b.obradi('5')).toBeNull();
    expect(b.obradi('Enter')).toBeNull();
    expect(b.unos).toBeNull();
  });

  it('g pa posle 3,1 s cifra 5 -> null (istek poništava)', () => {
    let t = 0;
    const b = new GotoBafer(() => t);
    expect(b.obradi('g')).toBe('progutao');
    t = 3_100;
    expect(b.obradi('5')).toBeNull();
    expect(b.unos).toBeNull();
  });

  it('g pa cifra posle tačno 3 s još važi', () => {
    let t = 0;
    const b = new GotoBafer(() => t);
    b.obradi('g');
    t = 3_000;
    expect(b.obradi('5')).toBe('progutao');
    expect(b.unos).toBe('5');
  });

  it('g, Escape -> progutao i kraj režima', () => {
    const b = new GotoBafer(() => 0);
    b.obradi('g');
    expect(b.obradi('Escape')).toBe('progutao');
    expect(b.unos).toBeNull();
    expect(b.obradi('5')).toBeNull();
  });

  it('g, Enter bez cifara poništava režim i taster nije progutan', () => {
    const b = new GotoBafer(() => 0);
    b.obradi('g');
    expect(b.obradi('Enter')).toBeNull();
    expect(b.unos).toBeNull();
  });

  it('najviše 3 cifre', () => {
    const b = new GotoBafer(() => 0);
    b.obradi('g');
    b.obradi('1'); b.obradi('2'); b.obradi('3');
    expect(b.obradi('4')).toBeNull();
    expect(b.unos).toBeNull();
  });

  it('G (veliko) takođe otvara režim', () => {
    const b = new GotoBafer(() => 0);
    expect(b.obradi('G')).toBe('progutao');
    b.obradi('7');
    expect(b.obradi('Enter')).toEqual({ komanda: 'IDI_NA', vrednost: 6 });
  });
});
