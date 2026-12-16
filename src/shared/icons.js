/* 24 x 24 line icons, shared by the panel, the phone remote and the Companion buttons. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.ICONS = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  const I = {
    play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>',
    pause: '<path d="M8.5 5v14M15.5 5v14" stroke-width="3.6"/>',
    playpause: '<path d="M3.5 5v14l9-7z" fill="currentColor"/><path d="M16 5.5v13M20.5 5.5v13" stroke-width="2.6"/>',
    reset: '<path d="M5 12a7 7 0 1 0 2.3-5.2"/><path d="M4.6 3.4v4.4H9"/>',
    next: '<path d="M5 5v14l10-7z" fill="currentColor"/><path d="M19 5v14" stroke-width="2.6"/>',
    prev: '<path d="M19 5v14L9 12z" fill="currentColor"/><path d="M5 5v14" stroke-width="2.6"/>',
    plus: '<path d="M12 5v14M5 12h14" stroke-width="2.6"/>',
    minus: '<path d="M5 12h14" stroke-width="2.6"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
    hdmi: '<rect x="3" y="5" width="18" height="12" rx="1.6"/><path d="M8.5 20.5h7"/>',
    ndi: '<circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M8 8a5.6 5.6 0 0 0 0 8M16 8a5.6 5.6 0 0 1 0 8M5.2 5.2a9.6 9.6 0 0 0 0 13.6M18.8 5.2a9.6 9.6 0 0 1 0 13.6"/>',
    web: '<circle cx="12" cy="12" r="8.6"/><path d="M3.4 12h17.2M12 3.4c5 5 5 12.200 0 17.2c-5-5-5-12.200 0-17.2"/>',
    black: '<rect x="3" y="5" width="18" height="12" rx="1.6" fill="currentColor"/><path d="M8.5 20.5h7"/>',
    flash: '<path d="M13.500 2.800L5 13.500h6l-1 7.700L19 10.500h-6.200z" fill="currentColor" stroke-linejoin="round"/>',
    message: '<path d="M4 5h16v11H11l-4.500 4v-4H4z" stroke-linejoin="round"/><path d="M8 9h8M8 12.300h5"/>',
    messageoff: '<path d="M4 5h16v11H11l-4.500 4v-4H4z" stroke-linejoin="round"/><path d="M9.500 8l5 5M14.500 8l-5 5"/>',
    copy: '<rect x="8.500" y="8.500" width="11" height="11" rx="1.600"/><path d="M15.500 5h-9.400A1.600 1.600 0 0 0 4.500 6.600V16"/>',
    trash: '<path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l.9 12.500h9.200L17.500 7"/>',
    light: '<rect x="7" y="2.500" width="10" height="19" rx="4"/><circle cx="12" cy="7" r="1.700" fill="currentColor"/><circle cx="12" cy="12" r="1.700"/><circle cx="12" cy="17" r="1.700"/>',
    phone: '<rect x="6.500" y="2.500" width="11" height="19" rx="2"/><path d="M10.500 18.500h3"/>',
    fit: '<path d="M3.500 5v14M20.500 5v14M7 12h10M9.500 9l-3 3 3 3M14.500 9l3 3-3 3"/>',
    clock: '<circle cx="12" cy="12" r="8.600"/><path d="M12 7v5.300l3.500 2"/>',
    update: '<path d="M12 4v11M7.500 11l4.500 4.500 4.500-4.500M5 20h14"/>',
    save: '<path d="M4.500 4.500h12l3 3v12h-15zM8 4.500v5h7v-5M8 19.500v-6h8v6"/>',
    open: '<path d="M3.500 19V5.500h6l2 2.500h9v11z"/>',
  };
  const svg = (name, extra) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" ' + (extra || '') + '>' + (I[name] || '') + '</svg>';
  return { I, svg };
});
