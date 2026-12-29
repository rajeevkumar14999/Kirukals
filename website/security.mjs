/**
 * What every answer from the site tells the browser to refuse. build.mjs
 * writes these for Cloudflare and for Apache, and serve.mjs sends them too, so
 * a page that breaks one of them breaks on this computer first.
 *
 * The pages may load only their own files, run only site.js and post nowhere,
 * except for Cloudflare's visitor statistics. Cloudflare adds that script to
 * the pages itself, so it is not in them here.
 * Styles in style="" are allowed because the drawings are timed with them.
 * Anything new from another address (a font, a video) is blocked
 * until it is named here.
 */
const POLICY = {
  'default-src': "'none'",
  'script-src': "'self' https://static.cloudflareinsights.com",
  'style-src': "'self'",
  'style-src-attr': "'unsafe-inline'",
  'connect-src': "'self' https://cloudflareinsights.com",
  'img-src': "'self'",
  'font-src': "'self'",
  'base-uri': "'none'",
  'form-action': "'none'",
  'frame-ancestors': "'none'",
  'require-trusted-types-for': "'script'",
  'trusted-types': "'none'",
};
const policy = (more = '') => Object.entries(POLICY).map((p) => p.join(' ')).join('; ') + more;

/** Safe anywhere, also on http://localhost. */
export const LOCAL = {
  'Content-Security-Policy': policy(),
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': ['accelerometer', 'camera', 'display-capture', 'geolocation', 'gyroscope', 'magnetometer', 'microphone', 'midi', 'payment', 'usb'].map((f) => `${f}=()`).join(', '),
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Permitted-Cross-Domain-Policies': 'none',
};

/**
 * On the real address: https only, remembered for half a year. Browsers hold
 * the site to that, so https must never be switched off. Subdomains are left
 * out, because nobody has checked that each of them has https.
 */
export const LIVE = {
  ...LOCAL,
  'Content-Security-Policy': policy('; upgrade-insecure-requests'),
  'Strict-Transport-Security': 'max-age=15552000',
};
