// Background video is the main way to play. The welcome card takes a link
// directly, and later visits open the video panel. Rooms choose their own video.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const hero = $('hero'), form = $('heroVideo'), input = $('biliIn');
  if (!hero || !form || !input) return;
  const inRoom = () => !!window.RoomMedia?.state?.joined ||
    new URLSearchParams(location.search).has('room') || /^\/r\/[a-z0-9]{4,12}\/?$/i.test(location.pathname);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const link = $('heroLink').value.trim();
    $('heroSkip').click();
    if (!link) { $('vidBtn').click(); return; }
    input.value = link;
    input.dispatchEvent(new Event('input', {bubbles:true}));
    $('biliLoad').click();
  });
  if (inRoom()) form.hidden = true;
  else if (hero.hidden && $('tut').hidden) {
    // Returning visitors keep a clear view and can resume with one press.
    if (input.value.trim()) {
      const ja = window.__I18N?.lang === 'ja';
      window.__toast(ja ? '前回の動画を再生しますか？' : '继续播放上次的视频？', ja ? '再生' : '播放', () => $('biliLoad').click());
    } else $('vidBtn').click();
  }
})();
