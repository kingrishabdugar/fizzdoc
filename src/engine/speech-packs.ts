// The speech packs behind Audio to Text: TinyASR's models (Apache-2.0), one per group of languages.
// vite-plugins/speech-assets.ts downloads them from this exact commit when the site is built, checks
// them, and serves them from our own origin in pieces.
export const TINYASR = 'c2e03f26442ab2e4b9e14c3919a85eede2f86d84';
export const SPEECH_BASE = `/speech/${TINYASR.slice(0, 7)}/`;
/** Small pieces: each is kept as soon as it arrives, so a dropped connection picks up where it stopped. */
export const PIECE = 4 * 1024 * 1024;

/** Download size in bytes and SHA-256 of each file (gzipped, in TinyASR's models/ folder). */
export const PACKS = {
  'en-ru-uk.tzf': [33_400_935, '5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53'],
  'hi-mr-ur.tzf': [31_845_599, '5f537351717b1770462a9d5b5c073e02a8f861b7610afcf517f7b7127cff3840'],
  'gu-bn-pa-si-or-as.tzf': [38_290_793, '5199fb8981ed019731d7baa1b078043607814b9c10ee76f0ef741a4583d9c83d'],
  'ta-te-kn-ml.tzf': [38_749_394, '650a602c38c3472f0edc7aed79419fa059dc1b8887dc2e49e2333503add04853'],
  'en-es-it-pt.tzf': [32_201_841, '7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20'],
  'fr-de.tzf': [32_274_593, 'bad824503ae2250abab9004e36e863746e540209e01200a2294314e185a6b226'],
  'nl-sv-no-da-is-af.tzf': [38_278_216, 'f3953e13b986071c11fc333ae6d9ca973fc0a67e9364fb5203e4ac7082e8d234'],
  'pl-cs-sk.tzf': [31_813_790, '571550b959e5214de3d8426db75cf108eda63bb532795200c32f0838fbb91849'],
  'tr-az.tzf': [31_313_514, '84120b4649fa4d0d44888ef149d03cac9e4cdfd895d3dd17739f07cc63c85f67'],
  'id-ms.tzf': [31_307_751, '6182c427226c7ac59e92690fb86cde8414eba8ecb41af1d048bfb19d0e552756'],
  'vi.tzf': [36_794_081, '3181dd5e2382c447fb09e204b90dd43f5cf93d44dab32ee20bb2b162cee139bb'],
  'ar.tzf': [31_288_207, '5fe1ead077de58c3ad899b9ca8f25bf64797872ca8f8a380d41a8ed927e8cbb4'],
  'ja.tzf': [38_764_152, 'a45ae9ceefd835f445129186d305162ee40a2c7603b2c8bd762e4a51cbb303d7'],
  'ko.tzf': [37_771_646, '90628502ceb88b0d06f7d47a0d01f2a2c5be7ff5df940050c8a58837396a24f0'],
  'zh.tzf': [37_248_441, '5c381dab6ed388ac485c957835e3fe0d67edaebf00c98163b0666dabab478eea'],
  'silero_vad.onnx': [1_936_861, '4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13'],
  'tinylid.bin': [3_878_012, '3c5a84e8ef21c8245f07a9fe1f3ea2c0bf1366b2a2db7ecc26668d491ecf8e79'],
  'tinypar.tpar': [714_848, 'e8b35212b43fd673de7fd86ced813fe44a2b126132a52b1c394d227e04917f4c'],
} as const satisfies Record<string, readonly [bytes: number, sha256: string]>;
export type Pack = keyof typeof PACKS;

/** What every pack needs beside it: the voice detector and the paragraph model. */
export const SHARED: Pack[] = ['silero_vad.onnx', 'tinypar.tpar'];
/** Hears which language is spoken. */
export const DETECTOR: Pack = 'tinylid.bin';

/** TinyASR's code, the language's own name (so it reads the same on every page), and its pack. */
export const SPEECH_LANGUAGES: [code: string, label: string, pack: Pack][] = [
  ['en', 'English', 'en-ru-uk.tzf'],
  ['hi', 'हिन्दी', 'hi-mr-ur.tzf'],
  ['bn', 'বাংলা', 'gu-bn-pa-si-or-as.tzf'],
  ['mr', 'मराठी', 'hi-mr-ur.tzf'],
  ['ta', 'தமிழ்', 'ta-te-kn-ml.tzf'],
  ['te', 'తెలుగు', 'ta-te-kn-ml.tzf'],
  ['gu', 'ગુજરાતી', 'gu-bn-pa-si-or-as.tzf'],
  ['kn', 'ಕನ್ನಡ', 'ta-te-kn-ml.tzf'],
  ['ml', 'മലയാളം', 'ta-te-kn-ml.tzf'],
  ['pa', 'ਪੰਜਾਬੀ', 'gu-bn-pa-si-or-as.tzf'],
  ['ur', 'اردو', 'hi-mr-ur.tzf'],
  ['or', 'ଓଡ଼ିଆ', 'gu-bn-pa-si-or-as.tzf'],
  ['as', 'অসমীয়া', 'gu-bn-pa-si-or-as.tzf'],
  ['si', 'සිංහල', 'gu-bn-pa-si-or-as.tzf'],
  ['es', 'Español', 'en-es-it-pt.tzf'],
  ['pt', 'Português', 'en-es-it-pt.tzf'],
  ['fr', 'Français', 'fr-de.tzf'],
  ['de', 'Deutsch', 'fr-de.tzf'],
  ['it', 'Italiano', 'en-es-it-pt.tzf'],
  ['nl', 'Nederlands', 'nl-sv-no-da-is-af.tzf'],
  ['sv', 'Svenska', 'nl-sv-no-da-is-af.tzf'],
  ['no-Bokmål', 'Norsk', 'nl-sv-no-da-is-af.tzf'],
  ['da', 'Dansk', 'nl-sv-no-da-is-af.tzf'],
  ['is', 'Íslenska', 'nl-sv-no-da-is-af.tzf'],
  ['af', 'Afrikaans', 'nl-sv-no-da-is-af.tzf'],
  ['pl', 'Polski', 'pl-cs-sk.tzf'],
  ['cs', 'Čeština', 'pl-cs-sk.tzf'],
  ['sk', 'Slovenčina', 'pl-cs-sk.tzf'],
  ['tr', 'Türkçe', 'tr-az.tzf'],
  ['az', 'Azərbaycanca', 'tr-az.tzf'],
  ['id', 'Bahasa Indonesia', 'id-ms.tzf'],
  ['ms', 'Bahasa Melayu', 'id-ms.tzf'],
  ['vi', 'Tiếng Việt', 'vi.tzf'],
  ['ar', 'العربية', 'ar.tzf'],
  ['ru', 'Русский', 'en-ru-uk.tzf'],
  ['uk', 'Українська', 'en-ru-uk.tzf'],
  ['ja', '日本語', 'ja.tzf'],
  ['ko', '한국어', 'ko.tzf'],
  ['zh-Hans', '简体中文', 'zh.tzf'],
  ['zh-Hant', '繁體中文', 'zh.tzf'],
];

export const packOf = (code: string) => SPEECH_LANGUAGES.find(([c]) => c === code)?.[2];
/** The published pieces of a pack, in order, with their sizes. */
export const pieces = (pack: Pack) => inPieces(SPEECH_BASE + pack, PACKS[pack][0]);
export const inPieces = (url: string, bytes: number) =>
  Array.from({ length: Math.ceil(bytes / PIECE) }, (_, i): [url: string, bytes: number] => [`${url}.part${i}`, Math.min(PIECE, bytes - i * PIECE)]);
