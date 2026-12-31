// Keyboard Shortcuts dialog. Walks site.tools + site.menus, groups entries
// by category (Tools / File / Edit / View / Insert / Help), and renders
// one table per category sorted alphabetically by label. Modal #1; the
// shape here is the template future modals follow.

import Modal from './Modal.mjs';
import { formatShortcut } from './formatShortcut.mjs';

export default class ShortcutsModal {
  constructor({ site }) {
    this.site = site;
    this._modal = new Modal({ site, label: 'Keyboard Shortcuts' });
    this._modal.setContent(this._buildContent());
  }

  open()  { this._modal.open(); }
  close() { this._modal.close(); }

  _buildContent() {
    const groups = this._collectGroups();

    const root = document.createElement('div');
    root.className = 'pcb-shortcuts';

    for (const { label, entries } of groups) {
      if (!entries.length) continue;
      entries.sort((a, b) => a.label.localeCompare(b.label));

      const group = document.createElement('div');
      group.className = 'pcb-shortcuts-group';

      const h = document.createElement('h3');
      h.className = 'pcb-shortcuts-heading';
      h.textContent = label;
      group.appendChild(h);

      const table = document.createElement('table');
      table.className = 'pcb-shortcuts-table';
      for (const entry of entries) {
        const tr = document.createElement('tr');
        const tdLabel = document.createElement('td');
        tdLabel.className = 'pcb-shortcuts-label';
        tdLabel.textContent = entry.label;
        const tdKey = document.createElement('td');
        tdKey.className = 'pcb-shortcuts-key';
        const list = Array.isArray(entry.shortcut) ? entry.shortcut : [entry.shortcut];
        for (let i = 0; i < list.length; i++) {
          if (i > 0) tdKey.append(document.createTextNode(' or '));
          const kbd = document.createElement('kbd');
          kbd.textContent = formatShortcut(list[i]);
          tdKey.appendChild(kbd);
        }
        tr.appendChild(tdLabel);
        tr.appendChild(tdKey);
        table.appendChild(tr);
      }
      group.appendChild(table);
      root.appendChild(group);
    }

    return root;
  }

  _collectGroups() {
    const groups = [
      { label: 'Tools',  entries: [] },
      { label: 'File',   entries: [] },
      { label: 'View',   entries: [] },
      { label: 'Insert', entries: [] },
      { label: 'Help',   entries: [] },
      { label: 'Edit',   entries: [] },
    ];
    const byLabel = Object.fromEntries(groups.map(g => [g.label, g]));

    for (const tool of Object.values(this.site.tools)) {
      if (!tool.shortcut) continue;
      byLabel.Tools.entries.push({ label: tool.label, shortcut: tool.shortcut });
    }

    for (const menu of Object.values(this.site.menus)) {
      const bucket = byLabel[menu.label];
      if (!bucket) continue;
      for (const item of Object.values(menu.items)) {
        if (item.separator || !item.shortcut) continue;
        bucket.entries.push({ label: item.label, shortcut: item.shortcut });
      }
    }

    return groups;
  }
}
