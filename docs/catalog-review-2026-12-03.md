# December 3 catalog review

GitHub started the scheduled sync at 02:02 Beijing and the playlist write finished at 02:12:25. It imported **29 of 31 tracks (93.55%)** using 98 Spotify requests and zero Spotify retries. The playlist owner check confirmed 29 tracks. A later checkpoint saw the day marked as synced and made no music-provider requests. [Playlist-writing run](https://github.com/aaronsxzhao/neteast-spotify/actions/runs/46935406612) · [Later checkpoint](https://github.com/aaronsxzhao/neteast-spotify/actions/runs/47081520993)

All 31 source IDs in the 02:12 report also appear in the December 2 report. A read-only NetEase check at 18:32 returned 31 recommendations with zero overlap with the 02:12 batch. The playlist's 29 tracks therefore reflect the batch fetched before the recommendations changed.

| Miss in the written batch | Finding |
|---|---|
| 泡になった · Monolog, 市川愛 | The Grand Gallery CD lists the track under *THE LIMELIGHT*. A separate 2018 anniversary vinyl release lists it as the B-side of *Wall Flower*. A search using that release title and a separate query with the vocalist's Japanese credit both returned no tracks. Keep the vinyl release as a lead for an exact digital distributor link or recording identifier. [CD track list](https://www.cdjapan.co.jp/product/GRGAJ-6) · [Vinyl release announcement](https://barks.jp/?p=828870) |
| 竹とんぼ · 堀内孝雄 | Both official anniversary releases still return account-market restrictions. The previous full album checks were reused. [45th anniversary recording](https://open.spotify.com/track/1iMMA3NCa3wg4gW7Nw1qJf) · [50th anniversary recording](https://open.spotify.com/track/787bnE0Ran73448vyRtdC8) |

The delayed whole-hour trigger reached the runner at 02:02 on the next Beijing date with no pending recovery. Only the quarter-hour catch-up trigger checked the 07:00 window. The fix checks the actual local time for both scheduled triggers. Manual runs and pending cooldown recoveries retain their existing behavior.

Replaying the 02:02 event started the sync service once before the change and zero times after it, so the fixed event makes no NetEase or Spotify requests. The 07:00 boundary, manual launch and expired cooldown recovery also passed. All 457 tests passed. All 29 confirmed imports and the 373 archived match pairs retained their original Spotify IDs in offline replay. The catalog review made nine Spotify read-only requests without retries or 429s. The two tracks remained unmatched. The 18:32 source read did not write to Spotify.
