// Everything on these pages works without this file; it only adds conveniences.

// Somebody who typed http:// is moved to the encrypted address.
if (location.protocol === 'http:' && /(^|\.)kirukals\.in$/.test(location.hostname)) location.replace(`https://${location.host}${location.pathname}${location.search}${location.hash}`);

// The top bar lifts off once the page moves under it.
const top_ = document.querySelector('.top');
const lift = () => top_.classList.toggle('top--off', scrollY > 4);
addEventListener('scroll', lift, { passive: true });
lift();

// The tools menu opens by itself (it is a <details>); this closes it.
const menu = document.querySelector('.menu');
document.addEventListener('click', (e) => {
  const tool = e.target.closest('.menu li a');
  if (tool) document.querySelector('[data-show=all]')?.click(); // its card may be filtered away
  if (menu.open && (!menu.contains(e.target) || e.target.closest('.menu__panel a'))) menu.open = false;
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !menu.open) return;
  menu.open = false;
  menu.querySelector('summary').focus();
});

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

// The drawings move only while they can be seen, lean after the pointer, and can be stopped.
const scene = document.querySelector('.scene, .toss');
if (scene && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const hero = scene.parentElement;
  const drawings = [scene, ...document.querySelectorAll('.doodle:not(.scene *, .toss *), .art')];
  const seen = new Set();
  let stopped = false;
  const settle = () => drawings.forEach((d) => d.classList.toggle('still', stopped || !seen.has(d)));
  const watch = new IntersectionObserver((all) => {
    for (const one of all) seen[one.isIntersecting ? 'add' : 'delete'](one.target);
    settle();
  }, { threshold: 0.15 });
  drawings.forEach((d) => watch.observe(d));

  hero.addEventListener('pointermove', (e) => {
    if (stopped || e.pointerType !== 'mouse') return;
    const box = hero.getBoundingClientRect();
    scene.style.setProperty('--px', (0.5 - (e.clientX - box.left) / box.width).toFixed(3));
    scene.style.setProperty('--py', (0.5 - (e.clientY - box.top) / box.height).toFixed(3));
  });

  const hold = document.createElement('button');
  hold.className = 'hold';
  const NS = 'http://www.w3.org/2000/svg';
  const sign = document.createElementNS(NS, 'svg');
  sign.setAttribute('viewBox', '0 0 12 12');
  sign.setAttribute('aria-hidden', 'true');
  sign.append(document.createElementNS(NS, 'path'));
  hold.append(sign);
  const face = () => {
    sign.firstChild.setAttribute('d', stopped ? 'M2 0l10 6-10 6z' : 'M1 0h3v12H1zM8 0h3v12H8z');
    hold.title = stopped ? 'Play the drawings' : 'Pause the drawings';
    hold.setAttribute('aria-label', hold.title);
  };
  face();
  hold.addEventListener('click', () => {
    stopped = !stopped;
    document.documentElement.classList.toggle('held', stopped); // the buttons wait too
    face();
    settle();
  });
  hero.append(hold);
}

// The picture that acts itself out starts once most of it is on screen, and again on the next visit.
const live = document.querySelector('.live');
if (live && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  live.classList.add('on', 'wait');
  new IntersectionObserver(([one]) => {
    if (one.intersectionRatio >= 0.6) live.classList.remove('wait');
    else if (!one.isIntersecting && !live.classList.contains('wait')) {
      live.classList.remove('on');
      live.getBoundingClientRect(); // so that it starts over
      live.classList.add('on', 'wait');
    }
  }, { threshold: [0, 0.6] }).observe(live);
}

const elsewhere = document.getElementById('not-windows');
if (elsewhere && !/Windows/.test(navigator.userAgent)) elsewhere.hidden = false;
