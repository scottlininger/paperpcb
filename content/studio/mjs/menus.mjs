// Data-driven menu definitions. EditorSite renders this into Shoelace
// dropdowns at init. Items may declare `action: (site) => void` — if omitted,
// the menu item logs to the console. Use `{ separator: true }` for dividers.

import { PRODUCT_NAME, DOCS_URL, DISCORD_URL } from './config.mjs';

const menus = {
  File: {
    label: 'File',
    items: {
      New: {
        label: 'New',
        icon: 'note_add',
        shortcut: 'Ctrl+N',
        action: (site) => site.newBoard(),
      },
      Open: {
        label: 'Open…', icon: 'folder_open', shortcut: 'Ctrl+O',
        action: (site) => site.openBoards(),
      },
      OpenFile: {
        label: 'Open a File…', icon: 'upload_file',
        action: (site) => site.openFromFile(),
      },
      Save: {
        label: 'Save', icon: 'save', shortcut: 'Ctrl+S',
        action: (site) => site.save(),
      },
      Download: {
        label: 'Download a File', icon: 'download',
        action: (site) => site.saveToFile(),
      },
      sep1: { separator: true },
      Import: {
        label: 'Import KiCad…', icon: 'upload',
        action: (site) => site.importKicad(),
      },
      Export: { label: 'Export…', icon: 'download' },
      sep2: { separator: true },
      Settings: {
        label: 'Settings…',
        icon: 'settings',
        shortcut: 'Ctrl+U',
        action: (site) => site.openSettingsModal(),
      },
    },
  },

  Edit: {
    label: 'Edit',
    items: {
      Undo: {
        label: 'Undo',
        icon: 'undo',
        shortcut: 'Ctrl+Z',
        action: (site) => site.commandStack.undo(),
        enabled: (site) => site.commandStack.canUndo(),
      },
      Redo: {
        label: 'Redo',
        icon: 'redo',
        shortcut: 'Ctrl+Shift+Z',
        action: (site) => site.commandStack.redo(),
        enabled: (site) => site.commandStack.canRedo(),
      },
      sep1: { separator: true },
      Cut: {
        label: 'Cut', icon: 'content_cut', shortcut: 'Ctrl+X',
        action: (site) => site.clipboard.cutSelection(),
        enabled: (site) => site.fabric.getActiveObjects().length > 0,
      },
      Copy: {
        label: 'Copy', icon: 'content_copy', shortcut: 'Ctrl+C',
        action: (site) => site.clipboard.copySelection(),
        enabled: (site) => site.fabric.getActiveObjects().length > 0,
      },
      Paste: {
        label: 'Paste', icon: 'content_paste', shortcut: 'Ctrl+V',
        action: (site) => site.clipboard.paste(),
        enabled: (site) => site.clipboard.hasContent(),
      },
      PasteInPlace: {
        label: 'Paste in Place', icon: 'keep', shortcut: 'Ctrl+Shift+V',
        action: (site) => site.clipboard.pasteInPlace(),
        enabled: (site) => site.clipboard.hasContent(),
      },
      sep2: { separator: true },
      Delete: {
        label: 'Delete',
        icon: 'delete',
        shortcut: 'Delete',
        danger: true,
        action: (site) => site.deleteSelection(),
        enabled: (site) => site.fabric.getActiveObjects().length > 0,
      },
      SelectAll: {
        label: 'Select All', icon: 'select_all', shortcut: 'Ctrl+A',
        action: (site) => site.selectAll(),
        enabled: (site) => site.fabric.getObjects().length > 0,
      },
      sep3: { separator: true },
      Group: {
        label: 'Group', icon: 'group_work',
        shortcut: 'Ctrl+G',
        action: (site) => site.groupSelection(),
        enabled: (site) => site.fabric.getActiveObjects().length >= 2,
      },
      Ungroup: {
        label: 'Ungroup', icon: 'splitscreen',
        shortcut: 'Ctrl+Shift+G',
        action: (site) => site.ungroupSelection(),
        enabled: (site) => site.fabric.getActiveObjects().some(o => o.type === 'group'),
      },
    },
  },

  View: {
    label: 'View',
    items: {
      ZoomIn: {
        label: 'Zoom In', icon: 'zoom_in', shortcut: 'Ctrl+=',
        action: (site) => site.zoom.zoomStep(1.25),
      },
      ZoomOut: {
        label: 'Zoom Out', icon: 'zoom_out', shortcut: 'Ctrl+-',
        action: (site) => site.zoom.zoomStep(0.8),
      },
      ResetZoom: {
        label: 'Reset Zoom', icon: 'aspect_ratio', shortcut: 'Ctrl+0',
        action: (site) => site.resetView(),
      },
      sep1: { separator: true },
      ToggleGrid: { label: 'Toggle Grid', icon: 'grid_on' },
    },
  },

  Insert: {
    label: 'Insert',
    items: {
      Box: {
        label: 'Box',
        icon: 'crop_square',
        shortcut: 'B',
        action: (site) => site.setTool('box'),
      },
      Pin: {
        label: 'Pin',
        icon: 'circle',
        shortcut: 'P',
        action: (site) => site.setTool('pin'),
      },
      Text: {
        label: 'Text',
        icon: 'text_fields',
        shortcut: 'T',
        action: (site) => site.setTool('text'),
      },
      sep1: { separator: true },
      Component: {
        label: 'Component…', icon: 'memory',
        action: (site) => site.openPartFinder(),
      },
    },
  },

  Help: {
    label: 'Help',
    items: {
      Documentation: {
        label: 'Documentation', icon: 'description',
        url: DOCS_URL,
      },
      Shortcuts: {
        label: 'Keyboard Shortcuts', icon: 'keyboard',
        action: (site) => site.openShortcutsModal(),
      },
      Forum: {
        // Discord has no Material Symbols glyph — fall back to the Bootstrap
        // Icons set for this one item so the actual Discord logo shows.
        label: 'Discord Forum', icon: 'discord', iconLibrary: 'bootstrap',
        url: DISCORD_URL,
      },
      sep1: { separator: true },
      About: {
        label: `About ${PRODUCT_NAME}`, icon: 'info',
        action: (site) => site.openAboutModal(),
      },
    },
  },
};

export default menus;
