import {pageMeta} from '~/lib/seo';
import {data, useLoaderData, type LinksFunction} from 'react-router';
import type {Route} from './+types/partners.$handle';
import type {CheckoutMap} from '~/components/landing/sections';
import {Analytics, PartnerAnalytics} from '~/components/landing/analytics';
import {StickyMobileCTA} from '~/components/landing/StickyCTA';
import {PartnerHero} from '~/components/landing/PartnerHero';
import {PartnerOffer} from '~/components/landing/PartnerOffer';
import {PartnerExperience} from '~/components/landing/PartnerExperience';
import {
  getPartner,
  getPartnerAudienceOverride,
  getPartnerLogoOverride,
  type PartnerData,
} from '~/data/partners';
import {
  applyNewYearPartnerOffer,
  isNewYearOfferWindow,
  resolveOfferClock,
  secondsUntilOfferBoundary,
} from '~/lib/partner-new-year-offer';
import {PartnerOfferClock} from '~/components/landing/PartnerOfferClock';

export const links: LinksFunction = () => [
  {
    rel: 'preload',
    as: 'image',
    href: '/landing/hero-960.webp',
    imageSrcSet:
      '/landing/hero-960.webp 960w, /landing/hero-1280.webp 1280w, /landing/hero-1920.webp 1920w',
    imageSizes: '100vw',
  },
];

export const meta: Route.MetaFunction = ({data, params}) => {
  const name = data?.partner?.name ?? 'Partner';
  return [
    ...pageMeta(
      `SogilityGO × ${name}`,
      `The reps before the moment. Explore the ${name} offer on ReboundIQ boards, Impact Lights, the free SogilityGO app, and optional SogilityGO Coach.`,
      `https://my.sogilitygo.com/partners/${params.handle}`,
    ),
    // Near-duplicate campaign pages intentionally stay out of organic search.
    {name: 'robots', content: 'noindex, follow'},
  ];
};

const PRICING_HANDLES = {
  Starter: 'sogilitygo-rebounder-pro',
  Advanced: 'sogilitygo-reboundiq-elite',
  Pro: 'sogilitygo-reboundiq-ultimate',
};

const CENTRAL_TIME_ZONE = 'America/Chicago';

const PARTNER_HOLIDAY_OFFERS = [
  {
    start: '2026-11-27',
    end: '2026-11-30',
    discountCode: 'HOLIDAY30',
    percentage: 30,
    saleName: 'Black Friday sale',
  },
  {
    start: '2026-12-01',
    end: '2026-12-31',
    discountCode: 'HOLIDAY26',
    percentage: 25,
    saleName: 'holiday sale',
  },
  {
    start: '2027-01-01',
    end: '2027-01-01',
    discountCode: 'NEWYEAR2027',
    percentage: 30,
    saleName: "New Year's Day sale",
  },
  {
    start: '2027-01-02',
    end: '2027-01-05',
    discountCode: 'HOLIDAY26',
    percentage: 25,
    saleName: 'holiday sale',
  },
] as const;

function getCentralDateKey(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: CENTRAL_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts.map(({type, value}) => [type, value]),
  );
  return `${values.year}-${values.month}-${values.day}`;
}

function applyScheduledPartnerHolidayOffer(
  partner: PartnerData,
  date = new Date(),
): PartnerData {
  const dateKey = getCentralDateKey(date);
  const offer = PARTNER_HOLIDAY_OFFERS.find(
    ({start, end}) => dateKey >= start && dateKey <= end,
  );
  if (!offer) return partner;

  return {
    ...partner,
    offerText: `Save ${offer.percentage}% during our ${offer.saleName}.`,
    discountCode: offer.discountCode,
  };
}

const PARTNER_TIERS_QUERY = `#graphql
  fragment PartnerTierVariant on Product {
    availableForSale
    variants(first: 1) {
      nodes {
        id
        price { amount currencyCode }
        compareAtPrice { amount currencyCode }
        availableForSale
      }
    }
  }
  query PartnerTiers($starter: String!, $advanced: String!, $pro: String!) {
    Starter: product(handle: $starter) { ...PartnerTierVariant }
    Advanced: product(handle: $advanced) { ...PartnerTierVariant }
    Pro: product(handle: $pro) { ...PartnerTierVariant }
  }
` as const;

const PARTNER_METAOBJECT_QUERY = `#graphql
  query PartnerMetaobject($handle: String!) {
    metaobject(handle: {type: "partner_page", handle: $handle}) {
      handle
      fields {
        key
        value
        reference {
          ... on MediaImage {
            image {
              url(transform: {maxHeight: 480, preferredContentType: WEBP})
              altText
            }
          }
        }
      }
    }
  }
` as const;

/**
 * Map a `partner_page` metaobject to PartnerData. Optional fields (cta, accent,
 * banner) fall back to sensible defaults so the team only fills the essentials.
 */
function metaobjectToPartner(
  handle: string,
  metaobject: any,
): PartnerData | null {
  if (!metaobject) return null;
  const f: Record<string, any> = {};
  for (const field of metaobject.fields ?? []) f[field.key] = field;
  const val = (k: string): string => (f[k]?.value ?? '').trim();

  const name = val('name');
  if (!name) return null;

  const logoImage = f.logo?.reference?.image;
  return {
    handle,
    name,
    // No fallback: a partner with no uploaded logo shows no logo (not Indiana's).
    logo: logoImage?.url || getPartnerLogoOverride(handle),
    logoAlt: logoImage?.altText || `${name} logo`,
    eyebrow: val('eyebrow'),
    headline: val('headline'),
    body: val('body')
      .split(/\n{2,}/)
      .map((p: string) => p.trim())
      .filter(Boolean),
    offerText: val('offer_text'),
    discountCode: val('discount_code'),
    ctaText: 'Claim your offer',
    accentColor: '#1b2a4a',
    bannerMode: 'hide',
    audience: getPartnerAudienceOverride(handle),
  };
}

export async function loader({context, params, request}: Route.LoaderArgs) {
  const {storefront} = context;
  const handle = params.handle ?? '';
  const now = resolveOfferClock(request);

  // Partner content: live from the `partner_page` metaobject, with the in-repo
  // seed config as a fallback so the page still renders if the metaobject is
  // missing or unreachable.
  let partner: PartnerData | null = null;
  try {
    const result: any = await storefront.query(PARTNER_METAOBJECT_QUERY, {
      variables: {handle},
      cache: storefront.CacheNone(),
    });
    partner = metaobjectToPartner(handle, result?.metaobject);
  } catch (error) {
    console.error('Partner metaobject fetch failed', error);
  }
  if (!partner) partner = getPartner(handle);
  if (!partner) {
    throw new Response('Partner not found', {status: 404});
  }
  // Outside the New Year window the existing holiday schedule stays in charge.
  // Inside it, holiday partners switch to the 30% offer and everyone else keeps
  // the offer that was live just before the window opened.
  if (isNewYearOfferWindow(now)) {
    const newYearPartner = applyNewYearPartnerOffer(partner, now);
    partner =
      newYearPartner === partner
        ? applyScheduledPartnerHolidayOffer(
            partner,
            new Date('2027-01-01T05:59:59Z'),
          )
        : newYearPartner;
  } else {
    partner = applyScheduledPartnerHolidayOffer(partner, now);
  }

  // Live variant ids for the Buy buttons (same approach as the main landing).
  let checkout: CheckoutMap = {};
  try {
    const data = await storefront.query(PARTNER_TIERS_QUERY, {
      variables: {
        starter: PRICING_HANDLES.Starter,
        advanced: PRICING_HANDLES.Advanced,
        pro: PRICING_HANDLES.Pro,
      },
    });

    const toTier = (product: any): CheckoutMap[string] => {
      const variant = product?.variants?.nodes?.[0];
      if (!variant?.id) return undefined;
      return {
        variantId: String(variant.id).split('/').pop()!,
        priceCents:
          variant.price?.currencyCode === 'USD'
            ? Math.round(Number(variant.price.amount) * 100)
            : undefined,
        compareAtPriceCents:
          variant.compareAtPrice?.currencyCode === 'USD'
            ? Math.round(Number(variant.compareAtPrice.amount) * 100)
            : undefined,
        available: Boolean(
          product.availableForSale && variant.availableForSale,
        ),
      };
    };

    checkout = {
      Starter: toTier(data?.Starter),
      Advanced: toTier(data?.Advanced),
      Pro: toTier(data?.Pro),
    };
  } catch (error) {
    console.error('Partner pricing fetch failed', error);
  }

  const cacheSeconds = Math.min(60, secondsUntilOfferBoundary(now));
  const clockOverridden =
    new URL(request.url).searchParams.has('sgo_now') &&
    now.toISOString() !== new Date().toISOString();
  return data(
    {partner, checkout, offerNow: now.toISOString()},
    {
      headers: {
        'Cache-Control': clockOverridden
          ? 'no-store'
          : `public, max-age=0, s-maxage=${cacheSeconds}, must-revalidate`,
        'Oxygen-Cache-Control': clockOverridden
          ? 'no-store'
          : `public, max-age=${cacheSeconds}`,
      },
    },
  );
}

export const headers: Route.HeadersFunction = ({loaderHeaders}) => loaderHeaders;

export default function PartnerPage() {
  const {partner, checkout, offerNow} = useLoaderData<typeof loader>();
  return (
    <>
      <PartnerOfferClock offerNow={offerNow} />
      <Analytics />
      <PartnerAnalytics
        partnerHandle={partner.handle}
        partnerName={partner.name}
        discountCode={partner.discountCode}
      />
      <PartnerHero partner={partner} />
      <PartnerOffer partner={partner} />
      <PartnerExperience partner={partner} checkout={checkout} />
      <StickyMobileCTA />
    </>
  );
}
