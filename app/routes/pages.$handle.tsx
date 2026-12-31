import {MAIN_SITE, pageMeta, descriptionText} from '~/lib/seo';
import {redirect, useLoaderData} from 'react-router';
import type {Route} from './+types/pages.$handle';
import {redirectIfHandleIsLocalized} from '~/lib/redirect';

/**
 * Shopify pages whose body depends on the www theme. my. renders those bodies
 * without that stylesheet, so these handles 301 to the same www path.
 * support, why-sogilitygo, data-sharing-opt-out, and the wishlist pages stay on my.
 */
const WWW_THEME_PAGE_HANDLES = new Set([
  'contact',
  'get-started',
  'membership',
  'about-us',
  'our-boards',
  'our-lights',
  'our-app',
  'partnerships',
  'partners-contact',
  'sales-contact',
  'affiliates-contact',
  'influencers-contact',
  'training',
  'activation-waiver',
  'meet-sogilitygo',
  'at-home-soccer-training',
  'reboundiq-giveaway',
  'affiliate-program',
  'reboundiq-training',
  'baseline-progress',
  '20-minute-training',
  'sat-soccer',
  'reps-before-the-moment',
  'performance-partner-program',
  'holiday-gift-guide',
]);

export const meta: Route.MetaFunction = ({data}) => {
  if (!data?.page) return [{title: 'Page not found | SogilityGO'}, {name: 'robots', content: 'noindex'}];
  return pageMeta(data.page.seo?.title || data.page.title, descriptionText(data.page.seo?.description, data.page.body), `${MAIN_SITE}/pages/${data.page.handle}`);
};

export async function loader(args: Route.LoaderArgs) {
  // Start fetching non-critical data without blocking time to first byte
  const deferredData = loadDeferredData(args);

  // Await the critical data required to render initial state of the page
  const criticalData = await loadCriticalData(args);

  return {...deferredData, ...criticalData};
}

/**
 * Load data necessary for rendering content above the fold. This is the critical data
 * needed to render the page. If it's unavailable, the whole page should 400 or 500 error.
 */
async function loadCriticalData({context, request, params}: Route.LoaderArgs) {
  if (!params.handle) {
    throw new Error('Missing page handle');
  }

  if (WWW_THEME_PAGE_HANDLES.has(params.handle)) {
    const url = new URL(request.url);
    throw redirect(
      `${MAIN_SITE}/pages/${params.handle}${url.search}`,
      301,
    );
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

  return {
    page,
  };
}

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
