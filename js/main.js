/* ===== Entry Point — initializes SaveManager, Phaser 3 Game, and UIManager ===== */
(function (IP) {
  window.addEventListener('DOMContentLoaded', function () {
    IP.Save.init();

    var config = {
      type: Phaser.AUTO,
      parent: 'game-container',
      width: IP.CFG.W,
      height: IP.CFG.H,
      backgroundColor: '#0b0e1c',
      pixelArt: true,
      antialias: false,
      roundPixels: true,
      fps: { target: 60, forceSetTimeOut: false },
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH
      },
      scene: [IP.Scenes.BootScene, IP.Scenes.BattleScene, IP.Scenes.GachaScene]
    };

    IP.Events.on('assetsReady', function () {
      IP.UI.init();
    });

    IP.game = new Phaser.Game(config);
  });
})(window.IP);
