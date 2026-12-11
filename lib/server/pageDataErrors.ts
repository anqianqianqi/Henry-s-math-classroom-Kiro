// Errors a page-data loader can throw. Kept apart from pageDataRoute.ts, which
// is server-only, so loaders that throw them can still be unit-tested.

/** Answered as 404 by servePageData. */
export class PageDataNotFound extends Error {}
