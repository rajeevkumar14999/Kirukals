import { supabase, isConfigured } from './supabase';

/**
 * The website's customer API.
 *
 * Prices and entitlement used to be read straight out of Postgres from here,
 * which meant two codebases held an opinion about what "licensed" means and
 * could disagree the moment either changed. The website decides now; this asks.
 *
 * The session token goes in a header rather than relying on a cookie. The
 * desktop build has no cookie jar shared with the site at all, and a browser
 * that tightens third-party cookies would take the web build with it — a
 * bearer token works the same in both, today and later.
 */
const SITE = (import.meta.env.VITE_SITE_URL || '').replace(/\/+$/, '');

export const hasSite = () => Boolean(SITE);

/**
 * Ask the site something.
 *
 * Never throws for the ordinary failures — offline, asleep, not signed in.
 * Every caller here has a cached answer worth more than an exception.
 */
export async function askSite(path, { auth = true, timeout = 8000 } = {}) {
  if (!SITE) return null;

  const headers = {};

  if (auth && isConfigured() && supabase) {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) return null;                  // not signed in: nothing to ask about
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const res = await fetch(`${SITE}${path}`, {
      headers,
      signal: AbortSignal.timeout(timeout),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    // Unreachable is not the same as unpaid, and not the same as free.
    return null;
  }
}
