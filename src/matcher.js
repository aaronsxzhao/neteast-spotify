import { reviewedRecording, reviewedCandidate, reviewedSequence, matchesSequencePart, secondaryEditions, validSecondary } from './reviewed-recordings.js'
import OpenCC from 'opencc-js'

const toSimplified = OpenCC.Converter({ from: 'hk', to: 'cn' })
const EDITION_WORDS = /\b(remaster(?:ed)?|live|acoustic|radio edit|deluxe|version|mono|stereo|explicit)\b/gi

// Cross-catalog aliases that cannot be derived by normalizing punctuation alone.
// Keys are stable NetEase display names; values are Spotify-searchable names.
const TITLE_ALIASES = new Map([
  ['自転車にのって', ['Jitenshani Notte']],
  ['Rainy Saturday Coffee Break', ['レイニー・サタデイ＆コーヒー・ブレイク']],
  ['Rainy Saturday ＆ Coffee Break', ['Rainy Saturday & Coffee Break']],
  ['썸', ['Some', 'Some (feat. Lil Boi)']],
  ['사랑 하지 마', ["Don't Love Me"]],
  ["사랑 하지 마 (Don't Love Me)", ["Don't Love Me"]],
])

// Verified translations are scoped to a source track, not every song sharing a
// title. They are a last resort; they never bypass identity/version checks.
const VERIFIED_TITLES = new Map([
  ['1317162660', ['Haru no Mori no Kaiten Mokuba']],
  ['1305365761', ['素顔のままで']],
  ['1857311472', ['Rain Song (Feat. Colde)']],
  ['28593407', ['Your scent']],
  ['441489617', ['Find out～One Thing～']],
  ['1996902507', ['モーニング・サブウェイ']],
  ['1950516532', ['レイニー ブルー']],
  ['468490434', ['LOVE SQUALL']],
])

// A performance credit is not a universal artist alias. This reviewed band-set
// relationship applies only to the named source recording, never all re:plus.
const VERIFIED_CREDITS = new Map([
  ['491233901', { name: '금요병', artist: 'Dalda', aliases: ['Cream'] }],
  ['2614851804', { name: '秋风', artist: '徐化文（四熹丸子）', aliases: ['四熹丸子'] }],
  ['509106775', { name: '彼女は旅に出る', artist: '鎖那', aliases: ['sana'] }],
  ['474739593', { name: 'カサネテク', artist: '中村千尋', aliases: ['Chihiro Nakamura'] }],
  ['601536', { name: 'ねがい', artist: '久保田早紀', aliases: ['Saki Kubota'] }],
  ['1358089285', { name: 'Solitude -band ver-', artist: 're:plus', aliases: ['re:plus band set'] }],
  // TRUE is an ambiguous display name; do not alias every artist named TRUE.
  ['26123720', { name: '無人の島', artist: 'TRUE', aliases: ['Miho Karasawa', '唐沢美帆'] }],
  ['22736703', { name: 'ミュゲー', artist: 'THE MUSMUS', aliases: ['UPLIFT SPICE'] }],
  ['1483488615', { name: 'Komm, süsser Tod ／甘き死よ、来たれ (M-10 Director’s Edit. Version)', artist: 'arianne schreiber', aliases: ['Arianne'] }],
])

// A solo source credit may denote a reviewed collaboration, not every release
// by either member. Require the complete roster AND tight recording evidence.
const VERIFIED_ROSTERS = new Map([
  ['2053586973', { name: 'アンビバレンス', sourceRoster: ['すりぃ', '相沢'], rosters: [['THREEE', 'Aizawa']] }],
  ['156736', { name: '泪桥', artist: '伍佰 & China Blue', rosters: [['Wu Bai']] }],
  ['156288', { name: '我会好好的', artist: '伍佰 & China Blue', rosters: [['Wu Bai']] }],
  ['1854231422', { name: 'モア！ジャンプ！モア！ (feat. 花里みのり&桐谷遥&桃井愛莉&日野森雫&初音ミク)',
    sourceRoster: ['ナユタン星人', 'MORE MORE JUMP！', '初音ミク'], rosters: [['MORE MORE JUMP!']] }],
  ['526439257', { name: 'Goodbye to Your Love', artist: '二宮愛',
    rosters: [['re:plus', 'Ai Ninomiya'], ['R.A.']] }],
])

// Reviewed translations are recording-scoped; never translate a common title
// such as 회상 for unrelated artists. All candidates still pass normal scoring.
const SCOPED_TITLES = new Map([
  ['4989685', { name: 'ロマンティックあげるよ', artist: '橋本潮', titles: ['Romantic Ageru Yo'] }],
  ['1984474579', { name: '行走的鱼', artist: '徐佳莹', titles: ['行走的鱼 (汪苏泷概念创作集《联名》作品)'] }],
  ['4875911', { name: 'California Dreaming', artist: 'The Mamas & the Papas', titles: ["California Dreamin'"] }],
  ['1938733035', { name: '緩りらら', artist: '笠原瑠斗', titles: ['Yururirara'] }],
  ['2020639987', { name: 'Rule (Kimini Muchuu) (Live 2023)', artist: '宇多田ヒカル', titles: ['Rule (君に夢中) - Live 2023'] }],
  ['29122850', { name: 'いかないで collaboration', artist: '德永英明', titles: ['いかないで'] }],
  ['601458', { name: '真夏のSequence', artist: '菊池桃子', titles: ['Manatsu no Sequence'] }],
  ['491233901', { name: '금요병', artist: 'Dalda', titles: ['Friday Blues'] }],
  ['417859225', { name: '해볼래', artist: 'Sistar', titles: ['Say! Yes'] }],
  ['487280', { name: 'ソー・ロング・マイ・ラヴ', artist: '小田和正', titles: ['so long my love'] }],
  ['28798391', { name: '우리 얘기 좀 해', artist: 'Lillo', titles: ['Can we just talk?'] }],
  ['427595456', { name: '우주를 줄게', artist: '脸红的思春期', titles: ['Galaxy'] }],
  ['3339091911', { name: 'うそつきマカロン (feat. 重音テト)', artist: '暴飲暴食P', titles: ['Liar Macaron (feat. KASANE TETO)'] }],
  ['509106775', { name: '彼女は旅に出る', artist: '鎖那', titles: ['kanojo wa tabinideru'] }],
  ['474739593', { name: 'カサネテク', artist: '中村千尋', titles: ['Kasaneteku'] }],
  ['2063473897', { name: '真夜中のドア～stay with me', artist: '松原みき', titles: ['Mayonaka no Door~stay with me'] }],
  ['3428143496', { name: 'ありふれた世界の果てに (feat. Awich, CHICO CARLITO, ONE OK ROCK & Paledusk)', artist: 'YAO',
    titles: ['FOR OKINAWA (feat. Awich, CHICO CARLITO, ONE OK ROCK & Paledusk)'] }],
  ['3394764994', { name: 'さよならペンギン', artist: '青葉市子', titles: ['SAYONARA PENGUIN'] }],
  ['28151022', { name: '鳥の詩', artist: 'Lia', titles: ['Tori no Uta'] }],
  ['22842411', { name: '회상', artist: 'Leessang', titles: ['remembrance'] }],
  ['285546', { name: '讨厌', artist: '芮恩', titles: ["討厭 (Can't Stand It)"] }],
  // Provenance and limits: docs/catalog-identities.md.
  ['2099327170', { name: '여름에 두었다', artist: 'SHAUN', titles: ['That Summer'] }],
  ['3313987952', { name: 'ハローミューズ', artist: '佐藤日向', titles: ['Hello Muse'] }],
  ['36307466', { name: '달과 6펜스', artist: '沈圭善', titles: ['The Moon and Sixpence'] }],
  ['3313987317', { name: '昔語りふたりぼっち', artist: '生田輝', titles: ['Our Old Tale'] }],
  ['759622', { name: 'よる☆かぜ', artist: 'ケツメイシ', titles: ['yorukaze'] }],
  ['1442021148', { name: '東京フラッシュ', artist: 'Vaundy', titles: ['Tokyo Flash'] }],
  ['1416378346', { name: '아무노래', artist: 'Zico', titles: ['Any song'] }],
  ['22842404', { name: 'TV를 껐네...', artist: 'Leessang', titles: ['I turned off the TV...'] }],
  ['3327545535', { name: '言伝', artist: 'Bialystocks', titles: ['Kotozute'] }],
  ['29709498', { name: '고장난 선풍기', artist: 'MC 몽', titles: ['Broken fan'] }],
  ['28590221', { name: '이젠 너 없이도 (feat.윤미래, 타이거 JK, Bizzy)', artist: 'EUNA KIM', titles: ['Without you now'] }],
  ['3399839173', { name: '甲乙丙丁 (你我怎么两清)', artist: '李佳薇', titles: ['甲乙丙丁Strangers'] }],
  ['22704309', { name: '空に星が綺麗~悲しい吉祥寺~', artist: '斉藤和義', titles: ['空に星が綺麗'] }],
  ['2669078243', { name: 'エルフ', artist: 'Ado', titles: ['Elf'] }],
  ['2690545311', { name: '恋に恋せよ', artist: 'ヒグチアイ', titles: ['Fall in love with love'] }],
  ['26921526', { name: 'It Never Rains In California', artist: 'Albert Hammond', titles: ['It Never Rains in Southern California'] }],
  ['2737471087', { name: 'ドゥーマー', artist: '東京真中', titles: ['Doomer'] }],
  ['1483488615', { name: 'Komm, süsser Tod ／甘き死よ、来たれ (M-10 Director’s Edit. Version)', artist: 'arianne schreiber',
    titles: ["KOMM, SUSSER TOD - M-10 Director's Edit Version"] }],
  ['2655081593', { name: '夜明けを乞う。 (feat. むト)', artist: '酔シグレ', titles: ['Begging for dawn (feat. Muto)'] }],
])

// Public catalog pointers are retrieval hints, NOT confirmed account-market
// matches. Verify availability and run normal scoring on every fresh sync.
const CATALOG_HINTS = new Map([
  ['1400462554', { name: 'Love is Calling Me', artist: '王若琳', trackId: '4hUn0nNKi5O8RCPTfNGB4E' }],
  ['303014', { name: '魅せられて', artist: '翁倩玉', trackId: '31U2m8Be837hHE5RqtWEKf' }],
  ['488093', { name: 'Love Squall feat. 中納良恵（from EGO-WRAPPIN’）', artist: '中納良恵', trackId: '4DivjROvOae7Go0jS3PxxP' }],
  ['27158959', { name: 'Come Back To Me', artist: '宇多田ヒカル', trackId: '5wwiq5TX0bFx4MrR2l9kc0' }],
  ['1984474579', { name: '行走的鱼', artist: '徐佳莹', trackId: '5EvVYm1CnsyMuXtFnGQKH9' }],
  ['156736', { name: '泪桥', artist: '伍佰 & China Blue', trackId: '0NAcDn6U2GB2Arhspmh38S' }],
  ['299445', { name: '流年', artist: '王菲', trackId: '7wL87unK7Vi96HM0I5vgB0' }],
  ['4875911', { name: 'California Dreaming', artist: 'The Mamas & the Papas', trackId: '5R6L4K7zPKlab8UszDR0x0' }],
  ['498880671', { name: 'Lily feat. Rachel', artist: '鈴木真海子', trackId: '4nCHNiMsnSYT0am8S2ifI1', requireCompleteRoster: true }],
  ['1938733035', { name: '緩りらら', artist: '笠原瑠斗', trackId: '0EeDQLRSNWsZzNsyKsJ402' }],
  ['2020639987', { name: 'Rule (Kimini Muchuu) (Live 2023)', artist: '宇多田ヒカル', trackId: '47NaTEPlCpA9owkdsn6ok7' }],
  ['2047652597', { name: '森の小さなレストラン', artist: '手嶌葵', trackId: '37XYyITs3EVTmU5eNrimEd' }],
  ['280765', { name: '喜欢两个人', artist: '彭佳慧', trackId: '72K8evix8Y6R4oiwLw7EHG' }],
  ['29751583', { name: 'CITY HUNTER ~愛よ消えないで~', artist: '小比類巻かほる', trackId: '76X2KY7pDefceL4VDaeCJo' }],
  ['156288', { name: '我会好好的', artist: '伍佰 & China Blue', trackId: '7tC6ami9OxhNYP6ykcKAct' }],
  ['454828889', { name: '人质', artist: '张惠妹', trackId: '2yGDozozwXW9y6Pmgilkfo' }],
  ['3419824228', { name: '花束じゃなくキミといたい feat. 玉置浩二', artist: '絢香', trackId: '4il15pZcNNkbwLMrI7dBaC', requireCompleteRoster: true }],
  ['29827508', { name: '哪怕', artist: '莫文蔚', trackId: '4HKsAa7XAvZZs1x0Betdkx' }],
  ['29122850', { name: 'いかないで collaboration', artist: '德永英明', trackId: '43JGCJZuHcqyVA2hyL4cIX', requireCompleteRoster: true }],
  ['234064', { name: 'Where Did U Go', artist: 'G.E.M.邓紫棋', trackId: '0a8mmtNx7Gwa9Uav1UgAQX' }],
  ['28838055', { name: '再见悲哀', artist: '林忆莲', trackId: '4dtGOHiORFemWpob6iNcSu' }],
  ['601458', { name: '真夏のSequence', artist: '菊池桃子', trackId: '50yyhKQf0FyRw4MwcQ7p0C' }],
  ['491233901', { name: '금요병', artist: 'Dalda', trackId: '4h7cWN1SvevARfXqznXqT5' }],
  ['1854231422', { name: 'モア！ジャンプ！モア！ (feat. 花里みのり&桐谷遥&桃井愛莉&日野森雫&初音ミク)', artist: 'ナユタン星人', trackId: '2l44rj2fDZDv6sTgyYMPxL' }],
  ['417859225', { name: '해볼래', artist: 'Sistar', trackId: '5gDxhjgpRoClBFrOcNGiEQ' }],
  ['487280', { name: 'ソー・ロング・マイ・ラヴ', artist: '小田和正', trackId: '0lM08CHxy1DQ4RdvfGPGGT' }],
  ['2614851804', { name: '秋风', artist: '徐化文（四熹丸子）', trackId: '7ue8efKMQnnr9f4FeEJnl4' }],
  ['28798391', { name: '우리 얘기 좀 해', artist: 'Lillo', trackId: '6dYwVgEs2zyCZJgtzBXT91' }],
  ['427595456', { name: '우주를 줄게', artist: '脸红的思春期', trackId: '15c7KZTrsCUxCQcOdUVELc' }],
  ['3339091911', { name: 'うそつきマカロン (feat. 重音テト)', artist: '暴飲暴食P', trackId: '6MwKUr4sLEUZTcyvBNSTZH', requireCompleteRoster: true }],
  ['465921195', { name: '还是分开', artist: '张叶蕾', trackId: '22IGcQVGVUac2be2vINVnm' }],
  ['666443', { name: 'Beautiful World', artist: '宇多田ヒカル', trackId: '2JBcbbaGqUynOh01FvoV5e' }],
  ['658418', { name: '最高の片想い', artist: 'タイナカ彩智', trackId: '37Ow6jc1jv7D2Pyf9AhQWJ' }],
  ['22773568', { name: 'ひとり上手', artist: '中島みゆき', trackId: '7oSAzD9RTyiPHOM16noKMl' }],
  ['2725982315', { name: '斑彩', artist: 'kobasolo', trackId: '37hzEkgqQyxykySKnCi7FM' }],
  ['3365539045', { name: '狗与沙发的正确用法 (Lay On My Bed With My Dog)', artist: 'WuLinG捕鱼人', trackId: '2dgCWtli5s6dQcnOGiQLxS' }],
  ['22778715', { name: 'Pureyes', artist: '伊藤由奈', trackId: '0kAuRxam7qX4vvD5358BcS' }],
  ['233888', { name: '爱情讯息', artist: '郭静', trackId: '5IR57dAo4LK6X2pzCQ2IKY' }],
  ['2063473897', { name: '真夜中のドア～stay with me', artist: '松原みき', trackId: '4J2oDU9oacz7lJ7H8A8P8v' }],
  ['3428143496', { name: 'ありふれた世界の果てに (feat. Awich, CHICO CARLITO, ONE OK ROCK & Paledusk)', artist: 'YAO', trackId: '03PGemRNLrjn9Efmy2y6OY' }],
  ['2606129099', { name: '花束のような人生を君に', artist: 'Penthouse', trackId: '2VHWC08169u82JJdPfeJgU' }],
  ['3394764994', { name: 'さよならペンギン', artist: '青葉市子', trackId: '2xJ66XR7lbKqL55J70cXqJ' }],
  ['3421391237', { name: '桜海岸（樱花海岸）', artist: '小林未郁', trackId: '4YoGxyrCTHz3eczJ6mg3Ll' }],
  ['28151022', { name: '鳥の詩', artist: 'Lia', trackId: '2JacUWw1kxN2lunFlCLrPe' }],
  ['497399', { name: 'ここにいるよ', artist: 'SoulJa', trackId: '253IuSdk8aMyQR2j8ncGsY' }],
  ['28302837', { name: 'minamo', artist: 'ゆかな', trackId: '2ZnJ2Pbw1abURygSrp3dak' }],
  ['1355979244', { name: 'ハーフムーン・セレナーデ', artist: '河合奈保子', trackId: '3eeXfKpoIJBKJTwGb33Mt3' }],
  ['287241', { name: '没关系', artist: '容祖儿', trackId: '1oxLzmA6AxqYeY1fPOBKbo' }],
  ['601640', { name: '恋人たちの地平線', artist: '菊池桃子', trackId: '5qhVC29ZJ5uiAyKp6bYDJM' }],
  ['638081', { name: '風の大陸', artist: '西脇唯', trackId: '3moDJDcuCTlCVpxWmu2aWR' }],
  ['41632971', { name: 'Dear', artist: 'lecca', trackId: '6UdNAO674yXHaZroB8PkS7' }],
  ['759622', { name: 'よる☆かぜ', artist: 'ケツメイシ', trackId: '2b3bDmj7kUKXtkYSaJdPmZ' }],
  ['26123720', { name: '無人の島', artist: 'TRUE', trackId: '02OjX2aaE5EAyveeluFR2B' }],
  ['3313987317', { name: '昔語りふたりぼっち', artist: '生田輝', trackId: '7H4ybl0Xjn5EMHDZdoUG7M' }],
  ['22655497', { name: 'Deeper and Deeper', artist: 'CAGNET', trackId: '5ElzKkLs6ZQ1Sp2YEkzHm9' }],
  ['29709498', { name: '고장난 선풍기', artist: 'MC 몽', trackId: '6kwsi5SsN9zjeSDQvNTrnj' }],
  ['28590221', { name: '이젠 너 없이도 (feat.윤미래, 타이거 JK, Bizzy)', artist: 'EUNA KIM', trackId: '3qR4sYUDzIfYXwVkUusi8H' }],
  ['3399839173', { name: '甲乙丙丁 (你我怎么两清)', artist: '李佳薇', trackId: '629FqLOdjtsXh5b45FTk43' }],
  ['812400', { name: 'PLANET', artist: 'ラムジ', trackId: '5Zy4OB1HiZA1FSpoOKKfPo' }],
  ['2012146052', { name: '真夜中のドア/Stay With Me', artist: '松原みき', trackId: '5DCLkzuWICNar6qn3B393f' }],
  ['85571', { name: '我们俩', artist: '郭顶', trackId: '3adCRGhoyecriPYS7mAwIz' }],
  ['22722696', { name: '空を見上げて', artist: '河合その子', trackId: '1U8vzpsCm1ImJogHMheScv' }],
  ['526439257', { name: 'Goodbye to Your Love', artist: '二宮愛', trackId: '1cWKLaJKsSjekK8DV9gFCC' }],
  ['28613731', { name: '好きだよ。~100回の後悔~ (English Ver.)', artist: "Che'Nelle", trackId: '1acs8AqvnIrc9bewIiUoi1' }],
  ['2669078243', { name: 'エルフ', artist: 'Ado', trackId: '3kNjQCPlaZeQJV1u3HlmWC' }],
  ['2690545311', { name: '恋に恋せよ', artist: 'ヒグチアイ', trackId: '7LwHwVjEPBSxZoXtY52jcS' }],
  ['1391839711', { name: 'Follow', artist: 'Vantage', trackId: '1G9NeheOamTjkYtTv3VtMN' }],
  ['22736703', { name: 'ミュゲー', artist: 'THE MUSMUS', trackId: '0vUqrJJrAl5Xa8cAVgPqhi' }],
  ['2676697681', { name: 'The Rose of Versailles', artist: '澤野弘之', trackId: '6vcio2JFAOv6VVWiuuPyV7', requireCompleteRoster: true }],
  ['2053710705', { name: '忘れてやらない-Anime Ver.-', artist: '結束バンド', trackId: '5ISHFvPLUqKz2JfDRtwnb2' }],
  ['26921526', { name: 'It Never Rains In California', artist: 'Albert Hammond', trackId: '1K24PVzIzAKBzRhmVKRleL' }],
  ['2737471087', { name: 'ドゥーマー', artist: '東京真中', trackId: '3J8h8AUh100VIaFbSjCxB4' }],
  ['1483488615', { name: 'Komm, süsser Tod ／甘き死よ、来たれ (M-10 Director’s Edit. Version)', artist: 'arianne schreiber', trackId: '0DI3WNmIyfi2GZLQwhYDQC' }],
  ['2085407634', { name: '素直にI love youを', artist: '坂巻有紗', trackId: '2ZZPDPEpUnOZtZOTqaSSO0' }],
  ['2655081593', { name: '夜明けを乞う。 (feat. むト)', artist: '酔シグレ', trackId: '00IHLQp6456jp4hzOtGIkR', requireCompleteRoster: true }],
])

export function knownTrackIds(song) {
  const learned = reviewedRecording(song)
  if (learned) return [learned.target.id]
  const hint = CATALOG_HINTS.get(String(song.id))
  return hint && normalize(song.name) === normalize(hint.name) &&
    metadataNames((song.ar || song.artists || [])[0]).some(name => artistKey(name) === artistKey(hint.artist))
    ? [hint.trackId] : []
}

// Reviewed re-recordings whose Spotify titles omit their edition label.
// Never replace the 1999 Back recording with Karen Mok's 2021 re-recording.
const DIFFERENT_RECORDINGS = new Map([
  ['277771', new Set(['3PxBghSD7mhVd4ozof4XSd', '4Ul5j6ipSKRZupur8fuBw5'])],
])

const ARTIST_ALIASES = new Map([
  // https://1fct.net/artists/analogfish
  ['アナログフィッシュ', ['Analogfish']],
  // https://www.jvcmusic.co.jp/-/Discography/A000884/VICJ-77039.html
  ['阿川泰子', ['Yasuko Agawa']],
  ['ブレッド&バター', ['Bread And Butter', 'Bread & Butter']],
  ['Tin Pan Alley', ['ティン・パン・アレー']],
  ['鈴華ゆう子', ['Yuko Suzuhana']],
  ['石颖（石大侠）', ['石大侠']],
  ['橋本潮', ['Ushio Hashimoto']],
  ['平井 大', ['HIRAIDAI']],
  ['монеточка', ['Monetochka']],
  ['友成空', ['TOMONARI SORA']],
  ['ハナレグミ', ['Hanare Gumi']],
  ['須藤薫', ['Kaoru Sudo']],
  ['なとり', ['natori']],
  ['中島美嘉', ['Mika Nakashima']],
  ['关诗敏', ['Sharon Kwan']],
  ['堀内孝雄', ['Takao Horiuchi']],
  ['森恵', ['Megumi Mori']],
  ['長渕剛', ['Tsuyoshi Nagabuchi']],
  ['槇原敬之', ['Noriyuki Makihara']],
  ['早見優', ['Yu Hayami']],
  ['安全地帯', ['Anzen Chitai']],
  ['陈洁仪', ['Kit Chan']],
  ['柏原芳恵', ['Yoshie Kashiwabara']],
  ['翁倩玉', ['Judy Ongg', 'ジュディ・オング']],
  ['中納良恵', ['Yoshie Nakano']],
  ['岩崎宏美', ['Hiromi Iwasaki']],
  ['関取花', ['Hana Sekitori']],
  ['石川さゆり', ['Sayuri Ishikawa']],
  ['羊毛とおはな', ['YOUMOU TO OHANA']],
  ['柿原朱美', ['AK Akemi Kakihara', 'Akemi Kakihara']],
  ['杏里', ['Anri']],
  ['白石まるみ', ['Marumi Shiraishi']],
  ['黑裙子', ['The Black Skirts', '검정치마']],
  ['河合その子', ['Sonoko Kawai']],
  ['ハンバートハンバート', ['Humbert Humbert']],
  ['荻野目洋子', ['Yoko Oginome']],
  ['谷村新司', ['Shinji Tanimura']],
  ['桑田佳祐', ['Keisuke Kuwata']],
  ['具島直子', ['Naoko Gushima']],
  ['セカイイチ', ['Sekaiichi']],
  ['黄丽玲', ['A-Lin']],
  ['李克勤', ['Hacken Lee']],
  ['王若琳', ['Joanna Wang']],
  ['The Milky Way', ['ミルキーウェイ']],
  ['亜蘭知子', ['Tomoko Aran']],
  ['薬師丸ひろ子', ['Hiroko Yakushimaru']],
  ['蔡琴', ['Tsai Chin']],
  ['Deep Side', ['Git Fresh', 'DeepSide']],
  ['徐佳莹', ['LaLa Hsu']],
  ['王菲', ['Faye Wong']],
  ['张国荣', ['Leslie Cheung']],
  ['鈴木真海子', ['Mamiko Suzuki']],
  ['笠原瑠斗', ['Ryuto Kasahara']],
  ['手嶌葵', ['Aoi Teshima']],
  ['彭佳慧', ['Julia Peng']],
  ['小比類巻かほる', ['Kahoru Kohiruimaki']],
  ['张惠妹', ['A-Mei Chang', '張惠妹']],
  ['絢香', ['ayaka']],
  ['玉置浩二', ['Koji Tamaki']],
  ['G.E.M.邓紫棋', ['G.E.M.', '鄧紫棋', '邓紫棋']],
  ['林忆莲', ['Sandy Lam', '林憶蓮']],
  ['脸红的思春期', ['BOL4', 'Bolbbalgan4', '볼빨간사춘기']],
  ['重音テト', ['Kasane Teto']],
  ['张叶蕾', ['Leafy Zhang张叶蕾']],
  ['宇多田ヒカル', ['Hikaru Utada', 'Utada']],
  ['タイナカ彩智', ['タイナカ サチ', 'タイナカサチ', 'Sachi Tainaka']],
  ['中島みゆき', ['Miyuki Nakajima']],
  ['伊藤由奈', ['Yuna Ito']],
  ['郭静', ['Claire Kuo']],
  ['青葉市子', ['Ichiko Aoba']],
  ['小林未郁', ['Mika Kobayashi']],
  ['容祖儿', ['Joey Yung']],
  ['比莉', ['王雪娥']],
  ['藤井風', ['Fujii Kaze']],
  ['ぜったくん', ['ZETTAKUN']],
  ['井上大輔', ['Daisuke Inoue']],
  ['河合奈保子', ['Naoko Kawai']],
  ['大橋純子', ['Junko Ohashi']],
  ['林哲司', ['Tetsuji Hayashi']],
  ['昭宥', ['SOYOU']],
  ['소유', ['SOYOU']],
  ['정기고', ['Junggigo']],
  ['릴보이', ['Lil Boi', 'lIlBOI']],
  ['原田知世', ['Tomoyo Harada']],
  ['효린', ['HYOLYN']],
  ['孝琳', ['HYOLYN']],
  ['郑中基', ['Ronald Cheng']],
  ['卫兰', ['Janice Vidal']],
  ['森山直太朗', ['Naotaro Moriyama']],
  ['中嶋美智代', ['Michiyo Nakajima']],
  ['斉藤和義', ['Kazuyoshi Saito']],
  ['西原健一郎', ['Kenichiro Nishihara']],
  ['広瀬香美', ['Kohmi Hirose']],
  ['小林明子', ['Akiko Kobayashi']],
  ['パイパー', ['PIPER']],
  ['有里知花', ['Chika Yuri', 'Yuri Chika']],
  ['角松敏生', ['Toshiki Kadomatsu']],
  ['黒川沙良', ['Sala Kurokawa']],
  ['莫文蔚', ['Karen Mok']],
  ['久保田利伸', ['Toshinobu Kubota']],
  ['山根麻以', ['Mai Yamane']],
  ['スピッツ', ['SPITZ']],
  ['寺尾聰', ['Akira Terao']],
  ['德永英明', ['Hideaki Tokunaga', '徳永英明']],
  ['菊池桃子', ['Momoko Kikuchi']],
  ['池田聡', ['Satoshi Ikeda']],
  ['大野雄二', ['Yuji Ohno']],
  ['石井明美', ['Akemi Ishii']],
  ['相川七瀬', ['Nanase Aikawa']],
  ['芮恩', ['Rui En']],
  ['白智英', ['Baek Z Young']],
  ['柴田淳', ['Jun Shibata']],
  ['青山テルマ', ['Thelma Aoyama']],
  ['岩崎太整', ['Taisei Iwasaki']],
  ['八神純子', ['Junko Yagami']],
  ['邓丽君', ['Teresa Teng', 'テレサ・テン']],
  ['沈圭善', ['심규선', 'Lucia']],
  ['今井美樹', ['Miki Imai', 'mikiimai']],
  ['平井堅', ['Ken Hirai']],
  ['孝敏', ['Hyomin', '효민']],
  ['로꼬', ['Loco']],
  ['中森明菜', ['Akina Nakamori']],
  ['当山ひとみ', ['Hitomi Tohyama']],
  ['中原めいこ', ['Meiko Nakahara']],
  // Reviewed October failures; evidence is recorded in docs/catalog-identities.md.
  ['クラムボン', ['clammbon']],
  ['ラムジ', ['Lambsey', 'Labmsey']],
  ['MC 몽', ['MC MONG']],
  ['李佳薇', ['Jess Lee']],
  ['陈奕迅', ['Eason Chan']],
  ['椎名林檎', ['Sheena Ringo']],
  ['温岚', ['Landy Wen']],
  ['小田和正', ['Kazumasa Oda']],
  ['竹内まりや', ['Mariya Takeuchi']],
  ['五輪真弓', ['Mayumi Itsuwa']],
  // Label credits and album positions in docs/catalog-review-2026-12-14.md.
  ['きのこ帝国', ['Kinokoteikoku']],
  ['ミツメ', ['mitsume']],
  ['平原綾香', ['Ayaka Hirahara']],
  ['土岐麻子', ['Asako Toki']],
  ['岡村孝子', ['Takako Okamura']],
  ['福原美穂', ['Miho Fukuhara']],
  ['松原みき', ['Miki Matsubara']],
  ['二宮愛', ['Ai Ninomiya']],
  ['ヒグチアイ', ['Ai Higuchi']],
  ['澤野弘之', ['Sawano Hiroyuki', 'Hiroyuki Sawano']],
  ['酔シグレ', ['Yoishigure']],
  ['むト', ['Muto']],
  // Dual-language credits and releases in docs/recognition-invariants.md.
  ['工藤夕貴', ['Youki Kudoh']],
  ['佐藤千亜妃', ['Chiaki Sato']],
  ['春野', ['Haruno']],
  ['濱田金吾', ['Kingo Hamada']],
  ['星野源', ['Gen Hoshino']],
  ['蔡健雅', ['Tanya Chua']],
  ['孙燕姿', ['Stefanie Sun', 'Sun Yanzi']],
  ['陈慧娴', ['Priscilla Chan']],
  ['吉田美奈子', ['Minako Yoshida']],
])

// Reviewed album translations, not a general transliteration heuristic. They
// corroborate recording identity but never replace full artist/CV validation.
const ALBUM_ALIASES = new Map([
  ['TVアニメ「アマガミSS」ENDING THEME COLLECTION', ['TV Anime "Amagami SS" (Ending Theme Collection)']],
  ['ルパン三世 血の刻印 ～永遠のmermaid～　オリジナル・サウンドトラック 「Eternal Mermaid」',
    ['LUPIN THE THIRD Blood Seal, Eternal Mermaid']],
])

export function songAlbumNames(song) {
  return unique(releaseNames(song.al || song.album).flatMap(name =>
    [name, ...catalogAliases(ALBUM_ALIASES, name)]))
}

function albumTitleVariants(translations, value) {
  const variants = titleVariants(value)
  // Single releases sometimes repeat an explicitly bilingual song title but
  // drop its parentheses. Reuse only the translations supplied in that title,
  // and only when the COMPLETE album label equals it after normalization.
  // No arbitrary prefix/substring or cross-language album guessing.
  for (const parts of translations) {
    if (parts.length > 1 && normalize(value) === normalize(parts[0])) variants.push(...parts.slice(1))
  }
  return unique(variants)
}

// Cache only immutable text transforms. Never retain song objects, match
// decisions or availability across runs. Long provider strings bypass the cache.
function memoText(transform, capacity = 2048) {
  const cache = new Map()
  return (value = '') => {
    const key = String(value)
    if (key.length > 512) return transform(key)
    if (cache.has(key)) return cache.get(key)
    const result = transform(key)
    if (cache.size >= capacity) cache.delete(cache.keys().next().value)
    cache.set(key, result)
    return result
  }
}

const folded = memoText(input => toSimplified(input).normalize('NFKD').replace(/[\u0300-\u036f]/g, ''), 8192)
const words = text => text.replace(/[’'\x60]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase()
// Leading words belong to the title. Removing 'Live' from 'Live Forever'
// makes an unrelated song called 'Forever' look like an alternate version.
export const normalize = memoText(input => words(folded(input).trimStart()
  .replace(EDITION_WORDS, (word, _, offset) => offset ? ' ' : word)
  .replace(/\b(feat|featuring|ft)\.?\b.*$/i, '')), 8192)
// "Live" and "Mono" can be artist names. Edition stripping belongs to titles.
const artistSpelling = value => String(value || '').normalize('NFKC')
    .replace(/(?<=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])\s+(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/gu, '')
const artistKey = memoText(value => words(folded(artistSpelling(value))))

const bigrams = memoText(value => {
  const compact = value.replace(/\s+/g, '')
  if (compact.length < 2) return new Set(compact ? [compact] : [])
  const result = new Set()
  for (let index = 0; index < compact.length - 1; index += 1) {
    result.add(compact.slice(index, index + 2))
  }
  return result
})

export function similarity(left, right) {
  const a = normalize(left)
  const b = normalize(right)
  if (!a || !b) return 0
  if (a === b) return 1
  const shorter = a.length < b.length ? a : b
  const longer = a.length < b.length ? b : a
  // A short substring is not an identity: some/Someone and werf/Werff.
  if (shorter.length >= 8 && shorter.length / longer.length >= 0.5 &&
    (` ${longer} `).includes(` ${shorter} `)) return 0.9
  const aSet = bigrams(a)
  const bSet = bigrams(b)
  let overlap = 0
  for (const token of aSet) if (bSet.has(token)) overlap += 1
  return (2 * overlap) / (aSet.size + bSet.size || 1)
}

export function songArtists(song) {
  const artists = song.ar || song.artists || []
  return artists.map((artist) => artist.name).filter(Boolean)
}

// Build the finite alias graph once. A shared spelling joins two groups.
// Unknown names have no edges and never enlarge the index.
const artistGroups = new Map()
for (const [primary, aliases] of ARTIST_ALIASES) {
  const group = new Map()
  for (const name of [primary, ...aliases]) {
    const key = artistKey(name)
    if (!key) continue
    for (const [id, label] of artistGroups.get(key) || []) group.set(id, label)
    if (!group.has(key)) group.set(key, name)
  }
  for (const id of group.keys()) artistGroups.set(id, group)
}

function catalogAliases(map, value) {
  if (map === ARTIST_ALIASES) {
    const key = artistKey(value)
    const group = artistGroups.get(key)
    return group ? [...group].filter(([id]) => id !== key).map(([, name]) => name) : []
  }
  const exact = map.get(value)
  if (exact) return exact
  const normalized = normalize(value)
  for (const [key, aliases] of map) {
    if (normalize(key) === normalized) return aliases
  }
  return []
}

function strings(value) {
  return (Array.isArray(value) ? value : [value]).filter((item) => typeof item === 'string' && item.trim())
}

function unique(values, keyFor = normalize) {
  const seen = new Set()
  return values.filter((value) => {
    const key = keyFor(value)
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function metadataNames(entity = {}) {
  if (!entity || typeof entity !== 'object') return []
  return [entity.name, ...strings(entity.tns), ...strings(entity.transNames),
    ...strings(entity.alia), ...strings(entity.alias)].filter((value) => typeof value === 'string')
}

// NetEase repeats animation usage notes in both track and album translations.
// Require a named production and a role. Never discard a primary name.
const animationCredit = /^(?:TV\s*|[剧劇][场場]版)?[动動][画畫]\s*(?:《[^》]+》|「[^」]+」)\s*[\p{L}\p{N}]{0,16}(?:[进進]化|[变變]身|[战戰][斗鬥]|登[场場])曲(?:[专專][辑輯])?$/iu
function releaseNames(entity) {
  return metadataNames(entity).filter(value => value === entity.name || !animationCredit.test(value.trim()))
}

function withoutSaleNote(title) {
  // Preserve the actual lettering. Stripping the note and collapsing spaces
  // in a single step loses the spelling used by some releases.
  if (typeof title !== 'string') return title
  const clean = title.replace(/(?:【已出?售】|\[已出?售\])\s*$/u, '')
  return clean === title ? title : clean.trimEnd() || title
}

// Alias fields also contain distribution notes and TV/film usage, not titles.
// Preserve the actual name even if it happens to contain one of these phrases.
function titleMetadata(song) {
  return releaseNames(song).filter(value => value === song.name ||
    (!LANGUAGE_LABEL.test(value.normalize('NFKC').trim()) &&
      !/^[^《「“"]{1,80}(?:《[^》]+》|「[^」]+」|“[^”]+”|"[^"]+")\s*原曲$/u.test(value.trim()) &&
      !/^(?:TV\s*)?アニメ\s*(?:「[^」]+」|『[^』]+』)\s*(?:OP|ED)\s*\d+\s*テーマ$/iu.test(value.normalize('NFKC').trim()) &&
      !/(?:主题曲|主題曲|片[头頭]曲|片尾曲|插曲|OPテーマ|EDテーマ|主題歌|限定パッケージ|iTunes\s+Store|ボーナストラック|bonus\s+track|exclusive\s+release|概念[创創]作集.*作品)/iu.test(value) &&
      !/^(?:[男女](?:声|聲|生)版|伴奏(?:版)?|现场版|現場版|录音室版|錄音室版|原唱版|翻唱版|inst\.?|instrumental|karaoke|live(?:\s+version)?|remaster(?:ed)?(?:\s+\d{4})?)$/iu.test(value.trim())))
    .map(withoutSaleNote)
}

const scriptPatterns = ['Latin', 'Han', 'Hiragana', 'Katakana', 'Hangul', 'Cyrillic', 'Arabic']
  .map(script => new RegExp('\\p{Script=' + script + '}', 'u'))
const scripts = memoText(value => scriptPatterns.reduce((mask, re, i) => re.test(value) ? mask | (1 << i) : mask, 0))

function differentScripts(left, right) {
  const a = scripts(left), b = scripts(right)
  return Boolean(a && b && !(a & b))
}

// Split explicit cross-script title wrappers, not ordinary subtitles or editions.
export function titleVariants(value, { dashTranslations = true, slashTranslations = true } = {}) {
  if (typeof value !== 'string') return []
  const full = value.normalize('NFKC').trim()
  if (!/[(\[【/–—-]/u.test(full)) return normalize(full) ? [full] : []
  const brackets = [...full.matchAll(/\(([^()]*)\)|\[([^\[\]]*)\]|【([^【】]*)】/gu)]
  const base = full.replace(/\([^()]*\)|\[[^\[\]]*\]|【[^【】]*】/gu, ' ').trim()
  // Empty wrappers are valid catalog text, not a translation. Preserve empty
  // captures instead of falling through to an undefined alternative group.
  const translations = brackets.map((part) => (part[1] ?? part[2] ?? part[3] ?? '').trim()).filter(Boolean)
    .filter((part) => differentScripts(base, part) && !VERSION_LABEL.test(part) && !/\b(feat|ft|featuring)\b/i.test(part))
  // Closed dash wrappers also denote translations: Kissしたい -WANNA KISS-.
  // The native title may itself contain Latin words. Require native script on
  // one side and a Latin-only label on the other, not an ordinary subtitle or
  // an edition. Keep the original full name for recording-kind checks.
  const dash = dashTranslations && /[-–—]/u.test(full) && stripBracketedEditions(full).trim()
    .match(/^(.+?)\s*([-–—])\s*([^–—-]+?)\s*\2$/u)
  const native = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
  const dashTitles = dash && native.test(dash[1]) && /\p{Script=Latin}/u.test(dash[3]) &&
    /^[\p{Script=Latin}\p{N}\p{P}\p{Zs}]+$/u.test(dash[3]) && !VERSION_LABEL.test(dash[3]) && !/\b(?:mix|feat|ft|featuring)\b/i.test(dash[3])
    ? [dash[1].trim(), dash[3].trim()] : []
  // Explicit cross-script slash translations only, never AC/DC or an English
  // subtitle. Strip bounded editions before splitting; identity/version checks
  // still use the original full title. Artist credits opt out of this rule.
  const slash = slashTranslations && full.includes('/') ? stripBracketedEditions(full).split('/').map(s => s.trim()) : []
  const slashTitles = slash.length === 2 && slash.every(Boolean) && differentScripts(...slash) &&
    slash.every(part => !VERSION_LABEL.test(part) && !/\b(?:feat|ft|featuring)\b/i.test(part)) ? slash : []
  return unique([full, ...(translations.length ? [base, ...translations] : []), ...dashTitles, ...slashTitles])
}

function scopedTitles(song) {
  const scoped = SCOPED_TITLES.get(String(song.id))
  return scoped && normalize(song.name) === normalize(scoped.name) &&
    metadataNames((song.ar || song.artists || [])[0]).some(name => artistKey(name) === artistKey(scoped.artist))
    ? scoped.titles : []
}

// An album name is a track search hint only if a separately verified title
// for this source ID, song and primary artist agrees with it in full.
function verifiedSingleTitle(song) {
  return scopedTitles(song).find(title => metadataNames(song.al || song.album).includes(title)) ?? null
}

export function songTitles(song, { manual = true } = {}) {
  return unique([
    ...titleMetadata(song).flatMap(titleVariants),
    ...(manual ? catalogAliases(TITLE_ALIASES, song.name).flatMap(titleVariants) : []),
    ...(manual ? VERIFIED_TITLES.get(String(song.id)) || [] : []),
    ...(manual ? scopedTitles(song).flatMap(titleVariants) : []),
  ])
}

export function searchableArtists(song, { manual = true, identity = false } = {}) {
  const names = (song.ar || song.artists || []).flatMap(metadataNames).flatMap(name => artistNameVariants(name, { identity }))
  const verified = manual && VERIFIED_CREDITS.get(String(song.id))
  const scoped = verified && normalize(song.name) === normalize(verified.name) &&
    names.some(name => artistKey(name) === artistKey(verified.artist)) ? verified.aliases : []
  return unique([...names.flatMap((artist) => [artist, ...(manual ? catalogAliases(ARTIST_ALIASES, artist) : [])]), ...scoped], artistKey)
}

function primaryArtistNames(song, options) {
  const primary = (song.ar || song.artists || [])[0]
  return searchableArtists({ ...song, ar: primary ? [primary] : [] }, { ...options, identity: true })
    .flatMap(artistIdentityNames).map(artistKey)
}

// Preserve the full credit (including band names with &) and add only bounded
// components. Never accept arbitrary substrings such as Some / Someone.
const artistIdentityNames = memoText(value => artistNameVariants(value, { identity: true }))

// Retrieval hints only. A mixed-script band name is NOT automatically a solo
// identity. Scoring requires tight recording evidence and a single credit.
function joinedBilingualParts(value) {
  const full = String(value || '').normalize('NFKC').trim()
  const match = full.match(/^([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]{2,})([\p{Script=Latin}][\p{Script=Latin}\d]{2,}(?: +[\p{Script=Latin}][\p{Script=Latin}\d]*)*)$/u) ||
    full.match(/^([\p{Script=Latin}][\p{Script=Latin}\d]{2,}(?: +[\p{Script=Latin}][\p{Script=Latin}\d]*)*)([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]{2,})$/u)
  if (match && /\b(?:feat|featuring|with)\b/i.test(full)) return []
  return match ? match.slice(1) : []
}

function artistNameVariants(value, { identity = false } = {}) {
  const full = artistSpelling(value)
  // A bilingual display credit, e.g. 简约情人（Simple Lover), is one artist
  // with two names. Do not split same-script band qualifiers or edition text.
  const bilingual = titleVariants(full, { dashTranslations: false, slashTranslations: false })
  const parts = full.split(/(?<=[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])\s+(?=[\p{Script=Latin}])|(?<=[\p{Script=Latin}])\s+(?=[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/u)
  if (identity) return unique([full, ...bilingual, ...parts], artistKey)
  return unique([full, ...bilingual, ...parts, ...joinedBilingualParts(full), ...parts.flatMap(part => part.split(/\s*[,&]\s*/))], artistKey)
}

// These are recording-level corroboration, NOT global aliases. A voice actor
// is not interchangeable with every role they perform, nor is one member of a
// combined credit proof of its entire roster.
function voiceRoster(credits) {
  const parts = credits.flatMap(name => String(name).normalize('NFKC').split(/\s*、\s*/u))
  const cast = parts.map(name => name.match(/^[^()]+\(\s*CV\s*[:.]\s*([^()]+)\)\s*$/iu)?.[1]?.trim())
  return { hasCast: cast.some(Boolean), names: parts.map((name, index) => cast[index] || name) }
}

function featuredCredit(value) {
  const parts = String(value).normalize('NFKC').match(/\s+(?:feat(?:uring)?|ft)\.?\s+([^(),&、/]+?)(?:\s*\(from\s+([^()]+)\))?\s*$/iu)
  return parts ? { name: parts[1].trim(), group: artistKey(parts[2]) } : null
}

function exactRelease(song, candidate) {
  const target = normalize(candidate.album?.name)
  return Boolean(target && songAlbumNames(song).some(name => normalize(name) === target))
}

// Only the differing character may be converted. Folding entire names globally
// would merge unrelated credits and also affect the alternate-version pass.
let toShinjitai, toKyujitai
function corroboratedJapaneseGlyph(song, candidate, left, right) {
  if (left === right || candidate.is_playable !== true || candidate.restrictions?.reason ||
    !/^\p{Script=Han}{3,8}$/u.test(left) || !/^\p{Script=Han}{3,8}$/u.test(right)) return false
  const literal = name => String(name || '').normalize('NFKC').trim()
  if (!/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(song.name) ||
    literal(song.name) !== literal(candidate.name) || !literal(songAlbum(song)) ||
    literal(songAlbum(song)) !== literal(candidate.album?.name)) return false
  const a = [...left], b = [...right]
  if (a.length !== b.length) return false
  const i = a.findIndex((char, index) => char !== b[index])
  if (i < 0 || a.slice(i + 1).join('') !== b.slice(i + 1).join('')) return false
  toShinjitai ??= OpenCC.Converter({ from: 't', to: 'jp' })
  toKyujitai ??= OpenCC.Converter({ from: 'jp', to: 't' })
  const reversible = (old, modern) => toShinjitai(old) === modern && toKyujitai(modern) === old
  return reversible(a[i], b[i]) || reversible(b[i], a[i])
}

function corroboratedSoundtrackVocalist(song, candidate, sourceNames, manual) {
  const source = featuredCredit(song.name)
  const target = featuredCredit(candidate.name)
  if (!source || !target || source.group !== target.group || !exactRelease(song, candidate)) return false
  const identity = value => [value, ...(manual ? catalogAliases(ARTIST_ALIASES, value) : [])].map(artistKey)
  if (![source, target].every(credit => identity(credit.name).some(name => sourceNames.includes(name)))) return false
  // Both titles explicitly identify the vocalist. Spotify must also credit
  // that singer separately; a guest shared with an unrelated track is not enough.
  return (candidate.artists || []).slice(1).filter(({ name }) => {
    const credit = String(name).normalize('NFKC').match(/^([^()]+?)(?:\s*\(from\s+([^()]+)\))?$/iu)
    return credit && (!credit[2] || artistKey(credit[2]) === target.group) &&
      identity(credit[1].trim()).some(alias => sourceNames.includes(alias))
  }).length === 1
}

const literal = value => String(value || '').normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ')

// The connector must be the only spelling change on the same recording.
// Expanding "and" in artistKey or in roster() would also alias solo credits.
function sameBandConjunction(song, candidate, left, right) {
  if (candidate.is_playable !== true || candidate.restrictions?.reason) return false
  const a = literal(left), b = literal(right)
  if (a.includes(' & ') === b.includes(' & ')) return false
  const [symbol, spelled] = a.includes(' & ') ? [a, b] : [b, a]
  const parts = symbol.split(' & ')
  return parts.length === 2 && parts.every(part => /^[a-z]{2,}(?: [a-z]+)*$/.test(part) && !/\band\b/.test(part)) &&
    parts.join(' and ') === spelled && literal(song.name) === literal(candidate.name) &&
    Boolean(literal(songAlbum(song))) && literal(songAlbum(song)) === literal(candidate.album?.name)
}

// Both leads must be present literally. Only one other credit may drop a
// local-script prefix, and only on a fully identified, time-identical single.
function bilingualRosterSingle(song, candidate, credits) {
  if (credits.length < 3 || credits.length !== candidate.artists.length ||
    credits.length !== (song.ar || song.artists).length || song.no > 1 ||
    !identifiedRecording(candidate) || candidate.track_number !== 1 ||
    song.name !== songAlbum(song) || song.name !== candidate.name || candidate.name !== candidate.album.name) return false
  const source = credits.map(literal)
  const target = candidate.artists.map(a => literal(a.name))
  if (source.includes('') || new Set(source).size !== source.length || new Set(target).size !== target.length ||
    !source.includes(target[0]) || !target.includes(source[0]) || source[0] === target[0]) return false
  const missing = source.filter(name => !target.includes(name))
  const extra = target.filter(name => !source.includes(name))
  return missing.length === 1 && extra.length === 1 && /^[a-z]{4,}$/u.test(extra[0]) &&
    /^\p{Script=Han}{2,4}[a-z]+$/u.test(missing[0]) &&
    !/(?:合唱[团團]|[乐樂][队隊]|楽団|组合|組合|band|choir|orchestra)/u.test(missing[0]) &&
    joinedBilingualParts(missing[0])[1] === extra[0]
}

function corroboratedCredit(song, candidate, { title, album, difference, manual }) {
  if (title < 0.98 || album < 0.98 || difference > 2500) return null
  const reviewed = manual && VERIFIED_ROSTERS.get(String(song.id))
  const sourceCredits = songArtists(song)
  if (difference === 0 && title === 1 && album === 1 && bilingualRosterSingle(song, candidate, sourceCredits)) {
    return 'bilingual-roster-single'
  }
  if (difference === 0 && title === 1 && album === 1 && sameBandSingle(song, candidate)) {
    return 'corroborated-band-suffix'
  }
  if (difference <= 250 && title === 1 && album === 1 && (song.ar || song.artists)?.length === 1 &&
    candidate.artists.length === 1 && sameBandConjunction(song, candidate, sourceCredits[0], candidate.artists[0].name)) {
    return 'corroborated-band-conjunction'
  }
  const targetRoster = (candidate.artists || []).map(a => artistKey(a.name)).sort()
  // A reviewed composer-first source can name the performers only on the
  // target. Require the entire source roster and literal featured cast title;
  // never alias the composer globally to the group or accept the solo cover.
  const sourceAgrees = reviewed?.sourceRoster
    ? JSON.stringify(sourceCredits.map(artistKey).sort()) === JSON.stringify(reviewed.sourceRoster.map(artistKey).sort()) &&
      String(song.name).normalize('NFKC') === reviewed.name.normalize('NFKC') &&
      String(candidate.name).normalize('NFKC') === reviewed.name.normalize('NFKC')
    : sourceCredits.length === 1 && artistKey(sourceCredits[0]) === artistKey(reviewed?.artist)
  if (reviewed && normalize(song.name) === normalize(reviewed.name) && sourceAgrees &&
    reviewed.rosters.some(names => JSON.stringify(names.map(artistKey).sort()) === JSON.stringify(targetRoster))) {
    return 'reviewed-complete-roster'
  }
  const source = (song.ar || song.artists || []).map(artist => metadataNames(artist)
    .flatMap(name => [name, ...(manual ? catalogAliases(ARTIST_ALIASES, name) : [])]).flatMap(artistIdentityNames).map(artistKey))
  const targets = (candidate.artists || []).map(artist => artist.name)
  if (difference <= 250 && sourceCredits.length === 1 && targets.length === 1 &&
    corroboratedJapaneseGlyph(song, candidate, sourceCredits[0], targets[0])) return 'corroborated-japanese-glyph'
  if (difference <= 250 && source.length === 1 && targets.length > 1 &&
    corroboratedSoundtrackVocalist(song, candidate, source[0], manual)) return 'corroborated-soundtrack-vocalist'
  const cast = voiceRoster(targets)
  if (!voiceRoster(songArtists(song)).hasCast && cast.hasCast && cast.names.length === source.length && source.length) {
    const names = cast.names.map(name => manual ? creditNames(name) : artistIdentityNames(name).map(artistKey))
    if (rostersAgree(names, source)) return 'complete-voice-cast'
  }
  // Only a single bilingual display credit, with exact source-name agreement
  // and tight recording evidence. Do not split AC/DC or multi-artist rosters.
  if (source.length === 1 && targets.length === 1) {
    const sourceNames = metadataNames((song.ar || song.artists)[0])
    const soloParts = name => /(?:合唱[团團]|[乐樂]队|楽団|バンド|ユニット|\b(?:band|choir|orchestra)\b)/iu.test(name) ? [] : joinedBilingualParts(name)
    if (sourceNames.some(name => soloParts(name).some(part => artistKey(part) === artistKey(targets[0]))) ||
      soloParts(targets[0]).some(part => source[0].includes(artistKey(part)))) return 'joined-bilingual-credit'
    const parts = String(targets[0]).normalize('NFKC').split('/').map(s => s.trim())
    if (parts.length === 2 && differentScripts(parts[0], parts[1]) &&
      parts.every(part => !/[,、&()]/u.test(part)) &&
      parts.some(part => artistIdentityNames(part).some(name => source[0].includes(artistKey(name))))) return 'bilingual-display-credit'
  }
  return null
}

function albumIdentity(value) {
  return normalize(String(value).replace(/\bVol\.?\s*(I{1,3}|IV|V)\b/gi,
    (_, roman) => `Vol ${['I', 'II', 'III', 'IV', 'V'].indexOf(roman.toUpperCase()) + 1}`))
    .replace(/\bvol\s*(\d+)/g, 'vol $1')
}

// Album traversal is bounded and only a retrieval hint. Every returned track
// still goes through the ordinary title/artist/version checks.
export function albumSearchQueries(song) {
  const names = songAlbumNames(song).slice(0, 2)
  const artist = searchableArtists(song, { identity: true })[0]
  const queries = []
  for (const name of names) {
    // Short/common album names need artist qualification before broad search.
    // Long tribute/compilation titles stay unqualified to retain Various Artists.
    const short = normalize(name).replace(/\s/g, '').length < 8
    if (short && artist) queries.push(`album:"${quoted(name)}" artist:"${quoted(artist)}"`)
    queries.push(`album:"${quoted(name)}"`)
  }
  // Preserve a second explicit translation ahead of extra variants.
  if (names.length > 1) return [queries[0], `album:"${quoted(names[1])}"`]
  if (queries.length < 2 && names[0]) queries.push(`album:"${quoted(String(names[0]).split(/[~〜～―]/u)[0].trim())}"`)
  return [...new Set(queries)].slice(0, 2)
}

export function selectSourceAlbums(song, albums) {
  const names = songAlbumNames(song).map(albumIdentity)
  const artists = searchableArtists(song, { identity: true }).flatMap(artistIdentityNames).map(artistKey)
  const volumes = names.map(name => name.match(/\bvol (\d+)/)?.[1]).filter(Boolean)
  const seen = new Set()
  return albums.filter(album => /^[a-zA-Z0-9]{22}$/.test(album?.id || ''))
    .filter(album => {
      if (seen.has(album.id)) return false
      seen.add(album.id)
      const volume = albumIdentity(album.name).match(/\bvol (\d+)/)?.[1]
      return !volume || !volumes.length || volumes.includes(volume)
    })
    .map(album => ({ album, score: Math.max(0, ...names.map(name => similarity(name, albumIdentity(album.name)))),
      artist: (album.artists || []).some(a => artistIdentityNames(a.name).some(n => artists.includes(artistKey(n)))) }))
    .filter(item => item.score >= 0.9 && (item.artist || (item.score >= 0.98 && normalize(item.album.name).length >= 8)))
    .sort((a, b) => Number(b.artist) - Number(a.artist) || b.score - a.score)
    .slice(0, 2).map(item => item.album)
}

const withCredit = memoText(value => {
  const match = String(value).normalize('NFKC').match(/^(.*?)\s*\(with\s+([^()]+)\)\s*$/iu)
  return match ? { base: match[1].trim(), names: match[2].split(/\s*(?:,|&|\band\b)\s*/iu).filter(Boolean) } : null
})

const literalNames = memoText(value => artistIdentityNames(value).map(artistKey))
const creditNames = memoText(value => [value, ...catalogAliases(ARTIST_ALIASES, value)].flatMap(literalNames))

// Only remove a delimited "with" credit if the named collaborator is present
// in that catalog's structured list, or both titles explicitly agree below.
function withoutCollaborator(value, artists = []) {
  const credit = withCredit(value)
  return credit?.names.length && credit.names.every(name => artists.some(artist =>
    creditNames(artist.name).some(alias => creditNames(name).includes(alias)))) ? credit.base : value
}

function namesDuetPartner(title, guestNames) {
  const listed = withCredit(title)?.names ?? [featuredCredit(title)?.name]
  return listed.length === 1 && listed[0] && guestNames.some(name => artistKey(name) === artistKey(listed[0]))
}

// A score of one is maximal. Do not allocate a Cartesian product of aliases.
function bestTitle(song, candidate, sourceTitles, alternate, saleNote) {
  const titles = titleVariants(withoutSaleNote(candidate.name))
  const transform = alternate ? compositionTitle : value => recordingTitle(withoutCampaignNote(value))
  let score = 0
  for (const left of sourceTitles) for (const right of titles) {
    const a = withCredit(left), b = withCredit(right)
    const shared = a && b && rostersAgree(a.names.map(creditNames), b.names.map(creditNames))
    const x = transform(shared ? a.base : withoutCollaborator(left, song.ar || song.artists))
    const y = transform(shared ? b.base : withoutCollaborator(right, candidate.artists))
    // Removing stars before comparing letters can turn a different word
    // into a near match. Only the corroborated expansion may bridge a mask.
    if ((x.includes('**') || y.includes('**')) && literal(x) !== literal(y)) continue
    if (alternate) {
      if (normalize(x) && normalize(x) === normalize(y)) return 1
    } else {
      score = Math.max(score, titleSimilarity(x, y, saleNote))
      if (score === 1) return 1
    }
  }
  return score
}

// Some releases print the original and its translation side by side. Do
// not split an arbitrary bilingual string or rely on a matching prefix.
function joinedTranslation(song, candidate, sourceNames) {
  const original = literal(song.name), target = literal(candidate.name)
  if (!original || !literal(songAlbum(song)) || literal(songAlbum(song)) !== literal(candidate.album?.name) ||
    sourceNames.length !== candidate.artists.length ||
    !sourceNames.every((name, i) => literal(name) === literal(candidate.artists[i].name))) return false
  return titleMetadata(song).some(value => {
    const translation = literal(value)
    return differentScripts(original, translation) && !VERSION_LABEL.test(translation) &&
      (target === original + ' ' + translation || target === translation + ' ' + original)
  })
}

// The local edition can omit the English halves of both a bilingual EP
// title and its band's display credit. Neither fragment is a global alias.
function bilingualBandRelease(song) {
  const credits = songArtists(song)
  if (credits.length !== 1 || (song.ar || song.artists).length !== 1 || (song.no > 1) ||
    literal(song.name) !== literal(songAlbum(song))) return
  const title = literal(song.name).match(/^(\p{Script=Han}{3,24}) ([a-z]+(?: [a-z]+){1,9})$/u)
  if (!title || VERSION_LABEL.test(title[2]) ||
    /\b(?:feat|ft|featuring|live|demo|mix|remix|cover|version|edit|part|instrumental|karaoke)\b/i.test(title[2])) return
  const band = credits[0].normalize('NFKC').match(/^(\p{Script=Han}{3,16})[a-z]{3,40}(?:乐队|樂隊)$/iu)
  if (band) return { title: title[1], artist: band[1] }
}

function identifiedRecording(candidate) {
  return candidate.is_playable === true && !candidate.restrictions?.reason &&
    candidate.artists.every(a => a.id) && (candidate.artists.length === 1 ||
      new Set(candidate.artists.map(a => a.id)).size === candidate.artists.length) &&
    candidate.album?.id && candidate.id && candidate.disc_number === 1 &&
    Number.isSafeInteger(candidate.track_number) && candidate.track_number > 0 &&
    /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/i.test(candidate.external_ids?.isrc)
}

function soloLeadTrack(candidate) {
  return candidate.artists.length === 1 && candidate.track_number === 1 && identifiedRecording(candidate)
}

function matchesBandRelease(pair, candidate) {
  return pair && soloLeadTrack(candidate) &&
    candidate.name === pair.title && candidate.album.name === pair.title && candidate.artists[0].name === pair.artist
}

// Deliberately partial. Never drop unknown characters or infer kanji readings.
// The doubled consonant in e.g. いっぽ distinguishes ippo from ipo.
const syllables = new Map()
for (const row of [
  'あいうえお a i u e o', 'かきくけこ ka ki ku ke ko', 'がぎぐげご ga gi gu ge go',
  'さしすせそ sa shi su se so', 'ざじずぜぞ za ji zu ze zo', 'たちつてと ta chi tsu te to',
  'だでど da de do', 'なにぬねの na ni nu ne no', 'はひふへほ ha hi fu he ho',
  'ばびぶべぼ ba bi bu be bo', 'ぱぴぷぺぽ pa pi pu pe po', 'まみむめも ma mi mu me mo',
  'やゆよ ya yu yo', 'らりるれろ ra ri ru re ro', 'わん wa n',
]) {
  const [kana, ...latin] = row.split(' ')
  for (let i = 0; i < kana.length; i++) syllables.set(kana[i], latin[i])
}
const kanaSpelling = memoText(value => {
  const kana = value.normalize('NFKC').replace(/[ァ-ヶ]/gu, c => String.fromCharCode(c.charCodeAt(0) - 96))
  if (!/^[ぁ-ゖ]{4,40}$/u.test(kana) || /ん[あいうえおやゆよ]/u.test(kana)) return
  let result = ''
  for (let i = 0; i < kana.length; i++) {
    const doubled = kana[i] === 'っ'
    if (doubled) i++
    const part = syllables.get(kana[i])
    if (!part || (doubled && (!/^[kpst]/.test(part) || part === 'shi'))) return
    result += doubled ? part[0] + part : part
  }
  return result
})

function kanaLead(song) {
  const credits = song.ar || song.artists || []
  if (credits.length !== 1 || song.no > 1 || song.name !== songAlbum(song) || !(songDuration(song) > 0)) return
  const title = kanaSpelling(song.name)
  const artist = title && kanaSpelling(credits[0]?.name)
  if (artist && artist !== title && title.length >= 8 && artist.length >= 6) return { title, artist }
}

function matchesKanaLead(pair, candidate) {
  const spelling = value => /^[a-z]+(?: [a-z]+)*$/i.test(value) && value.toLowerCase().replaceAll(' ', '')
  return pair && soloLeadTrack(candidate) && candidate.name === candidate.album.name &&
    spelling(candidate.name) === pair.title && spelling(candidate.artists[0].name) === pair.artist
}

// One distributor can add 樂隊 to an otherwise identical single. Require
// the entire short credit, not a prefix shared with a member or cover band.
function sameBandSingle(song, candidate) {
  const credits = song.ar || song.artists || []
  if (credits.length !== 1 || song.no > 1 || !soloLeadTrack(candidate) ||
    song.name !== songAlbum(song) || candidate.name !== candidate.album.name) return false
  const name = toSimplified(literal(credits[0].name))
  return /^\p{Script=Han}{3,16}$/u.test(name) && !name.endsWith('乐队') &&
    toSimplified(literal(candidate.artists[0].name)) === name + '乐队' &&
    toSimplified(literal(song.name)) === toSimplified(literal(candidate.name))
}

// A shorter query can find the recording, but its complete edition label
// must still agree. Retain every word, in order, on both sides.
const recordingStem = name => String(name).normalize('NFKC').match(
  /^(.{4,128}?)[-–—][^()]{0,64}\brecording ver(?:sion)?\.?\s*[-–—]?\s*\(/iu)?.[1].trim()

function exactTitleEvidence(song, candidate, names) {
  if (names.length !== candidate.artists.length ||
    !names.every((name, i) => literal(name) === literal(candidate.artists[i].name))) return null
  const source = literal(song.name), target = literal(candidate.name)
  // Only recognized, whole masked words. Stars never stand for arbitrary letters.
  if (source.includes('**') && !VERSION_LABEL.test(target)) {
    const expanded = source.replace(/(?<![\p{L}\p{N}])(?:f\*\*k|s\*\*t)(?![\p{L}\p{N}])/gu,
      word => word === 'f**k' ? 'fuck' : 'shit')
    if (expanded !== source && !expanded.includes('*') && expanded === target) return 'masked-word'
  }
  if (recordingStem(source) && literal(songAlbum(song)) && literal(songAlbum(song)) === literal(candidate.album?.name) &&
    words(source) === words(target)) return 'recording-label'

  // Some self-titled singles print the supplied translation followed by
  // both native labels in reverse order. Never match a subset of the labels.
  const parts = source.match(/^(\p{Script=Han}{2,}) ([\p{Script=Hiragana}\p{Script=Katakana}]{2,})$/u)
  if (parts && candidate.track_number === 1 && source === literal(songAlbum(song)) &&
    target === literal(candidate.album?.name) && titleMetadata(song).some(value => {
      const translation = literal(value)
      return /^[a-z][a-z '-]+$/.test(translation) && !VERSION_LABEL.test(translation) &&
        target === translation + ' ' + parts[2] + parts[1]
    })) return 'reordered-single'
  return null
}

// An explicitly paired remaster label identifies the source album among
// compilations. Never strip years generally or infer artist identity from it.
function sameRemasteredRelease(song, candidate) {
  const album = literal(candidate.album?.name).match(/^(.+) \(((?:19|20)\d{2} remaster(?:ed)?)\)$/)
  return album && album[1] === literal(songAlbum(song)) &&
    literal(candidate.name) === literal(song.name) + ' - ' + album[2]
}

// Only a complete track suffix identifies an anniversary recording. Keep
// the number for strict comparison, including when the brackets differ.
const anniversaryVersion = memoText(value => {
  const title = value.normalize('NFKC').trim()
  if (!/anniversary/i.test(title)) return
  const suffix = title.match(/\(([^()]*)\)$|\[([^\[\]]*)\]$|【([^【】]*)】$|<([^<>]*)>$|〈([^〈〉]*)〉$|《([^《》]*)》$|\s[-–—]\s*([^()–—-]+)$/u)
  if (!suffix?.index) return
  const label = suffix.slice(1).find(Boolean)?.trim()
  const number = label?.match(/^([1-9]\d{0,2})(?:st|nd|rd|th)\s+anniversary\s+ver(?:sion)?\.?$/iu)?.[1]
  if (number) return { number, base: title.slice(0, suffix.index).trimEnd() }
})

const recordingTitle = memoText(value => {
  // Strip a clearly delimited edition suffix, not ordinary song subtitles.
  // Version compatibility is checked separately using title AND album context.
  return stripBracketedEditions(canonicalLanguageTitle(stripPromotionLabel(anniversaryVersion(value)?.base ?? value)))
    .replace(/\s+[-–—]\s*M-\d+\s+Director['’]s\s+Edit\.?\s+Version\s*$/iu, '')
    .replace(/\s*(?:[-–—]|\()\s*(?:(?:19|20)\d{2}\s+)?(?:live|acoustic|unplugged|remaster(?:ed|ing)?)\b.*$/i, '').trim()
})

// A bracketed edition is stripped by recordingTitle, but a dash subtitle
// may be meaningful. Require the entire edition AND base on both sides.
function sameNamedEdition(left, right) {
  const split = name => String(name).normalize('NFKC').toLowerCase().trim()
    .match(/^(.+?)(?:\s*\(([^()]+)\)|\s+[-–—]\s+([^()]+))$/u)
  const a = split(left), b = split(right)
  if (!a || !b || a[1] !== b[1]) return false
  const [bracket, dash] = a[2] ? [a[2], b[3]] : [b[2], a[3]]
  return bracket === dash && /\b(?:version|ver\.?)$/u.test(bracket)
}

// A concert descriptor can live in an alias instead of the track title.
// Require the exact venue, year and concert release. This supplies only the
// live bit, never permission to ignore a remix, language or other change.
function sameConcert(song, candidate) {
  const album = literal(songAlbum(song))
  if (!album || album !== literal(candidate.album?.name) ||
    (song.no && song.no !== candidate.track_number)) return false
  const suffix = literal(candidate.name).match(/^(.+) [-–—] (live at (.+) \/ (?:19|20)\d{2})$/u)
  return Boolean(suffix && suffix[1] === literal(song.name).replace(/ collaboration$/, '') &&
    album.endsWith(' at ' + suffix[3]) && metadataNames(song).slice(1).some(t => literal(t) === suffix[2]))
}

function directorEdition(value) {
  return String(value).normalize('NFKC').match(/(?:\(|\s+[-–—]\s*)M-(\d+)\s+Director['’]s\s+Edit\.?\s+Version\s*(?:\)|$)/iu)?.[1] || ''
}

function animeEdition(value) {
  return /(?:\(|[-–—])\s*Anime\s+Ver(?:sion)?\.?\s*(?:\)|[-–—]?\s*$)/iu.test(String(value).normalize('NFKC'))
}

const stripPromotionLabel = memoText(value => {
  // Taiwan release metadata may append a promotional single's campaign wave.
  // Match the entire delimited label; preserve real subtitles and editions.
  return String(value).normalize('NFKC').replace(/\s+[-–—]\s*第[0-9一二三四五六七八九十]+波\s*$/u, '')
})

const withoutCampaignNote = memoText(value => {
  return String(value).replace(/\s*[(（]([^()（）]*概念[创創]作集[^()（）]*作品)[)）]\s*$/u, '').trim()
})

function themeUsageBase(value) {
  const parts = String(value).normalize('NFKC').trim()
    .match(/^(.+?)(?:\s+[-–—]\s+([^()]+)|\s*\(([^()]*)\))$/u)
  const label = parts?.[2] ?? parts?.[3]
  // Require a named production and a complete usage label at the end.
  if (!label || !/^(?:(?:電視劇|电视剧|劇集|剧集|電影|电影|動畫|动画)\s*)?《[^《》]+》\s*(?:主[題题]曲|片[頭头]曲|片尾曲|插曲)\s*$/u.test(label)) return ''
  return normalize(parts[1])
}

function sameTitleWithThemeUsage(source, target) {
  const left = themeUsageBase(source)
  const right = themeUsageBase(target)
  return Boolean((left && !right && left === normalize(target)) ||
    (right && !left && right === normalize(source)))
}

// An OST can index a track by the show's name while the distributor
// publishes it as a separate single. Require the show AND the same role.
function soundtrackSingle(song, candidate) {
  if (!soloLeadTrack(candidate) || !String(songAlbum(song)).includes('《')) return false
  const album = toSimplified(literal(songAlbum(song))).match(/^《([^《》]+)》(影视剧|电视剧|电影)原声带$/u)
  if (!album) return false
  const title = toSimplified(literal(song.name))
  const suffix = toSimplified(literal(candidate.name)).match(/^(.+?)\s*\((电视剧|电影)《([^《》]+)》(主题曲|片头曲|片尾曲|插曲)\)$/u)
  if (!suffix || suffix[1] !== title || toSimplified(literal(candidate.album.name)) !== title ||
    suffix[3] !== album[1] || suffix[2] !== (album[2] === '影视剧' ? '电视剧' : album[2])) return false
  const usage = '《' + album[1] + '》' + album[2] + suffix[4]
  return metadataNames(song).some(value => toSimplified(literal(value)) === usage)
}

const romanParts = new Map()
for (let n = 1; n <= 99; n++) {
  const tens = ['', 'x', 'xx', 'xxx', 'xl', 'l', 'lx', 'lxx', 'lxxx', 'xc']
  const ones = ['', 'i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix']
  romanParts.set(tens[Math.floor(n / 10)] + ones[n % 10], n)
}

function numberedPart(title) {
  const label = title.match(/^(.+?)\s+(?:(?:part\s+|pt\s*)([ivxlc]+|[1-9]\d*)|([1-9]\d?))$/u)
  if (!label) return null
  // Compare decimal strings, including numbers outside JS safe integer range.
  const token = label[2] || label[3]
  const number = romanParts.has(token) ? String(romanParts.get(token)) : /^\d+$/.test(token) && token
  return number ? { base: label[1], number, explicit: Boolean(label[2]) } : null
}

function liveMedleyTitle(value) {
  const live = String(value || '').normalize('NFKC').trim()
    .match(/^(.+?)\s*(?:\(\s*live\b\s*([^()]*)\)|[-–—]\s*live\b\s*([^()]*))$/iu)
  if (!live) return null
  const base = live[1].trim()
  const named = base.match(/^([^:]+?\s+medley)(?:\s*:\s*(.+))?$/iu)
  if (!named) return null
  const tracks = named[2]?.split(/[+/、]/u).map(normalize) || []
  if (named[2] && (tracks.length < 2 || tracks.some(track => !track) || new Set(tracks).size !== tracks.length)) return null
  return { name: named[1], tracks, context: normalize(live[2] ?? live[3]) }
}

function sameMedleyAlbum(song, candidate) {
  const target = normalize(candidate.album?.name)
  if (!target) return false
  const credits = [songArtists(song)[0], candidate.artists?.[0]?.name].map(normalize).filter(Boolean)
  // Concert releases can prefix the verified performer's name to the album.
  return songAlbumNames(song).map(normalize).some(source => source && (source === target ||
    credits.some(credit => [`${credit}${source}`, `${credit} ${source}`].includes(target) ||
      [`${credit}${target}`, `${credit} ${target}`].includes(source))))
}

const LANGUAGE_LABEL = /^(English|Japanese|Korean|Chinese|Mandarin|Cantonese)\s+(?:ver\.?|version|mix)$/i
const LOCAL_LANGUAGE_LABELS = {
  日文: 'japanese', 日語: 'japanese', 日语: 'japanese', 日本語: 'japanese',
  韓文: 'korean', 韩文: 'korean', 韓語: 'korean', 韩语: 'korean',
  中文: 'chinese', 國語: 'mandarin', 国语: 'mandarin', 粵語: 'cantonese', 粤语: 'cantonese',
  英文: 'english', 英語: 'english', 英语: 'english',
}

function localizedLanguageLabel(label) {
  const token = label.match(/(?:^|\s)([\p{Script=Han}]{2,3})版$/u)?.[1]
  return Object.hasOwn(LOCAL_LANGUAGE_LABELS, token) ? LOCAL_LANGUAGE_LABELS[token] : ''
}

const languageEdition = memoText(value => {
  const full = String(value).normalize('NFKC')
  const labels = [...full.matchAll(/\(([^()]*)\)|\[([^\[\]]*)\]|\s[-–—]\s*([^()]+)$/gu)]
  return labels.map(parts => {
    const label = (parts[1] ?? parts[2] ?? parts[3] ?? '').trim()
    return LANGUAGE_LABEL.exec(label)?.[1]?.toLowerCase() || localizedLanguageLabel(label)
  }).filter(Boolean).sort().join('|')
})

function annotatedJapaneseTitle(song, candidate) {
  const target = String(candidate.name).normalize('NFKC').match(/^([^()]+)\s*\(([^()]+)\)\s*$/u)
  if (!target || localizedLanguageLabel(target[2]) !== 'japanese' ||
    !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(target[1])) return false
  // The source explicitly supplies the Japanese title in its metadata. A
  // matching release, performer and near-identical timing are required by the caller.
  const title = normalize(target[1])
  return titleMetadata(song).some(name => name !== song.name && normalize(name) === title)
}

// Japanese titles can share a kanji with their Chinese gloss. Do not strip
// same-script subtitles globally. Require two independently captioned singles.
function localizedSingleCaption(song, candidate, credits) {
  const a = literal(song.name), b = literal(candidate.name)
  if (!a.includes('(') || a !== literal(songAlbum(song)) || b !== literal(candidate.album?.name) ||
    candidate.disc_number !== 1 || candidate.track_number !== 1 ||
    credits.length < 2 || credits.length !== candidate.artists.length ||
    !credits.every((name, i) => candidate.artists[i].id && literal(name) === literal(candidate.artists[i].name)) ||
    new Set(candidate.artists.map(a => a.id)).size !== credits.length) return false
  const source = a.match(/^([^()]+?)\s*\((\p{Script=Han}{2,12})\)$/u)
  const target = b.match(/^([^()]+?)\s*\(([a-z]+(?: [a-z]+)*)\)$/)
  if (!source || !target || source[1] !== target[1] || source[1].codePointAt(0) !== source[2].codePointAt(0) ||
    !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(source[1])) return false
  return !/版|现场|現場|伴奏|翻唱|合唱|加速|降速|变速|變速|混音|重制|重製|纯音|純音|独奏|獨奏/u.test(source[2]) &&
    !VERSION_LABEL.test(target[2]) && !/\b(?:mix|feat|ft|featuring|cover|demo|dub|instrumental)\b/.test(target[2])
}

const canonicalLanguageTitle = memoText(value => {
  // Language compatibility is checked separately in both matching modes.
  // Do not let a shared long word like "Japanese" inflate song similarity.
  return String(value).normalize('NFKC')
    .replace(/\(([^()]*)\)|\[([^\[\]]*)\]|\s[-–—]\s*([^()]+)$/gu, (full, a, b, c) => {
      const label = LANGUAGE_LABEL.exec((a ?? b ?? c ?? '').trim())
      return label ? ' ' : full
    })
})

function quoted(value) {
  return String(value).replace(/["\\\r\n]/g, ' ').trim()
}

const searchTitle = memoText(value => {
  // Spotify free-text search understands aliases better than exact filters.
  // Remove feature credits from queries, but retain recording-version labels.
  return stripPromotionLabel(value).replace(/(?:\s+|\s*[\[(])(?:feat(?:uring)?|ft)(?:\.\s*|\s+).+$/iu, '').trim()
})

// Join letter-spaced runs while preserving ordinary word boundaries.
function collapseLettering(value) {
  return value.replace(/\b(?:[a-z]\s+){3,}[a-z]\b/giu, part => part.replace(/\s/g, ''))
    .replace(/(?<=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])\s+(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/gu, '')
}

// Query-only shortening. Retain the original title for version checks.
function retrievalTitles(value) {
  const original = searchTitle(value)
  const stripped = original.replace(/\s*[【\[(](?:已售|已出售|sold)[】\])]\s*$/iu, '')
    .replace(/\s*(?:[-–—]\s*|\()(?:(?:19|20)\d{2}\s+)?remaster(?:ed|ing)?(?:\s+(?:19|20)\d{2})?\)?\s*$/iu, '')
  const full = collapseLettering(stripped).trim()
  const base = full.replace(/\s+[-–—]\s*.*(?:テーマ|theme\s+(?:of|from)|主題歌|主题曲|主題曲).*$/iu, '').trim()
  const medley = liveMedleyTitle(full)
  return [...new Set([...(medley?.tracks.length ? [medley.name] : []), full,
    ...(base !== full && normalize(base).replace(/\s/g, '').length >= 4 ? [base] : []), original])]
}

let glyphConverters
const glyphVariants = memoText(name => {
  if (!/\p{Script=Han}/u.test(name)) return [name]
  glyphConverters ??= ['tw', 'jp'].map(to => OpenCC.Converter({ from: 'cn', to }))
  return [name, ...glyphConverters.map(convert => convert(name))]
})

const plainSpelling = text => text.replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()

function queryVariants(values) {
  // Do not deduplicate with normalize(): Spotify must receive both glyph forms.
  return [...new Set(values.flatMap((value) => {
    const clean = searchTitle(value)
    // A tilde-delimited subtitle can prevent Spotify from retrieving even the
    // exact recording. Shorten queries only; retain the full title for scoring.
    const base = clean.split(/[~〜～]/u)[0].trim()
    const names = [clean, clean.replace(/~/g, '～'), plainSpelling(clean), ...(base.length >= 4 ? [base] : [])]
    return [...new Set(names)].flatMap(glyphVariants)
  }).filter(Boolean))]
}

function interleave(groups) {
  const result = []
  const length = Math.max(0, ...groups.map(group => group.length))
  for (let i = 0; i < length; i++) {
    for (const group of groups) if (group[i]) result.push(group[i])
  }
  return result
}

// Use the second artist-qualified slot for alternate catalog typography.
// Scoring still uses the original title, including the edition and beat style.
function editionQuery(name) {
  const title = searchTitle(name)
  const beat = title.match(/^\[free\]\s*(?:"([^"]+)"|“([^”]+)”)\s*[-–—]\s*(.{1,80}\s+type beat)$/iu)
  const label = (beat?.[1] || beat?.[2])?.trim()
  if (label) return `${label} ${beat[3]}`
  return title.match(/^(.{4,128}?)[-–—][^-–—()]{1,64}\bver(?:sion)?\.?\s*[-–—]$/iu)?.[1].trim()
}

// Construct fallback permutations only when the preceding stage failed.
function* planSearch(song, single = verifiedSingleTitle(song)) {
  function stage(name, raw) {
    const queries = [...new Set(raw)]
    const manual = name === 'manual-alias'
    return { name, manual, queries: manual ? queries.slice(0, 12) : queries, limited: manual && queries.length > 12 }
  }
  // Bound fan-out on unusually verbose catalog metadata.
  const prioritizeNames = names => [...new Set([...names.map(searchTitle), ...queryVariants(names)])].filter(Boolean)
  const metadataTitles = songTitles(song, { manual: false })
  const coreTitles = metadataTitles.flatMap(value => {
    const bilingual = titleVariants(value)
    if (bilingual.length > 1) return bilingual.slice(1)
    const base = searchTitle(value).split(/[~〜～]/u)[0].trim()
    return base.length >= 4 && base !== searchTitle(value) ? [value, base] : retrievalTitles(value)
  })
  const titles = prioritizeNames([...coreTitles, ...metadataTitles]).slice(0, 12)
  const artists = prioritizeNames(searchableArtists(song, { manual: false })).slice(0, 4)
  // Try genuine translated titles with the primary credit before exhausting
  // glyph/artist permutations of only the first title.
  const combined = (names, credits) => interleave(names.map((title) => credits.map((artist) =>
    `track:"${quoted(title)}" artist:"${quoted(artist)}"`)))
  const titleOnly = (names) => names.map((title) => `track:"${quoted(title)}"`)
  // Artist-qualified alternatives for distinct supplied titles get the two
  // free-text slots before repeating title-only queries from the prior stage.
  const plain = (names, credits) => [...interleave(names.slice(0, 4).map(title =>
    credits.slice(0, 2).map(artist => `${quoted(title)} ${quoted(artist)}`))), ...names]
  const fallbackArtists = searchableArtists(song).slice(0, 8)
  const newArtists = fallbackArtists.filter(artist => !artists.includes(artist))
  const primaryAliases = searchableArtists({ ...song, ar: (song.ar || song.artists || []).slice(0, 1) })
    .filter(artist => newArtists.includes(artist))
  const withAliases = plan => interleave([plan(titles, artists), plan(titles.slice(0, 1), primaryAliases.slice(0, 1))])
  // A reviewed ID can be missing from a direct lookup. Search the verified
  // pair together without making either translated field a global alias.
  const target = reviewedRecording(song)?.target
  const paired = target ? combined([target.name], target.artists.slice(0, 1))
    : single ? combined([single], artists.slice(0, 1)) : []
  const metadata = withAliases(combined)
  const band = bilingualBandRelease(song)
  if (band) metadata.unshift(...combined([band.title], [band.artist]))
  const kana = !target && kanaLead(song)
  if (kana) metadata.splice(1, 0, ...combined([kana.title], [kana.artist]))
  // Japanese and Chinese share Han characters. Paired possessives are
  // retrieval hints only. Keep the full name for scoring and edition checks.
  const caption = searchTitle(song.name).match(/^([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]{3,48})\s*\(\s*(\p{Script=Han}{3,48})\s*\)$/u)
  const translated = caption && caption[1].includes('の') && caption[2].includes('的') && !VERSION_LABEL.test(caption[2])
  if (translated && artists.length) metadata.splice(1, 0, ...combined([caption[1]], [artists[0]]))
  // Reserve one of the existing slots for the base title or a bilingual
  // single's English subtitle. These shorter labels are never scoring aliases.
  const stem = recordingStem(song.name) || editionQuery(song.name)
  const subtitle = searchTitle(song.name).match(/^([^~〜～]+)[~〜～]\s*([a-z][a-z '’-]{3,80}?)\s*\(single ver(?:sion)?\.?\)$/iu)
  if (stem && artists.length) metadata.splice(1, 0, ...combined([stem], [artists[0]]))
  else if (subtitle && artists.length && differentScripts(subtitle[1], subtitle[2])) {
    const credit = primaryAliases.find(name => /[a-z]/i.test(name)) || artists[0]
    metadata.splice(1, 0, combined([subtitle[2]], [credit])[0] + ' Single')
  }
  yield stage('metadata', [...paired, ...metadata])
  yield stage('title-only', titleOnly(translated ? [titles[0], caption[2], ...titles.slice(1)] : titles))
  yield stage('free-text', withAliases(plain))

  const albums = prioritizeNames(songAlbumNames(song)).slice(0, 2)
  // A translated single may retain only the Latin performer credit.
  // Trade the repeated title/album filter for a review-only probe.
  const sourceCredits = song.ar || song.artists || []
  const discover = !target && song.name === songAlbum(song) && songDuration(song) > 0 && artists.length &&
    (sourceCredits.length === 1 ? localizedSolo(song, sourceCredits[0]) :
      metadataTitles.length === 1 && sourceCredits.every(a => eastAsian.test(a?.name)))
  // Album filters can surface an original recording buried under many live
  // releases. These are retrieval hints, never exemptions from scoring.
  const albumQueries = (credits) => interleave(albums.map(album => [
    ...credits.map(artist => `album:"${quoted(album)}" artist:"${quoted(artist)}"`),
    ...titles.slice(0, 4).map(title => discover && title === album && title === titles[0]
      ? `artist:"${quoted(artists[0])}"` : `track:"${quoted(title)}" album:"${quoted(album)}"`),
    ...titles.slice(0, 2).filter(title => quoted(title).toLowerCase() !== quoted(album).toLowerCase())
      .map(title => `${quoted(title)} ${quoted(album)}`),
  ]))
  yield stage('album', albumQueries(artists))
  const allTitles = songTitles(song)
  const fallbackTitles = queryVariants(allTitles).slice(0, 16)
  const newTitles = allTitles.filter(title => !metadataTitles.includes(title))
  yield stage('manual-alias', [...interleave([
      // When BOTH fields differ, querying each translation against the old
      // other field can miss forever. Give the verified pair one early slot.
      combined(newTitles.slice(0, 1), primaryAliases.slice(0, 1)),
      combined(newTitles.slice(0, 2), fallbackArtists.slice(0, 1)),
      combined(titles.slice(0, 2), primaryAliases.slice(0, 2)),
    ]).slice(0, 2),
    // A metadata stage may stop after two empty responses. Keep its next
    // primary/title combination reachable despite the bounded fallback list.
    // Executed queries are deduplicated by the runner before spending budget.
    ...combined(titles.slice(0, 3), artists.slice(0, 1)), ...interleave([
      combined(newTitles, fallbackArtists),
      combined(titles, newArtists), plain(titles, newArtists), albumQueries(newArtists),
      combined(fallbackTitles, fallbackArtists), titleOnly(fallbackTitles), plain(fallbackTitles, fallbackArtists),
    ])])
}

export function songSearchStages(song) {
  return [...planSearch(song)]
}

export function songSearchQueries(song) {
  return [...new Set(songSearchStages(song).flatMap((stage) => stage.queries))]
}

export function songAlbum(song) {
  return song.al?.name || song.album?.name || ''
}

export function songDuration(song) {
  return Number(song.dt || song.duration || 0)
}

// A combined credit can equal a structured roster only when EVERY component
// is independently present on both sides. A shared guest or '& Mink' is not
// evidence for a solo artist. Preserve the complete band identity elsewhere.
// One artist per slot. Greedy matching fails on [A|B, A] against [A, B].
// Re-route prior assignments along augmenting paths when aliases overlap.
function rostersAgree(left, right) {
  if (!left.length || left.length !== right.length) return false
  const owner = new Map()
  function assign(names, visited) {
    for (const slot of right) {
      if (visited.has(slot) || !names.some(name => name && slot.includes(name))) continue
      visited.add(slot)
      if (!owner.has(slot) || assign(owner.get(slot), visited)) {
        owner.set(slot, names)
        return true
      }
    }
    return false
  }
  return left.every(names => assign(names, new Set()))
}

// Keep a terminal generational suffix on a personal name in its own slot.
// "A, B" and "A & B" remain joint credits. Never drop the suffix itself.
const splitCredit = memoText(name => name
  .replace(/^([\p{L}.'’\-]+(?:\s+[\p{L}.'’\-]+)+),\s*((?:jr|sr)\.?)$/iu, '$1 $2')
  .split(/\s*[,&]\s*/).filter(Boolean))
function roster(artists, manual) {
  const expanded = artists.flatMap(splitCredit)
  return expanded.length >= 2 ? expanded.map(manual ? creditNames : literalNames) : null
}

// Hangul loanword catalogs sometimes alternate plain/aspirated initials.
// This is NOT general edit-distance forgiveness: require one such initial,
// >=4 complete syllables, identical full roster/album and near-identical time.
function corroboratedHangulSpelling(song, candidate, difference) {
  if (difference > 250) return false
  const right = candidate.name.normalize('NFC').replace(/\s/g, '')
  if (!/^[가-힣]{4,}$/u.test(right)) return false
  const roster = names => JSON.stringify(names.map(normalize))
  if (roster(songArtists(song)) !== roster((candidate.artists || []).map(a => a.name))) return false
  if (!songAlbumNames(song).some(name => normalize(name) && normalize(name) === normalize(candidate.album?.name))) return false
  return titleMetadata(song).some(value => {
    const left = String(value).normalize('NFC').replace(/\s/g, '')
    if (!/^[가-힣]{4,}$/u.test(left) || left.length !== right.length) return false
    const a = [...left.normalize('NFD')], b = [...right.normalize('NFD')]
    if (a.length !== b.length) return false
    const changed = a.map((c,i) => c === b[i] ? '' : [c,b[i]].sort().join('')).filter(Boolean)
    return changed.length === 1 && ['ᄀᄏ','ᄃᄐ','ᄇᄑ','ᄌᄎ'].includes(changed[0])
  })
}

function differenceInArticle(primary, target) {
  const base = target.replace(/^the /, '')
  return /\S+ \S+ (trio|quartet|quintet|orchestra|ensemble|band)$/u.test(base) &&
    primary.some(name => name.replace(/^the /, '') === base)
}

function validTrack(candidate) {
  return typeof candidate?.name === 'string' && candidate.name.trim() &&
    Array.isArray(candidate.artists) && candidate.artists.length > 0 &&
    candidate.artists.every(artist => typeof artist?.name === 'string' && artist.name.trim()) &&
    (candidate.duration_ms == null || (Number.isFinite(candidate.duration_ms) && candidate.duration_ms > 0))
}

function playable(candidate) {
  return validTrack(candidate) && (candidate.is_playable == null || candidate.is_playable === true) && !candidate.restrictions?.reason
}

// A high bigram score is not a license to drop new words from a title.
// Keep repeated lyrics and explicit release labels, not arbitrary subtitles.
function titleSimilarity(left, right, requireFullTitle) {
  const a = normalize(left), b = normalize(right)
  if (!a || !b) return 0
  if (a === b) return 1
  // The English subtitle alone may score 0.9 by containment. Require the
  // native part too, unless another supplied title independently matches.
  if (/[~〜～]/u.test(left)) {
    const [native, subtitle] = left.split(/[~〜～]/u)
    if (differentScripts(native, subtitle) && normalize(subtitle) === b) return 0
  }
  // A short suffix such as "calling" can dominate the bigram score after
  // stripping a sale note. Require every remaining word or letter.
  if (requireFullTitle) {
    const compact = text => collapseLettering(text).replace(/(?<=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]) (?=[a-z])/gu, '')
    return compact(a) === compact(b) ? 1 : 0
  }
  const [short, long] = a.length < b.length ? [a, b] : [b, a]
  if (long.startsWith(short + ' ')) {
    const tail = long.slice(short.length + 1)
    if (!/^(?:(?:19|20)\d{2} )?(?:single|album|new|original|studio|radio|edit|mix|extended|remix|ver|remaster(?:ed)?)$/u.test(tail) &&
      !short.endsWith(' ' + tail) && short !== tail) return 0
  }
  return similarity(left, right)
}

// Only the source and the selected alias policy are shared for one scoring pass.
// Candidate availability, diagnostics and decisions never cross a song boundary.
function prepareSource(song, { manual = true, artistManual = manual } = {}) {
  const sourceCredits = song.ar || song.artists || []
  const sourceNames = songArtists(song)
  const primaryNames = metadataNames(sourceCredits[0])
  const translations = titleMetadata(song).map(name => titleVariants(name)).filter(parts => parts.length > 1)
  const sourceTitle = normalize(recordingTitle(song.name))
  const reviewedIds = knownTrackIds(song)
  return {
    song, manual, artistManual, sourceCredits, sourceNames, sourceTitle, reviewedIds, translations, editions: secondaryEditions(song),
    sourceRoster: roster(sourceNames, artistManual), titles: songTitles(song, { manual }),
    bandRelease: bilingualBandRelease(song),
    kana: !reviewedIds.length && kanaLead(song),
    neteaseArtists: searchableArtists(song, { manual: artistManual, identity: true }),
    primary: primaryArtistNames(song, { manual: artistManual }),
    primaryHasAlias: artistManual && primaryNames.some(name => catalogAliases(ARTIST_ALIASES, name).length > 0),
    guests: sourceCredits.slice(1).map(artist => metadataNames(artist).flatMap(name =>
      [name, ...(artistManual ? catalogAliases(ARTIST_ALIASES, name) : [])])),
    sourceCast: (reviewedIds.length && CATALOG_HINTS.get(String(song.id))?.requireCompleteRoster) || voiceRoster(sourceNames).hasCast,
    sourcePart: partOf(song.name, sourceTitle), sourceLanguage: languageEdition(song.name),
    sourceDuration: songDuration(song), sourceMedley: liveMedleyTitle(song.name),
    albums: songAlbumNames(song).flatMap(name => albumTitleVariants(translations, name)),
    kinds: recordingKinds(song.name, songAlbum(song)), backing: backingRecording(song.name, songAlbum(song)),
  }
}

// An installment after a feature or live label can disappear during title cleanup.
function partOf(name, title) {
  const raw = numberedPart(words(folded(name)))
  return raw?.explicit ? raw : numberedPart(title)
}

function evidence(context, candidate, strictOnly = false) {
  const { song, manual, artistManual, sourceCredits, sourceNames, sourceTitle, reviewedIds, translations,
    titles, neteaseArtists, primary, primaryHasAlias, guests, sourceCast, sourcePart, sourceLanguage, sourceDuration,
    sourceMedley, albums, kinds, backing } = context
  const targetDuration = Number(candidate.duration_ms || 0)
  const difference = sourceDuration && targetDuration ? Math.abs(sourceDuration - targetDuration) : Infinity
  const spotifyArtists = candidate.artists.map(artist => artist.name)
  const completeRoster = context.sourceRoster && rostersAgree(context.sourceRoster, roster(spotifyArtists, false) || [])
  let primaryMatch = literalNames(spotifyArtists[0]).some(name => primary.includes(name))
  // One optional leading article only for a full ensemble credit. "The
  // The" vs "The" and unrelated near-spellings must stay distinct.
  if (!primaryMatch && differenceInArticle(primary, artistKey(spotifyArtists[0]))) primaryMatch = true
  // Without tight timing or a reviewed fingerprint, neither a weak title
  // nor an unidentified lead can be promoted. Keep full diagnostics elsewhere.
  const learned = manual && reviewedIds.length ? reviewedCandidate(song, candidate) : null
  let releaseEvidence
  if (difference === 0) {
    if (matchesBandRelease(context.bandRelease, candidate)) releaseEvidence = 'bilingual-band-release'
    else if (!primaryHasAlias && matchesKanaLead(context.kana, candidate)) releaseEvidence = 'kana-lead-track'
  }
  const prune = strictOnly && !learned && !releaseEvidence && !reviewedIds.includes(candidate.id)
  if (prune && difference > 2500 && !primaryMatch && !completeRoster) return null
  const saleNote = withoutSaleNote(song.name) !== song.name || withoutSaleNote(candidate.name) !== candidate.name
  let title = bestTitle(song, candidate, titles, false, saleNote)
  const matchingCredits = completeRoster || (primaryMatch && sourceNames.length === 1 && spotifyArtists.length === 1)
  const hangul = corroboratedHangulSpelling(song, candidate, difference)
  const namedSingle = matchingCredits && difference > 2500 && difference <= 8000 &&
    sourceCredits.length === 1 && (!song.no || song.no === 1) && literal(sourceNames[0]) === literal(spotifyArtists[0]) &&
    song.name === songAlbum(song) && song.name === candidate.album?.name && soloLeadTrack(candidate) &&
    sameNamedEdition(song.name, candidate.name)
  if (prune && title < 0.78 && !hangul && !namedSingle && (!matchingCredits || difference > 2500)) return null
  let artist = completeRoster ? 1 : 0
  for (const left of neteaseArtists) {
    if (artist === 1) break
    for (const right of spotifyArtists) {
      artist = Math.max(artist, ...artistIdentityNames(left).flatMap(credit => artistIdentityNames(right).map(target => similarity(credit, target))))
    }
  }
  // A shared guest is not proof that this is the source artist's recording.
  // Reordered complete collaboration rosters are still allowed.
  let guestOnly = !primaryMatch && !completeRoster && spotifyArtists.slice(1).some(name =>
    artistIdentityNames(name).some(alias => primary.includes(artistKey(alias))))

  const duration = difference <= 2500 ? 1 : difference <= 8000 ? 0.7 : difference <= 18000 ? 0.25 : 0
  const targetAlbums = albums.length ? albumTitleVariants(translations, candidate.album?.name || '') : []
  let album = 0
  for (const left of albums) for (const right of targetAlbums) album = Math.max(album, similarity(left, right))
  let titleEvidence = null
  if (releaseEvidence) {
    titleEvidence = releaseEvidence
    title = 1
    album = 1
  }
  const corroborated = matchingCredits && difference <= 250 && candidate.is_playable === true && !candidate.restrictions?.reason
  // A distributor may spell out the single cut only on its compilation.
  // Require a complete recording and matching solo credit, not a general
  // removal of version labels from either title.
  if (corroborated && title < 1 && sourceNames.length === 1 && spotifyArtists.length === 1 &&
    literal(sourceNames[0]) === literal(spotifyArtists[0]) &&
    literal(candidate.name) === literal(song.name) + ' - single version' && identifiedRecording(candidate)) {
    titleEvidence = 'corroborated-single-cut'
    title = 1
  }
  if (corroborated && difference === 0 && title < 1) {
    titleEvidence = sourceCredits.length === 1 && primaryMatch && soundtrackSingle(song, candidate)
      ? 'corroborated-soundtrack-single' : exactTitleEvidence(song, candidate, sourceNames)
    if (titleEvidence) title = 1
  }
  if (corroborated && title < 1 && joinedTranslation(song, candidate, sourceNames)) {
    titleEvidence = 'joined-translation'
    title = 1
  }
  if (corroborated && difference === 0 && title < 1 && localizedSingleCaption(song, candidate, sourceNames)) {
    titleEvidence = 'localized-single-caption'
    title = 1
    album = 1
  }
  const pairedRemaster = Boolean(corroborated && title === 1 && sameRemasteredRelease(song, candidate))
  if (pairedRemaster) album = 1
  if (hangul) {
    titleEvidence = 'corroborated-hangul-initial'
    title = Math.max(title, 0.98)
  }
  if (namedSingle || (title < 1 && matchingCredits && difference <= 2500 && sameNamedEdition(song.name, candidate.name))) {
    titleEvidence = 'same-named-edition'
    title = 1
  }
  const japaneseTitleCorroborated = difference <= 250 && matchingCredits &&
    (!sourceLanguage || sourceLanguage === 'japanese') && exactRelease(song, candidate) && annotatedJapaneseTitle(song, candidate)
  if (japaneseTitleCorroborated) {
    titleEvidence = 'corroborated-localized-title'
    title = 1
  }
  const targetTitle = normalize(recordingTitle(candidate.name))
  const targetPart = partOf(candidate.name, targetTitle)
  const samePart = sourcePart && targetPart && sourcePart.base === targetPart.base && sourcePart.number === targetPart.number
  // A numbered installment can be a separate recording even with identical
  // credits and almost identical timing. Keep an unnumbered title distinct.
  const partConflict = Boolean(sourcePart?.number !== targetPart?.number &&
    (sourcePart?.explicit || targetPart?.explicit || (sourcePart?.base ?? sourceTitle) === (targetPart?.base ?? targetTitle)))
  if (title < 1 && samePart && matchingCredits && difference <= 2500 &&
    songAlbumNames(song).some(name => normalize(name) === normalize(candidate.album?.name) && normalize(name))) {
    titleEvidence = 'corroborated-numbered-part'
    title = 1
  }
  const targetMedley = sourceMedley && liveMedleyTitle(candidate.name)
  const sameNamedMedley = targetMedley && normalize(sourceMedley.name) === normalize(targetMedley.name)
  const medleyConflict = Boolean(sameNamedMedley && (
    (sourceMedley.context && targetMedley.context && sourceMedley.context !== targetMedley.context) ||
    (sourceMedley.tracks.length && targetMedley.tracks.length &&
      JSON.stringify(sourceMedley.tracks) !== JSON.stringify(targetMedley.tracks))
  ))
  if (title < 1 && difference <= 250 && matchingCredits &&
    songAlbumNames(song).some(name => normalize(name) && normalize(name) === normalize(candidate.album?.name)) &&
    sameTitleWithThemeUsage(song.name, candidate.name)) {
    titleEvidence = 'corroborated-theme-usage'
    title = 1
  }
  if (title < 1 && difference <= 250 && matchingCredits && sameNamedMedley && !medleyConflict &&
    Boolean(sourceMedley.tracks.length) !== Boolean(targetMedley.tracks.length) && sameMedleyAlbum(song, candidate)) {
    titleEvidence = 'corroborated-live-medley'
    title = 1
  }
  const secondary = context.editions.find(e => e.id === candidate.id)
  const reviewedAlternate = learned?.alternate?.id && candidate.id === learned.alternate.id
  if (learned) title = 1
  // A verified localized release outranks its compilation even if the
  // transliterated album name shares no characters with the original.
  if (learned?.compilation && candidate.id === learned.target.id) album = 1
  const identityEvidence = learned
    ? (reviewedAlternate ? 'reviewed-alternate-fingerprint' : 'reviewed-recording-fingerprint')
    : releaseEvidence || corroboratedCredit(song, candidate, { title, album, difference, manual: artistManual })
  if (identityEvidence) { artist = 1; primaryMatch = true; guestOnly = false }
  const crossScript = neteaseArtists.length > 0 && spotifyArtists.length > 0 &&
    neteaseArtists.every((left) => spotifyArtists.every((right) => differentScripts(left, right)))
  // An exact short/common title alone is not sufficient across unrelated credits.
  const distinctive = crossScript && title >= 0.98 && album < 0.75 &&
    titleVariants(withoutCollaborator(candidate.name, candidate.artists)).map(recordingTitle).some((name) => {
    const length = normalize(name).replace(/\s/g, '').length
    return /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(name) ? length >= 5 : length >= 8
  })
  // A distinctive title can compensate for missing album metadata. When both
  // releases are named, conflicting album names and near-equal timings do not prove
  // that the two artist credits describe the same performer.
  // For a decorated single the release name often just repeats the edition.
  // It cannot validate an unknown performer returned by a shortened query.
  const repeatedEdition = crossScript && !primaryMatch && songAlbum(song) === song.name &&
    (!candidate.album?.name || candidate.album.name === candidate.name) && editionQuery(song.name)
  const albumCorroborates = !repeatedEdition &&
    (album >= 0.75 || (distinctive && (!songAlbum(song) || !candidate.album?.name)))
  // Without a verified identity, a missing collaborator is contradictory
  // evidence even if the recording title, release and duration coincide.
  // An established roster rules out inferring a different ensemble merely
  // because all names changed scripts. A verified match has primaryMatch.
  const crossLanguage = !primaryMatch && !completeRoster && !saleNote && !reviewedIds.length &&
    !primaryHasAlias && crossScript && !VERIFIED_ROSTERS.has(String(song.id)) && title >= 0.98 &&
    sourceNames.length === spotifyArtists.length && difference <= 2500 && albumCorroborates
  // A release can omit a language label in its track title. Only use verified
  // metadata for a matching fingerprint, and preserve any explicit edition.
  const targetLanguage = languageEdition(candidate.name) || learned?.target.language || ''
  const backingConflict = backing !== backingRecording(candidate.name, candidate.album?.name)
  // An exact single title repeats the same evidence on both album fields.
  // A large timing gap, or a switch out of a limited pressing with different
  // timing, needs the explicit same-performer alternate pass.
  const changedEdition = difference > 2500 && Number.isFinite(difference) && primaryMatch &&
    sourceNames.length === 1 && spotifyArtists.length === 1 && normalize(song.name) === normalize(candidate.name) &&
    ((difference > 8000 && song.name === songAlbum(song) && candidate.name === candidate.album?.name) ||
      standardPressing(songAlbum(song), candidate.album?.name))
  const targetKinds = recordingKinds(candidate.name, candidate.album?.name)
  const concert = kinds[0] === '0' && targetKinds[0] === '1' && corroborated && completeRoster && primaryMatch &&
    title === 1 && identifiedRecording(candidate) && sameConcert(song, candidate)
  const versionMismatch = backingConflict || changedEdition || (concert ? '1' + kinds.slice(1) : kinds) !== targetKinds ||
    anniversaryVersion(song.name)?.number !== anniversaryVersion(candidate.name)?.number ||
    arrangement(song.name) !== arrangement(candidate.name) ||
    (sourceLanguage !== targetLanguage && !(japaneseTitleCorroborated && targetLanguage === 'japanese')) ||
    directorEdition(song.name) !== directorEdition(candidate.name) || animeEdition(song.name) !== animeEdition(candidate.name) || medleyConflict ||
    Boolean(DIFFERENT_RECORDINGS.get(String(song.id))?.has(candidate.id))
  const targetGuests = spotifyArtists.slice(1)
  // Translating the lead on a co-billed single establishes only that lead.
  // A second artist must still be accounted for in both matching passes.
  const incompleteDuet = primaryMatch && primaryHasAlias && !identityEvidence && !completeRoster &&
    sourceCredits.length === 2 && differentScripts(sourceNames[0], spotifyArtists[0]) &&
    literal(song.name) === literal(songAlbum(song)) && literal(song.name) === literal(candidate.name) &&
    !namesDuetPartner(candidate.name, guests[0])
  // The same band may re-record a song with another singer. A shared primary
  // credit is insufficient when the additional credits explicitly disagree.
  // Unknown cross-script guest names remain neutral, not presumed different.
  const conflicts = names => targetGuests.every(right =>
    names.some(left => !differentScripts(left, right)) && names.every(left => similarity(left, right) < 0.85))
  // Cross-script guest lists can be reordered, shortened or include a group
  // suffix. Only compare individual missing guests for fully comparable lists.
  const guestConflict = primaryMatch && !completeRoster && !identityEvidence && guests.length && targetGuests.length &&
    (guests.every(conflicts) || (guests.length === targetGuests.length &&
      guests.every(([name]) => targetGuests.every(right => !differentScripts(name, right))) && guests.some(conflicts)))
  // A known composer does not establish the singers/roles on the recording.
  // Mixed composer + CV rosters must be complete and tightly corroborated.
  // Never merge two explicitly different roles played by the same actor.
  const castConflict = !completeRoster && identityEvidence !== 'complete-voice-cast' &&
    (sourceCast || voiceRoster(spotifyArtists).hasCast) &&
    JSON.stringify(sourceNames.map(artistKey).sort()) !== JSON.stringify(spotifyArtists.map(artistKey).sort())
  // Distribution copies often reproduce the original album and duration.
  // A credit that explicitly announces a tribute is independent evidence.
  const tribute = /\b(?:tribute|cover band|karaoke)\b|致敬乐队|致敬樂隊|トリビュート/iu
  const tributeConflict = tribute.test(spotifyArtists[0]) && !neteaseArtists.some(name => tribute.test(name))
  const creditConflict = Boolean(tributeConflict || castConflict || guestConflict || incompleteDuet)
  const durationCompatible = !sourceDuration || !targetDuration || difference <= 18000
  // Composer-first catalog listings can put the actual performer second.
  // A bare title and first credit alone do not establish a solo performance
  // when the release, duration and roster all disagree.
  // Even similar timings occur on instrumental covers credited composer
  // first. An album named for the other performer supplies contrary evidence.
  const guestRelease = primaryMatch && sourceCredits.length === 1 && difference > 2500 &&
    targetGuests.some(name => {
      const credit = normalize(name)
      const release = normalize(candidate.album?.name)
      return credit.length >= 3 && (release === credit || release.startsWith(credit + ' '))
    })
  const unconfirmedPerformer = (!durationCompatible || guestRelease) && primaryMatch && !identityEvidence &&
    sourceCredits.length === 1 && targetGuests.length > 0 && !completeRoster &&
    album < 0.75 && songAlbum(song) && candidate.album?.name &&
    [song.name, candidate.name].every(name => compositionTitle(name) === String(name).normalize('NFKC').trim())
  const weighted = title * 0.56 + artist * 0.28 + duration * 0.12 + album * 0.04
  const score = Number(Math.max(weighted, crossLanguage ? 0.82 + album * 0.1 : 0).toFixed(4))
  const rejectionReasons = [
    ...(!playable(candidate) ? ['unplayable'] : []),
    ...(secondary && !validSecondary(secondary, candidate) ? ['artist-identity'] : []),
    ...(reviewedAlternate || secondary ? ['alternate-release'] : []),
    ...(versionMismatch ? ['recording-version'] : []),
    ...(creditConflict ? [tributeConflict ? 'artist-identity' : 'guest-credits'] : []),
    ...(guestOnly ? ['guest-only-identity'] : []),
    ...(unconfirmedPerformer ? ['unconfirmed-performer'] : []),
    ...(!durationCompatible ? ['duration'] : []),
    ...(partConflict || title < 0.78 ? ['title'] : []),
    ...(!tributeConflict && !primaryMatch && !completeRoster && !crossLanguage ? ['artist-identity'] : []),
  ]
  const eligible = rejectionReasons.length === 0
  return { title, artist, primaryMatch, identityEvidence, titleEvidence, albumSimilarity: album, pairedRemaster, difference, crossLanguage, versionMismatch, backingConflict, creditConflict, castConflict, medleyConflict, partConflict, eligible, score, rejectionReasons }
}

// Only a delimited edition suffix. The century can be part of a real title.
const centuryEdition = /(?:\s+[-–—]\s+(?:20th|21st) century ver(?:sion)?\.?|\s*\((?:20th|21st) century ver(?:sion)?\.?\))$/iu

function standardPressing(source, target) {
  const limited = String(source || '').normalize('NFKC').match(/^(.+?)\s*\((?:数量限定生産|初回限定|初回生産限定)盤\)$/u)
  return Boolean(limited && target && normalize(limited[1]) === normalize(target))
}

function recordingKinds(name = '', album = '') {
  const value = String(name).normalize('NFKC')
  // "Live" is a verb in a parenthetical album subtitle like "Live to Be
  // Free". Preserve independent concert evidence in the title and album.
  const release = String(album).normalize('NFKC').replace(/\(live\s+to\s+be\s+(?=[a-z]+\))/giu, '(')
  const context = `${value} ${release}`
  return [
    /\blive\b|\bunplugged\b|现场|現場|ライブ/i.test(context),
    /\bacoustic\b|\bunplugged\b|不插电|不插電|アコースティック/i.test(context),
    ...[
    BACKING_TRACK,
    /\bremix\b|\bre-mix\b|リミックス/i,
    /\bsped\s*up\b|\bslowed\b/i,
    /\boriginal\s+ver(?:sion)?\b/i,
    /\bbootleg\b/i,
    /\bmashup\b/i,
  ].map(pattern => pattern.test(value)),
    hasMixEdition(value), centuryEdition.test(value),
  ].map(Number).join('')
}

export function scoreCandidate(song, candidate, options = {}) {
  return validTrack(candidate) ? evidence(prepareSource(song, options), candidate).score : 0
}

function sameRecording(left, right) {
  if (left.id && left.id === right.id) return true
  if (left.external_ids?.isrc && left.external_ids.isrc === right.external_ids?.isrc) return true
  const credits = (candidate) => (candidate.artists || []).map((artist) => artist.id || artistKey(artist.name)).sort().join('|')
  return credits(left) && credits(left) === credits(right) && normalize(left.name) === normalize(right.name) &&
    Math.abs(Number(left.duration_ms) - Number(right.duration_ms)) <= 2500
}

function compatibleRelease(left, right, source) {
  // Identical spelling and timing can still represent distinct masters.
  if (left.identityEvidence === 'kana-lead-track' || right.identityEvidence === 'kana-lead-track') {
    return left.candidate.artists[0].id === right.candidate.artists[0].id &&
      left.candidate.external_ids?.isrc === right.candidate.external_ids?.isrc
  }
  if (sameRecording(left.candidate, right.candidate)) return true
  if (left.identityEvidence === 'reviewed-complete-roster' && right.identityEvidence === 'reviewed-complete-roster' &&
    normalize(recordingTitle(left.candidate.name)) === normalize(recordingTitle(right.candidate.name)) &&
    recordingKinds(left.candidate.name, left.candidate.album?.name) === recordingKinds(right.candidate.name, right.candidate.album?.name) &&
    Math.abs(left.candidate.duration_ms - right.candidate.duration_ms) <= 2500) return true
  // Distributors may use separate localized guest-artist IDs on a compilation.
  // Only collapse these when the primary artist ID, title and duration agree,
  // and both candidates independently match the source's artist and title.
  const a = left.candidate; const b = right.candidate
  return left.artist >= 0.98 && right.artist >= 0.98 && left.title >= 0.98 && right.title >= 0.98 &&
    a.artists?.[0]?.id && a.artists[0].id === b.artists?.[0]?.id &&
    normalize(a.name) === normalize(b.name) && recordingKinds(a.name) === recordingKinds(b.name) &&
    Math.abs(a.duration_ms - b.duration_ms) <= 2500 &&
    Math.abs(songDuration(source) - a.duration_ms) <= 2500 && Math.abs(songDuration(source) - b.duration_ms) <= 2500
}

// A named compilation can put its collection label before or after the
// name. Do not equate arbitrary subtitles or generic "Greatest Hits" alone.
function compilationName(album, artists) {
  const parts = literal(album).split(/\s*:\s*/u)
  if (parts.length !== 2) return ''
  const label = part => part === 'greatest hits' || artists.some(a => part === 'the best of ' + literal(a.name))
  if (label(parts[0]) === label(parts[1])) return ''
  return label(parts[0]) ? parts[1] : parts[0]
}

function strongerSourceEvidence(best, rival, source) {
  const a = best.candidate, b = rival.candidate
  if (a.artists?.[0]?.id && b.artists?.[0]?.id && a.artists[0].id !== b.artists[0].id) return false
  const names = candidate => (candidate.artists || []).map(artist => artistKey(artist.name)).sort().join('|')
  // Prefer a clearly named collection only among complete, identical billed
  // lineups. A reordered roster must account for the featured artist too.
  if (best.difference <= 250 && rival.difference > 250 && rival.difference <= 2500 &&
    (!source.no || source.no === a.track_number) &&
    best.title === 1 && rival.title === 1 && best.score > rival.score && identifiedRecording(a) && identifiedRecording(b) &&
    a.artists.length === b.artists.length && a.artists.every((artist, i) => artist.id === b.artists[i].id) &&
    names(a) === names(b) && rostersAgree(songArtists(source).map(literalNames), a.artists.map(t => literalNames(t.name))) &&
    normalize(recordingTitle(a.name)) === normalize(recordingTitle(b.name)) &&
    recordingKinds(a.name, a.album.name) === recordingKinds(b.name, b.album.name)) {
    const name = compilationName(songAlbum(source), a.artists)
    if (name.length >= 8 && name === compilationName(a.album.name, a.artists) &&
      name !== compilationName(b.album.name, b.artists) && name !== literal(b.album.name)) return true
  }
  // A source-aligned release can outrank a remaster/compilation with the same
  // complete credits and recording title. This is a preference, not a claim
  // that all reissues share an ISRC; ties and conflicting recordings stay open.
  if (best.primaryMatch && rival.primaryMatch && best.title >= 0.98 && rival.title >= 0.98 &&
    names(a) && names(a) === names(b) && recordingKinds(a.name, a.album?.name) === recordingKinds(b.name, b.album?.name) &&
    normalize(recordingTitle(a.name)) === normalize(recordingTitle(b.name)) &&
    best.albumSimilarity >= 0.98 && (rival.albumSimilarity < 0.98 ||
      (rival.pairedRemaster && literal(a.name) === literal(source.name) &&
        literal(a.album?.name) === literal(songAlbum(source)))) &&
    best.difference <= 250 && best.difference <= rival.difference && rival.difference <= 2500) return true
  if (best.primaryMatch && rival.primaryMatch && best.title >= 0.98 && rival.title >= 0.98 &&
    best.difference <= 2500 && rival.difference <= 2500 && best.difference <= rival.difference + 1000 &&
    best.albumSimilarity >= 0.98 && rival.albumSimilarity < 0.75 &&
    artistIdentityNames(best.candidate.artists?.[0]?.name).some(name =>
      artistIdentityNames(rival.candidate.artists?.[0]?.name).some(other => normalize(name) === normalize(other)))) return true
  const credits = candidate => (candidate.artists || []).map(artist => artist.id).filter(Boolean).sort().join('|')
  // A near-exact source duration PLUS closer album metadata can disambiguate
  // reissues by the same credited artists. Do not collapse them as identical,
  // and never use this for another artist, unknown IDs, or equal album evidence.
  return best.title >= 0.98 && rival.title >= 0.98 && best.artist >= 0.98 && rival.artist >= 0.98 &&
    credits(best.candidate) && credits(best.candidate) === credits(rival.candidate) &&
    best.candidate.artists.every(artist => artist.id) && rival.candidate.artists.every(artist => artist.id) &&
    best.difference <= 250 && rival.difference >= 2500 && rival.difference <= 8000 &&
    best.albumSimilarity > rival.albumSimilarity && best.score > rival.score
}

export function pickBestMatch(song, candidates, threshold = 0.68, options = {}) {
  const context = prepareSource(song, options)
  return rankCandidates(song, candidates, threshold, candidate => evidence(context, candidate, true))
}

function rankCandidates(song, candidates, threshold, evaluate) {
  const duration = songDuration(song)
  const ranked = []
  for (const candidate of candidates) {
    if ((duration && candidate?.duration_ms && Math.abs(duration - candidate.duration_ms) > 18000) || !playable(candidate)) continue
    const match = evaluate(candidate)
    if (match?.eligible && match.score >= threshold) ranked.push({ candidate, ...match })
  }
  ranked.sort((left, right) => right.score - left.score || left.difference - right.difference ||
      Number(left.pairedRemaster) - Number(right.pairedRemaster) ||
      String(left.candidate.id).localeCompare(String(right.candidate.id)))
  const best = ranked[0]
  if (!best) return null
  // Duplicated releases are fine; competing recordings need a clear winner.
  const ambiguous = ranked.some(match => !compatibleRelease(best, match, song) &&
    best.score - match.score < 0.05 && !strongerSourceEvidence(best, match, song))
  if (ambiguous) return null
  return best
}

const BACKING_TRACK = /\binstrumental\b|\binstrument\s+mix\b|\bkaraoke\b|\b(?:(?:less|off|no|without)[ -]?vocals?|minus[ -]one)\b|(?:^|[(\[【<〈《–—-])\s*inst\.?\s*(?:[)\]】>〉》]|$)|伴奏|カラオケ|ボーカルレス/i
const VERSION_LABEL = /^inst\.?$|\b(?:live|acoustic|unplugged|remaster\w*|remix|re-mix|bootleg|mashup|instrumental|karaoke|(?:less|off|no|without)[ -]?vocals?|minus[ -]one|extended|radio\s+edit|edit|version|ver\.?|sped\s*up|slowed)\b|现场|現場|ライブ|不插电|不插電|伴奏|カラオケ|ボーカルレス|リミックス|アコースティック/i
// Bounded, complete labels only: never erase a subtitle merely containing mix.
const MIX_EDITION = /^(?:instrument(?:al)?|after[ -]hours|club|dance|extended|dub|vocal|radio|original|single|album)\s+mix$/i

// Delimited labels can resemble translations. Preserve their identity even
// when titleVariants supplies the bare composition. Some releases use "edtion".
const datedStudio = /^(?:19|20)\d{2} studio version$/u
const arrangement = memoText(value => {
  const parts = literal(value).match(/(?:\(([^()]*)\)|\s[-–—]\s+([^()]+))$/u)
  const label = parts?.[1] || parts?.[2] || ''
  if (datedStudio.test(label)) return label
  return /^(?:the [a-z]+ ed(?:i)?tion|from [a-z]+ (?:19|20)\d{2}|piano version|[钢鋼]琴版|氛[围圍]版)$/u.test(label) ? label.replace(/edtion$/, 'edition') : ''
})

// An exact solo credit can corroborate a different release. Neither a kana
// spelling nor an arrangement label is proof of the original recording.
function soloReissue(song, candidate) {
  if (candidate.artists.length !== 1 || !identifiedRecording(candidate) ||
    (song.ar || song.artists)?.length !== 1 || !(songDuration(song) > 0) ||
    literal(songArtists(song)[0]) !== literal(candidate.artists[0].name)) return false
  const difference = Math.abs(songDuration(song) - candidate.duration_ms)
  const base = literal(song.name)
  if (difference <= 2500 && candidate.track_number === 1 && candidate.album?.name) {
    const kana = base.match(/^([ぁ-ゖァ-ヶ]+)(···|・・・|\.\.\.)?$/u)
    const spelling = kana && kanaSpelling(kana[1])
    if (spelling?.length >= 8 && literal(candidate.name) === spelling + (kana[2] ? '...' : '')) return true
  }
  const label = arrangement(candidate.name)
  if (datedStudio.test(label)) return difference <= 2500 && base.length >= 3 && candidate.album?.name &&
    literal(candidate.name) === base + ' - ' + label
  return /^(?:[钢鋼]琴版|氛[围圍]版)$/u.test(label) && difference <= 18000 &&
    base.length >= 3 && base === literal(songAlbum(song)) &&
    literal(candidate.name) === base + ' - ' + label && literal(candidate.album.name) === base + ' (' + label + ')'
}

function backingRecording(name, album = '') {
  return BACKING_TRACK.test(String(name).normalize('NFKC')) ||
    /(?:\s[-–—]\s*|[([]\s*)(?:piano solo|ピアノソロ)\s*[)\]]?$/iu.test(String(name).normalize('NFKC')) ||
    /\b(?:karaoke|backing tracks?|minus one|instrumental versions?|off vocals?)\b|カラオケ|伴奏版|伴奏[集专專]/iu.test(String(album).normalize('NFKC'))
}

const hasMixEdition = memoText(value => {
  return [...String(value).matchAll(/\(([^()]*)\)|\[([^\[\]]*)\]|【([^【】]*)】|<([^<>]*)>|〈([^〈〉]*)〉|《([^《》]*)》|\s[-–—]\s*([^()\[\]]+)$/gu)]
    .some(parts => parts.slice(1).some(part => part && MIX_EDITION.test(part.trim())))
})

const stripBracketedEditions = memoText(value => {
  return String(value).normalize('NFKC')
    // Limit typo tolerance to a complete, clearly delimited edition label.
    // Never truncate ordinary ~subtitles~ or arbitrary words ending in ver.
    .replace(/\s*[~〜]\s*(?:album|single|original|studio)\s+(?:version|verion|ver\.?)\s*[~〜]\s*$/iu, '')
    .replace(/\(([^()]*)\)|\[([^\[\]]*)\]|【([^【】]*)】|<([^<>]*)>|〈([^〈〉]*)〉|《([^《》]*)》/gu,
      (full, ...parts) => parts.slice(0, 6).some(part => part && (VERSION_LABEL.test(part.trim()) || MIX_EDITION.test(part.trim()))) ? ' ' : full)
})

const compositionTitle = memoText(value => {
  return stripBracketedEditions(canonicalLanguageTitle(searchTitle(anniversaryVersion(value)?.base ?? value))).replace(centuryEdition, '')
    .replace(/\s*[-–—]\s*Anime\s+Ver(?:sion)?\.?\s*[-–—]?\s*$/iu, '')
    .replace(/\s+[-–—]\s*M-\d+\s+Director['’]s\s+Edit\.?\s+Version\s*$/iu, '')
    .replace(/\s+[-–—]\s*([^()\[\]]+)$/u, (full, label) => MIX_EDITION.test(label.trim()) || /^inst\.?$/i.test(label.trim()) ? '' : full)
    // Accept compact edition delimiters such as " -band ver-" or "—Live".
    // Do not strip ordinary hyphenated titles or subtitles containing "live".
    .replace(/\s*[-–—]\s*((?:(?:19|20)\d{2}\s+)?(?:band\s+ver(?:sion)?\.?|live|acoustic|unplugged|remaster\w*|remix|re-mix|bootleg|mashup|instrumental|karaoke|extended|radio\s+edit|edit|version|ver\.?|sped\s*up|slowed)\b.*)$/iu, '')
    .replace(/\s*[-–—]\s*(?:现场|現場|ライブ|不插电|不插電|伴奏|カラオケ|リミックス|アコースティック).*$/u, '')
    .trim()
})

// Recall-first second pass: explicit same primary artist + exact composition
// title. Duration and edition become ranking hints, not rejection gates.
// A shared guest credit or unknown cross-script identity is NOT sufficient.
export function pickAlternateVersion(song, candidates, { manual = true, artistManual = manual } = {}) {
  let context
  return rankAlternates(song, candidates, manual, artistManual,
    candidate => evidence(context ??= prepareSource(song, { manual, artistManual }), candidate))
}

// A concert album may suffix an anime theme with the series name. The
// subtitle must reproduce the source collection, in full, with an independent
// opening/ending credit. Do not remove arbitrary parenthesized text.
function concertTheme(song, candidate) {
  const parts = candidate.name.normalize('NFKC').match(/^(.+?)\s*\(([^()]+)\)$/u)
  if (!parts || !(songDuration(song) > 0) || !Number.isFinite(candidate.duration_ms) ||
    !/(?:ライブ|\bLive\b)/iu.test(candidate.album?.name || '') ||
    !candidate.album?.id || candidate.is_playable !== true || candidate.artists.length !== 1 ||
    songArtists(song).length !== 1 || Math.abs(songDuration(song) - candidate.duration_ms) > 2500) return false
  const series = parts[2].trim()
  return series.length >= 3 && !VERSION_LABEL.test(series) &&
    literal(parts[1]) === literal(song.name) &&
    [series + '全曲集', series + '主題歌集'].some(name => literal(name) === literal(songAlbum(song))) &&
    metadataNames(song).some(name => /^(?:TV)?アニメ[「『][^」』]+[」』]\s*(?:OP|ED)\s*\d*テーマ$/iu.test(name.normalize('NFKC')))
}

function rankAlternates(song, candidates, manual, artistManual, evaluate, recording = reviewedRecording(song)) {
  if (!(song.ar || song.artists)?.length) return null
  const alternateId = manual && recording?.alternate?.id
  if (alternateId) {
    const candidate = candidates.find(item => item?.id === alternateId)
    const match = playable(candidate) && evaluate(candidate)
    // An independently verified edition has its own exact duration. Only the
    // difference from the single is optional, never its fingerprint or kind.
    if (match?.identityEvidence === 'reviewed-alternate-fingerprint' &&
      match.rejectionReasons.includes('alternate-release') &&
      match.rejectionReasons.every(reason => reason === 'alternate-release' || reason === 'duration')) {
      return { candidate, ...match, eligible: true, alternateVersion: true, searchStage: 'alternate-version',
        substitutionReasons: match.rejectionReasons }
    }
  }
  const primaryNames = primaryArtistNames(song, { manual: artistManual })
  // A close studio re-recording remains an alternate. Prefer it to an
  // unmarked cut outside the strict duration window, never to the original.
  function versionRank(match) {
    if (!match.versionMismatch) return match.difference <= 18000 ? 0 : 2
    return datedStudio.test(arrangement(match.candidate.name)) && soloReissue(song, match.candidate) ? 1 : 3
  }
  let titles
  const ranked = candidates.filter(playable)
    .filter(candidate => literalNames(candidate.artists[0].name).some(name => primaryNames.includes(name)))
    .filter(candidate => languageEdition(song.name) === languageEdition(candidate.name))
    .filter(candidate => bestTitle(song, candidate, titles ??= songTitles(song, { manual }), true) ||
      soloReissue(song, candidate) || concertTheme(song, candidate))
    .map(candidate => ({ candidate, ...evaluate(candidate) }))
    .filter(match => !match.backingConflict && !match.creditConflict && !match.medleyConflict && !match.partConflict &&
      !match.rejectionReasons.includes('artist-identity') && !match.rejectionReasons.includes('unconfirmed-performer'))
    .sort((a, b) => versionRank(a) - versionRank(b) ||
      a.difference - b.difference || b.albumSimilarity - a.albumSimilarity ||
      String(a.candidate.id).localeCompare(String(b.candidate.id)))
  const best = ranked[0]
  // A tie between different Spotify artists with the same display name is
  // an identity conflict. Alternate-version permission cannot break that tie.
  if (best && ranked.some(other => other !== best &&
    other.candidate.artists[0].id && best.candidate.artists[0].id &&
    other.candidate.artists[0].id !== best.candidate.artists[0].id &&
    !sameRecording(best.candidate, other.candidate))) return null
  return best ? {
    ...best, eligible: true, alternateVersion: true, searchStage: 'alternate-version',
    substitutionReasons: best.rejectionReasons.length ? best.rejectionReasons : ['competing-versions'],
  } : null
}

export const MAX_SONG_CATALOG_QUERIES = 18
const STAGE_QUERY_LIMITS = { 'known-track': 1, 'reviewed-parts': 2, metadata: 3, 'title-only': 2, 'free-text': 2, album: 1, 'album-traversal': 3, 'manual-alias': 4, 'second-pass': 3, 'budget-recovery': MAX_SONG_CATALOG_QUERIES }

const eastAsian = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
function localizedSolo(song, credit) {
  return eastAsian.test(song.name) && /\p{Script=Latin}/u.test(credit?.name || '') && !eastAsian.test(credit.name)
}

// A translated title or performer can score below unrelated covers. If
// both catalogs use the track title as the release name, retain the lead
// for human verification. Timing and script alone never grant a match.
function localizedSingleLeads(song, candidates, evaluate) {
  const leads = new Set()
  const credits = song.ar || song.artists || []
  if (!credits.length || !song.name || song.name !== songAlbum(song) ||
    !(songDuration(song) > 0)) return leads
  const solo = credits.length === 1 && localizedSolo(song, credits[0])
  // A trailing acronym can share the target script, as in 惑星間SA.
  const title = credits.length > 1 ? String(song.name).replace(/[A-Z]{1,4}$/u, '') : song.name
  for (const candidate of candidates) {
    if (!candidate?.id || candidate.is_playable !== true || !playable(candidate) ||
      candidate.artists.length !== credits.length || candidate.name !== candidate.album?.name ||
      !candidate.name || !candidate.artists.every(a => a.id)) continue
    const retainedCredit = solo && artistKey(credits[0].name) === artistKey(candidate.artists[0].name) &&
      !eastAsian.test(candidate.name) && /\p{Script=Latin}/u.test(candidate.name)
    if (!retainedCredit && (!differentScripts(title, candidate.name) ||
      !credits.every((credit, i) => credit?.name && differentScripts(credit.name, candidate.artists[i].name)))) continue
    const item = evaluate(candidate)
    if (item.difference <= 250 && item.rejectionReasons.includes('title') &&
      item.rejectionReasons.every(reason => reason === 'title' || reason === 'artist-identity')) leads.add(candidate.id)
  }
  return leads
}

export async function findTrackMatch(song, searchTracks, diagnostics = null, { allowAlternateVersions = false, findAlbumTracks, findKnownTracks, knownIds = knownTrackIds(song), maxQueries = MAX_SONG_CATALOG_QUERIES } = {}) {
  const candidates = new Map()
  const denied = new Set()
  const searched = new Set()
  const evidenceSeen = new Set()
  const fullEvidence = { scores: new WeakMap() }
  // Artist and verified recording evidence are shared at all stages.
  const recording = reviewedRecording(song) ?? null
  const targetId = recording?.target.id
  const editions = secondaryEditions(song)
  const single = verifiedSingleTitle(song)
  const singleArtist = single && songArtists(song).length === 1 && artistKey(songArtists(song)[0])
  const originalTitles = songTitles(song, { manual: false })
  const metadataEvidence = recording?.alternate || songTitles(song).length !== originalTitles.length
    ? { scores: new WeakMap() } : fullEvidence
  const evaluate = (candidate, manual = true) => {
    if (candidate.id && (candidate.id === targetId || candidate.id === recording?.compilation?.id)) manual = true
    if (singleArtist && candidate.name === single && candidate.album?.name === single &&
      candidate.is_playable === true && candidate.artists?.length === 1 &&
      singleArtist === artistKey(candidate.artists[0].name)) manual = true
    const pass = manual ? fullEvidence : metadataEvidence
    if (!pass.scores.has(candidate)) {
      pass.context ??= prepareSource(song, { manual, artistManual: true })
      pass.scores.set(candidate, evidence(pass.context, candidate))
    }
    return pass.scores.get(candidate)
  }
  const rankings = new Map()
  function rank(manual = true, alternate = false) {
    const reviewed = manual || metadataEvidence === fullEvidence
    const key = (reviewed ? 'full' : 'metadata') + (alternate ? '-alternate' : '-strict')
    if (!rankings.has(key)) {
      const pool = [...candidates.values()]
      const score = candidate => evaluate(candidate, manual)
      rankings.set(key, alternate ? rankAlternates(song, pool, manual, true, score, recording) : rankCandidates(song, pool, 0.68, score))
    }
    return rankings.get(key)
  }
  let catalogQueryCount = 0
  let albumTraversalChecked = false
  let queryLimitsApplied = false
  const stageCounts = {}
  const stoppedStages = []
  const queryTrace = []
  let alternateReads = 0
  let knownTrackStatus = 'not-checked'
  let originalUnavailable = false
  let identityReviewRequired = false
  const limit = Number.isFinite(maxQueries) ? Math.max(0, Math.min(MAX_SONG_CATALOG_QUERIES, Math.floor(maxQueries))) : MAX_SONG_CATALOG_QUERIES
  const takeQuery = stage => {
    if (catalogQueryCount >= limit || (stageCounts[stage] || 0) >= STAGE_QUERY_LIMITS[stage]) {
      queryLimitsApplied = true
      return false
    }
    catalogQueryCount++
    stageCounts[stage] = (stageCounts[stage] || 0) + 1
    return true
  }
  const addCandidates = items => {
    let changed = false
    for (const candidate of items) {
      if (candidate?.id && (candidate.is_playable === false || candidate.restrictions?.reason)) {
        denied.add(candidate.id)
      }
      if (!validTrack(candidate)) {
        // A sparse denial can still invalidate a previous complete search hit.
        const prior = candidate?.id && candidates.get(candidate.id)
        if (prior && denied.has(candidate.id)) {
          candidates.set(candidate.id, { ...prior, is_playable: false })
          rankings.clear()
        }
        continue
      }
      // Search and album results must meet the same requirements as a live
      // direct lookup. A stale ID alone cannot validate a recording.
      const isTarget = candidate.id && (candidate.id === targetId || candidate.id === recording?.alternate?.id ||
        candidate.id === recording?.compilation?.id)
      const secondary = editions.find(e => e.id === candidate.id)
      if ((isTarget && !reviewedCandidate(song, candidate)) || (secondary && !validSecondary(secondary, candidate))) {
        if (candidates.delete(candidate.id)) rankings.clear()
        continue
      }
      const key = candidate.id || candidate.uri || JSON.stringify(candidate)
      // An existing ID with better metadata is also new evidence.
      const previous = candidates.get(key)
      // A search response without availability must not erase a known denial
      // for the same Spotify ID. An explicitly playable relink/reissue can win.
      if (candidate.id && candidate.is_playable === true && !candidate.restrictions?.reason) denied.delete(candidate.id)
      const merged = (isTarget || denied.has(candidate.id) || (previous && !playable(previous))) && candidate.is_playable !== true
        ? { ...candidate, is_playable: false } : candidate
      if (previous && (previous === merged || JSON.stringify(previous) === JSON.stringify(merged))) continue
      rankings.clear()
      // Ignore artwork, popularity and response-shape churn. Count only a new
      // plausible candidate or an improvement in actual matching evidence.
      const before = previous && evaluate(previous)
      const after = evaluate(merged)
      const plausible = after.title >= 0.78 || after.artist >= 0.85 || after.albumSimilarity >= 0.9
      // A new ID for another equally weak cover is not improved identity
      // evidence. Keep it for ambiguity checks, but do not reset stagnation.
      const band = (value, levels) => levels.filter(level => value >= level).length
      const signature = JSON.stringify([band(after.title, [0.78, 0.98]), band(after.artist, [0.85, 0.98]),
        band(after.albumSimilarity, [0.75, 0.98]), band(after.difference, [251, 2501, 8001, 18001]),
        after.primaryMatch, after.eligible, after.versionMismatch, playable(merged)])
      if (plausible && ((!before && !evidenceSeen.has(signature)) || (before && (after.title > before.title || after.artist > before.artist ||
        after.albumSimilarity > before.albumSimilarity || after.difference < before.difference ||
        (!before.eligible && after.eligible) || (previous.is_playable !== true && merged.is_playable === true))))) changed = true
      if (plausible) evidenceSeen.add(signature)
      candidates.set(key, merged)
    }
    return changed
  }
  const finish = match => {
    // Retain the user's cross-language fallback, while making a guessed
    // identity distinguishable from an exact artist or a reviewed credit.
    if ((match.crossLanguage && !match.primaryMatch) || match.identityEvidence === 'bilingual-band-release' ||
      match.identityEvidence === 'bilingual-roster-single' ||
      match.identityEvidence === 'corroborated-band-suffix' || match.identityEvidence === 'kana-lead-track') identityReviewRequired = true
    const usage = { queryCount: searched.size, catalogQueryCount, albumQueryCount: stageCounts['album-traversal'] || 0,
      knownTrackQueryCount: (stageCounts['known-track'] || stageCounts['reviewed-parts'] || 0) + alternateReads, knownTrackStatus,
      queryBudget: limit, queryLimitsApplied, identityReviewRequired, stageQueryCounts: { ...stageCounts }, stoppedStages: [...stoppedStages], queryTrace: [...queryTrace] }
    if (diagnostics) Object.assign(diagnostics, usage)
    return { ...match, searchDiagnostics: usage }
  }
  const confident = (stage, earlyExit = false) => {
    // Known artist identities can resolve an already-retrieved candidate now;
    // translated/manual TITLE searches still remain a last resort.
    const match = rank(stage.manual)
    if (!match?.primaryMatch || match.crossLanguage || match.title < 0.98) return null
    // Album names may differ on a compilation. A unique strict same-primary
    // match with exact title and near-exact duration does not need more queries.
    // A freshly verified, playable catalog pointer is not an exploratory search
    // hit. A strict full-title/artist match may use the existing <=8s recording
    // tolerance; never re-search merely because a reissue differs by ~3s.
    const verifiedReissue = stage.name === 'known-track' && match.candidate.is_playable === true &&
      match.artist >= 0.98 && match.difference <= 8000
    // An exact title and album with one verified performer can absorb a
    // small timing difference without spending more search requests.
    const sameRelease = match.candidate.is_playable === true &&
      match.difference <= 4000 && songArtists(song).length === 1 && match.candidate.artists?.length === 1 &&
      normalize(song.name) === normalize(match.candidate.name) &&
      normalize(songAlbum(song)) && normalize(songAlbum(song)) === normalize(match.candidate.album?.name)
    if (match.difference <= 2500 || verifiedReissue || sameRelease || match.titleEvidence === 'same-named-edition') {
      return finish({ ...match, searchStage: stage.name, earlyExit })
    }
    return null
  }
  // All text strategies share one admission, accounting and trace path.
  let repeated = 0
  let lastResponse = []
  const discovery = new Map()
  async function probe(query, stage, traceStage = stage) {
    if (!takeQuery(stage)) return null
    searched.add(query)
    const items = await searchTracks(query, 10)
    const artistOnly = query.startsWith('artist:"')
    if (artistOnly) {
      const leads = localizedSingleLeads(song, items, evaluate)
      for (const item of items) if (leads.has(item?.id) && playable(item)) discovery.set(item.id, item)
    }
    // Keep fresh denials, but never put an artist-only lead into ranking.
    const changed = addCandidates(artistOnly ? items.filter(t => t?.is_playable === false || t?.restrictions?.reason) : items)
    lastResponse = items
    repeated = changed ? 0 : repeated + 1
    queryTrace.push({ stage: traceStage, query, newEvidence: changed })
    return changed
  }
  const sequence = reviewedSequence(song)
  if (sequence) {
    // Each direct read is charged separately. Keep the components out of
    // single-track ranking, including alternate-version and cache paths.
    const components = []
    if (!findKnownTracks || limit < sequence.parts.length) {
      queryLimitsApplied = limit < sequence.parts.length
      knownTrackStatus = queryLimitsApplied ? 'budget-deferred' : 'not-checked'
    } else {
      for (const [index, part] of sequence.parts.entries()) {
        const tracks = await findKnownTracks(song, { ids: [part.id], takeQuery: () => takeQuery('reviewed-parts') })
        if (tracks.length !== 1 || !matchesSequencePart(sequence, index, tracks[0])) {
          knownTrackStatus = !tracks.length ? 'not-found' :
            tracks[0]?.catalogAvailability === 'unknown' || tracks[0]?.is_playable == null ? 'availability-unknown' :
              !playable(tracks[0]) ? 'unplayable' : 'fingerprint-mismatch'
          break
        }
        components.push(tracks[0])
      }
    }
    if (components.length === sequence.parts.length) {
      knownTrackStatus = 'returned'
      return finish({ candidate: components[0], components, score: 1, searchStage: 'reviewed-parts' })
    }
    finish({})
    if (diagnostics) Object.assign(diagnostics, { reviewRequired: true, reason: 'incomplete-sequence',
      reviewReasons: ['incomplete-sequence'], verifiedParts: components.length, requiredParts: sequence.parts.length })
    return null
  }
  if (findKnownTracks && knownIds.length) {
    const items = await findKnownTracks(song, { ids: knownIds, takeQuery: () => takeQuery('known-track') })
    // Unknown availability on a direct lookup must not be upgraded by the
    // generic search policy, even for a custom adapter.
    addCandidates(items.map(item => item?.is_playable === true ? item : { ...item, is_playable: false }))
    knownTrackStatus = !stageCounts['known-track'] ? 'budget-deferred' : !items.length ? 'not-found' :
      items.some(item => item?.catalogAvailability === 'unknown' || item?.is_playable == null) ? 'availability-unknown' :
      items.every(item => !playable(item)) ? 'unplayable' : 'returned'
    originalUnavailable = knownTrackStatus === 'unplayable' && items.some(item => item?.id === targetId)
    // The pointer is source-scoped and freshly fetched. Reviewed translations
    // can validate this returned recording without repeating failed searches.
    const known = confident({ name: 'known-track', manual: true }, true)
    if (known) return known
    // Only a freshly verified playable pointer can use this shortcut. The
    // same-song/same-primary alternate checks still apply, including vocal,
    // language and complete CV roster guards. Unknown availability falls back.
    if (allowAlternateVersions) {
      const alternate = rank(true, true)
      if (alternate) return finish({ ...alternate, earlyExit: true })
    }
    // Even an unavailable known recording may have a playable reissue. Continue
    // normal bounded retrieval; never let a public pointer bypass validation.
  }
  const stages = []
  for (const stage of planSearch(song, single)) {
    stages.push(stage)
    // A track may be beyond the first ten album-filtered search results. Read
    // a bounded album listing before more query permutations, without treating
    // album membership or similar duration as proof of an unrelated title.
    if (stage.name === 'album' && findAlbumTracks) {
      albumTraversalChecked = true
      addCandidates(await findAlbumTracks(song, { takeQuery: () => takeQuery('album-traversal') }))
      const found = rank(false)
      if (found) return finish({ ...found, searchStage: 'album-traversal' })
    }
    // Re-score retrieved candidates with curated names before spending more
    // requests. Aliases remain a last resort, after every metadata stage.
    if (stage.manual) {
      const existing = rank()
      if (existing) return finish({ ...existing, searchStage: stage.name })
      // All metadata stages already failed. Reuse the retrieved pool with the
      // reviewed identities before issuing any more alias/version searches.
      if (allowAlternateVersions) {
        const alternate = rank(true, true)
        if (alternate) return finish(alternate)
      }
    }
    let stagnant = 0
    for (const query of stage.queries) {
      if (searched.has(query)) continue
      const changed = await probe(query, stage.name)
      if (changed === null) { stoppedStages.push({ stage: stage.name, reason: 'query-budget' }); break }
      stagnant = changed ? 0 : stagnant + 1
      const definite = confident(stage, true)
      if (definite) return definite
      // Only an explicit denial of the original permits this shortcut.
      // An empty or incomplete lookup still gets the full original search.
      if (allowAlternateVersions && originalUnavailable && recording?.alternate &&
        candidates.has(recording.alternate.id) && !rank()) {
        const alternate = rank(true, true)
        if (alternate?.identityEvidence === 'reviewed-alternate-fingerprint') return finish(alternate)
      }
      // A precise but inferred hit still needs a public title search for rivals.
      // With a single original title, do that before any more glyph permutations.
      if (stage.name === 'metadata' && originalTitles.length === 1) {
        const hit = rank(false)
        if (hit?.crossLanguage && hit.title === 1 && hit.albumSimilarity === 1 &&
          hit.difference <= 250 && hit.candidate.is_playable === true) break
      }
      // After the unfiltered search independently returns the same recording,
      // skip only redundant title spellings, never distinct translations.
      if (stage.name === 'title-only' && !changed && originalTitles.length === 1) {
        const hit = rank(false)
        if (hit?.crossLanguage && hit.title === 1 && hit.albumSimilarity === 1 && hit.difference <= 250 &&
          hit.candidate.is_playable === true && hit.candidate.id && lastResponse.some(item => item?.id === hit.candidate.id)) break
      }
      if (stagnant >= 2) {
        stoppedStages.push({ stage: stage.name, reason: 'no-new-candidates' })
        queryLimitsApplied ||= stage.queries.some(q => !searched.has(q))
        break
      }
    }
    // Assess the whole stage, not the first vaguely plausible search result.
    const match = rank(stage.manual)
    // An artist-filtered query may still return unrelated credits. Broaden the
    // search before choosing a cross-language match so rivals can be compared.
    if (match?.crossLanguage && stage.name === 'metadata') continue
    if (match) return finish({ ...match, searchStage: stage.name })
    // Both regular title strategies failed. Reuse verified translations already
    // in the pool before new text or album calls. Never guess the lead artist.
    if (stage.name === 'title-only' && metadataEvidence !== fullEvidence) {
      const verified = rank()
      if (verified?.primaryMatch && verified.title === 1 && verified.difference <= 2500 &&
        verified.candidate.is_playable === true && !verified.crossLanguage) {
        return finish({ ...verified, searchStage: 'manual-alias', earlyExit: true })
      }
    }
    // After both artist-filtered and title-only retrieval have had a chance,
    // the user's same-song/same-primary-artist alternative is sufficient.
    if (allowAlternateVersions && stage.name !== 'metadata') {
      const alternate = rank(stage.manual, true)
      if (alternate) {
        // Before settling for a different edition, re-score the SAME pool with
        // verified credits. No extra search: a closer known recording may
        // already be present under a localized or source-scoped band credit.
        const reviewed = rank() || rank(true, true)
        return finish(reviewed ? { ...reviewed, searchStage: reviewed.searchStage || 'verified-pool' } : alternate)
      }
    }
  }
  if (allowAlternateVersions) {
    // Reuse ALL retrieved candidates, not only the five diagnostic previews.
    const existing = rank(true, true)
    if (existing) return finish(existing)
    // Directly probe verified alternate releases in place of second-pass
    // spelling permutations. No new budget. Prefer the original at every stage.
    if (findKnownTracks && !rank()) {
      const leads = [...editions.map(e => e.id)]
      if (recording?.alternate && originalUnavailable) leads.push(recording.alternate.id)
      for (const id of leads) {
        if (candidates.has(id) || denied.has(id) || knownIds.includes(id) || catalogQueryCount >= limit) continue
        const before = catalogQueryCount
        const items = await findKnownTracks(song, { ids: [id], takeQuery: () => takeQuery('second-pass') })
        alternateReads += catalogQueryCount - before
        addCandidates(items.filter(t => t?.id === id))
        const selected = rank() || rank(true, true)
        if (selected) return finish({ ...selected, searchStage: selected.searchStage || 'second-pass' })
      }
    }
    const titles = unique(songTitles(song).map(compositionTitle)).slice(0, 3)
    const primary = (song.ar || song.artists || [])[0]
    const artists = searchableArtists({ ...song, ar: primary ? [primary] : [] }).slice(0, 2)
    const queries = [...new Set(titles.flatMap(title => [
      ...artists.map(artist => `${quoted(title)} ${quoted(artist)}`),
      `track:"${quoted(title)}"`,
    ]))].filter(query => !searched.has(query)).slice(0, 6)
    for (const query of queries) {
      if (await probe(query, 'second-pass') === null) { stoppedStages.push({ stage: 'second-pass', reason: 'query-budget' }); break }
      const definite = confident({ name: 'second-pass-strict', manual: true }, true)
      if (definite) return definite
    }
    // New retrieval might find an exact edition after all: still prefer it.
    const strict = rank()
    if (strict) return finish({ ...strict, searchStage: 'second-pass-strict' })
    const alternate = rank(true, true)
    if (alternate) return finish(alternate)
  }
  // First give every strategy its reserved opportunity. Then reuse unused
  // slots for actually-unexecuted queries, prioritizing identity/album-guided
  // retrieval. This shares the SAME 18-query ceiling, never an extra budget.
  // Once all dedicated strategies (including aliases and alternate versions)
  // have run, rephrasing queries cannot prove an unknown artist identity.
  // Leave these strong-but-blocked candidates for review, not a forced match
  // or a claim of catalog absence. Pure retrieval misses retain recovery.
  identityReviewRequired = [...candidates.values()].some(candidate => {
    const item = evaluate(candidate)
    if (!playable(candidate) || item.title < 0.98) return false
    if (item.rejectionReasons.includes('unconfirmed-performer')) return true
    return item.difference <= 2500 &&
      item.rejectionReasons.some(reason => ['artist-identity', 'guest-only-identity'].includes(reason))
  })
  if (identityReviewRequired) {
    queryLimitsApplied = true
    stoppedStages.push({ stage: 'budget-recovery', reason: 'identity-review-required' })
  }
  const recoveryStages = (identityReviewRequired ? [] : ['manual-alias', 'album', 'free-text', 'metadata', 'title-only'])
    .map(name => stages.find(stage => stage.name === name))
  // This is one final recovery pass, not a fresh stagnation allowance for each
  // syntax. Dedicated strategies above already had their reserved chances.
  // Avoid crossing the same single's simplified/traditional spellings
  // again after dedicated searches. Keep distinct translations and credits.
  const reviewLeads = () => recording ? new Set() : localizedSingleLeads(song, candidates.values(), evaluate)
  let localizedLeads = reviewLeads()
  const repeatedTitle = localizedLeads.size && originalTitles.length === 1
    ? toSimplified(`${song.name} ${song.name}`) : null
  // Once the combined filter has failed, don't spend recovery requests
  // alternating punctuation between identical track and album names.
  const selfTitle = song.name && song.name === songAlbum(song) && plainSpelling(song.name)
  const terms = query => {
    const text = query.replace(/\b(?:artist|album|track):"/g, '').replace(/"/g, '').trim()
    if (repeatedTitle && toSimplified(text) === repeatedTitle) return song.name
    if (selfTitle && !query.includes('artist:"') &&
      plainSpelling(text) === `${selfTitle} ${selfTitle}`) return `track+album:${selfTitle}`
    return text
  }
  let recoveryStagnant = 0
  for (const stage of recoveryStages) {
    let stagnant = 0
    for (const query of stage.queries) {
      if (searched.has(query)) continue
      // No new evidence for several requests: skip syntax-only repetitions
      // in the optional recovery pass. Retain untried spellings and aliases.
      // Empty searches can still need the free-text syntax or another
      // translation. Only collapse punctuation repeats of self-titled singles.
      if (repeated >= 3 && (candidates.size || terms(query).startsWith('track+album:')) &&
        [...searched].some(q => terms(q) === terms(query))) {
        queryLimitsApplied = true
        continue
      }
      const changed = await probe(query, 'budget-recovery', 'recovery-' + stage.name)
      if (changed === null) break
      recoveryStagnant = changed ? 0 : recoveryStagnant + 1
      stagnant = changed ? 0 : stagnant + 1
      const definite = confident({ name: 'budget-recovery', manual: true }, true)
      if (definite) return definite
      if (stagnant >= 2 || (candidates.size && recoveryStagnant >= 2)) break
    }
    const match = rank() || (allowAlternateVersions && rank(true, true))
    if (match) return finish({ ...match, searchStage: match.searchStage || 'budget-recovery' })
    if (candidates.size && recoveryStagnant >= 2) {
      queryLimitsApplied = true
      stoppedStages.push({ stage: 'budget-recovery', reason: 'no-new-evidence' })
      break
    }
    if (catalogQueryCount >= limit) break
  }
  for (const [id, lead] of discovery) if (!denied.has(id) && !candidates.has(id)) candidates.set(id, lead)
  if (stageCounts['budget-recovery'] || discovery.size) localizedLeads = reviewLeads()
  identityReviewRequired ||= localizedLeads.size > 0
  queryLimitsApplied ||= stages.some(stage => stage.limited)
  finish({})
  if (diagnostics) Object.assign(diagnostics, {
    alternateVersionChecked: allowAlternateVersions,
    albumTraversalChecked,
    queryLimitsApplied,
    reviewRequired: queryLimitsApplied || identityReviewRequired,
    reviewReasons: [
      ...(identityReviewRequired ? ['identity-review-required'] : []),
      ...(localizedLeads.size ? ['localized-single-unconfirmed'] : []),
      ...(queryLimitsApplied ? ['limited-retrieval'] : []),
      ...(knownTrackStatus === 'unplayable' ? ['known-recording-unplayable'] : []),
      ...(knownTrackStatus === 'availability-unknown' ? ['known-availability-unconfirmed'] : []),
      ...([...candidates.values()].some(c => {
        const item = evaluate(c)
        return playable(c) && item.primaryMatch && item.title < 0.78 && item.difference <= 2500
      }) ? ['title-translation-unconfirmed'] : []),
      ...([...candidates.values()].some(c => evaluate(c).rejectionReasons.includes('artist-identity')) ? ['artist-identity-unconfirmed'] : []),
    ],
    reason: [...candidates.values()].some(candidate => evaluate(candidate).eligible) ? 'ambiguous-recordings' : candidates.size ? 'no-eligible-candidate' : 'no-results',
    candidateCount: candidates.size,
    candidates: [...candidates.values()].map((candidate) => ({
      ...evaluate(candidate), id: candidate.id, name: candidate.name,
      ...(typeof candidate.is_playable === 'boolean' && { playable: playable(candidate) }),
      artists: (candidate.artists || []).map((artist) => artist.name), album: candidate.album?.name,
      durationMs: candidate.duration_ms,
    })).sort((a, b) => Number(localizedLeads.has(b.id)) - Number(localizedLeads.has(a.id)) || b.score - a.score).slice(0, 5),
  })
  return null
}

export function sourceSongView(song) {
  return {
    id: song.id,
    name: song.name,
    artists: songArtists(song),
    album: songAlbum(song),
    durationMs: songDuration(song),
    // Keep safe catalog metadata for offline replay; never include cookies.
    titles: metadataNames(song),
    artistNames: (song.ar || song.artists || []).map(metadataNames),
    albumNames: metadataNames(song.al || song.album),
  }
}
