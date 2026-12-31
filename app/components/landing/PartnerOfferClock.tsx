import {useEffect} from 'react';
import {
  isNewYearOfferWindow,
  NEW_YEAR_OFFER_END_MS,
  NEW_YEAR_OFFER_START_MS,
} from '~/lib/partner-new-year-offer';

/**
 * If a cached partner page crosses the New Year window boundary, reload so the
 * server can render the offer for the current time.
 */
export function PartnerOfferClock({offerNow}: {offerNow: string}) {
  useEffect(() => {
    const renderedInWindow = isNewYearOfferWindow(new Date(offerNow));
    const check = () => {
      const params = new URLSearchParams(window.location.search);
      const override = params.get('sgo_now');
      const host = window.location.hostname;
      const production =
        host === 'my.sogilitygo.com' || host === 'www.sogilitygo.com';
      const now =
        override && !production ? new Date(override) : new Date();
      if (Number.isNaN(now.getTime())) return;
      if (isNewYearOfferWindow(now) !== renderedInWindow) {
        window.location.reload();
      }
    };

    check();
    const timer = window.setInterval(check, 15000);
    const untilStart = NEW_YEAR_OFFER_START_MS - Date.now();
    const untilEnd = NEW_YEAR_OFFER_END_MS + 1000 - Date.now();
    const boundaryTimers = [untilStart, untilEnd]
      .filter((delay) => delay > 0 && delay < 24 * 60 * 60 * 1000)
      .map((delay) => window.setTimeout(check, delay + 250));

    return () => {
      window.clearInterval(timer);
      boundaryTimers.forEach((id) => window.clearTimeout(id));
    };
  }, [offerNow]);

  return null;
}
