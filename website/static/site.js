// Everything on these pages works without this file; it only adds conveniences.

const chips = document.querySelector('.chips');
if (chips) {
  chips.hidden = false;
  chips.addEventListener('click', (e) => {
    const pick = e.target.closest('button');
    if (!pick) return;
    for (const b of chips.children) b.setAttribute('aria-pressed', String(b === pick));
    for (const card of document.querySelectorAll('.grid > li')) {
      card.hidden = pick.dataset.show !== 'all' && card.dataset.group !== pick.dataset.show;
    }
  });
}

const elsewhere = document.getElementById('not-windows');
if (elsewhere && !/Windows/.test(navigator.userAgent)) elsewhere.hidden = false;
