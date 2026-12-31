import {useAnalytics} from '@shopify/hydrogen';
import {useEffect, useRef} from 'react';
import {useLocation} from 'react-router';
import {getPartnerEventAttribution} from '~/lib/partner-attribution';

/**
 * GA4 + Google Ads + Meta Pixel for the landing pages.
 *
 * The GA4/Meta IDs are the SAME accounts the main store uses (pulled from the
 * Shopify Google & YouTube / Facebook & Instagram channels). The Shopify channel
 * pixels only fire on the Online Store (Liquid) — this headless Hydrogen app
 * needs them wired manually so landing traffic + events land in the same accounts.
 *
 * All third-party domains are allow-listed in the CSP (app/entry.server.tsx) —
 * without that they are silently blocked.
 * Cross-domain linker passes the GA client id to the checkout on www.sogilitygo.com.
 */
// GA4 on this page. Do not send my.sogilitygo.com hits to G-NKRXX9ER4G
// (old Parents Landing Page stream). That stream is in the same GA4 property
// as G-Z5TKEJ2G70, so keeping both double-counts visits (Josh, 30 Dec 2026).
//
// G-Z5TKEJ2070 is a misspelled id. Do not load, configure, or send hits to it.
// The only GA4 destination is G-Z5TKEJ2G70. gtag/js?id=G-Z5TKEJ2G70 still
// returns 404 (checked 31 Dec 2026), and a bare gtag/js request returns an
// empty container, so the shared Google tag library is loaded with the Google
// Ads id. That loader does not configure GA4. G-Z5TKEJ2G70 is configured next,
// then gtag/destination for that id sends page_view once. Other GA4 events are
// sent once to G-Z5TKEJ2G70, queued if the destination is not ready yet.
const GA4_SOGILITYGO_STREAM_ID = 'G-Z5TKEJ2G70';
/**
 * Google Ads (Invisibly, Jul 2026). Deliberately shares the single gtag.js loader
 * below: their instructions say "don't add more than one Google tag to each page",
 * and gtag.js is already loaded here for GA4 — so this is an extra config, not a
 * second loader.
 */
const GOOGLE_ADS_ID = 'AW-18109223824';
const META_PIXEL_ID = '1654787059166470';
const CLARITY_PROJECT_ID = 'wp2szjohzu';
const LINKER_DOMAINS = [
  'my.sogilitygo.com',
  'www.sogilitygo.com',
  'sogilitygo.com',
];

type ClarityFunction = ((...args: unknown[]) => void) & {q?: unknown[][]};

type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  fbq?: ((...args: unknown[]) => void) & {
    callMethod?: (...args: unknown[]) => void;
    queue?: unknown[];
    loaded?: boolean;
    version?: string;
    push?: unknown;
  };
  _fbq?: unknown;
  clarity?: ClarityFunction;
};

/** Loads GA4 + Meta Pixel once and fires the initial PageView. */
export function Analytics() {
  const location = useLocation();
  const lastPath = useRef<string | null>(null);

  useEffect(() => {
    const w = window as AnalyticsWindow;

    // --- GA4 (gtag.js) ---
    if (!w.gtag) {
      const s = document.createElement('script');
      s.async = true;
      // gtag/js for G-Z5TKEJ2G70 404s. Load the shared Google tag library with
      // the Ads id so GA4 and Ads still initialize, without requesting 2070.
      s.src = `https://www.googletagmanager.com/gtag/js?id=${GOOGLE_ADS_ID}`;
      document.head.appendChild(s);

      w.dataLayer = w.dataLayer || [];
      const rawGtag = function gtag(..._args: unknown[]) {
        // gtag.js expects Arguments objects on the dataLayer, not arrays.
        // eslint-disable-next-line prefer-rest-params
        w.dataLayer!.push(arguments);
      };
      let mainStreamReady = false;
      const queuedEvents: Array<[string, Record<string, unknown>]> = [];
      w.gtag = (...args: unknown[]) => {
        rawGtag(...args);
        const [command, eventName, eventParams] = args;
        if (command === 'event' && typeof eventName === 'string') {
          const params =
            eventParams && typeof eventParams === 'object'
              ? (eventParams as Record<string, unknown>)
              : {};
          // The Ads loader does not deliver later events to G-Z5TKEJ2G70.
          // Send each GA4 event once, after the destination is ready.
          if (mainStreamReady) {
            rawGtag('event', eventName, {
              ...params,
              send_to: GA4_SOGILITYGO_STREAM_ID,
              transport_type: 'beacon',
            });
          } else {
            queuedEvents.push([eventName, params]);
          }
        }
      };
      w.gtag('js', new Date());
      // Only GA4 destination. send_page_view false so destination load sends it once.
      w.gtag('config', GA4_SOGILITYGO_STREAM_ID, {
        linker: {domains: LINKER_DOMAINS},
        send_page_view: false,
      });
      const dest = document.createElement('script');
      dest.async = true;
      dest.src = `https://www.googletagmanager.com/gtag/destination?id=${GA4_SOGILITYGO_STREAM_ID}`;
      dest.onload = () => {
        mainStreamReady = true;
        rawGtag('event', 'page_view', {
          send_to: GA4_SOGILITYGO_STREAM_ID,
          transport_type: 'beacon',
        });
        // Custom events fired before the destination loaded, such as
        // partner_page_view, are sent once when the destination finishes loading.
        for (const [eventName, params] of queuedEvents) {
          rawGtag('event', eventName, {
            ...params,
            send_to: GA4_SOGILITYGO_STREAM_ID,
            transport_type: 'beacon',
          });
        }
        queuedEvents.length = 0;
      };
      document.head.appendChild(dest);
      // Google Ads — same loader, extra config (one Google tag per page).
      w.gtag('config', GOOGLE_ADS_ID);
    }

    // --- Meta Pixel (fbevents.js) ---
    if (!w.fbq) {
      /* eslint-disable @typescript-eslint/no-unused-expressions, prefer-spread, prefer-rest-params */
      (function (f: any, b: any, e: any, v: any, n?: any, t?: any, s?: any) {
        if (f.fbq) return;
        n = f.fbq = function () {
          n.callMethod
            ? n.callMethod.apply(n, arguments)
            : n.queue.push(arguments);
        };
        if (!f._fbq) f._fbq = n;
        n.push = n;
        n.loaded = !0;
        n.version = '2.0';
        n.queue = [];
        t = b.createElement(e);
        t.async = !0;
        t.src = v;
        s = b.getElementsByTagName(e)[0];
        s.parentNode.insertBefore(t, s);
      })(
        window,
        document,
        'script',
        'https://connect.facebook.net/en_US/fbevents.js',
      );
      /* eslint-enable @typescript-eslint/no-unused-expressions, prefer-spread, prefer-rest-params */
      w.fbq!('init', META_PIXEL_ID);
      w.fbq!('track', 'PageView');
    }
  }, []);

  useEffect(() => {
    const path = `${location.pathname}${location.search}`;
    if (lastPath.current === null) {
      lastPath.current = path;
      return;
    }
    if (lastPath.current === path) return;
    lastPath.current = path;
    const w = window as AnalyticsWindow;
    w.gtag?.('event', 'page_view', {
      page_path: location.pathname,
      page_location: window.location.href,
    });
  }, [location.pathname, location.search]);

  return null;
}

/**
 * Microsoft Clarity project shared with the Shopify Online Store. Mounted in
 * PageLayout so every Hydrogen route, including partner pages, is recorded.
 * ConsentV2 mirrors Shopify's analytics and marketing consent choices.
 */
export function ClarityTracking() {
  const {customerPrivacy} = useAnalytics();

  useEffect(() => {
    const w = window as AnalyticsWindow;

    if (!w.clarity) {
      const clarity = ((...args: unknown[]) => {
        (clarity.q = clarity.q || []).push(args);
      }) as ClarityFunction;
      w.clarity = clarity;
    }

    if (!document.getElementById('clarity-tracking-script')) {
      const script = document.createElement('script');
      script.id = 'clarity-tracking-script';
      script.async = true;
      script.src = `https://www.clarity.ms/tag/${CLARITY_PROJECT_ID}`;
      document.head.appendChild(script);
    }

    const syncConsent = () => {
      if (!customerPrivacy) return;
      w.clarity?.('consentv2', {
        ad_Storage: customerPrivacy.marketingAllowed() ? 'granted' : 'denied',
        analytics_Storage: customerPrivacy.analyticsProcessingAllowed()
          ? 'granted'
          : 'denied',
      });
    };

    syncConsent();
    document.addEventListener('visitorConsentCollected', syncConsent);
    return () => {
      document.removeEventListener('visitorConsentCollected', syncConsent);
    };
  }, [customerPrivacy]);

  return null;
}

/** Record a partner landing-page visit with stable partner dimensions. */
export function PartnerAnalytics({
  partnerHandle,
  partnerName,
  discountCode,
}: {
  partnerHandle: string;
  partnerName: string;
  discountCode: string;
}) {
  useEffect(() => {
    const w = window as AnalyticsWindow;
    const attribution = getPartnerEventAttribution();
    const properties = {
      partner_handle: partnerHandle,
      partner_name: partnerName,
      coupon: discountCode,
      page_path: window.location.pathname,
      ...attribution,
    };

    w.gtag?.('event', 'partner_page_view', properties);
    w.fbq?.('trackCustom', 'PartnerPageView', properties);
  }, [discountCode, partnerHandle, partnerName]);

  return null;
}

/**
 * HubSpot tracking code (portal 243986947, na2 region). Added per Sogility
 * request (Josh, Jul 2026) so my.sogilitygo.com traffic lands in HubSpot
 * analytics. The hs-scripts.com loader pulls in HubSpot's analytics /
 * cookie-banner / collected-forms scripts and beacons to *.hubspot.com /
 * *.hubapi.com — all allow-listed in the CSP (app/entry.server.tsx), else they
 * are silently blocked. Mounted in PageLayout so it loads on every route
 * (home + partner pages), not just the landing index like Analytics above.
 */
const HUBSPOT_LOADER_SRC = 'https://js-na2.hs-scripts.com/243986947.js';

export function HubSpotTracking() {
  useEffect(() => {
    if (document.getElementById('hs-script-loader')) return;
    const s = document.createElement('script');
    s.type = 'text/javascript';
    s.id = 'hs-script-loader';
    s.async = true;
    s.defer = true;
    s.src = HUBSPOT_LOADER_SRC;
    document.body.appendChild(s);
  }, []);

  return null;
}

/**
 * Fire a "begin checkout" conversion event in GA4 + Meta when a Buy button is
 * clicked. Best-effort and non-blocking — navigation to checkout proceeds.
 */
export function trackBeginCheckout(params: {
  tierName: string;
  valueUSD: number;
  variantId?: string;
  partnerHandle?: string;
  partnerName?: string;
  discountCode?: string;
}) {
  const {
    tierName,
    valueUSD,
    variantId,
    partnerHandle,
    partnerName,
    discountCode,
  } = params;
  const w = window as AnalyticsWindow;
  const itemId = variantId ?? tierName;
  const partnerProperties = partnerHandle
    ? {
        partner_handle: partnerHandle,
        partner_name: partnerName,
        coupon: discountCode,
        ...getPartnerEventAttribution(),
      }
    : {};

  if (partnerHandle) {
    w.gtag?.('event', 'partner_offer_click', {
      tier_name: tierName,
      item_id: itemId,
      value: valueUSD,
      currency: 'USD',
      ...partnerProperties,
    });
    w.fbq?.('trackCustom', 'PartnerOfferClick', {
      tier_name: tierName,
      content_id: itemId,
      value: valueUSD,
      currency: 'USD',
      ...partnerProperties,
    });
  }

  w.gtag?.('event', 'begin_checkout', {
    currency: 'USD',
    value: valueUSD,
    coupon: discountCode,
    ...partnerProperties,
    items: [
      {
        item_id: itemId,
        item_name: `Rebound IQ ${tierName}`,
        price: valueUSD,
        quantity: 1,
        coupon: discountCode,
      },
    ],
  });

  w.fbq?.('track', 'InitiateCheckout', {
    currency: 'USD',
    value: valueUSD,
    content_ids: [itemId],
    content_type: 'product',
    num_items: 1,
    ...partnerProperties,
  });
}

/**
 * Buy links navigate away immediately, which can cancel the GA4 hit.
 * Hold same-tab checkout navigation briefly so begin_checkout can send.
 */
export function trackBeginCheckoutAndContinue(
  event: {
    preventDefault: () => void;
    currentTarget: HTMLAnchorElement;
    metaKey: boolean;
    ctrlKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
    button: number;
  },
  params: Parameters<typeof trackBeginCheckout>[0],
) {
  trackBeginCheckout(params);
  if (
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    event.button !== 0 ||
    event.currentTarget.target === '_blank'
  ) {
    return;
  }
  const href = event.currentTarget.href;
  if (!href) return;
  event.preventDefault();
  window.setTimeout(() => {
    window.location.assign(href);
  }, 1500);
}
