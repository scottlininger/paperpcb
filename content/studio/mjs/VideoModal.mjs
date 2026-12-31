// Generic video dialog. Same Modal pairing as AboutModal/SettingsModal,
// but the content is built per-open from a YouTube (or any) embed URL
// passed to open(). The iframe is cleared on every hide — via X, Escape,
// backdrop, or close() — so the video stops playing in the background.

import Modal from './Modal.mjs';

export default class VideoModal {
  constructor({ site }) {
    this.site = site;
    this._modal = new Modal({ site, label: 'Video' });
    this._modal._dialog.classList.add('pcb-video-dialog');

    this._wrap = document.createElement('div');
    this._wrap.className = 'pcb-video-modal';
    this._modal.setContent(this._wrap);

    // sl-hide fires as dismissal begins (X, Escape, backdrop, or close()),
    // so the iframe is torn down before the close animation — playback
    // stops immediately rather than bleeding audio through the fade-out.
    this._modal._dialog.addEventListener('sl-hide', (e) => {
      if (e.target === this._modal._dialog) this._wrap.replaceChildren();
    });
  }

  // embedUrl: a full embeddable URL (e.g. https://www.youtube.com/embed/ID).
  open(embedUrl, title = 'Video') {
    const iframe = document.createElement('iframe');
    iframe.src = embedUrl;
    iframe.title = title;
    iframe.allow = 'accelerometer; autoplay; clipboard-write; ' +
      'encrypted-media; gyroscope; picture-in-picture; web-share';
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    iframe.allowFullscreen = true;
    iframe.setAttribute('frameborder', '0');
    this._wrap.replaceChildren(iframe);
    this._modal.open();
  }

  close() { this._modal.close(); }
}
