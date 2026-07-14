import { useEffect, useState } from 'react';
import type { KobaLocation } from '../types/navigation.types';

const readLocation = (): KobaLocation => ({
  pathname: window.location.pathname,
  search: window.location.search
});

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
