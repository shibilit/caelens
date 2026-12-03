/**
 * A campaign's button link, if it is a path on this site; otherwise the fallback.
 *
 * The API already constrains a campaign button to a site-relative path, and
 * this checks again before it reaches an `href`. A storefront should not take
 * an upstream response's word for what is safe to navigate to — `javascript:`
 * in an href is script execution, and the cost of being sure is one regex.
 */
export function safePath(url: string, fallback = '/shop'): string {
  return /^\/(?!\/)[^\s]*$/.test(url) ? url : fallback;
}
