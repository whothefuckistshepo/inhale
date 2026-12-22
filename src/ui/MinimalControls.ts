import { MODEL_ORDER, PARAPHERNALIA_ORDER } from '../config/archetypes';
import type { ModelId, ParaphernaliaId, ViewMode } from '../types';
import { MODEL_ICONS, PARAPHERNALIA_ICONS, UI_ICONS } from './icons';

export interface ControlsCallbacks {
  onSelectModel: (id: ModelId) => void;
  onSelectParaphernalia: (id: ParaphernaliaId) => void;
  onToggleViewMode: () => void;
  onTriggerHit: () => void;
  onReframe: () => void;
  onCleanse: () => void;
  onToggleAudio: () => boolean;
}

type BranchKind = 'models' | 'paraphernalia' | null;

const R1 = 74;
const R2 = 148;
const L1_ANGLES_DEG = [156, 114, 66, 24];
const L2_ANGLES_DEG = [148, 119, 90, 61, 32];

// Coordinate center of SVG stem layer relative to root orb bottom-center
const STEM_W = 340;
const STEM_H = 224;
const HUB_X = STEM_W * 0.5;
const HUB_Y = STEM_H - 28;

function polarOffset(radius: number, deg: number): { x: number; y: number } {
  const rad = (deg * Math.PI) / 180;
  return {
    x: Math.cos(rad) * radius,
    y: -Math.sin(rad) * radius,
  };
}

/**
 * Stark monochrome mobile-first UI:
 * - Top-right: 3 whisper-thin outline circles (Reframe, Cleanse, Audio)
 * - Bottom-center: Stacked-Tree Radial Orb (+ -> Level 1 branch arc -> Level 2 stacked leaf arc)
 * Zero text, zero stats, guaranteed fit on 360px+ portrait phones.
 */
export class MinimalControls {
  private readonly topContainer: HTMLElement;
  private readonly orbContainer: HTMLElement;
  private readonly callbacks: ControlsCallbacks;

  private menuOpen = false;
  private activeBranch: BranchKind = null;
  private activeModel: ModelId = 'seraph';
  private activeProp: ParaphernaliaId = 'cigarette';
  private viewMode: ViewMode = 'solo';
  private soundOn = false;
  private hidden = false;
  private idleTimer = 0;

  private readonly hubBtn: HTMLButtonElement;
  private readonly stemSvg: SVGSVGElement;
  private readonly l1Buttons: HTMLButtonElement[] = [];
  private readonly modelLeafBtns: HTMLButtonElement[] = [];
  private readonly propLeafBtns: HTMLButtonElement[] = [];
  private readonly soundBtn: HTMLButtonElement;

  private readonly l1Coords = L1_ANGLES_DEG.map((deg) => polarOffset(R1, deg));
  private readonly l2Coords = L2_ANGLES_DEG.map((deg) => polarOffset(R2, deg));

  constructor(
    topContainer: HTMLElement,
    orbContainer: HTMLElement,
    callbacks: ControlsCallbacks
  ) {
    this.topContainer = topContainer;
    this.orbContainer = orbContainer;
    this.callbacks = callbacks;

    // 1. Top-right utility cluster
    const reframeBtn = this.makeUtilBtn('Reframe camera', UI_ICONS.reframe, () => {
      this.poke();
      this.callbacks.onReframe();
      navigator.vibrate?.(8);
    });
    const cleanseBtn = this.makeUtilBtn('Cleanse lungs', UI_ICONS.cleanse, () => {
      this.poke();
      this.callbacks.onCleanse();
      cleanseBtn.classList.remove('is-pulse');
      void cleanseBtn.offsetWidth;
      cleanseBtn.classList.add('is-pulse');
      navigator.vibrate?.(12);
    });
    this.soundBtn = this.makeUtilBtn('Toggle sound', UI_ICONS.soundOff, () => {
      this.poke();
      this.soundOn = this.callbacks.onToggleAudio();
      this.soundBtn.innerHTML = this.soundOn ? UI_ICONS.soundOn : UI_ICONS.soundOff;
      this.soundBtn.classList.toggle('is-active', this.soundOn);
      navigator.vibrate?.(8);
    });

    this.topContainer.append(reframeBtn, cleanseBtn, this.soundBtn);

    // 2. SVG hairline stem connector layer for stacked-tree visual continuity
    this.stemSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.stemSvg.classList.add('orb-stems');
    this.stemSvg.setAttribute('viewBox', `0 0 ${STEM_W} ${STEM_H}`);
    this.stemSvg.setAttribute('aria-hidden', 'true');
    this.orbContainer.appendChild(this.stemSvg);

    // 3. Level 2 stacked leaf orbs (Models)
    MODEL_ORDER.forEach((modelId, i) => {
      const btn = this.makeOrbBtn('orb-l2', MODEL_ICONS[modelId], `Model ${i + 1}`, () => {
        this.poke();
        this.callbacks.onSelectModel(modelId);
        navigator.vibrate?.(10);
        this.collapse();
      });
      btn.style.transitionDelay = `${i * 26}ms`;
      btn.dataset.model = modelId;
      this.modelLeafBtns.push(btn);
      this.orbContainer.appendChild(btn);
    });

    // 4. Level 2 stacked leaf orbs (Paraphernalia)
    PARAPHERNALIA_ORDER.forEach((propId, i) => {
      const btn = this.makeOrbBtn('orb-l2', PARAPHERNALIA_ICONS[propId], `Device ${i + 1}`, () => {
        this.poke();
        this.callbacks.onSelectParaphernalia(propId);
        navigator.vibrate?.(10);
        this.collapse();
      });
      btn.style.transitionDelay = `${i * 26}ms`;
      btn.dataset.prop = propId;
      this.propLeafBtns.push(btn);
      this.orbContainer.appendChild(btn);
    });

    // 5. Level 1 primary branch arc (Models, Paraphernalia, Gallery/Solo, Hit)
    const l1Specs: Array<{ label: string; icon: string; isBranch?: boolean; onClick: () => void }> = [
      {
        label: 'Models',
        icon: MODEL_ICONS[this.activeModel],
        isBranch: true,
        onClick: () => {
          this.poke();
          this.activeBranch = this.activeBranch === 'models' ? null : 'models';
          navigator.vibrate?.(8);
          this.renderTree();
        },
      },
      {
        label: 'Paraphernalia',
        icon: PARAPHERNALIA_ICONS[this.activeProp],
        isBranch: true,
        onClick: () => {
          this.poke();
          this.activeBranch = this.activeBranch === 'paraphernalia' ? null : 'paraphernalia';
          navigator.vibrate?.(8);
          this.renderTree();
        },
      },
      {
        label: 'Toggle gallery',
        icon: UI_ICONS.gallery,
        onClick: () => {
          this.poke();
          this.callbacks.onToggleViewMode();
          navigator.vibrate?.(12);
          this.collapse();
        },
      },
      {
        label: 'Take hit',
        icon: UI_ICONS.hit,
        onClick: () => {
          this.poke();
          this.callbacks.onTriggerHit();
          this.l1Buttons[3].classList.remove('is-pulse');
          void this.l1Buttons[3].offsetWidth;
          this.l1Buttons[3].classList.add('is-pulse');
          navigator.vibrate?.(14);
        },
      },
    ];

    l1Specs.forEach((spec, i) => {
      const btn = this.makeOrbBtn('orb-l1', spec.icon, spec.label, spec.onClick);
      btn.style.transitionDelay = `${i * 28}ms`;
      if (spec.isBranch) {
        btn.classList.add('has-branch');
      }
      this.l1Buttons.push(btn);
      this.orbContainer.appendChild(btn);
    });

    // 6. Level 0 Root Hub (+)
    this.hubBtn = document.createElement('button');
    this.hubBtn.type = 'button';
    this.hubBtn.className = 'orb-hub';
    this.hubBtn.setAttribute('aria-label', 'Open sculpture menu');
    this.hubBtn.setAttribute('aria-expanded', 'false');
    this.hubBtn.innerHTML = UI_ICONS.plus;
    this.hubBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.poke();
      if (this.menuOpen) {
        this.collapse();
      } else {
        this.menuOpen = true;
        this.activeBranch = null;
        this.renderTree();
      }
      navigator.vibrate?.(10);
    });
    this.orbContainer.appendChild(this.hubBtn);

    // Close menu when tapping empty canvas area outside orb
    document.addEventListener('pointerdown', (e) => {
      if (!this.menuOpen) return;
      const target = e.target as Node | null;
      if (target && !this.orbContainer.contains(target) && !this.topContainer.contains(target)) {
        this.collapse();
      }
    });

    this.renderTree();
    this.resetIdleTimer();
  }

  private makeUtilBtn(aria: string, iconSvg: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'util-orb';
    btn.setAttribute('aria-label', aria);
    btn.innerHTML = iconSvg;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
    return btn;
  }

  private makeOrbBtn(
    tierClass: string,
    iconSvg: string,
    aria: string,
    onClick: () => void
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `orb-node ${tierClass}`;
    btn.setAttribute('aria-label', aria);
    btn.innerHTML = iconSvg;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
    return btn;
  }

  public syncState(model: ModelId, prop: ParaphernaliaId, viewMode: ViewMode): void {
    this.activeModel = model;
    this.activeProp = prop;
    this.viewMode = viewMode;
    this.renderTree();
  }

  public collapse(): void {
    this.menuOpen = false;
    this.activeBranch = null;
    this.renderTree();
  }

  public toggleHidden(): void {
    this.hidden = !this.hidden;
    this.topContainer.classList.toggle('is-hidden', this.hidden);
    this.orbContainer.classList.toggle('is-hidden', this.hidden);
  }

  public setOpeningQuiet(quiet: boolean): void {
    this.topContainer.classList.toggle('is-opening', quiet);
    this.orbContainer.classList.toggle('is-opening', quiet);
  }

  public poke(): void {
    this.topContainer.classList.remove('is-idle');
    this.orbContainer.classList.remove('is-idle');
    this.resetIdleTimer();
  }

  private resetIdleTimer(): void {
    window.clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(() => {
      if (!this.menuOpen) {
        this.topContainer.classList.add('is-idle');
        this.orbContainer.classList.add('is-idle');
      }
    }, 4500);
  }

  private renderStems(): void {
    if (!this.menuOpen) {
      this.stemSvg.innerHTML = '';
      return;
    }

    const parts: string[] = [];

    // Root -> Level 1 branch stems
    this.l1Coords.forEach((pt, idx) => {
      const isActiveBranch =
        (idx === 0 && this.activeBranch === 'models') ||
        (idx === 1 && this.activeBranch === 'paraphernalia');
      const opacity = isActiveBranch ? 0.56 : 0.2;
      const strokeW = isActiveBranch ? 1.35 : 1.0;
      parts.push(
        `<line x1="${HUB_X}" y1="${HUB_Y}" x2="${HUB_X + pt.x}" y2="${HUB_Y + pt.y}" stroke="rgba(255,255,255,${opacity})" stroke-width="${strokeW}" />`
      );
    });

    // Active Level 1 branch -> Level 2 stacked leaf stems
    if (this.activeBranch !== null) {
      const parentIdx = this.activeBranch === 'models' ? 0 : 1;
      const parent = this.l1Coords[parentIdx];
      const px = HUB_X + parent.x;
      const py = HUB_Y + parent.y;

      this.l2Coords.forEach((pt) => {
        const lx = HUB_X + pt.x;
        const ly = HUB_Y + pt.y;
        const cy = (py + ly) * 0.5 - 6;
        parts.push(
          `<path d="M ${px} ${py} Q ${px} ${cy} ${lx} ${ly}" fill="none" stroke="rgba(255,255,255,0.24)" stroke-width="1" />`
        );
      });
    }

    this.stemSvg.innerHTML = parts.join('');
  }

  private renderTree(): void {
    this.orbContainer.classList.toggle('is-open', this.menuOpen);
    this.orbContainer.classList.toggle('has-l2', this.menuOpen && this.activeBranch !== null);
    this.hubBtn.setAttribute('aria-expanded', String(this.menuOpen));

    // Update branch preview icons to match active selections
    this.l1Buttons[0].innerHTML = MODEL_ICONS[this.activeModel];
    this.l1Buttons[1].innerHTML = PARAPHERNALIA_ICONS[this.activeProp];
    this.l1Buttons[2].innerHTML = this.viewMode === 'gallery' ? UI_ICONS.solo : UI_ICONS.gallery;

    this.l1Buttons[0].classList.toggle('is-active', this.activeBranch === 'models');
    this.l1Buttons[1].classList.toggle('is-active', this.activeBranch === 'paraphernalia');
    this.l1Buttons[2].classList.toggle('is-active', this.viewMode === 'gallery');

    // Position Level 1 orbs
    this.l1Buttons.forEach((btn, i) => {
      const pt = this.l1Coords[i];
      if (this.menuOpen) {
        btn.style.transform = `translate3d(${pt.x}px, ${pt.y}px, 0) scale(1)`;
        btn.style.opacity = this.activeBranch !== null && i > 1 ? '0.42' : '1';
        btn.style.pointerEvents = 'auto';
        btn.tabIndex = 0;
      } else {
        btn.style.transform = 'translate3d(0px, 0px, 0) scale(0.35)';
        btn.style.opacity = '0';
        btn.style.pointerEvents = 'none';
        btn.tabIndex = -1;
      }
    });

    // Position Level 2 stacked leaf orbs (Models)
    const showModels = this.menuOpen && this.activeBranch === 'models';
    this.modelLeafBtns.forEach((btn, i) => {
      const pt = this.l2Coords[i];
      const modelId = MODEL_ORDER[i];
      btn.classList.toggle('is-selected', modelId === this.activeModel && this.viewMode === 'solo');
      if (showModels) {
        btn.style.transform = `translate3d(${pt.x}px, ${pt.y}px, 0) scale(1)`;
        btn.style.opacity = '1';
        btn.style.pointerEvents = 'auto';
        btn.tabIndex = 0;
      } else {
        const origin = this.l1Coords[0];
        btn.style.transform = `translate3d(${origin.x}px, ${origin.y}px, 0) scale(0.25)`;
        btn.style.opacity = '0';
        btn.style.pointerEvents = 'none';
        btn.tabIndex = -1;
      }
    });

    // Position Level 2 stacked leaf orbs (Paraphernalia)
    const showProps = this.menuOpen && this.activeBranch === 'paraphernalia';
    this.propLeafBtns.forEach((btn, i) => {
      const pt = this.l2Coords[i];
      const propId = PARAPHERNALIA_ORDER[i];
      btn.classList.toggle('is-selected', propId === this.activeProp && this.viewMode === 'solo');
      if (showProps) {
        btn.style.transform = `translate3d(${pt.x}px, ${pt.y}px, 0) scale(1)`;
        btn.style.opacity = '1';
        btn.style.pointerEvents = 'auto';
        btn.tabIndex = 0;
      } else {
        const origin = this.l1Coords[1];
        btn.style.transform = `translate3d(${origin.x}px, ${origin.y}px, 0) scale(0.25)`;
        btn.style.opacity = '0';
        btn.style.pointerEvents = 'none';
        btn.tabIndex = -1;
      }
    });

    this.renderStems();
  }
}
