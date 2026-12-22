import type { DensityTier } from '../types';

export function isMobileViewport(): boolean {
  return window.innerWidth <= 768 || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
}

export function getDensityScale(tier: DensityTier): number {
  const mobile = isMobileViewport();
  if (tier === 'gallery') {
    return mobile ? 0.34 : 0.42;
  }
  return mobile ? 0.85 : 1.0;
}
