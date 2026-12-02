(function (global) {
  'use strict';
  var SK = global.SK || (global.SK = {});

  function boot() {
    var root = document.getElementById('app');
    var game = new SK.Game();
    var ui = new SK.UI(game);
    ui.build(root);
    ui.syncSettings();
    game.setSize(game.sizes[0]);
    SK.game = game;
    SK.ui = ui;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
