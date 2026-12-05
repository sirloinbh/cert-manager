import { useOnline } from '../../lib/use-online';
import { AlertBanner } from '../ui/alert-banner';

/** Shown at the top of the page while the browser is offline. Saves are paused (see SaveButton) until it is back. */
export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <AlertBanner data-slot="offline-banner">
      You are offline. You can read what is already loaded, but saving is paused until the
      connection is back.
    </AlertBanner>
  );
}
