# December 1 catalog review

The sync finished at 18:22:05 Beijing and imported **28 of 31 tracks (90.32%)** using 90 Spotify requests and zero retries. The signed-in playlist owner check also found 28 tracks. An existing recording mapping imported サザンオールスターズ's *いとしのエリー* in that normal sync. [GitHub Actions run](https://github.com/aaronsxzhao/neteast-spotify/actions/runs/46624240008)

| Miss | Finding and outcome |
|---|---|
| Hong Kong (feat. 王菲季候风) · The Weeknd | Universal confirms the official recording with the Faye Wong sample. Spotify's single matches the lead artist and exact duration of 216993 ms. The account receives a market restriction. Check again if the release's availability changes. [Universal Music release](https://www.universalmusic.co.jp/the-weeknd/news/2026-11-01/) · [Spotify single](https://open.spotify.com/track/1824ElVTa8XiWOjOlujl81) |
| Monica · 張國榮 | The matcher rejected the English credit Leslie Cheung. The verified artist alias retrieves the playable *ETERNAL* 2026 remaster and the *哥哥的歌* compilation. The remaster is the closer edition by duration, 233253 ms versus the source's 234973 ms. Replay marks it as an alternate edition. The 106120 ms live cut and tracks with different lead artists are weaker or rejected. [Capital Artists release credits](https://www.qobuz.com/gb-en/album/eternal-leslie-cheung/pl4ytgxssy5vn) · [Spotify remaster](https://open.spotify.com/track/26RK68hcCRv2Mxcgh4zTMr) |
| Wind Medley · 王菲 | The NetEase title lists five component songs. Spotify lists the whole recording under *Wind Medley - Live in Hong Kong / 1995* and includes the performer in the album name. The Spotify duration is 49 ms shorter and the recording is playable. The short-title search returned the complete medley. The shorter two-song excerpt fails the recording comparison. [Licensed release](https://music.apple.com/us/song/1442937103) · [Spotify complete medley](https://open.spotify.com/track/75KIuEyrq8qt6IHxANklKG) |

The shared matcher can search by a named live medley's short title. It accepts a missing component list only when the performer and concert album agree and duration differs by at most 250 ms. It rejects a conflicting declared list or explicit concert context. The Leslie Cheung entry is a verified artist alias.

In an offline replay using the same saved candidate pools, *Wind Medley* went from 15 catalog calls and no match to 1 call and a match. *Monica* went from 9 and no match to 4 and an alternate edition. A separate mock using the verified query responses used 2 calls for *Wind Medley* and 4 for *Monica*. All 373 confirmed pairs kept their Spotify IDs, and all 456 tests passed.

The live review made 9 read-only Spotify requests, including account and playlist verification, with at least 8 seconds between calls and zero retries. Both playable candidates recovered offline. The review did not write to the playlist.
