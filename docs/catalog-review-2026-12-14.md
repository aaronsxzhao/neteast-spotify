# December 14 catalog review

The [scheduled sync](https://github.com/aaronsxzhao/neteast-spotify/actions/runs/49215308835) imported **28/30 tracks (93.3%)** from 12:52:51 to 13:03:19 Beijing time. Spotify received 84 requests with no retries. The matcher spent 59 catalog calls on matches and 22 on misses. Two read-only owner checks returned the expected account, playlist and 28 items.

The review sent 47 of 50 allowed HTTP requests at an eight-second minimum interval. This includes 42 catalog jobs and five authorization or ownership checks. Both plans completed with zero retries, zero 429s and no pending album pages. No sync was dispatched and the playlist was unchanged.

## Both misses remain open

| Source | Evidence, exclusions and next step |
|---|---|
| 柴 鱼 の c a l l i n g【已售】 · 幸子小姐拜托了 | [NetEase single](https://music.163.com/album?id=35846642) has one track at 151,823 ms. The original 13 calls included the compact title and the spaced title with the sale notice. Follow-up covered both Chinese scripts, the original spacing without the notice, calling, the compact Japanese album name and the artist alone. [正 在 营 业](https://open.spotify.com/track/15NNxhaeWGyb8DJr44MXOV) was the only artist-filtered result. Its complete one-track release has a different title and runs 109,723 ms. An [upload](https://www.youtube.com/watch?v=AZenBJCV870) mentions Tennis's I'm Callin' as source material. That does not identify the requested edit. Obtain the producer's distribution link or recording identifier. |
| Ooh Baby · Craig Ruhnke | [NetEase](https://music.163.com/song?id=1303026047) lists 217,979 ms and a one-track release. The separate album read returned code -462. [True Love](https://soundsgood-store.com/34/?idx=7686) lists B3 at 3:38. [MusicBrainz](https://musicbrainz.org/release/32dab43b-d7e9-4876-a69d-dcba61fdbfdd) connects the title to Ooo Baby (You're Drivin' Me Crazy). The sync spent nine calls. After reusing the prior True Love and Keep the Flame searches, the review tried the alternate spelling, Craig Ruhnke alone, クレイグ・ランク, the extended wording and the album. No result established his recording. Craig Wasson and Ciara are different performers. Follow the licensed reissue's digital distributor or ISRC. |

Neither miss has a verified Spotify recording or a demonstrated market restriction. The corrected title search returned no match for the first song. A synthetic spelling test cannot establish availability.

## One earlier miss recovered offline

[Universal's release list](https://www.universal-music.co.jp/kinokoteikoku/news/2016-09-30/) identifies **LAST DANCE** by きのこ帝国 as track 2 of 愛のゆくえ. The account returned all nine [album tracks](https://open.spotify.com/album/7jcYC4Z8pW0Uv80lsDYFfg). The title and album queries both returned [Kinokoteikoku's playable recording](https://open.spotify.com/track/5DTwZPWXnhqS7WQSKpoyA1). It is 3,807 ms shorter than the source. The previously rejected [BIGBANG recording](https://open.spotify.com/track/7ijWcf4FsoxoyPK4B9WGp6) is closer in duration but has a different artist and release. The new matcher selects the correct track in two queries with the captured artist-filtered response or three when a stale ID is tried first. The old matcher rejected the correct result even when given the track directly. This track was absent from today's recommendations.

## Existing matches checked

The five cross-script inferences below have independent performer evidence. Each full Spotify album listed the imported ID in the indicated position. The track searches separately confirmed playability.

| Track and verified credit | Position | Evidence |
|---|---:|---|
| [cider cider](https://open.spotify.com/track/0NXfbjd83biF4StqvYU16h) · ミツメ / mitsume | 3/8 | [eye](https://mitsume.me/discography/eye), distinct from the 2022 live take |
| [マスカット](https://open.spotify.com/track/5h86u840eqoaKZPgEapLW0) · 平原綾香 / Ayaka Hirahara | 1/10 | [Universal, LOVE](https://www.universal-music.co.jp/hirahara-ayaka/products/upch-20416/), distinct from Live Tour 2018 |
| [夏夜のマジック](https://open.spotify.com/track/4H15DPcx96pHtUdICF8Chc) · 土岐麻子 / Asako Toki | 4/11 | [Artist](https://tokiasako.com/profile/) and [HOME TOWN](https://tower.jp/item/5142971). The anniversary compilation is a separate issue. |
| [夢をあきらめないで](https://open.spotify.com/track/2q4gqyjgCY3t5VmrXKH6nl) · 岡村孝子 / Takako Okamura | 8/9 | [Official liberte listing](https://okamuratakako.com/discography/liberte/). A piano collection and later issues also surfaced. |
| [もしかして](https://open.spotify.com/track/0fypA4nsMBmvGX7djxcn9g) · 福原美穂 / Miho Fukuhara | 2/5 | [Sony single](https://www.sonymusic.co.jp/Music/Info/mihofukuhara/lyrics/). The album result is closer in time but the single matches the source release. |

The one alternate was [Sexy dandy – after hours mix](https://open.spotify.com/track/7qreTXsf5RrIRSxvRTwRJR), track 4 of 7 on [HIGH ENERGY](https://s.awa.fm/album/fec7228e6829c8aea928). A fresh lookup revalidated a saved hint. The title search returned this vocal mix and the instrument mix. The [mint original](https://tower.jp/item/3154189) album query was empty. The vocal alternate remains explicitly marked.

## Changes and measurement

- **General retrieval rule.** A reviewed translation for the specific source ID, title and artist can use the first query if the source album name or its translation independently agrees. Early scoring checks the returned release, sole performer, explicit playability and normal recording rules. A bare album name cannot create a title translation. [Vaundy's single](https://open.spotify.com/album/7MoDySdiqifrbBG2qj3MvX) took 10 calls in production. In an identical, query-keyed offline replay the correct [Tokyo Flash](https://open.spotify.com/track/6Dwv4HI2oLXiyqDDiV8MKT) took 8 → 1 calls, beating the album issue, remix and live result. The prior Zico fixture for Any song also took 8 → 1.
- **General title rule.** Separate bracketed Chinese sale notices from the catalog title before bilingual splitting. Preserve letter spacing alongside compact retrieval. Reject the sale label, partial titles and unverified artist substitutions. The raw source stays intact.
- **Evidence data.** Six artist correspondences cover Kinokoteikoku and the five existing matches above. No song ID was added to the matcher. Giving both matchers the same five artist-filtered candidate pools on every simulated call reduced 19 calls to 5 and cleared all five identity warnings. Supplying the captured pools only on the exact artist query took two calls each with the new matcher.
- **Regression.** All 418 confirmed fixtures retained their IDs. All 75 other candidate-pool decisions stayed unchanged. Simulated catalog calls decreased from 1,435 to 1,414. Unrelated-artist substitutions still passed in 83 of 418 synthetic trials, down from 88. All 77 imported pairs from December 12–14 passed replay. Full suite 549/549, isolated cloud payload 521/521. No fresh imports resulted from this review.

## Other backlog work

The initial scan compared 88 open sources with 948 cached IDs. The final scan included 1,039 IDs from 344 distinct jobs. The solo/band credit for 真夏の果実 and the Japanese-mix credit for HAPPEN ENDING remain unresolved. The additional queries below returned no tracks. Empty searches leave the release open.

| Source | New check and remaining lead |
|---|---|
| [Give Me The Nighttime](https://citizenfreak.com/artists/102348-ruhnke-craig) | Split Night Time spelling with Craig Ruhnke. Follow the A&M single. |
| [Do You Love Me](https://www.110107.com/s/oto/discography/MHCL-30787) | Accented title with Yurie Kokubu. Check Sony MHCL-30787 distribution. |
| [Luv is True](https://steamdb.info/app/1568690/depots/) | Joined 3rdcoast spelling and DJMAX album filter. Check the Portable 3 soundtrack and distinguish its extended version. |
| [夏待](https://music.163.com/song?id=3394841456) | Track with Aosaki. Seek a release naming both Himawari and Aosaki. |
| [和月亮谈的夜晚](https://streetvoice.com/green_glade_74h/songs/791354/) | 夏日美梦 with 邹念慈. Follow the creator's release link. |
| [半口咸柠](https://www.joox.com/mo/artist/jz%2B4zH1Yqym1Aeb5pLRecA%3D%3D) | 半口鹹檸 with 王以諾. Check the single's distributor. |
| [不能爱恋 只能暗恋](https://www.joox.com/mo/single/4JNYPLCfLp3TYNnrOzRszg%3D%3D) | Charles with 應昌佑. Follow the EP identifier. |
| [GIN TONIC ~オヤジ~](https://www.cdjapan.co.jp/product/DFCL-1321) | Kaoruko Ohtake credit. Check DFCL-1321 and its digital issue. |
| [Ride The Tide](https://music.163.com/song?id=3346080407) | Title with All Is Well. Confirm the Mr.Bruce profile from the distributor. |
| [風](https://www.universal-music.co.jp/priscilla-ahn/products/tocp-71580/) | Japanese title with Priscilla Ahn. Follow TOCP-71580. |
