import type { ModelId, ParaphernaliaId } from '../types';

const BASE = (inner: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

export const MODEL_ICONS: Record<ModelId, string> = {
  // Seraph: natural relaxed standing full-body human silhouette
  seraph: BASE(
    `<circle cx="12" cy="4.4" r="2"/>` +
    `<path d="M9.4 8.5h5.2l-0.8 5.5 1.1 7h-2.1L12 15.6 11.2 21H9.1l1.1-7z"/>` +
    `<path d="M9.4 8.8l-1.5 5.4"/>` +
    `<path d="M14.6 8.8l1.5 5.4"/>`
  ),
  // Automaton: OG sketch boxy robot with horizontal visor & twin chest chambers
  automaton: BASE(
    `<rect x="8.8" y="2.6" width="6.4" height="5" rx="0.9"/>` +
    `<line x1="10.2" y1="4.7" x2="13.8" y2="4.7"/>` +
    `<rect x="6.5" y="9.2" width="11" height="7.6" rx="1"/>` +
    `<rect x="8.5" y="10.9" width="2.5" height="3.2" rx="0.3"/>` +
    `<rect x="13" y="10.9" width="2.5" height="3.2" rx="0.3"/>` +
    `<line x1="9.4" y1="18.2" x2="9.4" y2="21.2"/>` +
    `<line x1="14.6" y1="18.2" x2="14.6" y2="21.2"/>`
  ),
  // Android: sculpted hourglass lady with orbital Saturn-ring brain
  android: BASE(
    `<circle cx="12" cy="5" r="2.2"/>` +
    `<ellipse cx="12" cy="5" rx="4.2" ry="1.1" transform="rotate(-14 12 5)"/>` +
    `<path d="M8.8 9.2c0 2 1.8 3.2 1.8 5s-2 3.2-1.8 6.4h6.4c.2-3.2-1.8-4.6-1.8-6.4s1.8-3 1.8-5z"/>`
  ),
  // Construct: domed smoked-crystal helmet + broad armored pauldrons
  construct: BASE(
    `<circle cx="12" cy="5.4" r="3"/>` +
    `<path d="M9.4 5.2c1.2-.8 4-.8 5.2 0"/>` +
    `<path d="M5.2 10.6h13.6l-1.5 6.8H6.7z"/>` +
    `<line x1="8" y1="12.6" x2="16" y2="12.6"/>` +
    `<line x1="8.3" y1="15" x2="15.7" y2="15"/>` +
    `<path d="M8.4 17.4h7.2v3.2H8.4z"/>`
  ),
  // Prism: faceted crystal diamond vessel & plinth
  prism: BASE(
    `<polygon points="12 2.4 15.2 5.2 12 8 8.8 5.2"/>` +
    `<polygon points="12 9 17.2 13.4 12 17.8 6.8 13.4"/>` +
    `<line x1="12" y1="9" x2="12" y2="17.8"/>` +
    `<polygon points="12 18.2 14.4 20.1 12 22 9.6 20.1"/>`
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
