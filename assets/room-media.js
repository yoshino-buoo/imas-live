"use strict";
window.__I18N?.register?.({
  "编辑": "編集",
  "公告已更新": "お知らせが更新されました",
  "保留草稿": "下書きを残す",
  "移除公告": "お知らせを削除",
  "公告发送失败，请重试": "お知らせを送信できませんでした。もう一度お試しください",
  "房间有新公告": "ルームに新しいお知らせがあります",
  "查看": "見る",
  "房间公告已清空": "ルームのお知らせが削除されました",
  "公告已更新，请核对后再发布": "お知らせが更新されました。内容を確認してから投稿してください",
  "请检查公告内容，最多 200 字": "お知らせの内容を確認してください（最大200文字）",
  "你已没有公告编辑权限": "お知らせの編集権限がなくなりました",
  "公告保存失败，请重试": "お知らせを保存できませんでした。もう一度お試しください",
  "直播设置保存失败，请重试": "配信設定を保存できませんでした。もう一度お試しください",
  "房间播放更新失败": "ルームの再生状態を更新できませんでした",
  "允许成员控制播放": "メンバーによる再生操作を許可",
  "设置失败，请重试": "設定できませんでした。もう一度お試しください",
  "房主已允许成员控制播放": "メンバーが再生を操作できるようになりました",
  "房主已关闭成员控制播放": "メンバーによる再生操作がオフになりました",
  "你已可以控制播放": "再生を操作できるようになりました",
  "你已不能控制播放": "再生を操作できなくなりました",
});

// Shared playback state, grants, acknowledgements and room notices.
// Player and video controllers still consume the same public RoomMedia API.
window.createRoomMedia = function ({ room, connected, toast, chat }) {
  const r = (id) => document.getElementById(id);
  const emptyRoomMedia = {
    joined: false,
    ready: false,
    supported: false,
    douyu: false,
    youtube: false,
    qie: false,
    huya: false,
    host: false,
    canControl: false,
    canManage: false,
    // Whether members may control playback; null where that cannot be chosen.
    shared: null,
    host_id: null,
    announcement: null,
    song: null,
    video: null,
    revision: 0,
  };
  let roomMediaState = emptyRoomMedia;
  const roomMediaRefs = new Set();
  function publishRoomMedia(state) {
    const previous = roomMediaState;
    roomMediaState = state;
    roomNoticeUi.sync(previous);
    control.sync(previous);
    window.dispatchEvent(new CustomEvent("roommediachange", { detail: state }));
  }
  window.RoomMedia = {
    get code() {
      return room.code;
    },
    get state() {
      return roomMediaState;
    },
    now: window.RoomClock.now,
    set(kind, media) {
      if (!roomMediaState.ready || !roomMediaState.canControl || !room.joined || !connected()) return false;
      if (kind === "video" && media?.provider === "douyu" && !roomMediaState.douyu) return false;
      if (kind === "video" && media?.provider === "youtube" && !roomMediaState.youtube) return false;
      if (kind === "video" && media?.provider === "qie" && !roomMediaState.qie) return false;
      if (kind === "video" && media?.provider === "huya" && !roomMediaState.huya) return false;
      const ref = String(++room.refN);
      try {
        room.ws.send(
          JSON.stringify({ topic: room.topic, event: "room_media", payload: { kind, media }, ref }),
        );
      } catch {
        return false;
      }
      roomMediaRefs.add(ref);
      return true;
    },
  };

  const roomNoticeUi = (() => {
    const section = r("roomNotice"),
      current = r("roomNoticeText"),
      edit = r("roomNoticeEdit");
    const editor = r("roomNoticeEditor"),
      input = r("roomNoticeInput"),
      count = r("roomNoticeCount");
    const clear = r("roomNoticeClear"),
      cancel = r("roomNoticeCancel"),
      save = r("roomNoticeSave");
    let original = null,
      pending = null;

    function reset() {
      original = pending = null;
      input.value = "";
    }
    function render() {
      const { ready, canManage, announcement } = roomMediaState;
      const editable = ready && canManage && announcement !== null;
      if (!editable) reset();
      const editing = original !== null;
      const changed = editing && !pending && original !== announcement;
      section.hidden = !ready || (!editable && !announcement);
      edit.hidden = !editable || editing;
      edit.textContent = __T(announcement ? "编辑" : "设置");
      current.hidden = !announcement || (editing && !changed);
      editor.hidden = !editing;
      if (!editing) return;
      const size = Array.from(input.value).length;
      const draft = input.value.trim();
      count.textContent = changed ? __T("公告已更新") : size + "/200";
      count.classList.toggle("warn", changed || size > 200);
      input.disabled = cancel.disabled = !!pending;
      clear.hidden = !input.value;
      clear.disabled = !!pending;
      save.disabled = !!pending || (!changed && (size > 200 || draft === announcement));
      save.textContent = __T(changed ? "保留草稿" : !draft && announcement ? "移除公告" : "发布");
    }
    window.addEventListener("langchange", render);
    edit.addEventListener("click", () => {
      original = input.value = roomMediaState.announcement;
      render();
      input.focus();
    });
    input.addEventListener("input", render);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !event.isComposing) cancel.click();
    });
    clear.addEventListener("click", () => {
      input.value = "";
      render();
      input.focus();
    });
    cancel.addEventListener("click", () => {
      reset();
      render();
      edit.focus();
    });
    save.addEventListener("click", () => {
      const { ready, canManage, announcement } = roomMediaState;
      if (!ready || !canManage || pending || original === null || !room.joined || !connected()) return;
      // Require a separate action to keep the draft after a concurrent change.
      if (original !== announcement) {
        original = announcement;
        render();
        input.focus();
        return;
      }
      const ref = String(++room.refN);
      const payload = { text: input.value.trim(), previous: original };
      try {
        room.ws.send(JSON.stringify({ topic: room.topic, event: "room_announcement", payload, ref }));
      } catch {
        toast(__T("公告发送失败，请重试"));
        return;
      }
      pending = ref;
      render();
    });

    return {
      sync(previous) {
        const { ready, announcement } = roomMediaState;
        if (previous.announcement !== announcement) {
          current.textContent = announcement || "";
          current.scrollTop = 0;
          if (ready && announcement) {
            chat.system(() => __T("房间公告") + " · " + announcement);
            if (!r("roomPanel").classList.contains("open")) {
              toast(__T("房间有新公告"), __T("查看"), () => {
                if (section.hidden) return;
                if (!r("roomPanel").classList.contains("open")) r("roomBtn").click();
                section.scrollIntoView({ block: "nearest" });
              });
            }
          } else if (ready && previous.announcement) chat.system(() => __T("房间公告已清空"));
        }
        render();
      },
      reply(message) {
        if (!pending || pending !== message.ref) return false;
        pending = null;
        if (message.payload?.status === "ok") reset();
        else {
          const reason = message.payload?.response?.reason;
          if (reason === "announcement_changed") toast(__T("公告已更新，请核对后再发布"));
          else if (reason === "invalid_announcement") toast(__T("请检查公告内容，最多 200 字"));
          else if (reason === "host_only") toast(__T("你已没有公告编辑权限"));
          else toast(__T("公告保存失败，请重试"));
        }
        render();
        return true;
      },
    };
  })();

  // The host's choice whether members may control playback.
  const control = (() => {
    const row = r("roomControl"), box = r("roomControlShared");
    let pending = null;
    function render() {
      const { ready, canManage, shared } = roomMediaState;
      row.hidden = !ready || !canManage || shared === null;
      if (!pending) box.checked = shared === true;
      box.disabled = !!pending;
    }
    box.addEventListener("change", () => {
      const ref = String(++room.refN);
      try {
        room.ws.send(JSON.stringify({ topic: room.topic, event: "room_control", payload: { on: box.checked }, ref }));
        pending = ref;
      } catch {
        toast(__T("设置失败，请重试"));
      }
      render();
    });
    return {
      sync(previous) {
        const { ready, shared, canControl, canManage } = roomMediaState;
        if (!ready) pending = null;
        else if (previous.ready && !canManage && !previous.canManage) {
          if (shared !== null && previous.shared !== null && shared !== previous.shared) {
            // Not told to somebody who is still barred.
            if (!shared || canControl) toast(__T(shared ? "房主已允许成员控制播放" : "房主已关闭成员控制播放"));
          } else if (canControl !== previous.canControl) toast(__T(canControl ? "你已可以控制播放" : "你已不能控制播放"));
        }
        render();
      },
      reply(message) {
        if (!pending || pending !== message.ref) return false;
        pending = null;
        if (message.payload?.status === "error") toast(__T("设置失败，请重试"));
        render();
        return true;
      },
    };
  })();

  // Several people may control playback, so everybody else reads who did what.
  const sameFile = (a, b) => ["type", "provider", "bv", "p", "id", "room_id", "file"].every((key) => (a?.[key] ?? null) === (b?.[key] ?? null));
  function tell(kind, before, after, by) {
    if (!by || by.pid === room.myPid || by.kind !== kind) return;
    const ja = window.__I18N?.lang === "ja", video = kind === "video";
    const what = ja ? (video ? "動画" : "曲") : video ? "视频" : "歌曲";
    const stopped = (media) => (video ? media.paused === true : !media.playing);
    let did, minor = false;
    if (!after) {
      if (!before) return;
      did = ja ? what + "を閉じました" : "关闭了" + what;
    } else if (!before || !sameFile(before, after)) did = ja ? what + "を変更しました" : "更换了" + what;
    // A song that has just been chosen starts once it is loaded; that was told already.
    else if (!video && (before.loop !== after.loop || (!before.playing && before.position === 0))) return;
    else if (stopped(before) !== stopped(after)) did = ja ? what + (stopped(after) ? "を一時停止しました" : "を再生しました") : (stopped(after) ? "暂停了" : "继续播放") + what;
    else {
      did = ja ? "再生位置を変更しました" : "调整了播放进度";
      minor = true;
    }
    const name = by.name || __T("ゲスト"), text = ja ? name + " が" + did : name + " " + did;
    toast(text);
    if (!minor) chat.system(() => text);
  }

  function join(response) {
    publishRoomMedia({
      ...roomMediaState,
      joined: true,
      ready: false,
      host: false,
      canControl: false,
      canManage: false,
      shared: null,
      supported: response?.capabilities?.includes("room_media") === true,
      douyu: response?.capabilities?.includes("douyu_live") === true,
      youtube: response?.capabilities?.includes("youtube_media") === true,
      qie: response?.capabilities?.includes("qie_live") === true,
      huya: response?.capabilities?.includes("huya_live") === true,
    });
  }

  function handle(m) {
    if (m.topic === room.topic && m.event === "room_media_state" && roomMediaState.supported && m.payload) {
      const { host_id, can_control, song, video, revision, now } = m.payload;
      // Older servers omit this field and cannot accept notice updates.
      const announcement = typeof m.payload.announcement === "string" ? m.payload.announcement : null;
      const host = host_id === room.myPid;
      // Older servers only allow the host. Never infer a grant from UI state.
      const canControl = can_control === undefined ? host : can_control === true;
      const canManage = m.payload.can_manage === undefined ? canControl : m.payload.can_manage === true;
      const shared = typeof m.payload.shared_control === "boolean" ? m.payload.shared_control : null;
      const before = roomMediaState;
      window.RoomClock.bootstrap(now);
      if (
        !roomMediaState.ready &&
        !roomMediaState.video &&
        video?.type === "vod" &&
        !canManage &&
        innerWidth < 720
      ) {
        r("roomPanel").classList.remove("open");
        r("roomBtn").setAttribute("aria-expanded", "false");
      }
      publishRoomMedia({
        ...roomMediaState,
        ready: true,
        host,
        canControl,
        canManage,
        shared,
        host_id,
        announcement,
        song,
        video,
        revision,
      });
      if (before.ready) {
        tell("video", before.video, video, m.payload.by);
        tell("song", before.song, song, m.payload.by);
      }
      return true;
    }
    if (m.event === "phx_reply" && (roomNoticeUi.reply(m) || control.reply(m))) return true;
    if (m.event === "phx_reply" && roomMediaRefs.delete(m.ref)) {
      if (m.payload?.response?.reason === "live_source_storage_unavailable") {
        toast(__T("直播设置保存失败，请重试"));
      } else if (m.payload?.status === "error") {
        toast(__T("房间播放更新失败"));
      }
      return true;
    }
    return false;
  }

  function disconnect(leave) {
    roomMediaRefs.clear();
    if (leave && roomMediaState.joined) {
      publishRoomMedia(emptyRoomMedia);
    } else if (roomMediaState.ready)
      publishRoomMedia({ ...roomMediaState, ready: false, host: false, canControl: false, canManage: false });
  }

  return { join, handle, disconnect };
};

// Follow the room timeline without repeatedly seeking a buffering player.
// The caller owns play/pause and supplies the target in seconds.
// The speed is never changed: the tempo detector listens to this very sound, and two per
// cent more moved its beats by up to a tenth of a second. Two players run equally fast, so
// they are placed exactly once, in the first seconds, and then left alone.
window.createRoomPlaybackSync = function (element) {
  const SETTLE_MS = 5000, CLOSE = .05, FAR = .2, SPARE = 5;
  let retrySeekAt = 0;
  let pending = null, seekCost = 0;
  let attempts = 0, previousDelta = null, settleUntil = null, placed = 0;

  function reset() {
    retrySeekAt = 0;
    pending = null;
    seekCost = 0;
    attempts = 0;
    previousDelta = null;
    settleUntil = null;
    placed = 0;
  }

  function bufferedThrough(start, end) {
    const ranges = element.buffered;
    for (let i = 0; i < (ranges?.length || 0); i++) {
      if (ranges.start(i) <= start && ranges.end(i) >= end) return true;
    }
    return false;
  }

  function seek(target, lead, now) {
    const position = target + lead;
    // seeked can fire immediately, before currentTime actually advances.
    pending = { now, target, position };
    previousDelta = null;
    if (element.currentTime !== position) element.currentTime = position;
  }

  function align(target, forceSeek = false) {
    if (!Number.isFinite(target)) return;
    const now = performance.now();
    let delta = target - element.currentTime;
    if (forceSeek) {
      reset();
      seek(target, 0, now);
      return;
    }
    if (element.paused || element.ended || element.seeking || element.readyState < 3) return;
    settleUntil ??= now + SETTLE_MS;
    if (pending) {
      const elapsed = (now - pending.now) / 1000;
      const progress = element.currentTime - pending.position;
      // Discard stale samples after a stall, loop, or a room timeline change.
      // Wait for sustained playback instead of measuring the seek event.
      if (elapsed > 1.2) {
        seekCost = 0;
      } else if (Math.abs(target - pending.target - elapsed) < .06 && progress >= -.01) {
        if (elapsed < .32 || (progress < .06 && elapsed < .5)) return;
        const cost = elapsed - progress;
        if (progress >= .06 && cost >= -.02 && cost <= .3) seekCost = cost < .02 ? 0 : Math.min(cost, .25);
        else if (cost > .3) seekCost = 0;
      }
      pending = null;
    }
    // Either playhead may have wrapped just before the other one.
    if (element.loop && Number.isFinite(element.duration) && Math.abs(delta) > element.duration / 2) {
      delta -= Math.sign(delta) * element.duration;
    }
    const drift = Math.abs(delta);
    // Limit normal corrections, even when a slow decoder loses more than
    // that every time it seeks. A new jump starts afresh.
    if (drift <= CLOSE || (previousDelta !== null && Math.abs(delta - previousDelta) > .2)) attempts = 0;
    previousDelta = delta;
    // How long a jump takes is only known after the first, so a few may be needed.
    const settling = now < settleUntil && placed < 4;
    // Compensate only automatic corrections in buffered media, away from
    // the end. A paused/manual seek must always land at its exact target.
    // A long rebuffer during the second seek can leave seconds of lag.
    // Only try again in buffered media, at most once every five seconds.
    const stalled = attempts >= 2 && !settling;
    const canRetry = stalled ? delta > 1 && now >= retrySeekAt + 3000 : now >= retrySeekAt;
    if (!canRetry || drift <= (settling ? CLOSE : FAR)) return;
    // Jumping forward uses up what is loaded. On a slow connection the player would only
    // stand still again, so a small lag is left until there are some seconds to spare.
    const upTo = target + seekCost + (delta > 0 ? SPARE : .1);
    const buffered = target + seekCost + .25 < element.duration &&
      bufferedThrough(target, Math.min(upTo, element.duration - .1));
    if (!buffered && (stalled || drift <= 2)) return;
    attempts++;
    retrySeekAt = now + 2000;
    // After a stall it is placed exactly again.
    placed = settling ? placed + 1 : 1;
    settleUntil = now + SETTLE_MS;
    seek(target, buffered ? seekCost : 0, now);
  }

  return { align, reset };
};
