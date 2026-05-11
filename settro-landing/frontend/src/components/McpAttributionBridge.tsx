import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import {
  extractAttributionFields,
  hasAnyAttribution,
  mergeFirstTouch,
  persistAttribution,
  readStoredAttribution,
} from '../lib/acquisition';

export default function McpAttributionBridge() {
  const location = useLocation();

  useEffect(() => {
    const incoming = extractAttributionFields(new URLSearchParams(location.search));
    if (!hasAnyAttribution(incoming)) {
      return;
    }

    const existing = readStoredAttribution();
    const next = mergeFirstTouch(existing, incoming);
    if (!next) {
      return;
    }

    persistAttribution(next);
  }, [location.pathname, location.search]);

  return null;
}

