import './styles/main.css';
import { AmbientFoley } from './audio/AmbientFoley';
import { MODEL_ORDER, PARAPHERNALIA_ORDER } from './config/archetypes';
import { StageManager } from './scene/StageManager';
import { MinimalControls } from './ui/MinimalControls';

function bootstrap(): void {
  const canvas = document.getElementById('sculpture-canvas') as HTMLCanvasElement | null;
  const topActions = document.getElementById('top-actions');
  const orbMenu = document.getElementById('orb-menu');

  if (!canvas || !topActions || !orbMenu) {
    throw new Error('Missing required sculpture DOM containers');
  }

  const audio = new AmbientFoley();
  const loaderEl = document.getElementById('loader-ring');
  let controls: MinimalControls;

  const stage = new StageManager(canvas, {
    onSelectFromGallery: () => {
      syncControls();
    },
    onUserInteract: () => {
      controls?.poke();
    },
    onReady: () => {
      loaderEl?.classList.add('is-done');
    },
    onOpeningStateChange: (isOpening) => {
      controls?.setOpeningQuiet(isOpening);
    },
  });

  const syncControls = () => {
    controls.syncState(
      stage.getActiveModel(),
      stage.getActiveParaphernalia(),
      stage.getViewMode()
    );
  };

  controls = new MinimalControls(topActions, orbMenu, {
    onSelectModel: (modelId) => {
      stage.setModel(modelId);
      syncControls();
    },
    onSelectParaphernalia: (propId) => {
      stage.setParaphernalia(propId);
      syncControls();
    },
    onToggleViewMode: () => {
      stage.setViewMode(stage.getViewMode() === 'solo' ? 'gallery' : 'solo');
      syncControls();
    },
    onTriggerHit: () => {
      stage.triggerHit();
    },
    onReframe: () => {
      stage.reframe();
    },
    onCleanse: () => {
      stage.resetWear();
    },
    onToggleAudio: () => audio.toggle(),
  });

  syncControls();

  const handleResize = () => {
    stage.resize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', handleResize);
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(handleResize);
    ro.observe(document.documentElement);
  }

  window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    controls.poke();

    if (key >= '1' && key <= '5') {
      const id = MODEL_ORDER[Number(key) - 1];
      if (id) {
        stage.setModel(id);
        syncControls();
      }
      return;
    }

    const propKeyIdx = ['q', 'w', 'e', 'r', 't'].indexOf(key);
    if (propKeyIdx !== -1 && !e.metaKey && !e.ctrlKey) {
      if (key === 'r' && e.shiftKey) {
        stage.reframe();
        return;
      }
      const propId = PARAPHERNALIA_ORDER[propKeyIdx];
      if (propId) {
        stage.setParaphernalia(propId);
        syncControls();
      }
      return;
    }

    if (key === 'g') {
      stage.setViewMode(stage.getViewMode() === 'solo' ? 'gallery' : 'solo');
      syncControls();
    } else if (key === ' ') {
      e.preventDefault();
      stage.triggerHit();
    } else if (key === 'x') {
      stage.resetWear();
    } else if (key === 'm') {
      audio.toggle();
    } else if (key === 'h') {
      controls.toggleHidden();
    } else if (key === 'escape') {
      controls.collapse();
    }
  });

  let lastTime = performance.now();
  const tick = (now: number) => {
    const rawDt = (now - lastTime) * 0.001;
    lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.08);

    const state = stage.updateAndRender(dt);
    if (state) {
      audio.update(state, stage.getActiveParaphernalia(), dt);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

bootstrap();
