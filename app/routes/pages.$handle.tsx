import {MAIN_SITE, pageMeta, descriptionText} from '~/lib/seo';
import {data, redirect, useLoaderData} from 'react-router';
import type {Route} from './+types/pages.$handle';
import {redirectIfHandleIsLocalized} from '~/lib/redirect';
import {
  JAN6_SWITCH_MS,
  offerClock,
  rewriteGiftGuide,
  rewriteRepsPage,
  secondsUntilStorefrontBoundary,
} from '~/lib/storefront-offer';

export const meta: Route.MetaFunction = ({data}) => {
  if (!data?.page) return [{title: 'Page not found | SogilityGO'}, {name: 'robots', content: 'noindex'}];
  return pageMeta(data.page.seo?.title || data.page.title, descriptionText(data.page.seo?.description, data.page.body), `${MAIN_SITE}/pages/${data.page.handle}`);
};

export async function loader(args: Route.LoaderArgs) {
  // Start fetching non-critical data without blocking time to first byte
  const deferredData = loadDeferredData(args);

  // Await the critical data required to render initial state of the page
  const criticalData = await loadCriticalData(args);
  if (criticalData instanceof Response) return criticalData;

  return data(
    {...deferredData, page: criticalData.page},
    {headers: criticalData.headers},
  );
}

/**
 * Load data necessary for rendering content above the fold. This is the critical data
 * needed to render the page. If it's unavailable, the whole page should 400 or 500 error.
 */
async function loadCriticalData({context, request, params}: Route.LoaderArgs) {
  if (!params.handle) {
    throw new Error('Missing page handle');
  }

  const [{page}] = await Promise.all([
    context.storefront.query(PAGE_QUERY, {
      variables: {
        handle: params.handle,
      },
    }),
    // Add other queries here, so that they are loaded in parallel
  ]);

  if (!page) {
    throw new Response('Not Found', {status: 404});
  }

  redirectIfHandleIsLocalized(request, {handle: params.handle, data: page});

  const now = offerClock(request);
  if (
    params.handle === 'holiday-gift-guide' &&
    now.getTime() >= JAN6_SWITCH_MS
  ) {
    throw redirect('/collections/all');
  }

  const body =
    params.handle === 'holiday-gift-guide'
      ? rewriteGiftGuide(page.body, now)
      : params.handle === 'reps-before-the-moment'
        ? rewriteRepsPage(page.body, now)
        : page.body;

  const cacheSeconds = Math.min(60, secondsUntilStorefrontBoundary(now));
  return {
    page: {...page, body},
    headers: {
      'Cache-Control': `public, max-age=0, s-maxage=${cacheSeconds}, must-revalidate`,
      'Oxygen-Cache-Control': `public, max-age=${cacheSeconds}`,
    },
  };
}

export const headers: Route.HeadersFunction = ({loaderHeaders}) => loaderHeaders;

/**
 * Load data for rendering content below the fold. This data is deferred and will be
 * fetched after the initial page load. If it's unavailable, the page should still 200.
 * Make sure to not throw any errors here, as it will cause the page to 500.
 */
function loadDeferredData({context}: Route.LoaderArgs) {
  return {};
}

export default function Page() {
  const {page} = useLoaderData<typeof loader>();

  return (
    <div className="page">
      <header>
        <h1>{page.title}</h1>
      </header>
      <main dangerouslySetInnerHTML={{__html: page.body}} />
    </div>
  );
}

const PAGE_QUERY = `#graphql
  query Page(
    $language: LanguageCode,
    $country: CountryCode,
    $handle: String!
  )
  @inContext(language: $language, country: $country) {
    page(handle: $handle) {
      handle
      id
      title
      body
      seo {
        description
        title
      }
    }
  }
` as const;
