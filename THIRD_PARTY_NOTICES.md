# Third-party notices

The deployed site ships these third-party components in `assets/`:

| Component | License | Source |
|---|---|---|
| qpdf 12.2.0 | Apache-2.0 | https://github.com/qpdf/qpdf |
| @neslinesli93/qpdf-wasm 0.3.0 (Emscripten build and JS loader) | ISC | https://github.com/neslinesli93/qpdf-wasm |
| zlib (compiled into qpdf) | zlib | https://zlib.net |
| libjpeg-turbo (compiled into qpdf) | IJG and BSD-3-Clause | https://libjpeg-turbo.org |
| pdf.js (pdfjs-dist: rendering, text extraction, editor) | Apache-2.0 | https://github.com/mozilla/pdf.js |
| pdf-lib (JPG → PDF, compression, OCR text layer, editing) with pako, @pdf-lib/standard-fonts, @pdf-lib/upng, tslib | MIT (tslib: 0BSD) | https://github.com/Hopding/pdf-lib |
| fflate (Office files, ZIP output) | MIT | https://github.com/101arrowz/fflate |
| marked 16.4.2 (Notepad preview) | MIT | https://github.com/markedjs/marked |
| DOMPurify 3.4.17 (Notepad, cleaning pasted web content) | Apache-2.0 (dual MPL-2.0 OR Apache-2.0) | https://github.com/cure53/DOMPurify |
| Tesseract OCR engine (tesseract.js, tesseract.js-core) | Apache-2.0 | https://github.com/naptha/tesseract.js |
| English language data (@tesseract.js-data/eng, tessdata 4.0.0 best_int) | Apache-2.0 data, MIT package | https://github.com/tesseract-ocr/tessdata |
| Mermaid 12.0.0 (Mermaid to Image pages, and Notepad when a note has a diagram), bundling d3, dagre-d3-es, cytoscape, chevrotain, DOMPurify, KaTeX, marked, roughjs, dayjs, lodash-es, stylis, khroma, elkjs and others | MIT, ISC, BSD-3-Clause, Apache-2.0, Unlicense; DOMPurify used under Apache-2.0 (dual MPL-2.0 OR Apache-2.0); elkjs EPL-2.0, source at https://github.com/kieler/elkjs | https://github.com/mermaid-js/mermaid |
| TinyASR speech engine and models (Telegram Messenger; models trained mainly on YODAS v3, CC BY 3.0) with the Silero voice detector (Audio to Text pages only; downloaded when the site is built, see vite-plugins/speech-assets.ts) | Apache-2.0 (engine and models); MIT (Silero VAD) | https://github.com/dkaraush/tinyasr, https://github.com/snakers4/silero-vad |
| Kitten TTS 2 voices by KittenML (`nano` 4-bit and `mini` 8-bit ONNX models; one number type in `mini` changed from 64-bit to 32-bit so graphics chips can run it), run with ONNX Runtime Web (Text to Speech page only; downloaded when the site is built) | Apache-2.0 | https://huggingface.co/KittenML/kitten-tts-2-nano, https://huggingface.co/KittenML/kitten-tts-2-mini |
| Rasa voices (`vits_rasa_13`) by AI4Bharat, IIT Madras, from MatiasLin's ONNX export, weights stored as 8-bit numbers (`public/speech/voices-1/rasa-13.onnx`; Text to Speech page only: Bengali, Marathi, Tamil, Telugu, Punjabi) | CC BY 4.0 | https://huggingface.co/ai4bharat/vits_rasa_13, https://huggingface.co/MatiasLin/sherpa-onnx-vits-rasa-13 |
| uccharan 1.4.2 (how words are pronounced; Text to Speech page only), with data from CMUdict, misaki, Unicode CLDR, Google's Bengali lexicon and others, listed in its NOTICE | Apache-2.0; data BSD-2-Clause, BSD-3-Clause, Apache-2.0, Unicode-3.0, CC BY 4.0 | https://github.com/cB-Sigma/uccharan |
| BiRefNet-lite background model (ZhengPeng7/BiRefNet; 512 px ONNX export by studioludens and 1024 px export by onnx-community, weights stored as 16-bit) and U²-Net small (xuebinqin/U-2-Net; ONNX by BritishWerewolf), run with ONNX Runtime Web's WebGPU build (Remove Background page only) | MIT (BiRefNet, ONNX Runtime); Apache-2.0 (U²-Net) | https://github.com/ZhengPeng7/BiRefNet, https://github.com/xuebinqin/U-2-Net, https://github.com/microsoft/onnxruntime |
| gifuct-js 2.1.2 and gifenc 1.0.3 (Remove GIF Background page only); Mediabunny 1.61.3 (Remove Video Background page only) | MIT (gifuct-js, gifenc); MPL-2.0 (Mediabunny, used unmodified) | https://github.com/matt-way/gifuct-js, https://github.com/mattdesl/gifenc, https://github.com/Vanilagy/mediabunny |
| LAME 3.100 MP3 encoder (`public/vendor/wasm-media-encoders-0.7.0/mp3.wasm`, unmodified, loaded only when MP3 is picked on the Convert Audio page) with the wasm-media-encoders 0.7.0 loader (`WasmMediaEncoder.min.js`, unmodified) | LGPL-2.0-or-later (LAME); MIT (loader) | https://sourceforge.net/projects/lame/files/lame/3.100/ , https://github.com/arseneyr/wasm-media-encoders/tree/v0.7.0 |
| Inter typeface (@fontsource-variable/inter) | SIL Open Font License 1.1 | https://rsms.me/inter |
| Bangers typeface (@fontsource/bangers, WhatsApp Sticker Maker text) | SIL Open Font License 1.1 | https://github.com/googlefonts/bangers |
| Baloo 2 typeface (@fontsource-variable/baloo-2, WhatsApp Sticker Maker text) | SIL Open Font License 1.1 | https://github.com/EkType/Baloo2 |
| Kalam typeface (@fontsource/kalam, WhatsApp Sticker Maker text) | SIL Open Font License 1.1 | https://github.com/itfoundry/kalam |
| Teko typeface (@fontsource/teko, WhatsApp Sticker Maker text) | SIL Open Font License 1.1 | https://github.com/googlefonts/teko |
| Archify (generator and runtime of `public/architecture.html`) | MIT | https://github.com/tt-a1i/archify |
| JetBrains Mono typeface (embedded in `public/architecture.html`) | SIL Open Font License 1.1 | https://github.com/JetBrains/JetBrainsMono |

The command-line program, the `fizzdoc` library and the `fizzdoc-mcp` server also include, for image compression in Node (not shipped to the site):

| Component | License | Source |
|---|---|---|
| jSquash (@jsquash/jpeg, png, webp, resize) | Apache-2.0 | https://github.com/jamsinclair/jSquash |
| MozJPEG (compiled into @jsquash/jpeg) | IJG, BSD-3-Clause and zlib | https://github.com/mozilla/mozjpeg |
| libwebp (compiled into @jsquash/webp) | BSD-3-Clause | https://chromium.googlesource.com/webm/libwebp |
| ggwave (changed to run under the site's security policy) | MIT | https://github.com/ggerganov/ggwave |
| Squoosh PNG and resize codecs (Rust `png` and `resize` crates, compiled into @jsquash/png and @jsquash/resize) | Apache-2.0 (Squoosh); MIT or Apache-2.0 (crates) | https://github.com/GoogleChromeLabs/squoosh |

The full copyright notices and license texts ship with the site at [`/third-party-licenses.txt`](public/third-party-licenses.txt).

No AGPL components are included. Keep this table and that file in sync when adding an engine.

## Trademarks

PDF is an open standard (ISO 32000). Microsoft Word, Excel and PowerPoint are trademarks of Microsoft; Google Docs, Sheets and Slides are trademarks of Google; iPhone and Live Text are trademarks of Apple; iLovePDF, Smallpdf, Adobe Acrobat, PDF24 and Stirling-PDF belong to their respective owners. These names appear only to describe file formats and compatibility, or for comparison. Fizzdoc is an independent project and is not affiliated with, sponsored by or endorsed by any of them.
