import {resolveOfferClock} from '~/lib/partner-new-year-offer';

export const JAN6_SWITCH_MS = Date.parse('2027-01-06T06:00:00Z');
const NEW_YEAR_START_MS = Date.parse('2027-01-01T06:00:00Z');
const NEW_YEAR_END_MS = Date.parse('2027-01-02T06:00:00Z');

export type StorefrontOffer = {
  pct: number;
  code: string;
  banner: string;
};

const BASE_PRICES = [34900, 64900, 94900] as const;
const REGULAR_PRICES = [39900, 79900, 119900] as const;

export function offerClock(request: Request): Date {
  return resolveOfferClock(request);
}

export function storefrontOffer(now: Date): StorefrontOffer | null {
  const time = now.getTime();
  if (time >= JAN6_SWITCH_MS) return null;
  if (time >= NEW_YEAR_START_MS && time < NEW_YEAR_END_MS) {
    return {
      pct: 30,
      code: 'NEWYEAR2027',
      banner:
        '30% off the entire one-time order through Friday, Jan 1 at 11:59 PM CT. Use code NEWYEAR2027 at checkout. App subscriptions are not included.',
    };
  }
  return {
    pct: 25,
    code: 'HOLIDAY26',
    banner:
      time >= NEW_YEAR_END_MS
        ? '25% off the entire one-time order through Tuesday, Jan 5 at 11:59 PM CT. Use code HOLIDAY26 at checkout. App subscriptions are not included.'
        : '25% off the entire one-time order. Use code HOLIDAY26 at checkout. App subscriptions are not included.',
  };
}

export function secondsUntilStorefrontBoundary(now: Date): number {
  const time = now.getTime();
  const boundaries = [
    NEW_YEAR_START_MS,
    NEW_YEAR_END_MS,
    JAN6_SWITCH_MS,
  ];
  const next = boundaries.find((boundary) => boundary > time);
  if (next == null) return 60;
  return Math.max(1, Math.ceil((next - time) / 1000));
}

function saleCents(base: number, pct: number) {
  return Math.round((base * (100 - pct)) / 100);
}

function money(cents: number) {
  const dollars = Math.floor(cents / 100);
  const remainder = cents % 100;
  return remainder
    ? `$${dollars}.${String(remainder).padStart(2, '0')}`
    : `$${dollars}`;
}

function moneyHtml(cents: number) {
  const dollars = Math.floor(cents / 100);
  const remainder = cents % 100;
  return remainder
    ? `$${dollars}<span class="gg-cents">.${String(remainder).padStart(2, '0')}</span>`
    : `$${dollars}`;
}

export function rewriteGiftGuide(html: string, now: Date): string {
  const offer = storefrontOffer(now);
  let next = html.replace(
    /<script id="gg-live-prices">[\s\S]*?<\/script>/,
    '',
  );

  next = next.replace(
    /<div class="price" data-gg-price="[^"]+" data-gg-fallback="(\d+)" data-gg-fallback-was="(\d+)">[\s\S]*?<\/div>/g,
    (_match, fallback: string, was: string) => {
      const base = Number(fallback);
      if (!offer) {
        return `<div class="price" data-gg-price="" data-gg-fallback="${fallback}" data-gg-fallback-was="${was}"><span class="gg-now">${moneyHtml(base)}</span></div>`;
      }
      const sale = saleCents(base, offer.pct);
      return `<div class="price is-live is-sale is-offer" data-gg-price="" data-gg-fallback="${fallback}" data-gg-fallback-was="${was}" data-gg-current="${sale}"><span class="gg-now">${moneyHtml(sale)}</span><s class="gg-was">${money(base)}</s><span class="gg-save gg-code">With code <strong>${offer.code}</strong></span></div>`;
    },
  );

  const lows = BASE_PRICES.map((base) =>
    offer ? saleCents(base, offer.pct) : base,
  );
  const low = Math.min(...lows);
  next = next.replace(
    /(<span[^>]*data-gg-from[^>]*>)([^<]*)/,
    (_match, open: string) => `${open}${money(low)}`,
  );
  next = next.replace(
    /(<span[^>]*data-gg-from-code[^>]*>)([^<]*)/,
    (_match, open: string) => `${open}${offer ? ` with ${offer.code}` : ''}`,
  );

  if (offer) {
    next = next.replace(
      /<p class="gg-promo" data-gg-promo hidden><\/p>/,
      `<p class="gg-promo" data-gg-promo><span>${offer.banner}</span></p>`,
    );
    next = next.replaceAll('HOLIDAY26', offer.code);
    next = next.replaceAll('NEWYEAR2027', offer.code);
    next = next.replace(/\$261\.75/g, money(saleCents(34900, offer.pct)));
    next = next.replace(/\$486\.75/g, money(saleCents(64900, offer.pct)));
    next = next.replace(/\$711\.75/g, money(saleCents(94900, offer.pct)));
  } else {
    next = next.replaceAll('HOLIDAY26', '');
    next = next.replaceAll('NEWYEAR2027', '');
  }

  return next.replaceAll('LEVELUP20', offer?.code ?? '');
}

export function rewriteRepsPage(html: string, now: Date): string {
  const offer = storefrontOffer(now);
  let next = html;
  const oldBanner =
    'LEVEL UP YOUR GAME THIS FALL! SAVE 20% ON YOUR ORDER WITH LEVELUP20!';
  const oldNote =
    '<strong>20% off is included in the prices below.</strong> Shop a setup to apply LEVELUP20 automatically at checkout.';

  if (offer) {
    next = next.replaceAll(
      oldBanner,
      `${offer.pct}% off with code ${offer.code}.`,
    );
    next = next.replace(
      oldNote,
      `<strong>${offer.pct}% off is included in the prices below.</strong> Code: ${offer.code}. Applied automatically at checkout.`,
    );
  } else {
    next = next.replaceAll(oldBanner, 'Purposeful training. Right at home.');
    next = next.replace(oldNote, 'Choose your training setup below.');
  }

  const oldSales = ['279.20', '519.20', '759.20'];
  const oldSaves = ['119.80', '279.80', '439.80'];
  BASE_PRICES.forEach((base, index) => {
    const sale = offer ? saleCents(base, offer.pct) : base;
    const save = REGULAR_PRICES[index] - sale;
    next = next.replaceAll(`$${oldSales[index]}`, money(sale));
    next = next.replaceAll(`$${oldSaves[index]}`, money(save));
  });

  next = next.replace(
    /\/discount\/LEVELUP20\?redirect=([^"'\\\s]+)/g,
    (_match, encoded: string) => {
      try {
        return decodeURIComponent(encoded).replace(
          'https://www.sogilitygo.com',
          '',
        );
      } catch {
        return '/collections/all';
      }
    },
  );

  return next.replaceAll('LEVELUP20', offer?.code ?? '');
}
