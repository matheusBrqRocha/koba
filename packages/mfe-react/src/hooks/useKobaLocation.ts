import { useEffect, useState } from 'react';
import { effectiveKobaUrl } from '@koba/contract';
import type { KobaLocation } from '../types/navigation.types';

const readLocation = (): KobaLocation => {
  const url = effectiveKobaUrl();
  return {
    pathname: url.pathname,
    search: url.search
  };
};

export const useKobaLocation = (): KobaLocation => {
  const [location, setLocation] = useState<KobaLocation>(readLocation);

  useEffect(() => {
    const syncLocation = () => setLocation(readLocation());
    window.addEventListener('popstate', syncLocation);
    window.addEventListener('single-spa:routing-event', syncLocation);
    return () => {
      window.removeEventListener('popstate', syncLocation);
      window.removeEventListener('single-spa:routing-event', syncLocation);
    };
  }, []);

  return location;
};
