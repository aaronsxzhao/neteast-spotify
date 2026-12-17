// Reviewed identities are data, not global title/artist aliases. Never learn
// from score alone: each row requires an independently checked recording.
const recordings = [
  {
    "source": {
      "id": 32069683,
      "name": "ちょっと待ってよ",
      "artists": [
        "never young beach"
      ],
      "album": "YASHINOKI HOUSE",
      "durationMs": 203640
    },
    "target": {
      "id": "42gokOGxxInN6n43Xekxqk",
      "name": "Chotto Matteyo",
      "artists": [
        "never young beach"
      ],
      "album": "YASHINOKI HOUSE",
      "durationMs": 203626
    },
    "evidence": "https://music.apple.com/sg/song/988345548",
    "verifiedAt": "2026-11-16T01:10:53.832Z"
  },
  {
    "source": {
      "id": 2103300863,
      "name": "今天是我的",
      "artists": [
        "汪晨蕊"
      ],
      "album": "今天是我的",
      "durationMs": 195600
    },
    "target": {
      "id": "0AcJw5tom8Lz4yocOlpwv9",
      "name": "今天是我的",
      "artists": [
        "汪晨蕊"
      ],
      "album": "今天是我的",
      "durationMs": 195600
    },
    "evidence": "docs/catalog-review-2026-11-13.md",
    "verifiedAt": "2026-11-16T01:09:41.908Z"
  },
  {
    "source": {
      "id": 2680631339,
      "name": "いとしのエリー",
      "artists": [
        "サザンオールスターズ"
      ],
      "album": "いとしのエリー",
      "durationMs": 266066
    },
    "target": {
      "id": "5f7nYDvM5Hj9cPJnbwZrre",
      "name": "いとしのエリー",
      "artists": [
        "サザンオールスターズ"
      ],
      "album": "バラッド　'77～'82",
      "durationMs": 265373
    },
    "evidence": "https://southernallstars.jp/discography/artist/1/detail/82/",
    "verifiedAt": "2026-11-16T01:11:33.197Z"
  },
  {
    "source": {
      "id": 2139361238,
      "name": "ずっとずっとずっと",
      "artists": [
        "大橋トリオ"
      ],
      "album": "『まなざし』 ～羊毛とおはなトリビュート～",
      "durationMs": 262755
    },
    "target": {
      "id": "3wBVPyrHeUoyCV2SVX7lQb",
      "name": "ずっとずっとずっと",
      "artists": [
        "Ohashi Trio"
      ],
      "album": "『まなざし』 ～羊毛とおはなトリビュート～",
      "durationMs": 262754
    },
    "evidence": "https://ohashi-trio.com/news/detail.php?id=1115771",
    "verifiedAt": "2026-11-16T10:32:39.979Z"
  },
  {
    "source": {
      "id": 454567,
      "name": "グッドバイ・デイ",
      "artists": [
        "来生たかお"
      ],
      "album": "テーマ・ソングス(1)CMソン",
      "durationMs": 323996
    },
    "target": {
      "id": "2lz7CkVTDjtHamN6zaQJZj",
      "name": "Goodbye Day",
      "artists": [
        "Takao Kisugi"
      ],
      "album": "Goodbye Day",
      "durationMs": 319000
    },
    "evidence": "https://www.universal-music.co.jp/kisugi-takao/products/h00k-20154/",
    "verifiedAt": "2026-11-16T10:32:48.001Z"
  },
  {
    "source": {
      "id": 22831533,
      "name": "달아요",
      "artists": [
        "朴正炫"
      ],
      "album": "Come To Where I Am",
      "durationMs": 224000
    },
    "target": {
      "id": "1yOXm94bEF0RzSX1gCFyGq",
      "name": "It's Sweet",
      "artists": [
        "Lena Park"
      ],
      "album": "Come To Where I Am",
      "durationMs": 224906
    },
    "evidence": "https://music.amazon.ca/tracks/B07ZRXH6CH",
    "verifiedAt": "2026-11-17T11:38:00.019Z"
  },
  {
    "source": {
      "id": 26343056,
      "name": "Only One (Japanese Ver.)",
      "artists": ["BoA"],
      "album": "Only One(Japanese Ver.)",
      "durationMs": 217506
    },
    "target": {
      "id": "4FOIzp5aI8yIrStN19IPQu",
      "name": "Only One",
      "artists": ["BoA"],
      "album": "Only One",
      "durationMs": 217506,
      "language": "japanese"
    },
    "evidence": "https://avex.jp/boa/discography/detail.php?id=1004128",
    "verifiedAt": "2026-11-18"
  },
  {
    "source": {
      "id": 26123720,
      "name": "無人の島",
      "artists": ["TRUE"],
      "album": "anytime,anywhere",
      "durationMs": 362080
    },
    "target": {
      "id": "7mYFIOsNll6baBQpcakooR",
      "name": "Mujin no Shima",
      "artists": ["唐沢美帆"],
      "album": "Anytime, Anywhere",
      "durationMs": 365826
    },
    "evidence": "https://music.apple.com/us/song/389077799",
    "verifiedAt": "2026-11-23T03:21:24.103Z"
  },
  {
    "source": {
      "id": 2119793675,
      "name": "献给永远的",
      "artists": ["大粉乐队"],
      "album": "献给永远的",
      "durationMs": 228964
    },
    "target": {
      "id": "6XKkzKCnePET1vf3foFDoW",
      "name": "Dedicated forever",
      "artists": ["大粉樂隊"],
      "album": "Dedicated forever",
      "durationMs": 228964
    },
    "evidence": "docs/catalog-review-2026-11-24.md",
    "verifiedAt": "2026-11-24T10:35:55.683Z"
  },
  {
    "source": {
      "id": 22750046,
      "name": "一夜一代に夢見頃",
      "artists": ["平松愛理"],
      "album": "一夜一代に夢見頃",
      "durationMs": 294973
    },
    "target": {
      "id": "6Pt5hiVEE1qKH0mcft72ju",
      "name": "一夜一代に夢見頃",
      "artists": ["Eri Hiramatsu"],
      "album": "一夜一代に夢見頃",
      "durationMs": 293000
    },
    "evidence": "https://www.hiramatsueri.com/release/discography-single",
    "verifiedAt": "2026-11-25T10:34:35.977Z"
  },
  {
    "source": {
      "id": 795691,
      "name": "Yes-No",
      "artists": ["オフコース"],
      "album": "We are",
      "durationMs": 275733
    },
    "target": {
      "id": "6C7H84b6soUzdgXj52peoe",
      "name": "Yes-No - アルバムヴァージョン",
      "artists": ["Off Course"],
      "album": "We are",
      "durationMs": 275733
    },
    "evidence": "https://www.universal-music.co.jp/offcourse/products/toct-25642/",
    "verifiedAt": "2026-11-30T01:18:00.295Z"
  },
  {
    "source": {
      "id": 22833488,
      "name": "소년이여",
      "artists": ["G-DRAGON"],
      "album": "Heartbreaker",
      "durationMs": 209293
    },
    "target": {
      "id": "4zXViIlvKDAjvIG5Keff87",
      "name": "A Boy",
      "artists": ["G-DRAGON"],
      "album": "Heartbreaker",
      "durationMs": 209293
    },
    "evidence": "https://ygfamily.com/en/artists/g-dragon/discography/480",
    "verifiedAt": "2026-12-06T13:03:10.388Z"
  },
  {
    "source": {
      "id": 2678565386,
      "name": "Luxury",
      "artists": ["한나"],
      "album": "한나 Digital Single(Luxury)",
      "durationMs": 220577
    },
    "target": {
      "id": "5BJacoHenK3PeuWoO9SI7e",
      "name": "Luxury",
      "artists": ["Hannah"],
      "album": "Luxury",
      "durationMs": 220577
    },
    "evidence": "https://music.bugs.co.kr/album/8017249",
    "verifiedAt": "2026-12-06T13:01:43.309Z"
  },
  {
    "source": {
      "id": 518863391,
      "name": "흐림",
      "artists": ["Kiggen", "颂乐"],
      "album": "흐림",
      "durationMs": 209292
    },
    "target": {
      "id": "3PbIUvrRWj8b2W3lW6l2OO",
      "name": "Cloudy (feat. Solar)",
      "artists": ["Kiggen", "Solar"],
      "album": "Cloudy",
      "durationMs": 209292
    },
    "evidence": "https://www.youtube.com/watch?v=qob8mCS5iB4",
    "verifiedAt": "2026-12-06T13:03:18.896Z"
  },
  {
    "source": {
      "id": 26112472,
      "name": "Sky Restaurant",
      "artists": ["Hi-Fi Set"],
      "album": "Hi-Fi Blend Pt. 1",
      "durationMs": 193724
    },
    "target": {
      "id": "1QpybTT7CadO6tsUBnoukv",
      "name": "スカイレストラン",
      "artists": ["Hi-Fi Set"],
      "album": "Hi-Fi Blend Pt. 1",
      "durationMs": 193666
    },
    "evidence": "https://www.youtube.com/watch?v=46FJtHQEW2Y",
    "verifiedAt": "2026-12-08T10:33:48.420Z"
  },
  {
    "source": {
      "id": 424474255,
      "name": "혜화동",
      "artists": ["动物园"],
      "album": "다시가본 동물원",
      "durationMs": 216293
    },
    "target": {
      "id": "6KsUOp85auZgdfgau8gSiZ",
      "name": "Hyehwa dong",
      "artists": ["Zoo"],
      "album": "Zoo I Went Back To Again",
      "durationMs": 216317
    },
    "evidence": "https://www.youtube.com/watch?v=fmGsgCL8ACE",
    "verifiedAt": "2026-12-13T10:35:14.868Z"
  },
  {
    "source": {
      "id": 5392945,
      "name": "청춘",
      "artists": ["Sanulrim"],
      "album": "산울림 제7집 - 가지 마오",
      "durationMs": 208053
    },
    "target": {
      "id": "7rIiu97UsN0brfS4x6ZODM",
      "name": "Younger Days",
      "artists": ["Sanullim"],
      "album": "The Story Of Sanullim Complete Studio Recordings",
      "durationMs": 208053
    },
    "evidence": "https://musicbrainz.org/release/be5af1aa-34f6-4257-a292-22ca5a0b4a16",
    "verifiedAt": "2026-12-13T10:38:02.895Z"
  },
  {
    "source": {
      "id": 829349,
      "name": "知らない街にふたりぼっち",
      "artists": ["Sunny Day Service"],
      "album": "爱と笑いの夜",
      "durationMs": 229854
    },
    "target": {
      "id": "6LKouMxGdZE6QJMDl0hwNQ",
      "name": "Shiranai Machi ni Futaribotchi",
      "artists": ["Sunny Day Service"],
      "album": "Ai to Warai no Yoru",
      "durationMs": 229800
    },
    "evidence": "https://www.sokabekeiichi.com/about/",
    "verifiedAt": "2026-12-13T10:38:10.877Z"
  },
  {
    "source": {
      "id": 432821964,
      "name": "恋",
      "artists": ["星野源"],
      "album": "恋",
      "durationMs": 253333
    },
    "target": {
      "id": "1vNwRQj10QOLTOTyQYvD0s",
      "name": "Koi",
      "artists": ["Gen Hoshino"],
      "primaryArtistId": "1S2S00lgLYLGHWA44qGEUs",
      "album": "Koi",
      "durationMs": 253333
    },
    "evidence": "https://www.hoshinogen.com/works/detail/?id=25",
    "verifiedAt": "2026-12-17T10:39:05.281Z",
    "alternate": {
      "id": "4nmjL1mUKOAfAbo9QG9tSE",
      "album": "POP VIRUS",
      "durationMs": 251266,
      "evidence": "https://www.hoshinogen.com/works/detail/?id=8",
      "verifiedAt": "2026-12-17T10:39:13.302Z"
    }
  }
]
const clean = value => String(value || '').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim()
const roster = artists => JSON.stringify(artists.map(clean))
export function reviewedRecording(song) {
  return recordings.find(({ source:s }) => String(song.id) === String(s.id) && clean(song.name) === clean(s.name) &&
    roster((song.ar || song.artists || []).map(a=>a.name)) === roster(s.artists) &&
    clean(song.al?.name || song.album?.name) === clean(s.album) && Number(song.dt || song.duration) === s.durationMs)
}
export function reviewedCandidate(song, candidate) {
  const row = reviewedRecording(song)
  if (!row || !candidate.id) return null
  const { target, alternate } = row
  // An album counterpart shares the exact title, ordered credits and artist ID.
  // Its recording ID, album and duration must be independently verified.
  const edition = candidate.id === target.id ? target : alternate
  if (!edition || candidate.id !== edition.id || (edition === alternate && !target.primaryArtistId)) return null
  if (target.primaryArtistId && (candidate.artists?.[0]?.id !== target.primaryArtistId ||
    candidate.is_playable !== true || candidate.restrictions?.reason)) return null
  return clean(candidate.name) === clean(target.name) &&
    roster((candidate.artists || []).map(a => a.name)) === roster(target.artists) &&
    clean(candidate.album?.name) === clean(edition.album) && Number(candidate.duration_ms) === edition.durationMs ? row : null
}
