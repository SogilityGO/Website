import type {PartnerData} from '~/data/partners';

/** Jan 1 12:00:00 AM CT through Jan 1 11:59:59 PM CT. */
export const NEW_YEAR_OFFER_START_MS = Date.parse('2027-01-01T06:00:00Z');
export const NEW_YEAR_OFFER_END_MS = Date.parse('2027-01-02T05:59:59Z');

const PRODUCTION_HOSTS = new Set([
  'my.sogilitygo.com',
  'www.sogilitygo.com',
]);

/** Partner handles that have a dedicated New Year's Day 30% code. */
export const NEW_YEAR_PARTNER_CODES: Record<string, string> = {
  'cal-south-soccer': 'CALSOUTH30NY',
  'cal-north': 'CALNORTH30NY',
  'arizona-soccer-association': 'ARIZONASOCCER30NY',
  soccerdrive: 'SOCCERDRIVE30NY',
  'girls-soccer-network': 'GSN30NY',
  'us-deaf-soccer-association': 'USADSA30NY',
};

const UNCHANGED_HANDLES = new Set(['vermont-soccer-association']);

export function isNewYearOfferWindow(now: Date): boolean {
  const time = now.getTime();
  return time >= NEW_YEAR_OFFER_START_MS && time <= NEW_YEAR_OFFER_END_MS;
}

export function resolveOfferClock(
  request: Request,
  realNow = new Date(),
): Date {
  const url = new URL(request.url);
  const override = url.searchParams.get('sgo_now');
  if (!override) return realNow;
  if (PRODUCTION_HOSTS.has(url.hostname)) return realNow;
  const parsed = new Date(override);
  return Number.isNaN(parsed.getTime()) ? realNow : parsed;
}

export function secondsUntilOfferBoundary(now: Date): number {
  const time = now.getTime();
  const next =
    time < NEW_YEAR_OFFER_START_MS
      ? NEW_YEAR_OFFER_START_MS
      : time <= NEW_YEAR_OFFER_END_MS
        ? NEW_YEAR_OFFER_END_MS + 1000
        : null;
  if (next == null) return 60;
  return Math.max(1, Math.ceil((next - time) / 1000));
}

function isHolidayPartner(partner: PartnerData): boolean {
  if (UNCHANGED_HANDLES.has(partner.handle)) return false;
  if (partner.handle in NEW_YEAR_PARTNER_CODES) return true;
  if (partner.discountCode === 'HOLIDAY26') return true;
  if (/25$/.test(partner.discountCode)) return true;
  return /\b25\s*%/.test(`${partner.eyebrow} ${partner.offerText}`);
}

function rewriteHolidayCopy(value: string, nextCode: string, previousCode: string) {
  return value
    .replaceAll('HOLIDAY26', nextCode)
    .replaceAll(previousCode, nextCode)
    .replace(/\b25\s*%/g, '30%');
}

/**
 * Inside the New Year's Day window, holiday partners move to 30% and the
 * matching code. Everyone else keeps the offer they already have.
 */
export function applyNewYearPartnerOffer(
  partner: PartnerData,
  now: Date,
): PartnerData {
  if (!isNewYearOfferWindow(now) || !isHolidayPartner(partner)) {
    return partner;
  }

  const nextCode =
    NEW_YEAR_PARTNER_CODES[partner.handle] ?? 'NEWYEAR2027';
  const previousCode = partner.discountCode;

  return {
    ...partner,
    eyebrow: `${partner.name} New Year's Day Offer | 30% OFF`,
    offerText: "Save 30% today only, New Year's Day.",
    discountCode: nextCode,
    headline: rewriteHolidayCopy(partner.headline, nextCode, previousCode),
    body: partner.body.map((paragraph) =>
      rewriteHolidayCopy(paragraph, nextCode, previousCode),
    ),
    ctaText: rewriteHolidayCopy(partner.ctaText, nextCode, previousCode),
  };
}
