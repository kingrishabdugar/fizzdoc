// The voices behind Text to Speech. Kitten TTS 2 (Apache-2.0) speaks eleven languages: a small model each for
// seven of them ("nano"), and one bigger model ("mini") for the other four. AI4Bharat's Rasa voices (CC BY 4.0)
// speak five Indian languages. vite-plugins/speech-assets.ts downloads the files from these exact versions
// when the site is built, checks them, and serves them from our own origin; the Rasa model is in public/speech/.
import { inPieces } from './speech-packs.ts';

const NANO = 'https://huggingface.co/KittenML/kitten-tts-2-nano/resolve/0843ae614780b04e4260c91b601e374c4b81250d';
const MINI = 'https://huggingface.co/KittenML/kitten-tts-2-mini/resolve/8e89ae2a718ee4bb893c67d67657e520e6112faf';
/** Goes up when any file changes: browsers keep them for good. */
export const VOICE_BASE = '/speech/voices-1/';

/** Size in bytes, then SHA-256 and source for the ones downloaded at build time. The .ucd files (how words are pronounced) come with the uccharan package. */
export const VOICE_FILES: Record<string, readonly [bytes: number, sha256?: string, url?: string]> = {
  'nano-en.onnx': [8_832_023, 'f6a5c905c0cdc079c224dd569e934dd7aa1a3fd10b045624b34d3128779c21c2', `${NANO}/kitten_tts_2_nano_en_int4.onnx`],
  'nano-en.npz': [5_224_846, '8dd673489b0130f23dd32d8c8b7cd49cf454cad029eaa6f0cd8c0f386c374e3e', `${NANO}/voices_en.npz`],
  'nano-hi.onnx': [8_832_665, 'f3279d0028314d6e3658b80ebbce1dcf28e1f6618925308a25b75315d8870a08', `${NANO}/kitten_tts_2_nano_hi_int4.onnx`],
  'nano-hi.npz': [2_089_954, '10a0e6474419bfda843adede81ca3cb22cfd428319a40979ecb26761fb2cce3d', `${NANO}/voices_hi.npz`],
  'nano-es.onnx': [8_832_919, '297a4206f32ff99b235916f633cd0b6d9838e0eed2280c2b12b418448c97995c', `${NANO}/kitten_tts_2_nano_es_int4.onnx`],
  'nano-es.npz': [2_089_950, 'e88542f65387a9b00700ba0b65361ac6329cfc35a97386a6cd232267f8e50052', `${NANO}/voices_es.npz`],
  'nano-pt.onnx': [8_832_665, '5597ba35140af6742793b05be460818bf88782bb6590ed22e7c944b92017436b', `${NANO}/kitten_tts_2_nano_pt_int4.onnx`],
  'nano-pt.npz': [2_089_960, '080d85a7f4d3b3ab5deb83bd7f4ba3278ef040a0be86b743ca80ad4a9e277807', `${NANO}/voices_pt.npz`],
  'nano-fr.onnx': [8_832_919, '0220989ea1ce4418ea12215d3ab00c77e7718df723db3671b3bf52ae1d40f332', `${NANO}/kitten_tts_2_nano_fr_int4.onnx`],
  'nano-fr.npz': [1_567_482, '0ea74dde2948acc3a5e7ebb664a2cbc0e7c6d021ffdaf3edbbb1707a35355c22', `${NANO}/voices_fr.npz`],
  'nano-de.onnx': [8_832_665, '74597d6263a5643563fcedbba72b718935524905926cf265d7763746b4799c87', `${NANO}/kitten_tts_2_nano_de_int4.onnx`],
  'nano-de.npz': [2_089_942, '6e2d792497a0097ce8deec3ec1ead649653dcaf7c1819faadc2789e89ac31827', `${NANO}/voices_de.npz`],
  'nano-it.onnx': [8_832_665, 'b37da4a620fbe0fd2ac64537e46fa90ce5af27d838cb37d4438f6b47247bfa56', `${NANO}/kitten_tts_2_nano_it_int4.onnx`],
  'nano-it.npz': [2_089_974, '314a0321a0764c0af60b59b71db4b2df276eb0013a797e51a03fabec6fcb9355', `${NANO}/voices_it.npz`],
  'mini.onnx': [82_711_386, 'fa821c1cdd8f7fbfdbd5d1cae0a767673871d62696b85af7db059a9bd26b42d2', `${MINI}/kitten_tts_2_mini.onnx`],
  'mini-nl.npz': [2_612_428, 'd1862bfe3554d1c47d22dc44ed943335ba695cbbe6d5324a129365fadf22238d', `${MINI}/voices_nl.npz`],
  'mini-tr.npz': [1_044_986, 'd2af4c7636381c26ad3252002021cbacef130b401e45ed5d4ee079f901b61920', `${MINI}/voices_tr.npz`],
  'mini-ja.npz': [2_612_432, '17293773d30660c39120541586451aa66c0a8e8b58590e38381e22dc1bf6d271', `${MINI}/voices_ja.npz`],
  'mini-ko.npz': [1_567_476, 'd3d5295000153ad90f7a321769cd4647b8db42612feaf6e3d6e765f1c35b9daf', `${MINI}/voices_ko.npz`],
  'en-us.ucd': [727_189],
  'kokoro-en-us.ucd': [1_914_413],
  'en-gb.ucd': [707_290],
  'hi.ucd': [2_964],
  'pt-br.ucd': [170_933],
  'fr.ucd': [181_277],
  'de.ucd': [372_646],
  'it.ucd': [188_304],
  'nl.ucd': [242_384],
  'tr.ucd': [230_491],
  'ja.ucd': [8_446_227, '5f37d145cdd39bbaf6515a262755305074f3b8aca3035fcc0b637edf963d7a06', 'https://github.com/cB-Sigma/uccharan/releases/download/v1.4.2/ja.ucd'],
  'rasa-13.onnx': [32_175_410],
  'rasa-13.txt': [9_556],
};

/**
 * One 64-bit step in the mini model that graphics chips can't run, turned into a 32-bit one: a single byte.
 * It only counts positions in the sound, so nothing is lost.
 */
export const MINI_FIX = { file: 'mini.onnx', at: 454_043, from: 11, to: 1 };

export type Voice = [id: string, name: string, kind: 'woman' | 'man' | ''];
export interface VoiceLanguage {
  code: string;
  /** The language's own name, so it reads the same on every page. */
  label: string;
  /** Without one, the device's own voices are used. */
  model?: 'nano' | 'mini' | 'rasa';
  voices: Voice[];
  /** uccharan's name for the language, and the files it reads. */
  reads?: [lang: string, ...files: string[]];
  /** Letters spoken in a second, for the time estimate. */
  pace: number;
  /** Shown until something is typed, and read out if nothing is. */
  sample: string;
}

const w = (...names: string[]): Voice[] => names.map((name) => [name.toLowerCase(), name, 'woman']);
const m = (...names: string[]): Voice[] => names.map((name) => [name.toLowerCase(), name, 'man']);
/** Rasa's speakers have numbers, not names. */
const n = (...ids: number[]): Voice[] => ids.map((id) => [String(id), '', '']);

export const VOICE_LANGUAGES: VoiceLanguage[] = [
  { code: 'en', label: 'English', model: 'nano', reads: ['en-us', 'en-us.ucd', 'kokoro-en-us.ucd'], pace: 15, voices: [...w('Eleanor', 'Martha', 'Serena', 'Iris', 'Grace', 'Edith'), ...m('Otis', 'Vincent', 'Max', 'Danny')], sample: 'Hello! This voice is made on your own device, so your words stay with you.' },
  { code: 'hi', label: 'हिन्दी', model: 'nano', reads: ['hi', 'hi.ucd', 'en-gb.ucd'], pace: 13, voices: [...w('Priya', 'Ananya'), ...m('Arjun', 'Vikram')], sample: 'नमस्ते! यह आवाज़ आपके ही डिवाइस पर बनती है, इसलिए आपके शब्द आपके पास रहते हैं।' },
  { code: 'bn', label: 'বাংলা', model: 'rasa', reads: ['bn', 'hi.ucd', 'en-gb.ucd'], pace: 12, voices: n(2, 3), sample: 'নমস্কার! এই কণ্ঠ আপনার নিজের ডিভাইসেই তৈরি হয়, তাই আপনার কথা আপনার কাছেই থাকে।' },
  { code: 'mr', label: 'मराठी', model: 'rasa', reads: ['mr', 'hi.ucd', 'en-gb.ucd'], pace: 12, voices: n(12, 11), sample: 'नमस्कार! हा आवाज तुमच्याच डिव्हाइसवर तयार होतो, त्यामुळे तुमचे शब्द तुमच्याकडेच राहतात.' },
  { code: 'ta', label: 'தமிழ்', model: 'rasa', reads: ['ta', 'hi.ucd', 'en-gb.ucd'], pace: 12, voices: n(18, 17), sample: 'வணக்கம்! இந்தக் குரல் உங்கள் சாதனத்திலேயே உருவாகிறது, எனவே உங்கள் சொற்கள் உங்களிடமே இருக்கும்.' },
  { code: 'te', label: 'తెలుగు', model: 'rasa', reads: ['te', 'hi.ucd', 'en-gb.ucd'], pace: 12, voices: n(19, 20), sample: 'నమస్కారం! ఈ స్వరం మీ పరికరంలోనే తయారవుతుంది, కాబట్టి మీ మాటలు మీ దగ్గరే ఉంటాయి.' },
  { code: 'pa', label: 'ਪੰਜਾਬੀ', model: 'rasa', reads: ['pa', 'hi.ucd', 'en-gb.ucd'], pace: 12, voices: n(15, 14), sample: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ! ਇਹ ਆਵਾਜ਼ ਤੁਹਾਡੇ ਆਪਣੇ ਡਿਵਾਈਸ ਉੱਤੇ ਬਣਦੀ ਹੈ, ਇਸ ਲਈ ਤੁਹਾਡੇ ਸ਼ਬਦ ਤੁਹਾਡੇ ਕੋਲ ਹੀ ਰਹਿੰਦੇ ਹਨ।' },
  { code: 'es', label: 'Español', model: 'nano', reads: ['es'], pace: 15, voices: [...w('Sofia', 'Elena'), ...m('Pablo', 'Mateo')], sample: '¡Hola! Esta voz se crea en tu propio dispositivo, así que tus palabras se quedan contigo.' },
  { code: 'pt', label: 'Português', model: 'nano', reads: ['pt-br', 'pt-br.ucd'], pace: 15, voices: [...w('Juliana', 'Larissa'), ...m('Gustavo', 'Caio')], sample: 'Olá! Esta voz é criada no seu próprio aparelho, então suas palavras ficam com você.' },
  { code: 'fr', label: 'Français', model: 'nano', reads: ['fr-fr', 'fr.ucd'], pace: 15, voices: [...w('Juliette'), ...m('Gabriel', 'Nicolas')], sample: 'Bonjour ! Cette voix est créée sur votre propre appareil, vos mots restent donc chez vous.' },
  { code: 'de', label: 'Deutsch', model: 'nano', reads: ['de', 'de.ucd'], pace: 15, voices: [...w('Anna', 'Mia'), ...m('Lukas', 'Paul')], sample: 'Hallo! Diese Stimme entsteht auf deinem eigenen Gerät, deine Worte bleiben also bei dir.' },
  { code: 'it', label: 'Italiano', model: 'nano', reads: ['it', 'it.ucd'], pace: 15, voices: [...w('Francesca'), ...m('Alessandro', 'Giorgio', 'Davide')], sample: 'Ciao! Questa voce nasce sul tuo dispositivo, quindi le tue parole restano con te.' },
  { code: 'nl', label: 'Nederlands', model: 'mini', reads: ['nl', 'nl.ucd'], pace: 15, voices: [...w('Sanne', 'Fenna'), ...m('Daan', 'Bram', 'Joris')], sample: 'Hallo! Deze stem wordt op je eigen apparaat gemaakt, dus je woorden blijven bij jou.' },
  { code: 'pl', label: 'Polski', voices: [], pace: 14, sample: 'Cześć! Ten głos powstaje na twoim urządzeniu, więc twoje słowa zostają u ciebie.' },
  { code: 'tr', label: 'Türkçe', model: 'mini', reads: ['tr', 'tr.ucd'], pace: 14, voices: w('Elif', 'Zeynep'), sample: 'Merhaba! Bu ses kendi cihazınızda oluşturulur, sözleriniz sizde kalır.' },
  { code: 'id', label: 'Bahasa Indonesia', voices: [], pace: 14, sample: 'Halo! Suara ini dibuat di perangkat Anda sendiri, jadi kata-kata Anda tetap bersama Anda.' },
  { code: 'vi', label: 'Tiếng Việt', voices: [], pace: 14, sample: 'Xin chào! Giọng nói này được tạo ngay trên thiết bị của bạn, nên lời của bạn ở lại với bạn.' },
  { code: 'ja', label: '日本語', model: 'mini', reads: ['ja', 'ja.ucd'], pace: 7, voices: [...w('Yuki', 'Haruka')], sample: 'こんにちは。この声はあなたの端末の中で作られるので、言葉が外に出ることはありません。' },
  { code: 'ko', label: '한국어', model: 'mini', reads: ['ko'], pace: 7, voices: [...w('Seoyeon'), ...m('Minjun', 'Jihoon')], sample: '안녕하세요! 이 목소리는 여러분의 기기에서 만들어지므로, 입력한 글이 밖으로 나가지 않습니다.' },
  { code: 'zh', label: '中文', voices: [], pace: 5, sample: '你好！这个声音在你自己的设备上生成，你的文字不会离开设备。' },
];

/** The files a language needs: its model, its voices and its pronunciation data. */
export function voiceFiles({ code, model, reads = [''] }: VoiceLanguage): string[] {
  const [, ...words] = reads;
  if (model === 'nano') return [`nano-${code}.onnx`, `nano-${code}.npz`, ...words];
  if (model === 'mini') return ['mini.onnx', `mini-${code}.npz`, ...words];
  return model ? ['rasa-13.onnx', 'rasa-13.txt', ...words] : [];
}

/** Where a file is served, with sizes: models in pieces, like the speech packs; the rest whole. */
export function voiceUrls(file: string): [url: string, bytes: number][] {
  const [size] = VOICE_FILES[file];
  return file.endsWith('.onnx') ? inPieces(VOICE_BASE + file, size) : [[VOICE_BASE + file, size]];
}
