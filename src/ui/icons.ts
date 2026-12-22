import type { ModelId, ParaphernaliaId } from '../types';

const BASE = (inner: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

export const MODEL_ICONS: Record<ModelId, string> = {
  // Sketch-faithful blocky automaton with horizontal visor & twin lung squares
  automaton: BASE(
    `<rect x="7.5" y="3" width="9" height="6" rx="1"/>` +
    `<line x1="9.5" y1="5.6" x2="14.5" y2="5.6"/>` +
    `<line x1="10.5" y1="9" x2="10.5" y2="11.5"/>` +
    `<line x1="13.5" y1="9" x2="13.5" y2="11.5"/>` +
    `<rect x="5" y="11.5" width="14" height="9.5" rx="1.2"/>` +
    `<rect x="8" y="14.2" width="3" height="4" rx="0.5"/>` +
    `<rect x="13" y="14.2" width="3" height="4" rx="0.5"/>`
  ),
  // Sleek liquid-glass contoured android
  android: BASE(
    `<ellipse cx="12" cy="6.2" rx="3.4" ry="4"/>` +
    `<path d="M5.5 20.5c0-4.2 2.4-7.2 6.5-7.2s6.5 3 6.5 7.2"/>` +
    `<circle cx="12" cy="6.2" r="1.1"/>`
  ),
  // Classical anatomical humanoid + ribcage lines
  humanoid: BASE(
    `<circle cx="12" cy="5.8" r="3.1"/>` +
    `<path d="M7 20.5v-5.2c0-2.6 2.1-4.3 5-4.3s5 1.7 5 4.3v5.2"/>` +
    `<path d="M9.5 14.5h5"/>` +
    `<path d="M9.2 17h5.6"/>` +
    `<line x1="12" y1="11" x2="12" y2="19.5"/>`
  ),
  // Broad heavy helmeted construct
  construct: BASE(
    `<path d="M8.5 8.5a3.5 3.5 0 0 1 7 0v1.2h-7z"/>` +
    `<line x1="8.8" y1="7" x2="15.2" y2="7"/>` +
    `<path d="M3.5 12.2l3.5-2.5h10l3.5 2.5v4.3l-2.5 1.5V21H6v-3l-2.5-1.5z"/>` +
    `<line x1="8.5" y1="14.5" x2="15.5" y2="14.5"/>`
  ),
  // Fractured faceted prism crystal
  wireframe: BASE(
    `<polygon points="12 2.5 19.5 9.5 16.2 21 7.8 21 4.5 9.5"/>` +
    `<polyline points="4.5 9.5 12 12.8 19.5 9.5"/>` +
    `<line x1="12" y1="2.5" x2="12" y2="21"/>`
  ),
};

export const PARAPHERNALIA_ICONS: Record<ParaphernaliaId, string> = {
  // Cigarette
  cigarette: BASE(
    `<rect x="3" y="13.5" width="15" height="3.6" rx="0.8"/>` +
    `<line x1="7.2" y1="13.5" x2="7.2" y2="17.1"/>` +
    `<line x1="18" y1="13.5" x2="18" y2="17.1"/>` +
    `<path d="M19.8 11.2c.9-1.2.1-2.5 1-3.8"/>` +
    `<path d="M21 15.3h.6"/>`
  ),
  // Disposable vape pod
  vape: BASE(
    `<rect x="8.5" y="6.5" width="7" height="14.5" rx="2.4"/>` +
    `<path d="M10.2 6.5V4.4a1.2 1.2 0 0 1 1.2-1.2h1.2a1.2 1.2 0 0 1 1.2 1.2v2.1"/>` +
    `<line x1="12" y1="13.2" x2="12" y2="16.4"/>`
  ),
  // Tapered joint / cone
  joint: BASE(
    `<path d="M4 16.8l14.6-6.2 1.3 3-14.9 4.5z"/>` +
    `<line x1="7.4" y1="15.4" x2="8.1" y2="17.2"/>` +
    `<path d="M19.5 8.5c1.1-1.3.2-2.7 1.2-4"/>`
  ),
  // Thick cigar with band
  cigar: BASE(
    `<rect x="2.8" y="11" width="16.8" height="5.8" rx="1.6"/>` +
    `<line x1="7.5" y1="11" x2="7.5" y2="16.8"/>` +
    `<line x1="10.2" y1="11" x2="10.2" y2="16.8"/>` +
    `<path d="M17.2 11v5.8"/>` +
    `<path d="M20.2 9.2c.8-1 .2-2.1 1-3.1"/>`
  ),
  // Glass beaker bong
  bong: BASE(
    `<path d="M9.8 3.5h4.4v7.6l3.9 7.6a1.8 1.8 0 0 1-1.6 2.6H7.5a1.8 1.8 0 0 1-1.6-2.6l3.9-7.6z"/>` +
    `<line x1="9" y1="3.5" x2="15" y2="3.5"/>` +
    `<line x1="15.8" y1="14.5" x2="19.6" y2="10.8"/>` +
    `<line x1="18.5" y1="9.7" x2="20.7" y2="11.9"/>` +
    `<path d="M7.6 17.5c2.2 1 6.6-1 8.8 0"/>`
  ),
};

export const UI_ICONS = {
  plus: BASE(`<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>`),
  gallery: BASE(
    `<rect x="3.5" y="7" width="4.4" height="10" rx="1"/>` +
    `<rect x="9.8" y="5" width="4.4" height="14" rx="1"/>` +
    `<rect x="16.1" y="7" width="4.4" height="10" rx="1"/>`
  ),
  solo: BASE(
    `<circle cx="12" cy="7.5" r="3"/>` +
    `<path d="M7 19.5v-3.2a5 5 0 0 1 10 0v3.2"/>`
  ),
  hit: BASE(
    `<path d="M12 3.2c1.4 3.4 4.8 5.2 4.8 9a4.8 4.8 0 0 1-9.6 0c0-2.4 1.3-4.1 2.6-5.5.3 1.4 1.3 2.1 2.2 2.1-.6-2 .1-3.9 0-5.6z"/>`
  ),
  reframe: BASE(
    `<path d="M4.5 9V5.5A1 1 0 0 1 5.5 4.5H9"/>` +
    `<path d="M15 4.5h3.5a1 1 0 0 1 1 1V9"/>` +
    `<path d="M19.5 15v3.5a1 1 0 0 1-1 1H15"/>` +
    `<path d="M9 19.5H5.5a1 1 0 0 1-1-1V15"/>` +
    `<circle cx="12" cy="12" r="2"/>`
  ),
  cleanse: BASE(
    `<path d="M12 3.5l1.6 5.2 5.2 1.6-5.2 1.6-1.6 5.2-1.6-5.2-5.2-1.6 5.2-1.6z"/>` +
    `<circle cx="18.2" cy="18.2" r="1"/>`
  ),
  soundOn: BASE(
    `<polygon points="11 5.5 6.5 9.2 3.5 9.2 3.5 14.8 6.5 14.8 11 18.5"/>` +
    `<path d="M15.2 8.8a4.5 4.5 0 0 1 0 6.4"/>` +
    `<path d="M18.2 6.2a8.2 8.2 0 0 1 0 11.6"/>`
  ),
  soundOff: BASE(
    `<polygon points="11 5.5 6.5 9.2 3.5 9.2 3.5 14.8 6.5 14.8 11 18.5"/>` +
    `<line x1="20.5" y1="9" x2="15" y2="15"/>` +
    `<line x1="15" y1="9" x2="20.5" y2="15"/>`
  ),
};
