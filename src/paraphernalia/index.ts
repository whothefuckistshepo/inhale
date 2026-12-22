import type { DensityTier, ParaphernaliaId, ParaphernaliaRig } from '../types';
import { createBongProp } from './BongProp';
import { createCigarProp } from './CigarProp';
import { createCigaretteProp } from './CigaretteProp';
import { createJointProp } from './JointProp';
import { createVapeProp } from './VapeProp';

export function createParaphernaliaRig(
  id: ParaphernaliaId,
  densityTier: DensityTier
): ParaphernaliaRig {
  switch (id) {
    case 'cigarette':
      return createCigaretteProp(densityTier);
    case 'vape':
      return createVapeProp(densityTier);
    case 'joint':
      return createJointProp(densityTier);
    case 'cigar':
      return createCigarProp(densityTier);
    case 'bong':
      return createBongProp(densityTier);
  }
}
