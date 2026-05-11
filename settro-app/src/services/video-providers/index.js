import {
  AtlasSedeoVideoProvider,
  ATLAS_PROVIDER_NAME,
  CANONICAL_ATLAS_MODEL_ALIAS,
  CANONICAL_ATLAS_MODEL_ID,
} from './atlas-sedeo-provider.js';
import { KieVideoProvider, KIE_PROVIDER_NAME } from './kie-provider.js';
import {
  CANONICAL_REPLICATE_MODEL_ALIAS,
  CANONICAL_REPLICATE_MODEL_NAME,
  REPLICATE_PROVIDER_NAME,
  ReplicateSeedanceVideoProvider,
} from './replicate-seedance-provider.js';

export function createVideoProvider(providerName) {
  const normalizedProviderName = String(providerName || '').trim().toLowerCase();

  if (normalizedProviderName === ATLAS_PROVIDER_NAME) {
    return new AtlasSedeoVideoProvider();
  }

  if (normalizedProviderName === REPLICATE_PROVIDER_NAME) {
    return new ReplicateSeedanceVideoProvider();
  }

  if (normalizedProviderName === KIE_PROVIDER_NAME) {
    return new KieVideoProvider();
  }

  throw new Error(`Unsupported video provider: ${providerName || '<empty>'}`);
}

export {
  AtlasSedeoVideoProvider,
  ATLAS_PROVIDER_NAME,
  CANONICAL_ATLAS_MODEL_ALIAS,
  CANONICAL_ATLAS_MODEL_ID,
  KieVideoProvider,
  KIE_PROVIDER_NAME,
  CANONICAL_REPLICATE_MODEL_ALIAS,
  CANONICAL_REPLICATE_MODEL_NAME,
  REPLICATE_PROVIDER_NAME,
  ReplicateSeedanceVideoProvider,
};
