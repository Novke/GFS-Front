// Proverava STVARNI eslint.config.js kroz ESLint API (glob fajlova, spisak dozvoljenog i povezivanje plugina), ne samo
// pravilo u izolaciji. Pokretanje: npm run test:eslint-pravila
'use strict';

const path = require('node:path');
const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const { ESLint } = require('eslint');

const { JAVNI_FEATURE, JAVNO_DOZVOLJENO, DOZVOLJENO_PO_FEATURE, ZABRANJENI_PAKETI_JAVNO, dozvoljenoZa } = require('./javna-ruta-konfig');

const KORENI = path.resolve(__dirname, '..');
const RULE_ID = 'gfs/javna-ruta-uvozi';

/** Relativni uvoz iz `src/app/<feature>/pages/x.ts` do `src/app/<rel>`. */
const odStranice = rel => `../../../${rel}`;

describe('eslint.config.js: pravilo javna-ruta-uvozi', () => {
  /** @type {ESLint} */
  let eslint;

  before(() => {
    eslint = new ESLint({ cwd: KORENI, overrideConfigFile: path.join(KORENI, 'eslint.config.js') });
  });

  /** Poruke samo našeg pravila za dati kod u fajlu `src/app/<feature>/pages/test-javni.ts`. */
  async function poruke(feature, kod, podFajl = 'pages/test-javni.ts') {
    const [rezultat] = await eslint.lintText(kod, { filePath: path.join(KORENI, 'src/app', feature, podFajl) });
    return rezultat.messages.filter(m => m.ruleId === RULE_ID);
  }

  const dubina = feature => '../'.repeat(feature.split('/').length + 1); // iz <feature>/pages do src/app

  for (const feature of JAVNI_FEATURE) {
    const gore = dubina(feature);

    describe(feature, () => {
      for (const zabranjen of [
        'core/state/reference.store',
        'core/api/studenti.api',
        'core/api/reference.api',
        'core/layout/shell',
        'features/domaci/domaci.routes',
        'shared/ui/student-picker',
        'features/predavanja/data-access/predavanje.store',
      ]) {
        it(`obara uvoz ${zabranjen}`, async () => {
          const m = await poruke(feature, `import { X } from '${gore}${zabranjen}';\nexport const y = X;\n`);
          assert.equal(m.length, 1, JSON.stringify(m));
          assert.equal(m[0].messageId, 'zabranjen');
        });
      }

      it('obara uvoz preko src/app aliasa i dinamički uvoz', async () => {
        assert.equal((await poruke(feature, `import { X } from 'src/app/core/state/reference.store';\nexport const y = X;\n`)).length, 1);
        assert.equal((await poruke(feature, `export const m = () => import('${gore}core/state/reference.store');\n`)).length, 1);
        assert.equal((await poruke(feature, `export const m = (x: string) => import(x);\n`))[0]?.messageId, 'dinamicki');
      });

      for (const dozvoljen of dozvoljenoZa(feature)) {
        it(`ćuti za dozvoljen uvoz ${dozvoljen}`, async () => {
          assert.deepEqual(await poruke(feature, `import * as X from '${gore}${dozvoljen}';\nexport const y = X;\n`), []);
        });
      }

      it('ćuti za sopstveni feature i pakete', async () => {
        assert.deepEqual(await poruke(feature, `import { X } from '../javna.api';\nexport const y = X;\n`), []);
        assert.deepEqual(await poruke(feature, `import { signal } from '@angular/core';\nexport const y = signal;\n`), []);
      });

      for (const paket of ZABRANJENI_PAKETI_JAVNO) {
        it(`obara zabranjen paket ${paket} i njegovu podputanju`, async () => {
          for (const izvor of [paket, `${paket}/esm/browser.js`]) {
            const m = await poruke(feature, `import * as X from '${izvor}';\nexport const y = X;\n`);
            assert.equal(m.length, 1, JSON.stringify(m));
            assert.equal(m[0].messageId, 'zabranjenPaket');
          }
        });
      }

      it('ne dozvoljava drugi javni feature', async () => {
        const drugi = JAVNI_FEATURE.find(f => f !== feature);
        const m = await poruke(feature, `import { X } from '${gore}${drugi}/x.api';\nexport const y = X;\n`);
        assert.equal(m.length, 1, JSON.stringify(m));
      });
    });
  }

  describe('features/uzivo/javno: dodatak važi samo za uživo, nastavnička strana ostaje zabranjena', () => {
    const gore = dubina('features/uzivo/javno');

    for (const zabranjen of [
      'features/uzivo/data-access/prezentacije.api',
      'features/uzivo/data-access/izvodjenja.api',
      'features/uzivo/data-access/izvodjenje.store',
      'features/uzivo/data-access/editor.store',
      'features/uzivo/data-access/slajd-pravila',
      'features/uzivo/pages/konzola.page',
      'features/uzivo/pages/publika-scena.component',
      'features/uzivo/ui/slajd-prikaz.component',
      'features/uzivo/ui/monitor',
      'features/uzivo/uzivo.routes',
      'core/state/notification.store',
      'core/layout/icons',
    ]) {
      it(`obara uvoz ${zabranjen}`, async () => {
        const m = await poruke('features/uzivo/javno', `import { X } from '${gore}${zabranjen}';\nexport const y = X;\n`);
        assert.equal(m.length, 1, JSON.stringify(m));
        assert.equal(m[0].messageId, 'zabranjen');
      });
    }

    it('stvarni javni fajlovi (uzivo-kod.page) uvoze samo dozvoljeno', async () => {
      const kod = `import { UzivoPutanje } from '../uzivo-putanje';\nimport { razlogGreske } from '../data-access/razlog-greske';\n` +
        `export const y = [UzivoPutanje, razlogGreske];\n`;
      assert.deepEqual(await poruke('features/uzivo/javno', kod, 'uzivo-kod.page.ts'), []);
    });

    for (const dodatak of DOZVOLJENO_PO_FEATURE['features/uzivo/javno']) {
      it(`upis ne sme da uvozi dodatak uživa ${dodatak}`, async () => {
        const m = await poruke('features/upis', `import * as X from '${dubina('features/upis')}${dodatak}';\nexport const y = X;\n`);
        assert.equal(m.length, 1, JSON.stringify(m));
      });
    }
  });

  describe('features/nalog: javni nalog studenta (spec prijave 10), samo api/public/nalog/*', () => {
    const gore = dubina('features/nalog');

    it('je javni feature', () => {
      assert.ok(JAVNI_FEATURE.includes('features/nalog'));
    });

    for (const zabranjen of [
      'core/state/notification.store',
      'core/state/obavestenja.store',
      'core/state/dashboard-counts.store',
      'core/state/nesacuvane-izmene',
      'core/api/studenti.api',
      'core/api/obavestenja.api',
      'core/auth/sesija.store',
      'core/auth/auth.api',
      'core/layout/shell',
      'core/layout/icons',
      'features/studenti/pages/student-profil',
      'features/studenti/data-access/student-nalog.api',
      'features/studenti/studenti.routes',
      'features/prijava/pages/prijava.page',
      'features/upis/upis.pravila',
      'features/raspored/data-access/raspored.api',
      'features/pocetna/ui/raspored-kartica.component',
      'shared/ui/student-picker',
    ]) {
      it(`obara uvoz ${zabranjen}`, async () => {
        const m = await poruke('features/nalog', `import { X } from '${gore}${zabranjen}';\nexport const y = X;\n`);
        assert.equal(m.length, 1, JSON.stringify(m));
        assert.equal(m[0].messageId, 'zabranjen');
      });
    }

    for (const dozvoljen of ['shared/util/nazad', 'shared/ui/confirm-dialog', 'shared/util/datum.pipe', 'shared/util/termin', 'core/api/api-error']) {
      it(`sme ${dozvoljen}`, async () => {
        assert.deepEqual(await poruke('features/nalog', `import * as X from '${gore}${dozvoljen}';\nexport const y = X;\n`), []);
      });
    }

    it('shared/util/termin (naredni časovi, najava odsustva) nema nijedan uvoz', () => {
      const izvor = require('node:fs').readFileSync(path.join(KORENI, 'src/app/shared/util/termin.ts'), 'utf8');
      assert.doesNotMatch(izvor, /^\s*import\b|\bimport\s*\(|\brequire\s*\(/m);
    });

    it('features/uzivo/ui/format uvozi samo shared/util/broj, a broj nema nijedan uvoz ni ponovni izvoz', () => {
      const fs = require('node:fs');
      const format = fs.readFileSync(path.join(KORENI, 'src/app/features/uzivo/ui/format.ts'), 'utf8');
      assert.doesNotMatch(format, /^\s*import\b|\bimport\s*\(|\brequire\s*\(/m);
      assert.deepEqual([...format.matchAll(/\bfrom\s+'([^']+)'/g)].map(m => m[1]), ['../../../shared/util/broj']);
      const broj = fs.readFileSync(path.join(KORENI, 'src/app/shared/util/broj.ts'), 'utf8');
      assert.doesNotMatch(broj, /^\s*import\b|\bimport\s*\(|\brequire\s*\(|\bfrom\s+['"]/m);
    });

    for (const modul of ['src/app/shared/util/wa-link.ts', 'src/app/features/uzivo/izlaz-iz-izvodjenja.ts']) {
      it(`${modul} (Početna, izlaz iz izvođenja) nema nijedan uvoz`, () => {
        const izvor = require('node:fs').readFileSync(path.join(KORENI, modul), 'utf8');
        assert.doesNotMatch(izvor, /^\s*import\b|\bimport\s*\(|\brequire\s*\(/m);
      });
    }

    for (const [feature, dozvoljen] of [
      ['features/upis', 'shared/util/wa-link'],
      ['features/nalog', 'shared/util/wa-link'],
      ['features/nalog', 'features/uzivo/izlaz-iz-izvodjenja'],
      ['features/uzivo/javno', 'features/uzivo/izlaz-iz-izvodjenja'],
    ]) {
      it(`${feature} sme ${dozvoljen}`, async () => {
        const kod = `import * as X from '${dubina(feature)}${dozvoljen}';\nexport const y = X;\n`;
        assert.deepEqual(await poruke(feature, kod), []);
      });
    }

    it('shared/util/nazad je u zajedničkom spisku (čista funkcija, bez uvoza)', () => {
      assert.ok(JAVNO_DOZVOLJENO.includes('shared/util/nazad'));
    });

    for (const feature of ['features/nalog', 'features/upis']) {
      for (const dozvoljen of ['shared/util/indeks', 'shared/forms/indeks-polja']) {
        it(`indeks u tri dela: ${feature} sme ${dozvoljen}`, async () => {
          const kod = `import * as X from '${dubina(feature)}${dozvoljen}';\nexport const y = X;\n`;
          assert.deepEqual(await poruke(feature, kod), []);
        });
      }
    }

    it('stvarni fajlovi naloga uvoze samo dozvoljeno (stranica, korak, API)', async () => {
      const stranica = `import { ConfirmDialog } from '../../../shared/ui/confirm-dialog';\n` +
        `import { bezbednoNazad } from '../../../shared/util/nazad';\n` +
        `import { NalogApi } from '../data-access/nalog.api';\nimport { KodKorak } from '../ui/kod-korak.component';\n` +
        `export const y = [ConfirmDialog, bezbednoNazad, NalogApi, KodKorak];\n`;
      assert.deepEqual(await poruke('features/nalog', stranica, 'pages/nalog.page.ts'), []);
      const api = `import { LOCAL_ERRORS } from '../../../core/api/api-error';\nimport { API_URL } from '../../../core/api/api-url';\n` +
        `export const y = [LOCAL_ERRORS, API_URL];\n`;
      assert.deepEqual(await poruke('features/nalog', api, 'data-access/nalog.api.ts'), []);
    });

    for (const dodatak of DOZVOLJENO_PO_FEATURE['features/nalog']) {
      it(`upis ne sme da uvozi dodatak naloga ${dodatak}`, async () => {
        const m = await poruke('features/upis', `import * as X from '${dubina('features/upis')}${dodatak}';\nexport const y = X;\n`);
        assert.equal(m.length, 1, JSON.stringify(m));
      });
    }
  });

  describe('brza anketa (spec brze ankete 6.3): list i trake na javnim rutama, nastavnički deo ostaje zabranjen', () => {
    const uvozi = rel => {
      const izvor = require('node:fs').readFileSync(path.join(KORENI, rel), 'utf8');
      return [...izvor.matchAll(/^\s*import\b[^'"]*['"]([^'"]+)['"]/gm)].map(m => m[1]);
    };

    for (const [feature, dozvoljen] of [
      ['features/nalog', 'shared/util/ankete'],
      ['features/nalog', 'shared/ui/anketa-trake.component'],
      ['features/uzivo/javno', 'features/nalog/ui/anketa-list.component'],
    ]) {
      it(`${feature} sme ${dozvoljen}`, async () => {
        const kod = `import * as X from '${dubina(feature)}${dozvoljen}';\nexport const y = X;\n`;
        assert.deepEqual(await poruke(feature, kod), []);
      });
    }

    for (const [feature, zabranjen] of [
      ['features/nalog', 'features/ankete/data-access/ankete.api'],
      ['features/nalog', 'features/ankete/data-access/ankete-panel.store'],
      ['features/nalog', 'features/ankete/ui/otvori-anketu'],
      ['features/uzivo/javno', 'features/nalog/data-access/ankete-studenta.store'],
      ['features/uzivo/javno', 'features/nalog/data-access/ankete-studenta.api'],
      ['features/uzivo/javno', 'features/ankete/ui/anketa-projektor.component'],
      ['features/uzivo/javno', 'shared/util/ankete'],
      ['features/upis', 'features/nalog/ui/anketa-list.component'],
    ]) {
      it(`${feature} ne sme ${zabranjen}`, async () => {
        const m = await poruke(feature, `import * as X from '${dubina(feature)}${zabranjen}';\nexport const y = X;\n`);
        assert.equal(m.length, 1, JSON.stringify(m));
      });
    }

    it('shared/util/ankete uvozi samo shared/util/termin, a trake samo @angular/core i shared/util/ankete', () => {
      assert.deepEqual(uvozi('src/app/shared/util/ankete.ts'), ['./termin']);
      assert.deepEqual(uvozi('src/app/shared/ui/anketa-trake.component.ts'), ['@angular/core', '../util/ankete']);
    });

    it('API anketa studenta zove samo api/public/nalog/ankete', () => {
      const izvor = require('node:fs').readFileSync(path.join(KORENI, 'src/app/features/nalog/data-access/ankete-studenta.api.ts'), 'utf8');
      assert.match(izvor, /\$\{API_URL\}\/public\/nalog\/ankete`/);
      assert.doesNotMatch(izvor, /\$\{API_URL\}\/(?!public\/nalog\/ankete)/);
    });
  });

  describe('prijava na računaru (T21)', () => {
    const uvozi = rel => {
      const izvor = require('node:fs').readFileSync(path.join(KORENI, rel), 'utf8');
      return [...izvor.matchAll(/^\s*import\b[^'"]*['"]([^'"]+)['"]/gm)].map(m => m[1]);
    };

    it('shared/util/vrsta-uredjaja je u zajedničkom spisku', () => {
      assert.ok(JAVNO_DOZVOLJENO.includes('shared/util/vrsta-uredjaja'));
    });

    it('shared/util/vrsta-uredjaja uvozi samo @angular/core, @angular/common i core/pwa/instalacija.pravila', () => {
      const dozvoljeno = new Set(['@angular/core', '@angular/common', '../../core/pwa/instalacija.pravila']);
      const svi = uvozi('src/app/shared/util/vrsta-uredjaja.ts');
      assert.ok(svi.length > 0);
      assert.deepEqual(svi.filter(u => !dozvoljeno.has(u)), []);
    });

    it('core/pwa/instalacija.pravila (uvozi ga vrsta-uredjaja) nema nijedan uvoz', () => {
      const izvor = require('node:fs').readFileSync(path.join(KORENI, 'src/app/core/pwa/instalacija.pravila.ts'), 'utf8');
      assert.doesNotMatch(izvor, /^\s*import\b|\bimport\s*\(|\brequire\s*\(/m);
    });

    it('shared/ui/test-u-toku-kartica.component je u zajedničkom spisku', () => {
      // svaki javni feature sme da ga uvozi (petlja „ćuti za dozvoljen uvoz” gore), a `/prijava` nije javni feature
      assert.ok(JAVNO_DOZVOLJENO.includes('shared/ui/test-u-toku-kartica.component'));
    });

    it('kartica „Radiš test u učionici?” uvozi samo Angular, Material dugme, rxjs, api-url, api-error i vrsta-uredjaja', () => {
      const dozvoljeno = new Set([
        '@angular/core',
        '@angular/common',
        '@angular/common/http',
        '@angular/router',
        '@angular/material/button',
        'rxjs',
        '../../core/api/api-url',
        '../../core/api/api-error',
        '../util/vrsta-uredjaja',
      ]);
      const izvor = require('node:fs').readFileSync(path.join(KORENI, 'src/app/shared/ui/test-u-toku-kartica.component.ts'), 'utf8');
      const svi = uvozi('src/app/shared/ui/test-u-toku-kartica.component.ts');
      assert.ok(svi.length > 0);
      assert.deepEqual(svi.filter(u => !dozvoljeno.has(u)), []);
      assert.doesNotMatch(izvor, /\bimport\s*\(/);
    });

    it('kartica „Radiš test u učionici?” zove samo api/public/nalog/test-u-toku', () => {
      const izvor = require('node:fs').readFileSync(path.join(KORENI, 'src/app/shared/ui/test-u-toku-kartica.component.ts'), 'utf8');
      assert.match(izvor, /\$\{API_URL\}\/public\/nalog\/test-u-toku`/);
      assert.doesNotMatch(izvor, /\$\{API_URL\}\/(?!public\/nalog\/test-u-toku`)/);
    });
  });

  describe('features/uzivo/javno: formule u tekstu (faza 5, odluka 4)', () => {
    const javni = 'features/uzivo/javno/x.ts';
    /** Poruke pravila za uvoz iz `src/app/features/uzivo/javno/x.ts`. */
    const izJavnog = izvor => eslint.lintText(`import * as X from '${izvor}';\nexport const y = X;\n`, {
      filePath: path.join(KORENI, 'src/app', javni),
    }).then(([r]) => r.messages.filter(m => m.ruleId === RULE_ID));

    it('javno sme tekst-formule, ali ne formula-markup, formula-prikaz ni formula-ucitavanje', async () => {
      assert.deepEqual(await izJavnog('../ui/tekst-formule.component'), []);
      assert.deepEqual(await izJavnog('../ui/tekst-formule'), []);
      // fail-closed (Review Focus 2): put do mathlive/ssr ide samo kroz tekst-formule.component, nikad direktno
      for (const zabranjen of ['../ui/formula-markup', '../ui/formula-prikaz.component', '../ui/formula-ucitavanje']) {
        const m = await izJavnog(zabranjen);
        assert.equal(m.length, 1, `${zabranjen}: ${JSON.stringify(m)}`);
        assert.equal(m[0].messageId, 'zabranjen');
      }
    });

    it('tačno dve nove stavke za formule, bez modula formula-* faze 4', () => {
      const dodatak = DOZVOLJENO_PO_FEATURE['features/uzivo/javno'];
      assert.ok(dodatak.includes('features/uzivo/ui/tekst-formule.component'));
      assert.ok(dodatak.includes('features/uzivo/ui/tekst-formule'));
      assert.deepEqual(dodatak.filter(d => /\/formula-/.test(d)), []);
    });

    it('mathlive ostaje zabranjen i uz dozvoljenu komponentu (statički i dinamički)', async () => {
      const kod = `import { TekstFormuleComponent } from '../ui/tekst-formule.component';\n` +
        `export const y = [TekstFormuleComponent, () => import('mathlive/ssr'), () => import('mathlive')];\n`;
      const [r] = await eslint.lintText(kod, { filePath: path.join(KORENI, 'src/app', javni) });
      const m = r.messages.filter(x => x.ruleId === RULE_ID);
      assert.equal(m.length, 2, JSON.stringify(m));
      assert.ok(m.every(x => x.messageId === 'zabranjenPaket'), JSON.stringify(m));
    });
  });

  it('pdfjs-dist je zabranjen javnom delu', async () => {
    assert.ok(ZABRANJENI_PAKETI_JAVNO.includes('pdfjs-dist'));
    for (const feature of JAVNI_FEATURE) {
      for (const kod of [
        `import 'pdfjs-dist/legacy/build/pdf.mjs';\n`,
        `import * as P from 'pdfjs-dist';\nexport const y = P;\n`,
        `export const y = () => import('pdfjs-dist/legacy/build/pdf.mjs');\n`,
      ]) {
        const m = await poruke(feature, kod);
        assert.equal(m.length, 1, `${feature}: ${JSON.stringify(m)}`);
        assert.equal(m[0].messageId, 'zabranjenPaket');
      }
    }
  });

  it('pdfjs-dist je dozvoljen van javnih feature-a (uvoz PDF-a, faza 5)', async () => {
    const [r] = await eslint.lintText(`export const y = () => import('pdfjs-dist/legacy/build/pdf.mjs');\n`, {
      filePath: path.join(KORENI, 'src/app/features/uzivo/uvoz-pdf/test-nejavni.ts'),
    });
    assert.deepEqual(r.messages.filter(m => m.ruleId === RULE_ID), []);
  });

  it('fflate je dozvoljen van javnih feature-a (uvoz PPTX-a)', async () => {
    const [r] = await eslint.lintText(`import { unzipSync } from 'fflate';\nexport const y = unzipSync;\n`, {
      filePath: path.join(KORENI, 'src/app/features/uzivo/uvoz-pptx/test-nejavni.ts'),
    });
    assert.deepEqual(r.messages.filter(m => m.ruleId === RULE_ID), []);
  });

  const PAKETI_EDITORA = [
    'prosemirror-model', 'prosemirror-state', 'prosemirror-view', 'prosemirror-transform', 'prosemirror-commands',
    'prosemirror-keymap', 'prosemirror-history', 'mathlive',
  ];

  it('biblioteke editora platna su na spisku zabranjenih', () => {
    for (const paket of PAKETI_EDITORA) {
      assert.ok(ZABRANJENI_PAKETI_JAVNO.includes(paket), paket);
    }
  });

  it('obara prosemirror-view/dist/index.js u javnom feature-u (podputanja)', async () => {
    for (const feature of JAVNI_FEATURE) {
      const m = await poruke(feature, `import * as X from 'prosemirror-view/dist/index.js';\nexport const y = X;\n`);
      assert.equal(m.length, 1, JSON.stringify(m));
      assert.equal(m[0].messageId, 'zabranjenPaket');
    }
  });

  it('obara mathlive i mathlive/ssr u javnom feature-u (statički i dinamički uvoz)', async () => {
    for (const feature of JAVNI_FEATURE) {
      for (const kod of [
        `import { convertLatexToMarkup } from 'mathlive/ssr';\nexport const y = convertLatexToMarkup;\n`,
        `import { MathfieldElement } from 'mathlive';\nexport const y = MathfieldElement;\n`,
        `export const y = () => import('mathlive/ssr');\n`,
      ]) {
        const m = await poruke(feature, kod);
        assert.equal(m.length, 1, JSON.stringify(m));
        assert.equal(m[0].messageId, 'zabranjenPaket');
      }
    }
  });

  it('mathlive/ssr je dozvoljen van javnih feature-a (ui/formula-markup, projektor i editor)', async () => {
    const [r] = await eslint.lintText(`import { convertLatexToMarkup } from 'mathlive/ssr';\nexport const y = convertLatexToMarkup;\n`, {
      filePath: path.join(KORENI, 'src/app/features/uzivo/ui/test-nejavni.ts'),
    });
    assert.deepEqual(r.messages.filter(m => m.ruleId === RULE_ID), []);
  });

  it('prosemirror je dozvoljen van javnih feature-a (editor platna)', async () => {
    const kod = PAKETI_EDITORA.map((p, i) => `import * as P${i} from '${p}';`).join('\n') +
      `\nexport const y = [${PAKETI_EDITORA.map((_, i) => `P${i}`).join(', ')}];\n`;
    const [r] = await eslint.lintText(kod, {
      filePath: path.join(KORENI, 'src/app/features/uzivo/editor-platna/test-nejavni.ts'),
    });
    assert.deepEqual(r.messages.filter(m => m.ruleId === RULE_ID), []);
  });

  it('ne primenjuje pravilo van javnih feature-a (obim glob-a)', async () => {
    const [r] = await eslint.lintText(`import { X } from '${odStranice('core/state/reference.store')}';\nexport const y = X;\n`, {
      filePath: path.join(KORENI, 'src/app/features/domaci/pages/test-nejavni.ts'),
    });
    assert.deepEqual(r.messages.filter(m => m.ruleId === RULE_ID), []);
  });
});
