# December 13 catalog review

The [morning run](https://github.com/aaronsxzhao/neteast-spotify/actions/runs/49046444638) imported **23 of 30 tracks (76.7%)** with no alternate versions. It ran from 08:35:40 to 08:49:15 Beijing time and sent 111 Spotify requests with no retries. Seven misses used 82 logical catalog calls. The 23 matches used 26. Two previously reviewed recordings, *Midnight Call* and *DEAR JOHN*, appeared in the successful report with their verified IDs.

Both read-only checks verified the account and playlist owner. The playlist had 23 items. The review used 46 of 50 HTTP requests, including 41 catalog jobs and five authorization or ownership checks, with eight-second request pacing, zero retries and no 429s. The four album reads below returned 15, 10, 10 and 17 tracks with no pending pages. The playability decisions use the account's track or search responses. No sync or playlist edit was made.

## All seven misses

| Track | Finding and next step |
|---|---|
| Hong Kong (feat. 王菲季候风) · The Weeknd | [Universal](https://www.universal-music.co.jp/the-weeknd/news/2026-11-14/) and the [Spotify recording](https://open.spotify.com/track/1824ElVTa8XiWOjOlujl81) agree on the artist and featured material. The track has the same 216,993 ms duration and Spotify returned a market restriction. Check a new release or availability change. Yuno Miles is a different artist. |
| 혜화동 · 动物园 | The original search returned [Hyehwa dong by Zoo](https://open.spotify.com/track/6KsUOp85auZgdfgau8gSiZ) but rejected the artist. [UMAG](https://www.youtube.com/watch?v=fmGsgCL8ACE) and [Genie](https://www.genie.co.kr/detail/songInfo?xgnm=81199978) corroborate the Korean release. Track 10 of [the localized album](https://open.spotify.com/album/5vznB2WJLEMS68Pj4vbLEv) is 24 ms longer than the source and playable. The other Zoo recording runs 244,532 ms. The mapping applies to this recording only. |
| 蒼い風 · 桑名晴子 | [Original album, side A track 4](https://record-day.jp/item/tjja-10035/). Searches for 蒼い風, 苍风, Aoi Kaze, Haruko Kuwana and the album did not establish the 307,071 ms recording. 山根康広 and とみたゆう子 are different singers. Follow the original label or ISRC, keeping the [DJ mix](https://www.cdjapan.co.jp/product/UICZ-8172) separate. |
| 청춘 · Sanulrim | Youth missed. Searching 청춘 산울림 returned Sanullim. Track 6 of [the Korean release](https://musicbrainz.org/release/be5af1aa-34f6-4257-a292-22ca5a0b4a16) corresponds to *Younger Days* on [Vol. 7](https://open.spotify.com/album/4Rog5RmQd9vjTiSDe8Ly5K). The [playable studio compilation](https://open.spotify.com/track/7rIiu97UsN0brfS4x6ZODM) matches the source's 208,053 ms. The Vol. 7 issue, remaster and separately labeled Original Version run 211,266, 211,586 and 213,666 ms. The compilation is the selected issue. |
| 残り火 · 五輪真弓 | The search had rejected the correct artist credit. [Sony](https://www.sonymusic.co.jp/artist/MayumiItsuwa/discography/buy/SRCL-3459) confirms Mayumi Itsuwa. Of eight playable results, [track 6 on NOW & FOREVER](https://open.spotify.com/track/1IuFEG8AcvuHbPUF8eiz4o) is closest at 13 ms shorter. The artist correspondence also applies to other songs. |
| 心から好き · 宮沢りえ | [Japan's National Diet Library](https://ndlsearch.ndl.go.jp/books/R100000002-I000008942089) lists track 8 on the compilation. The Japanese title, Kokoro Kara Suki, Rie Miyazawa and 20 ans searches did not confirm her recording. Natsu Summer has a different credit. Follow the [Sony release](https://www.oricon.co.jp/prof/201817/products/236569/1/) and its digital distributor. |
| Summer Fling · Baby Blue | [NetEase](https://music.163.com/album?id=400299320) lists a one-track Cashmere Records single at 234,500 ms. Title, artist, variant and label searches did not identify that release. Nina Nesbitt and The 502s do not match. Obtain the single's distributor ID or ISRC before assigning an artist profile. |

## December 12 carryover

The December 12 report imported 26 of 31 tracks. All five misses were included in this review.

| Track | Finding and next step |
|---|---|
| さがしもの · ハンバート ハンバート | [Artist discography](https://humberthumbert.net/discography/okaerinasai/) and [distributor](https://linkco.re/mHAeuvqq?lang=ja). Japanese, translated and Sagashimono queries, *Okaerinasai* and the singles collection did not identify the duo's recording. Reject ENJIN. Follow the distributor's recording identifier. |
| 知らない街にふたりぼっち · Sunny Day Service | [Artist discography](https://www.sokabekeiichi.com/about/) and [distribution track list](https://linkco.re/u99Z7hPE?lang=ja) agree with track 4 of [Ai to Warai no Yoru](https://open.spotify.com/album/1B4blpLjJ2hhlAcAtOzLwI). [Shiranai Machi ni Futaribotchi](https://open.spotify.com/track/6LKouMxGdZE6QJMDl0hwNQ) is playable and 54 ms shorter. The previous search lacked the romanized title. |
| 我们俩 · 郭顶 | The [微微 recording](https://open.spotify.com/track/3adCRGhoyecriPYS7mAwIz) is 193,600 ms and market restricted. 我們倆 with Guo Ding did not return an alternative. Recheck on a new issue or availability change. |
| Midnight Girl · 角松敏生 | [AFTER 5 CLASH](https://www.oricon.co.jp/prof/198026/products/57386/1/) confirms the release. The Toshiki Kadomatsu track and album queries were empty. Reject Casey Abrams and Lenny Williams. Follow the original distributor. |
| Slow Motion Reel · 邹晔Ganny | [NetEase](https://music.163.com/song?id=3312642686) confirms a 230,979 ms track on the two-song 慢镜头 release. The full source album lookup returned code -462. Ganny and album searches did not yield a Spotify identity. Resume with an authorized track list or distributor ID. |

## Earlier backlog

The offline pass checked 82 open sources against 948 cached Spotify IDs from 302 distinct jobs. The near-duration *真夏の果実* credits the band instead of the solo source. The Epik High result for *HAPPEN ENDING* does not establish the Japanese mix and full vocal credits. Neither was used. Seven additional account searches were empty. Their release leads remain open.

| Source | Checked lead and next step |
|---|---|
| [香港街燈](https://htq-fs.minpaku.ac.jp/trackInfo/P31686A04) · 角松敏生 | Hong Kong with Toshiki Kadomatsu. Follow the album あるがままに. |
| [异心引力](https://www.sina.cn/news/detail/5307661617731536.html) · 银河快递 | Funny with Galaxy Express. The translation is a lead only. Verify the band profile and single's distributor. |
| [世界中の誰よりきっと](https://www.tokunagaandtonys.com/musics/20057) · 德永英明 | Japanese title with Hideaki Tokunaga. Check the specific compilation rather than accepting the original performers. |
| [Sincerely](https://www.fanfan1.com/products/detail/573496) · 浜田朱里 | Title with Juri Hamada. Follow the 瞳・センチメンタル reissue. |
| [一枚の写真](https://ndlsearch.ndl.go.jp/books/R100000002-I000008908859) · 石田ひかり | White Virgin with Hikari Ishida. Follow track 3 of the Japanese release. |
| [最愛](https://www.miyuki.jp/s/y10/discography/YCCW-00015?ima=0000) · 中島みゆき | Japanese title with Miyuki Nakajima. Check the remastered 御色なおし edition. |
| [誘魚灯](https://www.sonymusic.co.jp/artist/MinakoIto/discography/) · 伊藤美奈子 | Japanese title with Minako Ito. Check the label's digital reissue. |

## Verified changes and limits

The general search change pairs a reviewed target's localized title with its artist if a direct lookup misses or is unavailable. Search results for the reviewed ID must confirm the entire fingerprint and explicit playability. A different ID cannot use a cross-script guess to bypass the reviewed identity. The search also drops duplicated free text for singles while retaining structured album filters. Empty-result simulations for *Hong Kong* and *Summer Fling* each went from seven to six text calls.

The December 12 replay exposed a separate regression on Stephanie Poetri's *I Love You 3000*. Parentheses and a dash surrounded the same Bossa Nova Version label. Matching the full base, label, performer and duration now preserves this already imported recording. This change adds no new import.

Three recording-specific correspondences cover Zoo, Sanullim and Sunny Day Service. The Mayumi Itsuwa credit is an artist alias. These data changes do not provide automatic transliteration.

| Recording | Original report calls, missed | Replay calls with localized search response | Replay with direct lookup only for reviewed recordings |
|---|---:|---:|---:|
| Hyehwa dong | 14 | 1 | 1 |
| Younger Days | 12 | 1 | 1 |
| 残り火 | 13 | 2 | 2 |
| Shiranai Machi ni Futaribotchi | 14 | 1 | 1 |

The search replay supplies the captured result only for the corresponding query, with empty results elsewhere. The old matcher missed all four in this simulation after 68 calls. The new matcher finds all four in five calls. The 63-call difference is simulated. The original reports spent 53 calls under different conditions. **Three December 13 misses and one December 12 miss are recoverable offline. Zero tracks were imported by this review.**

All 49 previously imported IDs from December 12–13 passed replay. The historical benchmark retained all 418 confirmed IDs and all 75 candidate-pool decisions, with 1,442 → 1,435 logical calls. The synthetic unrelated-artist substitution still passes in 88 of 418 isolated trials without a known identity. These are counterexamples, not observed playlist errors. The full suite passed 538 tests and the isolated cloud payload passed 510. The request plans completed. Unresolved recordings and market restrictions remain in the queue.
