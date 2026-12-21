/* Icon-Set „Reader“ – eigene Zeichnungen
 * Regeln: 24×24-Raster, 2 px Innenabstand, Linie 1.75 (über CSS), runde Enden/Ecken,
 * nur Konturen (fill none, currentColor), Eckradius 1.5–2, optische Mitte bei 12/12.
 * Nutzung: OR.icon('search') → <svg class="ico">…</svg>, im HTML: <i data-icon="search"></i> */
OR.ICONS = {
  // Navigation & Struktur
  'folder': '<path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h3.6l2 2H19a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z"/>',
  'folder-open': '<path d="M3.5 17V7.5A1.5 1.5 0 0 1 5 6h3.6l2 2H17a1.5 1.5 0 0 1 1.5 1.5V11"/><path d="M3.5 17.3 6 12a1.5 1.5 0 0 1 1.4-1h12.2a1 1 0 0 1 .9 1.4l-2.3 5.7a1.5 1.5 0 0 1-1.4.9H5a1.5 1.5 0 0 1-1.5-1.7z"/>',
  'file': '<path d="M6.5 3.5H14l4.5 4.5v11.5A1.5 1.5 0 0 1 17 21H6.5A1.5 1.5 0 0 1 5 19.5v-14.5a1.5 1.5 0 0 1 1.5-1.5z"/><path d="M14 3.5V8h4.5"/>',
  'file-text': '<path d="M6.5 3.5H14l4.5 4.5v11.5A1.5 1.5 0 0 1 17 21H6.5A1.5 1.5 0 0 1 5 19.5v-14.5a1.5 1.5 0 0 1 1.5-1.5z"/><path d="M14 3.5V8h4.5M8.5 12.5h6.5M8.5 16h4.5"/>',
  'file-pdf': '<path d="M6.5 3.5H14l4.5 4.5v11.5A1.5 1.5 0 0 1 17 21H6.5A1.5 1.5 0 0 1 5 19.5v-14.5a1.5 1.5 0 0 1 1.5-1.5z"/><path d="M14 3.5V8h4.5"/><rect x="8" y="12" width="7.5" height="5" rx="1"/>',
  'image': '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="9.8" r="1.6"/><path d="m4 17.5 5-5 4 4 2.5-2.5 4.5 4.5"/>',
  'media': '<path d="M9.5 17.5V6.5l10-2.5v11"/><circle cx="7" cy="17.5" r="2.5"/><circle cx="17" cy="15" r="2.5"/>',
  'search': '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.4-4.4"/>',
  'bolt': '<path d="M13 3 5.5 13.5h6L10.5 21 18.5 10.5h-6z"/>',
  'graph': '<circle cx="6" cy="7" r="2.2"/><circle cx="18" cy="6.5" r="2.2"/><circle cx="12.5" cy="17.5" r="2.2"/><path d="M8.2 6.8 15.8 6.6M7.1 9 11.3 15.5M17.2 8.6l-3.7 7"/>',
  'reload': '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/>',
  'contrast': '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" stroke="none"/>',
  'info': '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.9v.1"/>',
  'chevron-left': '<path d="m14.5 6-6 6 6 6"/>',
  'chevron-right': '<path d="m9.5 6 6 6-6 6"/>',
  'chevron-down': '<path d="m6 9.5 6 6 6-6"/>',
  'sidebar-left': '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M9.5 4.5v15"/>',
  'sidebar-right': '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M14.5 4.5v15"/>',
  'collapse': '<path d="m8 4.5 4 4 4-4M8 19.5l4-4 4 4M5 12h14"/>',
  'close': '<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>',
  'plus': '<path d="M12 5.5v13M5.5 12h13"/>',
  'bookmark': '<path d="M7 3.5h10a1 1 0 0 1 1 1V20.5l-6-3.8-6 3.8V4.5a1 1 0 0 1 1-1z"/>',
  'tag': '<path d="M3.5 12V4.5a1 1 0 0 1 1-1H12l8.5 8.5a1.4 1.4 0 0 1 0 2l-6.5 6.5a1.4 1.4 0 0 1-2 0z"/><circle cx="8" cy="8" r="1.3"/>',
  'link': '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  'backlink': '<path d="M9.5 7.5 5 12l4.5 4.5"/><path d="M5 12h9.5a4.5 4.5 0 0 0 0-9H13"/>',
  'external': '<path d="M14 4h6v6M20 4l-8.5 8.5"/><path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>',
  'embed': '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  'download': '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
  'outline': '<path d="M4.5 6h15M8.5 12h11M12.5 18h7"/>',
  'sort': '<path d="M7 4v16M3.5 16.5 7 20l3.5-3.5M13 6h7.5M13 11h5.5M13 16h3"/>',
  // Datenschutz & Status
  'lock': '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  'shield': '<path d="M12 3.5 19 6v5.5c0 4.3-3 7.6-7 9-4-1.4-7-4.7-7-9V6z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
  'eye-off': '<path d="m3.5 3.5 17 17"/><path d="M10.6 6.1A9 9 0 0 1 12 6c5 0 8.3 3.8 9.3 6a11 11 0 0 1-2.4 3.2M6.6 7.7C4.8 9 3.4 10.6 2.7 12c1 2.2 4.3 6 9.3 6a9 9 0 0 0 3.8-.8"/><path d="M9.9 10a3 3 0 0 0 4.1 4.1"/>',
  'update': '<path d="M12 3.5v11M7.5 10l4.5 4.5 4.5-4.5"/><path d="M4.5 15.5v3A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5v-3"/>',
  // Callouts
  'pencil': '<path d="M15.5 4.5 19.5 8.5 9 19H5v-4z"/><path d="m13.5 6.5 4 4"/>',
  'clipboard': '<rect x="5" y="4.5" width="14" height="16" rx="2"/><path d="M9 3.5h6v2.5H9zM8.8 13.2l2.2 2.2 4.4-4.6"/>',
  'list': '<path d="M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5v.1M4.5 12v.1M4.5 17.5v.1"/>',
  'flame': '<path d="M12 21c-3.6 0-6-2.4-6-5.6 0-2.7 1.8-4.5 3.2-6 .3 1.6 1.2 2.6 2.1 2.9-.3-3 1-5.6 3.2-8.3.4 3 4.5 5.2 4.5 10.4 0 3.9-2.9 6.6-7 6.6z"/>',
  'check-circle': '<circle cx="12" cy="12" r="8.5"/><path d="m8.4 12.3 2.5 2.5 4.7-5"/>',
  'question': '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .9-1 1.5v.6M12 16.9v.1"/>',
  'warning': '<path d="M10.7 4.8a1.5 1.5 0 0 1 2.6 0l7.4 12.9a1.5 1.5 0 0 1-1.3 2.3H4.6a1.5 1.5 0 0 1-1.3-2.3z"/><path d="M12 9.5v4.5M12 16.9v.1"/>',
  'x-circle': '<circle cx="12" cy="12" r="8.5"/><path d="m9.2 9.2 5.6 5.6M14.8 9.2l-5.6 5.6"/>',
  'bug': '<rect x="7" y="8" width="10" height="12.5" rx="5"/><path d="M12 12v8.5M7 13.5H3.5M20.5 13.5H17M7.3 17.5l-3 2M16.7 17.5l3 2M7.6 10 5 7.5M16.4 10 19 7.5M9.5 8.3a2.5 2.5 0 0 1 5 0"/>',
  'quote': '<path d="M5 18c2.6-.6 4-2.6 4-5.5V7H4.5v5.5H9M15 18c2.6-.6 4-2.6 4-5.5V7h-4.5v5.5H19"/>'
};

OR.icon = (name, cls = '') => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', 'ico' + (cls ? ' ' + cls : ''));
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = OR.ICONS[name] || OR.ICONS.file;
  return s;
};

/* Platzhalter <i data-icon="…"> im statischen HTML ersetzen */
OR.hydrateIcons = (root = document) => {
  for (const i of root.querySelectorAll('i[data-icon]')) i.replaceWith(OR.icon(i.dataset.icon, i.className));
};

/* Icon passend zum Dateityp */
OR.fileIcon = kind => ({ note: 'file-text', image: 'image', pdf: 'file-pdf', audio: 'media', video: 'media' }[kind] || 'file');
