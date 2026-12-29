"use strict";
// A song title that people can read, say and recognise next to a room's code.
// It is worked out from the code alone, so everybody sees the same one and neither the
// server nor the code itself knows about it. Two rooms may share a title; codes never do.
// The songs are those each agency sings most at its lives (setlists on imas-db.jp, December 2026).
// Changing the list or its order gives open rooms other titles, nothing more.
window.roomSong = (() => {
  const songs = [
    // 765PRO ALLSTARS
    "THE IDOLM@STER", "READY!!", "キラメキラリ", "M@STERPIECE", "自分REST@RT", "GO MY WAY!!", "乙女よ大志を抱け!!", "マリオネットの心",
    "空", "風花", "待ち受けプリンス", "いっぱいいっぱい", "エージェント夜を往く", "The world is all one !!", "オーバーマスター", "きゅんっ!ヴァンパイアガール",
    "relations", "my song", "ラムネ色 青春", "黎明スターライン", "CHANGE!!!!", "フタリの記憶", "edeN", "スタ→トスタ→", "愛 LIKE ハンバーガー",
    "蒼い鳥", "目が逢う瞬間", "約束",
    // 346
    "お願い!シンデレラ", "GOIN'!!!", "Orange Sapphire", "Yes! Party Time!!", "Tulip", "Shine!!", "ガールズ・イン・ザ・フロンティア",
    "Nation Blue", "Love∞Destiny", "あんずのうた", "ハイファイ☆デイズ", "BEYOND THE STARLIGHT", "サマカニ!!", "S(mile)ING!",
    "Never say never", "生存本能ヴァルキュリア", "純情Midnight伝説", "クレイジークレイジー", "TOKIMEKIエスカレート", "美に入り彩を穿つ",
    "Absolute NIne", "さよならアンドロメダ", "∀NSWER", "Star!!", "アタシポンコツアンドロイド", "EVERMORE", "M@GIC☆", "輝く世界の魔法",
    // 765 MILLION ALLSTARS
    "Thank You!", "Dreaming!", "Brand New Theater!", "Welcome!!", "Sentimental Venus", "素敵なキセキ", "DIAMOND DAYS",
    "PRETTY DREAMER", "Blue Symphony", "UNION!!", "Eternal Harmony", "Marionetteは眠らない", "透明なプロローグ",
    "トキメキの音符になって", "Happy Darling", "瞳の中のシリウス", "Precious Grain", "FairyTaleじゃいられない", "ハッピー☆ラッキー☆ジェットマシーン",
    "花ざかりWeekend✿", "ジレるハートに火をつけて", "Crossing!", "Growing Storm!", "Flyers!!!", "Raise the FLAG",
    "Princess Be Ambitious!!", "深層マーメイド", "恋心マスカレード",
    // 315
    "DRIVE A LIVE", "Beyond The Dream", "バーニン・クールで輝いて", "MOON NIGHTのせいにして", "Legacy of Spirit", "JOKER↗オールマイティ",
    "Reason!!", "Growing Smiles!", "Study Equal Magic!", "夢色VOYAGER", "Tone's Destiny", "勇敢なるキミへ",
    "もっふ・いんざぼっくす♪", "GLORIOUS RO@D", "NEXT STAGE!", "情熱…FIGHTER", "喝彩!～花鳥風月～", "Reversed Masquerade",
    "DRAMATIC NONFICTION", "STARLIGHT CELEBRATE!", "スマイル・エンゲージ", "PRIDE STAR", "VICTORY BELIEVER",
    "Symphonic Brave", "サ・ヨ・ナ・ラ Summer Holiday", "BRAND NEW FIELD", "Sunset★Colors",
    // 283
    "Spread the Wings!!", "いつだって僕らは", "Hide & Attack", "あの花のように", "OH MY GOD", "シャイノグラフィ", "Dye the sky.",
    "Ambitious Eve", "Multicolored Sky", "Wandering Dream Chaser", "Fly and Fly", "Black Reverie",
    "Fashionable", "Twinkle way", "太陽キッス", "五ツ座流星群", "ビーチブレイバー", "ダブル・イフェクト", "無自覚アプリオリ", "純白トロイメライ",
    "Resonance⁺", "ヒカリのdestination", "アルストロメリア", "バベルシティ・グレイス", "夢咲きAfter school", "くだらないや", "Color Days",
    // 初星学園
    "Campus mode!!", "初", "キミとセミブルー", "標", "Fighting My Way", "ミラクルナナウ(゜∀゜)!", "Howling over the World",
    "ENDLESS DANCE", "がむしゃらに行こう!", "白線", "仮装狂騒曲", "Luna say maybe", "冠菊", "古今東西ちょちょいのちょい", "世界一可愛い私",
    "clumsy trick", "Star-mine", "Wonder Scale", "小さな野望", "ツキノカメ", "Fluorite", "Tame-Lie-One-Step", "光景",
    "The Rolling Riceball", "Yellow Big Bang!",
  ];
  return code => {
    let hash = 2166136261;
    for (const letter of String(code)) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619);
    hash = Math.imul(hash ^ hash >>> 15, 2246822507);
    return songs[((hash ^ hash >>> 13) >>> 0) % songs.length];
  };
})();
