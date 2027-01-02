// What the stage's screen shows while music from the music page is on: cover, title, singers
// and how far the song is, small in the middle, on the cover out of focus. It is a picture
// only, the controls are on the page.
// Returns 0 where there is no such song, 1 if the picture is still right, 2 if it was drawn anew.
window.songScreen = (() => {
  'use strict';
  const SIDE = 38, GAP = 10, ROOM = 104; // The cover, and the words beside it. The screen is 256 wide and 84 high.
  const NOTE = new Path2D('M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0a3 3 0 0 1 6 0M21 16a3 3 0 1 1-6 0a3 3 0 0 1 6 0');
  let shown = '', cover = null, family = '';

  // The cover spread over the whole screen, out of focus: made very small, then twice as large
  // again and again. In one step the few points it had would show as squares.
  function spread(picture) {
    let last = null;
    for (const width of [128, 64, 32, 16, 32, 64, 128, 256]) {
      const sheet = Object.assign(document.createElement('canvas'), {width, height:Math.round(width * .33)}), pen = sheet.getContext('2d');
      if (last) pen.drawImage(last, 0, 0, width, sheet.height);
      else {
        const high = picture.naturalWidth * .33;
        pen.drawImage(picture, 0, (picture.naturalHeight - high) / 2, picture.naturalWidth, high, 0, 0, width, sheet.height);
      }
      last = sheet;
    }
    return last;
  }
  function fetchCover(url) {
    const mine = cover = {url, picture:null, haze:null};
    if (!url) return;
    const picture = new Image();
    picture.onload = () => { mine.haze = spread(picture); mine.picture = picture; };
    picture.src = url;
  }
  const clock = seconds => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');

  function draw(pen, wide, high, track, time, length, held) {
    const ground = pen.createLinearGradient(0, 0, wide, high);
    ground.addColorStop(0, '#1b2350');
    ground.addColorStop(1, '#0a0f24');
    pen.fillStyle = ground;
    pen.fillRect(0, 0, wide, high);
    pen.imageSmoothingQuality = 'high';
    if (cover.haze) {
      pen.drawImage(cover.haze, 0, 0, wide, high);
      pen.fillStyle = 'rgba(8,10,24,.76)'; // Covers are often white, and this is a dark hall.
      pen.fillRect(0, 0, wide, high);
    }

    const x = (wide - SIDE - GAP - ROOM) / 2, y = (high - SIDE) / 2, left = x + SIDE + GAP;
    pen.save();
    pen.beginPath();
    pen.roundRect(x, y, SIDE, SIDE, 3.5);
    pen.clip();
    if (cover.picture) pen.drawImage(cover.picture, x, y, SIDE, SIDE);
    else {
      pen.fillStyle = 'rgba(255,255,255,.1)';
      pen.fillRect(x, y, SIDE, SIDE);
      pen.translate(x + SIDE / 2 - 8, y + SIDE / 2 - 8);
      pen.scale(2 / 3, 2 / 3);
      pen.strokeStyle = 'rgba(255,255,255,.6)';
      pen.lineWidth = 1.7;
      pen.lineCap = pen.lineJoin = 'round';
      pen.stroke(NOTE);
    }
    pen.restore();

    family ||= getComputedStyle(document.body).fontFamily;
    pen.textBaseline = 'alphabetic';
    // One line each. A long title is set smaller first, and then cut off.
    const line = (text, size, least, weight, base) => {
      pen.font = `${weight} ${size}px ${family}`;
      const need = pen.measureText(text).width;
      if (need > ROOM) pen.font = `${weight} ${Math.max(least, size * ROOM / need)}px ${family}`;
      if (pen.measureText(text).width > ROOM) {
        const signs = [...text];
        while (signs.length && pen.measureText(signs.join('') + '…').width > ROOM) signs.pop();
        text = signs.join('') + '…';
      }
      pen.fillText(text, left, y + base);
    };
    const who = track.library?.artists.join('、');
    pen.fillStyle = '#fff';
    line(track.title, 10, 7, 700, who ? 10 : 14);
    pen.fillStyle = 'rgba(255,255,255,.7)';
    if (who) line(who, 6, 6, 500, 19);

    const bar = (length, colour) => { pen.fillStyle = colour; pen.beginPath(); pen.roundRect(left, y + 25.5, length, 2, 1); pen.fill(); };
    bar(ROOM, 'rgba(255,255,255,.24)');
    if (length) bar(Math.max(2, ROOM * time / length), held ? 'rgba(255,255,255,.6)' : '#ff8fa6');
    pen.font = `600 5.5px ${family}`;
    pen.fillStyle = 'rgba(255,255,255,.7)';
    pen.fillText(clock(length ? time : 0), left, y + 36);
    pen.textAlign = 'right';
    pen.fillText(length ? clock(length) : '–:––', left + ROOM, y + 36);
  }

  return (pen, wide, high) => {
    const player = window.practiceMusic, on = player?.on;
    if (!on || on.staged || window.SITE_CONFIG?.concertPack) { shown = ''; return 0; }
    const {track} = on, url = window.concertCatalog.coverUrl(track), length = player.length, time = Math.min(player.time, length || Infinity);
    if (cover?.url !== url) fetchCover(url);
    const now = [track.key, !!cover.picture, player.held, Math.floor(time * 4), Math.round(length)].join('|');
    if (now === shown) return 1;
    shown = now;
    pen.save();
    draw(pen, wide, high, track, time, length, player.held);
    pen.restore();
    return 2;
  };
})();
