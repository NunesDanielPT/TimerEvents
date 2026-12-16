/* What each shortcut does: name -> (cfg) => [command, arguments]. Order = order in the settings. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.ACTIONS = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  const A = {
    toggle: () => ['toggle'],
    reset: () => ['reset'],
    next: () => ['next'],
    prev: () => ['prev'],
    addSmall: c => ['add', { sec: c.steps[0] }],
    subSmall: c => ['add', { sec: -c.steps[0] }],
    addBig: c => ['add', { sec: c.steps[1] }],
    subBig: c => ['add', { sec: -c.steps[1] }],
    timerNext: () => ['select', { step: 1 }],
    timerPrev: () => ['select', { step: -1 }],
    black: () => ['black', {}],
    flash: () => ['flash', {}],
    clearMsg: () => ['messageClear'],
  };
  for (let i = 1; i <= 9; i++) A['preset' + i] = () => ['preset', { index: i }];
  for (let i = 1; i <= 5; i++) A['message' + i] = () => ['message', { index: i }];
  return A;
});
