/**
 * The screen a link asked for: /app/?open=budget.
 *
 * The website's tool cards lead here. It is read once and taken out of the
 * address, so a reload later opens the script and not the tool again.
 */
let asked = null;
if (typeof window !== 'undefined') {
  const url = new URL(window.location.href);
  asked = url.searchParams.get('open');
  if (asked !== null) {
    url.searchParams.delete('open');
    window.history.replaceState(window.history.state, '', url);
  }
}

export function takeOpenWith() {
  const what = asked;
  asked = null;
  return what;
}
