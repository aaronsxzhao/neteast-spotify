// Reviewed identities are data, not global title/artist aliases. Never learn
// from score alone: each row requires an independently checked recording.
const recordings = [
  {
    // The original release bills the band. The session credits identify
    // Souichi Noriki and vocalist Yurie Kokubu, not interchangeable solo acts.
    // https://jazzshiryokan.net/jazzDB/disc_detail.php?recordID=R22793
    source: { id: 1980004799, name: 'You Need Me', artists: ['野力奏一', '国分友里恵'],
      album: 'Noriki', track: 1, durationMs: 295896 },
    target: { id: '2U8Q1DYVNLaUbImlFfY0hW', name: 'YOU NEED ME', artists: ['Noriki'],
      artistIds: ['5l9VJDyuWpDcLRRMPV4iWo'], album: 'ノリキ', albumId: '6lxQfXC6TPFnNPtH4afah7',
      durationMs: 293466, isrc: 'JPTO09529220', disc: 1, track: 1 },
    compilation: { id: '48OEwwsCiRwL82VzbE5XFs', album: 'Pacific Coast Fusion Drive',
      albumId: '4uuUTNIFvR4d1igJAwSm10', disc: 1, track: 3, evidence: 'https://music.amazon.com/albums/B0GV24HB82' },
    requireRecordingMetadata: true,
    evidence: 'https://www.qobuz.com/jp-ja/album/noriki-noriki/j0ual9vhw68hb',
    verifiedAt: '2026-12-30',
  },
  {
    // TuneCore lists English first and Japanese second. Both have the same
    // vocalist and duration, so the recording code and position are required.
    source: { id: 2164298706, name: 'Forgotten Words 忘れじの言の葉 (feat. GUMI) [English Ver.]',
      artists: ['未来古代楽団', 'GUMI'], album: 'Forgotten Words 忘れじの言の葉', track: 1, durationMs: 237377 },
    target: { id: '5QmxmKB9SOfN0ankT7hyNR', name: 'Forgotten Words (feat. GUMI) - English Ver.',
      artists: ['Mirai Kodai Orchestra', 'GUMI'], artistIds: ['4w7hVnrigmbR8fHUtt6rLr', '2XEx6N3gknSmtshM0PVuxu'],
      album: 'Forgotten Words', albumId: '5J293tCRYSM0Y2Kg9Nv9Rs',
      durationMs: 237377, isrc: 'TCJPA2471508', disc: 1, track: 1 },
    requireRecordingMetadata: true,
    evidence: 'https://linkco.re/unQacnpR?lang=en',
    verifiedAt: '2026-12-27',
  },
  {
    // TuneCore lists both translations and the featured voice on track four.
    source: { id: 2698278489, name: '⊇繧�レよ☆ス〒≠ナょ魔シ去!！⋆。:゜・*☽ (feat. 名前シレズ)',
      artists: ['佐藤乃子', '名前シレズ'], album: 'WELCOME TO THE INTERNET', track: 4, durationMs: 166666 },
    target: { id: '7stzSiRBLCkyOWWxmofeVD', name: 'This is a wonderful magic (feat. Namae Shirezu)',
      artists: ['sato noco', 'Namae Shirezu'], artistIds: ['18VhiGitw1aRTgdMPl49EV', '4J0dqdKJTomhPXDtTDygcW'],
      album: 'WELCOME TO THE INTERNET', albumId: '4WCHe7sazSX2iDJ5LyCIpo',
      durationMs: 166666, isrc: 'TCJPG2572019', disc: 1, track: 4 },
    requireRecordingMetadata: true,
    evidence: 'https://linkco.re/XTPUNbuC?lang=en',
    verifiedAt: '2026-12-26',
  },
  {
    // Seven-track album. The two-track single has identical timing but a different ISRC.
    source: { id: 2040274521, name: 'はじめのいっぽ', artists: ['このきち'], album: 'はじめのいっぽ', track: 1, durationMs: 248111 },
    target: { id: '6ZSGcsPgflpxEHdZd6d2Io', name: 'Hajimenoippo', artists: ['konokichi'],
      artistIds: ['4mXVcAUQzvvpc0jG0aidPW'], album: 'Hajimenoippo', albumId: '3y9jd0GLCBt0DnL3JuOoBg',
      durationMs: 248111, isrc: 'TCJPV2338282', disc: 1, track: 1 },
    requireRecordingMetadata: true,
    evidence: 'https://linkco.re/sXRefPd0?lang=en',
    verifiedAt: '2026-12-26',
  },
  {
    // The domestic and international releases have distinct track and
    // artist IDs. Only the confirmed recording code ties the two together.
    source: { id: 3435909229, name: 'シネマみたいな (feat. 重音テト)', artists: ['怠惰駄堕', '重音テト'],
      album: 'シネマみたいな (feat. 重音テト)', durationMs: 124800 },
    target: { id: '1PXewzDWMUzDyDx4fGmrjf', name: 'Cinema (feat. KASANE TETO)', artists: ['Taidada', 'Kasane Teto'],
      artistIds: ['75uCf2npW3Rhy0448U8WUR', '4JX0GdKx8EduY2Ck7qac4H'], album: 'Cinema (feat. KASANE TETO)',
      albumId: '6vEw7nWFP7x9RBPBVUNXvz', durationMs: 124800, isrc: 'QT66T2670699', disc: 1, track: 1 },
    requireRecordingMetadata: true,
    evidence: 'https://songdata.io/track/0Od4X4kbtqDaP0aWimHGyO/-feat-by-Teto-Kasane',
    verifiedAt: '2026-12-25',
  },
  {
    source: { id: 3445157240, name: 'GO해', artists: ['YOUNG POSSE'], album: 'GO해', durationMs: 149782 },
    target: { id: '3ySdjUjy6RJmd5xDfHruWq', name: 'GO AHEAD', artists: ['YOUNG POSSE'],
      artistIds: ['5bxwvIM9PX0CkpS6f1L2Ff'], album: 'GO AHEAD', albumId: '7kRz62nT3c0UzU1elTvzIu',
      durationMs: 149782, isrc: 'KRA382604076', disc: 1, track: 1 },
    evidence: 'https://www.melon.com/album/detail.htm?albumId=14624328',
    verifiedAt: '2026-12-24',
  },
  {
    // The album spelling differs and shares the single's ISRC.
    source: { id: 2034314487, name: '未来永劫期待ゼロ', artists: ['みゆはん'], album: '未来永劫期待ゼロ', durationMs: 195483 },
    target: { id: '6qjHPF8j70hM1tgvOapEHM', name: 'miraieigoh-kitaizaro', artists: ['mewhan'],
      artistIds: ['13tttiaoECFPQKEigVnYU6'], album: 'miraieigoh-kitaizaro', albumId: '3TXkskvLGxmq0sDwAmTZL0',
      durationMs: 195483, isrc: 'TCJPU2376557', disc: 1, track: 1 },
    evidence: 'https://linkco.re/hb6aBVdc?lang=en',
    verifiedAt: '2026-12-24',
  },
  {
    source: { id: 2066534492, name: 'すれ違い', artists: ['Soala'], album: 'すれ違い', durationMs: 226974 },
    target: { id: '3HWX8IWqeXR35Jz6IbmnAg', name: 'suretigai', artists: ['Soala'],
      artistIds: ['5MBWJMHvKch5TJxUPNOVer'], album: 'suretigai', albumId: '7cG1p6YllEi9toP0ZHz1d3',
      durationMs: 226974, isrc: 'TCJPW2370846', disc: 1, track: 1 },
    evidence: 'https://music.apple.com/us/song/1698890193',
    verifiedAt: '2026-12-24',
  },
  {
    source: { id: 22693397, name: 'pipo pipo', artists: ['Serani Poji'], album: 'one-room survival', durationMs: 262640 },
    target: { id: '7GxUPZNxNPvDToM4FkXE6G', name: 'ぴぽぴぽ', artists: ['Serani Poji'],
      artistIds: ['6JzJhoOtjzVLZpMi3Ppz3T'], album: 'ワンルームサバイバル', albumId: '2AbeJ3WRfsuNBj60drWwWi',
      durationMs: 262640, isrc: 'JPX302352350', disc: 1, track: 4 },
    evidence: 'https://ssm.lnk.to/oneroomsurvival',
    verifiedAt: '2026-12-24',
  },
  {
    // The project and platform credits belong to this studio release only.
    source: { id: 2097814963, name: '单身旅记', artists: ['八仙 8Immortals'], album: '单身旅记',
      durationMs: 238956, edition: '录音室版' },
    target: { id: '5NwebCtC7RF78RRTCcgPc6', name: '单身旅记 - 录音室版',
      artists: ['保质期艺术家', '八仙8Immortals', '网易音乐人'],
      artistIds: ['5tcIdHcEbbXTiOAmwMMT3D', '1WNGzGFLVVbuComaiSZ4Iz', '1840oxJvI0wXiRU42BSmoY'],
      album: '单身旅记 (录音室版)', albumId: '6YoPqxzNKlbx3XXgzAmWI3',
      durationMs: 238956, isrc: 'HKG731662363', disc: 1, track: 1 },
    evidence: 'https://music.amazon.com/albums/B0D84RF224',
    verifiedAt: '2026-12-23',
  },
  {
    source: { id: 2650437343, name: "真夜中のドア～Stay With Me (Single Version)", artists: ["松原みき"], album: "松原みき Meets 林哲司", durationMs: 276240 },
    target: { id: "1UDNwC9TW69EW7Qvw2X9YJ", name: "Mayonaka no Door~stay with me - Single ver.", artists: ["Miki Matsubara"],
      artistIds: ["4hUmsYcvD8C5zuVSP93jb1"], album: "Light Mellow Miki Matsubara", albumId: "5qQpJjYO87p0SamuFVk9GF",
      durationMs: 274400, isrc: "JPPC07950573", disc: 1, track: 1 },
    evidence: "https://www.ponycanyon.co.jp/music/PCCA000006091",
    verifiedAt: "2026-12-21",
  },
  {
    source: { id: 3348909132, name: "いらない", artists: ["サカナクション"], album: "いらない", durationMs: 226313 },
    target: { id: "4b4rwXmVgXV8AnVZRJPt32", name: "IRANAI", artists: ["sakanaction"],
      artistIds: ["0hCWVMGGQnRVfDgmhwLIxq"], album: "IRANAI", albumId: "4otCkdwgMXSfM77HEoHTpU",
      durationMs: 226313, isrc: "JPVI02600120", disc: 1, track: 1 },
    evidence: "https://sakanaction.jp/news/detail/3164",
    verifiedAt: "2026-12-21",
  },
  {
    source: { id: 27530429, name: "My Hero", artists: ["Sean Lennon","Karla Moheno"], album: "Alter Egos", durationMs: 162000 },
    target: { id: "269COxYqt6FL3dcW5Dg8IJ", name: "My Hero", artists: ["Sean Ono Lennon"],
      artistIds: ["5JUYSPkis2Mk6HUbmMqk1m"], album: "Alter Egos (Original Motion Picture Soundtrack)", albumId: "1FUlRnsE0kDcSCZHTeAGvv",
      durationMs: 162533, isrc: "USSUX1200042", disc: 1, track: 2 },
    evidence: "https://musicbase.net/alter-egos",
    verifiedAt: "2026-12-21",
  },
  {
    source: { id: 2160858922, name: "それはそれとして。", artists: ["meiyo","ChoQMay"], album: "それはそれとして。", durationMs: 119953 },
    target: { id: "1PGGqJ6eCnpHKJF8pLxtxw", name: "それはそれとして。", artists: ["麗（チョーキューメイ） with meiyo","meiyo"],
      artistIds: ["5SVi4NDkMiFKKkPSkucztY","6ggtLFRSvZsS61lbxLujd9"], album: "それはそれとして。", albumId: "3B0gRFeFIFLMMffYHUdvhz",
      durationMs: 119953, isrc: "JPN622400007", disc: 1, track: 1 },
    evidence: "https://choqmay-official.com/contents/755796",
    verifiedAt: "2026-12-21",
  },
  {
    source: { id: 2690524518, name: "淘汰して！", artists: ["柿崎ユウタ"], album: "祈りの練習", durationMs: 188307 },
    target: { id: "74hrlXt0b4gf3hJcqjYcom", name: "Culling!", artists: ["kakizaki yuta"],
      artistIds: ["2hOaj54S74mHupUa8fZ9Em"], album: "Etude of clair", albumId: "15PBs7XGQAByFubUi3cCJV",
      durationMs: 188307, isrc: "TCJPF2582520", disc: 1, track: 3 },
    evidence: "https://www.youtube.com/watch?v=CLAYLatSvrM",
    verifiedAt: "2026-12-21",
  },
  {
    source: { id: 22669496, name: "Day by Day", artists: ["ROUND TABLE"], album: "APRIL", durationMs: 105277 },
    target: { id: "0QXhMXvp6iiHzW9GLcWbVC", name: "Day by Day", artists: ["ROUND TABLE featuring Nino"],
      artistIds: ["3KkRgA5LEmBTfjkODZvLzG"], album: "APRIL", albumId: "7t72sVU5CudoVwTVe91tt5",
      durationMs: 105277, isrc: "JPVI00305770", disc: 1, track: 5 },
    evidence: "https://www.jvcmusic.co.jp/flyingdog/-/Discography/A016988/VICL-61106.html",
    verifiedAt: "2026-12-20",
  },
  {
    source: { id: 3341008905, name: "ネクラチューンサーカス", artists: ["かいりきベア"], album: "ネクラチューンサーカス", durationMs: 126798 },
    target: { id: "7DRwI1kq5EWGmKt4HugeGJ", name: "NEKURA TUNE CIRCUS", artists: ["Kairikibear"],
      artistIds: ["6PpaQ5s7sGyfCCL6l3yptE"], album: "NEKURA TUNE CIRCUS", albumId: "0X079YONQUIqF9htAYSkvg",
      durationMs: 126798, isrc: "QT66J2658159", disc: 1, track: 1 },
    evidence: "https://www.youtube.com/watch?v=rqyqEEkpZO0",
    verifiedAt: "2026-12-20",
  },
  {
    source: { id: 2118794415, name: "正解", artists: ["RADWIMPS"], album: "正解", durationMs: 358666 },
    target: { id: "0BxLFTINwKifg5szsaON6F", name: "Seikai", artists: ["RADWIMPS"],
      artistIds: ["1EowJ1WwkMzkCkRomFhui7"], album: "Seikai", albumId: "7AEGXvatrqwbvTKJh5J7VR",
      durationMs: 358666, isrc: "JPV972400001", disc: 1, track: 1 },
    evidence: "https://radwimps.jp/news/14795/",
    verifiedAt: "2026-12-20",
  },
  {
    source: { id: 26334360, name: "まともがわからない", artists: ["坂本慎太郎"], album: "まともがわからない", durationMs: 269653 },
    target: { id: "6nF10SdhHFoplBPcynWYcI", name: "Don't Know What's Normal", artists: ["Shintaro Sakamoto"],
      artistIds: ["4U7i0wRZh9IIHbjuECMyIq"], album: "Don't Know What's Normal", albumId: "7bJwcCp26OhNiDLkNQ8vRR",
      durationMs: 269653, isrc: "JPZ921212719", disc: 1, track: 1 },
    evidence: "https://zelonerecords.com/wordpress/?lang=ja&p=959",
    verifiedAt: "2026-12-20",
  },
  {
    source: { id: 22671888, name: "HEARTでふりむいて", artists: ["和田加奈子"], album: "DESSERTに星くずのゼリーを", durationMs: 243093 },
    target: { id: "7uovKpetIbsLiJi0yJ4Psd", name: "Heart de Furimuite", artists: ["Kanako Wada"],
      artistIds: ["1YincourPAP98F71R1rglp"], album: "Dessert ni Hoshikuzu no Zerry wo", albumId: "0Dlkz2fuppWlSrRuwUSJXI", durationMs: 243760 },
    evidence: "docs/catalog-review-2026-11-24.md",
    verifiedAt: "2026-12-18T10:36:41.408Z",
  },
  {
    // The album composer is credited on the source. Only this soundtrack
    // track is verified with the performer as the sole track credit.
    source: { id: 2788529, name: "Loving Strangers", artists: ["Jocelyn Pook", "Russian Red"], album: "Habitación En Roma", durationMs: 239000 },
    target: { id: "5quSebVkMjqDdc7JwPGgQV", name: "Loving Strangers", artists: ["Russian Red"],
      artistIds: ["47wB3vlOd130dM3k5fADQw"], album: "Habitación En Roma", albumId: "7B63OUx67Z3AeNh6DWg0Xu", durationMs: 239080 },
    alternate: { id: "0PpDlU1d96vDp1xTOp3fCj", album: "Tarifa Groove Collections 11",
      albumId: "4nXvf4f86n8xxFTpYGriwX", durationMs: 229213 },
    evidence: "docs/catalog-identities.md",
    verifiedAt: "2026-12-19T10:56:12.609Z",
  },
  {
    source: { id: 32069683, name: "ちょっと待ってよ", artists: ["never young beach"], album: "YASHINOKI HOUSE", durationMs: 203640 },
    target: { id: "42gokOGxxInN6n43Xekxqk", name: "Chotto Matteyo", artists: ["never young beach"], album: "YASHINOKI HOUSE", durationMs: 203626 },
    evidence: "https://music.apple.com/sg/song/988345548",
    verifiedAt: "2026-11-16T01:10:53.832Z",
  },
  {
    source: { id: 2103300863, name: "今天是我的", artists: ["汪晨蕊"], album: "今天是我的", durationMs: 195600 },
    target: { id: "0AcJw5tom8Lz4yocOlpwv9", name: "今天是我的", artists: ["汪晨蕊"], album: "今天是我的", durationMs: 195600 },
    evidence: "docs/catalog-review-2026-11-13.md",
    verifiedAt: "2026-11-16T01:09:41.908Z",
  },
  {
    source: { id: 2680631339, name: "いとしのエリー", artists: ["サザンオールスターズ"], album: "いとしのエリー", durationMs: 266066 },
    target: { id: "5f7nYDvM5Hj9cPJnbwZrre", name: "いとしのエリー", artists: ["サザンオールスターズ"], album: "バラッド　'77～'82", durationMs: 265373 },
    evidence: "https://southernallstars.jp/discography/artist/1/detail/82/",
    verifiedAt: "2026-11-16T01:11:33.197Z",
  },
  {
    source: { id: 2139361238, name: "ずっとずっとずっと", artists: ["大橋トリオ"], album: "『まなざし』 ～羊毛とおはなトリビュート～", durationMs: 262755 },
    target: { id: "3wBVPyrHeUoyCV2SVX7lQb", name: "ずっとずっとずっと", artists: ["Ohashi Trio"], album: "『まなざし』 ～羊毛とおはなトリビュート～", durationMs: 262754 },
    evidence: "https://ohashi-trio.com/news/detail.php?id=1115771",
    verifiedAt: "2026-11-16T10:32:39.979Z",
  },
  {
    source: { id: 454567, name: "グッドバイ・デイ", artists: ["来生たかお"], album: "テーマ・ソングス(1)CMソン", durationMs: 323996 },
    target: { id: "2lz7CkVTDjtHamN6zaQJZj", name: "Goodbye Day", artists: ["Takao Kisugi"], album: "Goodbye Day", durationMs: 319000 },
    evidence: "https://www.universal-music.co.jp/kisugi-takao/products/h00k-20154/",
    verifiedAt: "2026-11-16T10:32:48.001Z",
  },
  {
    source: { id: 22831533, name: "달아요", artists: ["朴正炫"], album: "Come To Where I Am", durationMs: 224000 },
    target: { id: "1yOXm94bEF0RzSX1gCFyGq", name: "It's Sweet", artists: ["Lena Park"], album: "Come To Where I Am", durationMs: 224906 },
    evidence: "https://music.amazon.ca/tracks/B07ZRXH6CH",
    verifiedAt: "2026-11-17T11:38:00.019Z",
  },
  {
    source: { id: 26343056, name: "Only One (Japanese Ver.)", artists: ["BoA"], album: "Only One(Japanese Ver.)", durationMs: 217506 },
    target: { id: "4FOIzp5aI8yIrStN19IPQu", name: "Only One", artists: ["BoA"], album: "Only One", durationMs: 217506, language: "japanese" },
    evidence: "https://avex.jp/boa/discography/detail.php?id=1004128",
    verifiedAt: "2026-11-18",
  },
  {
    source: { id: 26123720, name: "無人の島", artists: ["TRUE"], album: "anytime,anywhere", durationMs: 362080 },
    target: { id: "7mYFIOsNll6baBQpcakooR", name: "Mujin no Shima", artists: ["唐沢美帆"], album: "Anytime, Anywhere", durationMs: 365826 },
    evidence: "https://music.apple.com/us/song/389077799",
    verifiedAt: "2026-11-23T03:21:24.103Z",
  },
  {
    source: { id: 2119793675, name: "献给永远的", artists: ["大粉乐队"], album: "献给永远的", durationMs: 228964 },
    target: { id: "6XKkzKCnePET1vf3foFDoW", name: "Dedicated forever", artists: ["大粉樂隊"], album: "Dedicated forever", durationMs: 228964 },
    evidence: "docs/catalog-review-2026-11-24.md",
    verifiedAt: "2026-11-24T10:35:55.683Z",
  },
  {
    source: { id: 22750046, name: "一夜一代に夢見頃", artists: ["平松愛理"], album: "一夜一代に夢見頃", durationMs: 294973 },
    target: { id: "6Pt5hiVEE1qKH0mcft72ju", name: "一夜一代に夢見頃", artists: ["Eri Hiramatsu"], album: "一夜一代に夢見頃", durationMs: 293000 },
    evidence: "https://www.hiramatsueri.com/release/discography-single",
    verifiedAt: "2026-11-25T10:34:35.977Z",
  },
  {
    source: { id: 795691, name: "Yes-No", artists: ["オフコース"], album: "We are", durationMs: 275733 },
    target: { id: "6C7H84b6soUzdgXj52peoe", name: "Yes-No - アルバムヴァージョン", artists: ["Off Course"], album: "We are", durationMs: 275733 },
    evidence: "https://www.universal-music.co.jp/offcourse/products/toct-25642/",
    verifiedAt: "2026-11-30T01:18:00.295Z",
  },
  {
    source: { id: 22833488, name: "소년이여", artists: ["G-DRAGON"], album: "Heartbreaker", durationMs: 209293 },
    target: { id: "4zXViIlvKDAjvIG5Keff87", name: "A Boy", artists: ["G-DRAGON"], album: "Heartbreaker", durationMs: 209293 },
    evidence: "https://ygfamily.com/en/artists/g-dragon/discography/480",
    verifiedAt: "2026-12-06T13:03:10.388Z",
  },
  {
    source: { id: 2678565386, name: "Luxury", artists: ["한나"], album: "한나 Digital Single(Luxury)", durationMs: 220577 },
    target: { id: "5BJacoHenK3PeuWoO9SI7e", name: "Luxury", artists: ["Hannah"], album: "Luxury", durationMs: 220577 },
    evidence: "https://music.bugs.co.kr/album/8017249",
    verifiedAt: "2026-12-06T13:01:43.309Z",
  },
  {
    source: { id: 518863391, name: "흐림", artists: ["Kiggen","颂乐"], album: "흐림", durationMs: 209292 },
    target: { id: "3PbIUvrRWj8b2W3lW6l2OO", name: "Cloudy (feat. Solar)", artists: ["Kiggen","Solar"], album: "Cloudy", durationMs: 209292 },
    evidence: "https://www.youtube.com/watch?v=qob8mCS5iB4",
    verifiedAt: "2026-12-06T13:03:18.896Z",
  },
  {
    source: { id: 26112472, name: "Sky Restaurant", artists: ["Hi-Fi Set"], album: "Hi-Fi Blend Pt. 1", durationMs: 193724 },
    target: { id: "1QpybTT7CadO6tsUBnoukv", name: "スカイレストラン", artists: ["Hi-Fi Set"], album: "Hi-Fi Blend Pt. 1", durationMs: 193666 },
    evidence: "https://www.youtube.com/watch?v=46FJtHQEW2Y",
    verifiedAt: "2026-12-08T10:33:48.420Z",
  },
  {
    source: { id: 424474255, name: "혜화동", artists: ["动物园"], album: "다시가본 동물원", durationMs: 216293 },
    target: { id: "6KsUOp85auZgdfgau8gSiZ", name: "Hyehwa dong", artists: ["Zoo"], album: "Zoo I Went Back To Again", durationMs: 216317 },
    evidence: "https://www.youtube.com/watch?v=fmGsgCL8ACE",
    verifiedAt: "2026-12-13T10:35:14.868Z",
  },
  {
    source: { id: 5392945, name: "청춘", artists: ["Sanulrim"], album: "산울림 제7집 - 가지 마오", durationMs: 208053 },
    target: { id: "7rIiu97UsN0brfS4x6ZODM", name: "Younger Days", artists: ["Sanullim"], album: "The Story Of Sanullim Complete Studio Recordings", durationMs: 208053 },
    evidence: "https://musicbrainz.org/release/be5af1aa-34f6-4257-a292-22ca5a0b4a16",
    verifiedAt: "2026-12-13T10:38:02.895Z",
  },
  {
    source: { id: 829349, name: "知らない街にふたりぼっち", artists: ["Sunny Day Service"], album: "爱と笑いの夜", durationMs: 229854 },
    target: { id: "6LKouMxGdZE6QJMDl0hwNQ", name: "Shiranai Machi ni Futaribotchi", artists: ["Sunny Day Service"], album: "Ai to Warai no Yoru", durationMs: 229800 },
    evidence: "https://www.sokabekeiichi.com/about/",
    verifiedAt: "2026-12-13T10:38:10.877Z",
  },
  {
    source: { id: 432821964, name: "恋", artists: ["星野源"], album: "恋", durationMs: 253333 },
    target: { id: "1vNwRQj10QOLTOTyQYvD0s", name: "Koi", artists: ["Gen Hoshino"], primaryArtistId: "1S2S00lgLYLGHWA44qGEUs", album: "Koi", durationMs: 253333 },
    evidence: "https://www.hoshinogen.com/works/detail/?id=25",
    verifiedAt: "2026-12-17T10:39:05.281Z",
    alternate: { id: "4nmjL1mUKOAfAbo9QG9tSE", album: "POP VIRUS", durationMs: 251266, evidence: "https://www.hoshinogen.com/works/detail/?id=8", verifiedAt: "2026-12-17T10:39:13.302Z" },
  },
  {
    source: { id: 1320247722, name: "Osaka Lover", artists: ["DREAMS COME TRUE"], album: "Osaka Lover", durationMs: 266611 },
    target: { id: "2WpgKrUoWaZHQLTgT6aZBF", name: "大阪LOVER", artists: ["DREAMS COME TRUE"], primaryArtistId: "2mJOGcLR3aCHkM1uAF93or", album: "大阪LOVER", durationMs: 266560 },
    evidence: "https://dreamscometrue.com/musics/14599",
    verifiedAt: "2026-12-18T10:42:14.676Z",
    alternate: { id: "37J6Em3DXPaVOtqOTdL9rC", name: "大阪LOVER - ALBUM EDITION", album: "AND I LOVE YOU", durationMs: 293026, evidence: "https://dreamscometrue.com/musics/14548", verifiedAt: "2026-12-18T10:42:22.700Z" },
  },
  {
    source: { id: 2724175255, name: "惑星間SA", artists: ["窓辺リカ", "グミねんど民放", "白迦"], album: "惑星間SA", durationMs: 414967 },
    target: { id: "6NyV7UGY1Q5Yl1p05BhlAI", name: "Intersteller service area", artists: ["Madobe rika", "GUMINENDOMINPOU", "paika"],
      artistIds: ["6tw0KvuGj85loJXBLjxePP", "408X1zblC0K8Gb0Ha48rS6", "2AHAZRZn6hzX3ZyHvQMG75"],
      album: "Intersteller service area", albumId: "0XqgO8uzpAl7zegK05iNj3", durationMs: 414967 },
    evidence: "https://linkco.re/82nsCAbX?lang=en",
    verifiedAt: "2026-12-19T10:41:27.482Z",
  }
]
const bySource = new Map(recordings.map(row => [String(row.source.id), row]))
if (bySource.size !== recordings.length) throw new Error('Duplicate reviewed NetEase source ID')
const clean = value => String(value || '').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim()
const roster = artists => JSON.stringify(artists.map(clean))
function sameSource(song, source) {
  if (source.track && song.no && song.no !== source.track) return false
  if (source.edition && ![song.alia, song.alias, song.tns, song.transNames]
    .some(names => Array.isArray(names) && names.includes(source.edition))) return false
  return clean(song.name) === clean(source.name) && Number(song.dt || song.duration) === source.durationMs &&
    clean(song.al?.name || song.album?.name) === clean(source.album) &&
    roster((song.ar || song.artists || []).map(a => a.name)) === roster(source.artists)
}
export function reviewedRecording(song) {
  const row = bySource.get(String(song.id))
  if (row && sameSource(song, row.source)) return row
}

// These releases are retrieval leads only, never approval to play them.
// Keep track/artist/album IDs bound to their original source. See docs/catalog-identities.md.
const secondary = new Map([
  ['4989685', {
    source: { name: 'ロマンティックあげるよ', artists: ['橋本潮'], album: 'ドラゴンボール全曲集', durationMs: 230066 },
    editions: [
      { id: '6jrUkiTkD90JPUWcPfO8w1', artist: '6rh54tROaLOFxWkHMPIs3q', album: '1r6tlmd0G6GGLisI6zBg6j', duration: 240453 },
      { id: '2AjDoF7ztOsQONrBb5yMfO', artist: '3bLgzFw53ebHGdsJxGeNVS', album: '7vBIXQY4Fzvs6NZzkSTyUf', duration: 240453 },
      { id: '74J7y0GHbxsLdhJzU8ayqd', artist: '3bLgzFw53ebHGdsJxGeNVS', album: '7I0rhR7ROC1jJGKEHYVQDW', duration: 229200 },
    ],
  }],
])

export function secondaryEditions(song) {
  const row = secondary.get(String(song.id))
  return row && sameSource(song, row.source) ? row.editions : []
}

export function validSecondary(edition, candidate) {
  return candidate.id === edition.id && candidate.artists?.length === 1 && candidate.artists[0].id === edition.artist &&
    candidate.album?.id === edition.album && candidate.duration_ms === edition.duration &&
    candidate.is_playable === true && !candidate.restrictions?.reason
}

// A slash is also used in translations, band names and medleys. Only expand
// reviewed sources with independent evidence of the complete release order.
const sequences = [{
  source: { id: 5057823, name: "Jack Rabbit Slim's Twist Contest / You Never Can Tell",
    artists: ["Jerome Patrick Hoban", "Uma Thurman", "Chuck Berry"], album: "Pulp Fiction", durationMs: 192666 },
  album: { id: "2Rosrqy5gnHaKLrh2ctnVq", name: "Pulp Fiction (Music From The Motion Picture)" },
  disc: 1, firstTrack: 11,
  parts: [
    { id: "1FaU01TqZoXyaaUtB04Ms1", name: "Jack Rabbit Slims Twist Contest", durationMs: 32253,
      artists: [{ id: "0VKYMZwdVIzv4WUlEk1VdR", name: "Jerome Patrick Hoban" }] },
    { id: "7p6ZGUXjUe0ctAu5RNnghu", name: "You Never Can Tell", durationMs: 161453,
      artists: [{ id: "293zczrfYafIItmnmM3coR", name: "Chuck Berry" }] },
  ],
  evidence: "docs/catalog-review-2026-11-13.md",
  verifiedAt: "2026-12-19",
}]
const sequenceBySource = new Map()
for (const sequence of sequences) {
  const key = String(sequence.source.id)
  const { parts } = sequence
  if (bySource.has(key) || sequenceBySource.has(key) || parts.length !== 2 || parts[0].id === parts[1].id) {
    throw new Error('Invalid reviewed track sequence')
  }
  sequenceBySource.set(key, sequence)
}
export function reviewedSequence(song) {
  const row = sequenceBySource.get(String(song.id))
  if (row && sameSource(song, row.source)) return row
}

export function matchesSequencePart(sequence, index, track) {
  const part = sequence.parts[index]
  return Boolean(part && track?.id === part.id && track.is_playable === true && !track.restrictions?.reason &&
    (track.disc_number == null || track.disc_number === sequence.disc) &&
    (track.track_number == null || track.track_number === sequence.firstTrack + index) &&
    track.album?.id === sequence.album.id && clean(track.album.name) === clean(sequence.album.name) &&
    clean(track.name) === clean(part.name) && track.duration_ms === part.durationMs &&
    track.artists?.length === part.artists.length && part.artists.every((a, i) =>
      a.id === track.artists[i]?.id && clean(a.name) === clean(track.artists[i]?.name)))
}
export function reviewedCandidate(song, candidate) {
  const row = reviewedRecording(song)
  if (!row || !candidate.id) return null
  const { target, alternate, compilation } = row
  // An album counterpart shares the ordered credits and artist ID. If its
  // title includes an edition suffix, match that reviewed title verbatim.
  let edition = candidate.id === alternate?.id ? alternate : target
  // A verified compilation can move a track. Only its release coordinates
  // can differ. Never relax the title, artist IDs, ISRC or exact running time.
  if (candidate.id === compilation?.id) {
    if (!row.requireRecordingMetadata || !target.isrc || !target.artistIds?.length ||
      !compilation.albumId || !compilation.disc || !compilation.track) return null
    const { id, album, albumId, disc, track } = compilation
    edition = { ...target, id, album, albumId, disc, track }
  }
  if ((row.source.edition || row.requireRecordingMetadata) && (candidate.external_ids?.isrc !== edition.isrc ||
    candidate.disc_number !== edition.disc || candidate.track_number !== edition.track)) return null
  // A verified release may bind the whole roster instead of a single
  // primary ID. Reuse that stronger identity for the alternate too.
  if (edition === alternate && !target.primaryArtistId && !target.artistIds?.length) return null
  // A second pressing can change both catalog IDs. Only a verified recording
  // code, full artist IDs, release metadata and position can bridge that gap.
  if (candidate.id !== edition.id) {
    if (!target.isrc || !target.artistIds?.length || !target.disc || !target.track ||
      candidate.external_ids?.isrc !== target.isrc || candidate.disc_number !== target.disc ||
      candidate.track_number !== target.track || !/^[A-Za-z0-9]{22}$/.test(candidate.id) ||
      !/^[A-Za-z0-9]{22}$/.test(candidate.album?.id)) return null
  } else if (edition.albumId && candidate.album?.id !== edition.albumId) return null
  if (edition.isrc && candidate.external_ids?.isrc != null && candidate.external_ids.isrc !== edition.isrc) return null
  if (edition.disc && candidate.disc_number != null && candidate.disc_number !== edition.disc) return null
  if (edition.track && candidate.track_number != null && candidate.track_number !== edition.track) return null
  if ((target.primaryArtistId || target.artistIds) && (candidate.is_playable !== true || candidate.restrictions?.reason)) return null
  if (target.primaryArtistId && candidate.artists?.[0]?.id !== target.primaryArtistId) return null
  if (target.artistIds && (target.artistIds.length !== target.artists.length ||
    !target.artistIds.every((id, i) => id && id === candidate.artists?.[i]?.id))) return null
  return clean(candidate.name) === clean(edition.name ?? target.name) &&
    roster((candidate.artists || []).map(a => a.name)) === roster(target.artists) &&
    clean(candidate.album?.name) === clean(edition.album) && Number(candidate.duration_ms) === edition.durationMs ? row : null
}
