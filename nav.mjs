/**
 * @fileoverview The site's navigation, by hand: the header's links, and
 *     the docs' chapters in the order the sidebar shows them. A docs page's
 *     chapter, title (unless its front matter overrides it) and
 *     previous/next links all come from here.
 *
 *     The build checks this list against content/docs/: every docs page must
 *     have a link here, and every link here must have a page. A page that
 *     isn't written yet is a draft that says so (research/STRUCTURE.md
 *     "Drafts").
 */
const nav = {
  /**
   * Where the logo leads. Until launch "/" is a coming-soon page and the
   * landing page is here (research/STRUCTURE.md "Before launch").
   */
  home: '/home',

  /** The links across the top of every page. */
  header: [
    { label: 'Studio', path: '/studio/' },
    { label: 'Docs', path: '/docs' },
  ],

  /**
   * The sidebar, in order. A chapter's first link is where it starts.
   * `footer: true` lists the chapter in the footer too.
   */
  chapters: [
    {
      label: 'Getting started',
      footer: true,
      links: [
        { label: 'PCBs at home?', path: '/docs' },
        { label: 'What you need', path: '/docs/getting-started/what-you-need' },
        { label: 'Pros and cons', path: '/docs/getting-started/pros-and-cons' },
        { label: 'PaperPCB Studio', path: '/docs/getting-started/paperpcb-studio' },
        { label: 'Mr. Stabby', path: '/docs/getting-started/mr-stabby' },
      ],
    },
    {
      label: 'Designing',
      footer: true,
      links: [
        { label: 'Board flavors', path: '/docs/designing' },
        { label: 'Layer naming', path: '/docs/designing/layer-naming' },
        { label: 'KiCad / EasyEDA', path: '/docs/designing/kicad-easyeda' },
        { label: 'Photoshop / GIMP', path: '/docs/designing/photoshop-gimp' },
        { label: 'Other software', path: '/docs/designing/other-software' },
      ],
    },
    {
      label: 'Tutorials',
      links: [
        { label: '1-sided, no mask', path: '/docs/tutorials' },
        { label: '1-sided, blank mask', path: '/docs/tutorials/1-sided-blank-mask' },
        { label: '1-sided, printed mask', path: '/docs/tutorials/1-sided-printed-mask' },
        { label: '2-layer', path: '/docs/tutorials/2-layer' },
        { label: '3+ layers', path: '/docs/tutorials/3-plus-layers' },
        { label: 'Flexible PCBs', path: '/docs/tutorials/flexible-pcbs' },
        { label: 'PCB-mounted PCBs', path: '/docs/tutorials/pcb-mounted-pcbs' },
        { label: 'Vias', path: '/docs/tutorials/vias' },
      ],
    },
    {
      label: 'Cutting Machines',
      footer: true,
      links: [
        { label: 'Cricut Maker', path: '/docs/machines' },
        { label: 'Cricut Joy', path: '/docs/machines/cricut-joy' },
        { label: 'Silhouette Cameo', path: '/docs/machines/silhouette-cameo' },
        { label: 'Other machines', path: '/docs/machines/other-machines' },
      ],
    },
    {
      label: 'Materials',
      links: [
        { label: 'Copper tape', path: '/docs/materials/copper-tape' },
        { label: 'Paper / cardstock', path: '/docs/materials/paper-cardstock' },
        { label: 'Sticker paper', path: '/docs/materials/sticker-paper' },
        { label: 'Shelving paper', path: '/docs/materials/shelving-paper' },
        { label: 'Craft foam', path: '/docs/materials/craft-foam' },
        { label: 'Chipboard', path: '/docs/materials/chipboard' },
        { label: 'Cardboard', path: '/docs/materials/cardboard' },
        { label: 'Kapton tape', path: '/docs/materials/kapton-tape' },
        { label: 'Vinyl', path: '/docs/materials/vinyl' },
        { label: 'Wood', path: '/docs/materials/wood' },
        { label: '3D prints', path: '/docs/materials/3d-prints' },
      ],
    },
    {
      label: 'Soldering',
      links: [
        { label: 'Pins and Vias', path: '/docs/soldering/pins-and-vias' },
        { label: 'Solder masks', path: '/docs/soldering/solder-masks' },
        { label: 'Printed graphics', path: '/docs/soldering/printed-graphics' },
        { label: 'Surface mount', path: '/docs/soldering/surface-mount' },
        { label: 'Hotplate', path: '/docs/soldering/hotplate' },
        { label: 'Solder-free craft foam', path: '/docs/soldering/solder-free-craft-foam' },
      ],
    },
    {
      label: 'Community',
      footer: true,
      links: [
        { label: 'About', path: '/docs/community/about' },
        { label: 'Get help', path: '/docs/community/help' },
        { label: 'Contribute', path: '/docs/community/contribute' },
        { label: 'Future wishlist', path: '/docs/community/wishlist' },
      ],
    },
  ],

  /** Off-site links: the header's icons and the footer. */
  elsewhere: {
    github: 'https://github.com/scottlininger/paperpcb',
    youtube: 'https://www.youtube.com/@scottlininger4189',
    discord: 'https://discord.gg/jXWFuZHdEQ',
    author: 'https://linkedin.com/in/scottlininger',
  },
};

export default nav;
