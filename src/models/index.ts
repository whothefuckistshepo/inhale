import type { DensityTier, FigureRig, ModelId } from '../types';
import { createAndroidModel } from './AndroidModel';
import { createAutomatonModel } from './AutomatonModel';
import { createConstructModel } from './ConstructModel';
import { createHumanoidModel } from './HumanoidModel';
import { createWireframeModel } from './WireframeModel';

export function createFigureRig(id: ModelId, densityTier: DensityTier): FigureRig {
  switch (id) {
    case 'automaton':
      return createAutomatonModel(densityTier);
    case 'android':
      return createAndroidModel(densityTier);
    case 'humanoid':
      return createHumanoidModel(densityTier);
    case 'construct':
      return createConstructModel(densityTier);
    case 'wireframe':
      return createWireframeModel(densityTier);
  }
}
