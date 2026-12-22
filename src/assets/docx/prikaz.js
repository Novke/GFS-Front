/*
 * Crta `.docx` unutar izolovanog okvira (`iframe sandbox="allow-scripts"`, bez `allow-same-origin`): tuđ dokument nema pristup sesiji,
 * kolačićima ni strani aplikacije. Pravi ga `shared/ui/fajl-test/dokument-prikaz.ts`; razgovor je samo porukama:
 *   okvir -> strana  { gfsDocx: 'spreman' | 'nacrtan' | 'greska' }
 *   strana -> okvir  { gfsDocx: 'crtaj', sadrzaj: ArrayBuffer }
 */
(function () {
  'use strict';
  const RAZMAK = 24;
  const papir = document.getElementById('papir');
  const javi = tip => parent.postMessage({ gfsDocx: tip }, '*');

  /** Strana A4 staje u širinu okvira; nikad se ne uvećava preko stvarne veličine. */
  function uklopi() {
    papir.style.zoom = '1';
    const strana = Math.max(0, ...[...papir.querySelectorAll('section')].map(s => s.offsetWidth));
    const sirina = document.documentElement.clientWidth - RAZMAK;
    if (strana > 0 && sirina > 0) papir.style.zoom = String(Math.min(1, Math.max(0.2, sirina / strana)));
  }

  /**
   * Slika ispred ili iza teksta (`wrapNone`): `docx-preview` joj ostavi mesto u redu, pa pukne pasus i slika ode udesno. Kao u Wordu, slika se
   * meri od svog pasusa i ne pomera tekst.
   */
  function oslobodiSlike() {
    for (const d of papir.querySelectorAll('p div')) {
      const pasus = d.closest('p');
      if (d.style.width !== '0px' || d.style.height !== '0px' || !pasus) continue;
      d.style.position = 'absolute';
      if (!pasus.style.position) pasus.style.position = 'relative';
    }
  }

  async function crtaj(sadrzaj) {
    try {
      await window.docx.renderAsync(sadrzaj, papir, document.getElementById('stil'), {
        className: 'docx', inWrapper: false, ignoreFonts: true, breakPages: true, ignoreLastRenderedPageBreak: false,
        useBase64URL: true, renderAltChunks: false, renderChanges: false, renderComments: false,
      });
      oslobodiSlike();
      uklopi();
      let sirina = window.innerWidth;
      window.addEventListener('resize', () => {
        if (window.innerWidth !== sirina) {
          sirina = window.innerWidth;
          uklopi();
        }
      });
      javi('nacrtan');
    } catch {
      javi('greska');
    }
  }

  // veze: samo unutar dokumenta (sadržaj); osnovna adresa okvira je adresa aplikacije, pa pregledač ne sme sam da ih prati
  document.addEventListener('click', e => {
    const veza = e.target instanceof Element ? e.target.closest('a') : null;
    if (!veza) return;
    e.preventDefault();
    const cilj = veza.getAttribute('href') || '';
    if (cilj.startsWith('#')) document.getElementById(cilj.slice(1))?.scrollIntoView({ block: 'start' });
  });

  let nacrtano = false;
  window.addEventListener('message', e => {
    if (nacrtano || e.source !== parent || !e.data || e.data.gfsDocx !== 'crtaj') return;
    nacrtano = true;
    crtaj(e.data.sadrzaj);
  });
  if (window.docx) javi('spreman');
  else javi('greska');
})();
