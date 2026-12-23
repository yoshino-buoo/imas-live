// Site-wide switches, read before the stage and music scripts.
window.SITE_CONFIG = {
  // Stage depth on a first visit: "near" (screen at the front edge) or "deep"
  // (the original six metres). Visitors switch with the stage button.
  stage: 'near',
  // The original project's five detailed band models, their two choreographed
  // songs and the fist-bump cues. Their loader also builds the audience avatars
  // and member cameras, and works with a background video. Turn this on when an
  // IDOLM@STER model pack replaces the files in performances/.
  concertPack: false,
  // Idols standing on stage, with everything that aims at them: choosing an
  // oshi, the oshi's own camera and the member editor.
  performers: false
};
document.body.classList.toggle('no-performers', !window.SITE_CONFIG.performers);
