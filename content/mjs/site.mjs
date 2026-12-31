/**
 * @fileoverview The little JavaScript every page needs; everything else was
 *     built ahead of time. Opens and closes the docs menu on a phone, and
 *     marks the section you're reading in "Jump to".
 */

/**
 * Wires up the docs menu's open and close buttons.
 */
function setUpMobileMenu() {
  const menu = document.getElementById('documentation-menu');
  if (!menu) return;
  for (const button of document.querySelectorAll('[data-menu-open]')) {
    button.addEventListener('click', (event) => {
      event.preventDefault();
      menu.classList.add('is-open-on-mobile');
    });
  }
  for (const button of document.querySelectorAll('[data-menu-close]')) {
    button.addEventListener('click', (event) => {
      event.preventDefault();
      menu.classList.remove('is-open-on-mobile');
    });
  }
}

/**
 * Marks the "Jump to" link of the section on screen as the current one.
 */
function setUpJumpTo() {
  const toc = document.querySelector('#table-of-contents');
  if (!toc) return;
  const links = new Map();
  for (const link of toc.querySelectorAll('a[href^="#"]')) {
    links.set(link.getAttribute('href').slice(1), link);
  }
  const anchors = [...document.querySelectorAll('#content h2 > a[id]')];
  if (!anchors.length) return;

  /**
   * Marks one "Jump to" link as current.
   * @param {string} id The heading's id.
   */
  const mark = (id) => {
    const link = links.get(id);
    if (!link) return;
    for (const other of links.values()) other.removeAttribute('aria-current');
    link.setAttribute('aria-current', 'page');
  };

  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) mark(entry.target.querySelector('a[id]')?.id);
    }
  }, { rootMargin: '-10% 0px -30% 0px' });
  for (const anchor of anchors) observer.observe(anchor.parentElement);

  // A short last section never reaches the middle of the screen, so at the
  // bottom of the page, it's the current one.
  addEventListener('scroll', () => {
    const atBottom = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
    if (atBottom) mark(anchors.at(-1).id);
  }, { passive: true });
}

setUpMobileMenu();
setUpJumpTo();
