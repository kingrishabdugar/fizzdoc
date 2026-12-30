<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/logo-dark.svg">
    <img src="docs/assets/logo-light.svg" width="300" alt="Fizzdoc">
  </picture>
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="docs/readme/README.hi.md">हिन्दी</a> ·
  <a href="docs/readme/README.bn.md">বাংলা</a> ·
  <a href="docs/readme/README.mr.md">मराठी</a> ·
  <a href="docs/readme/README.ta.md">தமிழ்</a> ·
  <a href="docs/readme/README.te.md">తెలుగు</a> ·
  <a href="docs/readme/README.ja.md">日本語</a> ·
  <a href="docs/readme/README.ko.md">한국어</a> ·
  <a href="docs/readme/README.zh-CN.md">简体中文</a> ·
  <a href="docs/readme/README.es.md">Español</a> ·
  <a href="docs/readme/README.pt.md">Português</a> ·
  <a href="docs/readme/README.fr.md">Français</a> ·
  <a href="docs/readme/README.de.md">Deutsch</a> ·
  <a href="docs/readme/README.it.md">Italiano</a> ·
  <a href="docs/readme/README.nl.md">Nederlands</a> ·
  <a href="docs/readme/README.pl.md">Polski</a> ·
  <a href="docs/readme/README.tr.md">Türkçe</a> ·
  <a href="docs/readme/README.id.md">Bahasa Indonesia</a> ·
  <a href="docs/readme/README.vi.md">Tiếng Việt</a>
</p>

<h1 align="center">Fizzdoc: free, private PDF, photo, audio and Office tools that never see your files</h1>

<p align="center">
  101 tools to compress, convert, edit, redact, merge, split, OCR and transcribe PDFs, photos, Office files, audio and video. They run entirely in your browser, so your files never leave your device.<br>
  <strong>No upload, no sign-up, no watermark, no limits. 20 languages.</strong>
</p>

<p align="center"><sub>Open source. Edits PDF text in the file’s own font, transcribes audio in 39 languages on your device, and never hands your files to anyone.</sub></p>

<p align="center">
  <a href="https://fizzdoc.com"><strong>Open Fizzdoc →</strong></a> &nbsp;·&nbsp;
  <a href="#all-tools"><strong>All tools</strong></a> &nbsp;·&nbsp;
  <a href="#how-it-works"><strong>How it works</strong></a> &nbsp;·&nbsp;
  <a href="CONTRIBUTING.md"><strong>Contribute</strong></a>
</p>

<p align="center">
  <a href="https://github.com/kingrishabdugar/fizzdoc/stargazers"><img src="https://img.shields.io/github/stars/kingrishabdugar/fizzdoc?style=flat-square&logo=github&label=stars&color=111827" alt="GitHub stars"></a>
  <a href="https://github.com/kingrishabdugar/fizzdoc/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/kingrishabdugar/fizzdoc/ci.yml?branch=main&style=flat-square&label=tests" alt="Tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-111827?style=flat-square" alt="Apache-2.0 license"></a>
  <a href="https://github.com/kingrishabdugar/fizzdoc/releases"><img src="https://img.shields.io/github/v/release/kingrishabdugar/fizzdoc?style=flat-square&color=111827" alt="Latest release"></a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/fizzdoc"><img src="https://img.shields.io/npm/v/fizzdoc?style=flat-square&logo=npm&label=npm&color=111827" alt="fizzdoc on npm"></a>
  <a href="https://pypi.org/project/fizzdoc/"><img src="https://img.shields.io/pypi/v/fizzdoc?style=flat-square&logo=pypi&logoColor=white&label=pypi&color=111827" alt="fizzdoc on PyPI"></a>
  <a href="https://www.npmjs.com/package/fizzdoc-mcp"><img src="https://img.shields.io/npm/v/fizzdoc-mcp?style=flat-square&logo=npm&label=fizzdoc-mcp&color=111827" alt="fizzdoc-mcp on npm"></a>
  <a href="https://snapcraft.io/fizzdoc"><img src="https://img.shields.io/snapcraft/v/fizzdoc/latest/stable?style=flat-square&logo=snapcraft&label=snap&color=111827" alt="fizzdoc on the Snap Store"></a>
  <a href="https://community.chocolatey.org/packages/fizzdoc"><img src="https://img.shields.io/chocolatey/v/fizzdoc?style=flat-square&logo=chocolatey&label=choco&color=111827" alt="fizzdoc on Chocolatey"></a>
  <a href="https://pypi.org/project/fizzdoc-mcp/"><img src="https://img.shields.io/pypi/v/fizzdoc-mcp?style=flat-square&logo=pypi&logoColor=white&label=pypi%20mcp&color=111827" alt="fizzdoc-mcp on PyPI"></a>
  <a href="https://www.npmjs.com/package/fizzdoc-mcp"><img src="https://img.shields.io/npm/dm/fizzdoc-mcp?style=flat-square&label=mcp%20downloads&color=111827" alt="fizzdoc-mcp monthly downloads"></a>
  <a href="https://github.com/kingrishabdugar/fizzdoc/pkgs/container/fizzdoc"><img src="https://img.shields.io/badge/docker-ghcr.io-111827?style=flat-square&logo=docker&logoColor=white" alt="Docker image on GitHub Container Registry"></a>
</p>

<p align="center">
  <a href="https://fizzdoc.com"><img src="docs/assets/hero.png" width="960" alt="Fizzdoc: private document tools in light and dark mode"></a>
</p>

---

## Why Fizzdoc

Most free online file tools ask you to upload your contract, payslip, bank statement, passport photo or voice recording to someone else's server. **Fizzdoc doesn't have a server to upload to.** Everything runs inside your browser tab with WebAssembly and JavaScript, and the page's Content Security Policy blocks it from connecting to any other site. You can check it yourself in the Network tab.

| What you get | |
|---|---|
| **Your file stays on your device** | No upload endpoint exists, and the CSP blocks connections to any other site |
| **101 tools in one place** | PDF, Word, Excel, PowerPoint, images, audio, video, JSON and Mermaid |
| **Edit PDF text in its own font** | Changed lines are rewritten inside the PDF with its embedded font, size and colour |
| **Speech to text on the device** | 39 languages, words as they are heard, and a time estimate for your device: TXT, SRT or VTT, offline after a one-time download per language |
| **Free forever** | No account, no daily limits, no watermark, no premium tier |
| **20 languages** | Including Hindi, Chinese, Korean, Japanese and Spanish |
| **Nothing to install** | Any modern browser, on phones too |
| **Your tools first** | Pin the tools you use; pinned and recently used tools open from the top of the home page (kept in your browser only) |
| **Works with the internet off** | Open a tool once, then turn off Wi-Fi or mobile data: it keeps working, an easy way to check that nothing is uploaded |
| **Open source** | Apache-2.0, every line on GitHub |

<p align="center">
  <img src="docs/assets/demo.gif" width="860" alt="Fizzdoc demo: compress, edit PDF text, select text in a photo with OCR, Hindi interface, dark mode">
</p>

## See it in action

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>Edit PDF text in place</strong><br>
      <sub>Click any text and type. The line is rewritten in the PDF’s own font when it has those letters, and nothing is uploaded.</sub><br><br>
      <a href="https://fizzdoc.com/edit-pdf/"><img src="docs/assets/edit.gif" alt="Editing PDF text directly on the page" width="100%"></a>
    </td>
    <td width="50%" valign="top">
      <strong>Copy text from any photo</strong><br>
      <sub>On-device OCR with Live Text-style selection, right on the image.</sub><br><br>
      <a href="https://fizzdoc.com/image-to-text/"><img src="docs/assets/ocr.gif" alt="Selecting recognized text on an image" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>Merge, reorder, done</strong><br>
      <sub>Drag to reorder. Forms and links survive; anything that can't is reported.</sub><br><br>
      <a href="https://fizzdoc.com/merge-pdf/"><img src="docs/assets/merge.gif" alt="Merging and reordering PDFs" width="100%"></a>
    </td>
    <td width="50%" valign="top">
      <strong>20 languages</strong><br>
      <sub>Every page, tool and error message, from Hindi and Tamil to German, Vietnamese and Japanese.</sub><br><br>
      <a href="https://fizzdoc.com/hi/"><img src="docs/assets/lang.gif" alt="Fizzdoc in Hindi, Spanish, Tamil, German, Bengali and Vietnamese" width="100%"></a>
    </td>
  </tr>
</table>

## Popular tasks

| I want to… | Use |
|---|---|
| Get a photo or signature **under 20 / 50 / 100 KB** for an exam, job or government form | [Compress image to 20 KB](https://fizzdoc.com/compress-image-to-20kb/) · [50 KB](https://fizzdoc.com/compress-image-to-50kb/) · [100 KB](https://fizzdoc.com/compress-image-to-100kb/) |
| **Compress images without losing quality**, JPG, PNG or WebP, in bulk | [Compress Image](https://fizzdoc.com/compress-image/) |
| **Cut an MP3**, trim a song or make a ringtone, with no quality loss | [Cut & Split Audio](https://fizzdoc.com/split-audio/) |
| **Join MP3, M4A, OPUS or WAV** files or voice notes into one track | [Merge Audio](https://fizzdoc.com/merge-audio/) |
| **Turn a WAV, WhatsApp voice note (OPUS), OGG or FLAC into M4A or MP3** | [Convert Audio](https://fizzdoc.com/convert-audio/) |
| **Turn a recording, voice note or video into text**, privately | [Audio to Text](https://fizzdoc.com/audio-to-text/) |
| **Make SRT subtitles** for a video, without uploading it | [Subtitle Generator](https://fizzdoc.com/subtitle-generator/) |
| **Cut, compress or join videos**, shrink one to 16 MB for WhatsApp, or make it 9:16 for Reels | [Video Editor](https://fizzdoc.com/video-editor/) · [Compress Video](https://fizzdoc.com/compress-video/) · [Merge Videos](https://fizzdoc.com/merge-videos/) · [Video for Reels](https://fizzdoc.com/video-for-reels/) |
| **Add text, music, filters or a voice-over** to a video | [Add Text](https://fizzdoc.com/add-text-to-video/) · [Add Music](https://fizzdoc.com/add-music-to-video/) · [Filters & Effects](https://fizzdoc.com/video-filters-effects/) · [Voice-over](https://fizzdoc.com/video-voiceover/) |
| **Reduce PDF size** for email or an upload portal | [Compress PDF](https://fizzdoc.com/compress-pdf/) |
| **Edit text** in a PDF, or **black out** personal details for good | [Edit PDF](https://fizzdoc.com/edit-pdf/) · [Redact PDF](https://fizzdoc.com/redact-pdf/) |
| Turn a PDF into an **editable Word** file, or Word into PDF | [PDF to Word](https://fizzdoc.com/pdf-to-word/) · [Word to PDF](https://fizzdoc.com/word-to-pdf/) |
| **Remove the password** from a bank statement, or add one | [Unlock PDF](https://fizzdoc.com/unlock-pdf/) · [Protect PDF](https://fizzdoc.com/protect-pdf/) |
| **Send files between two devices**, phone to laptop or Android to iPhone, paired by QR code or sound, with no server and no app | [FizzDrop](https://fizzdoc.com/drop/) |
| **Remove the background** from a photo, or put white, a colour, a blur or another photo behind, at full resolution | [Remove Background](https://fizzdoc.com/remove-background/) · [White background](https://fizzdoc.com/make-background-white/) · [Blur background](https://fizzdoc.com/blur-background/) |
| **Edit a photo**: crop it square or to story size, fix the light and colour, remove the background, add a look, text or emoji | [Photo Editor](https://fizzdoc.com/photo-editor/) |
| **Make a collage** of 2 to 9 photos for a post, a story or an A4 print | [Collage Maker](https://fizzdoc.com/collage-maker/) |
| **See and remove the location**, camera and date hidden in a photo, or hide part of a picture | [EXIF Viewer & Remover](https://fizzdoc.com/exif-viewer-remover/) · [Redact Image](https://fizzdoc.com/redact-image/) |
| Make a **passport, visa or ID photo** (35 × 45 mm or 2 × 2 in) with a white background, or a 4 × 6 print sheet | [Passport & ID Photo Maker](https://fizzdoc.com/passport-photo-maker/) |
| **Copy text** from a scanned PDF, a photo or a screenshot | [OCR PDF](https://fizzdoc.com/ocr-pdf/) · [Image to Text](https://fizzdoc.com/image-to-text/) |
| Combine **photos or screenshots into one PDF** | [JPG to PDF](https://fizzdoc.com/jpg-to-pdf/) · [PNG to PDF](https://fizzdoc.com/png-to-pdf/) |
| **Scan paper to PDF** with your phone camera: straight, clean pages in one file | [Document Scanner](https://fizzdoc.com/document-scanner/) |
| Convert **everyday formats**: PNG ↔ JPG, WebP → JPG, Excel ↔ CSV | [Convert Image](https://fizzdoc.com/convert-image/) · [Excel to CSV](https://fizzdoc.com/excel-to-csv/) · [CSV to Excel](https://fizzdoc.com/csv-to-excel/) |
| Turn a spreadsheet into **JSON for an API**, or open JSON in Excel | [Excel to JSON](https://fizzdoc.com/excel-to-json/) · [JSON to Excel](https://fizzdoc.com/json-to-excel/) |
| Export a **Mermaid diagram as PNG or SVG** for slides, docs or a README | [Mermaid to PNG](https://fizzdoc.com/mermaid-to-png/) · [Mermaid to SVG](https://fizzdoc.com/mermaid-to-svg/) |
| **Remove hidden author and company names** before sharing an Office file or PDF | [Word](https://fizzdoc.com/remove-word-metadata/) · [Excel](https://fizzdoc.com/remove-excel-metadata/) · [PowerPoint](https://fizzdoc.com/remove-powerpoint-metadata/) · [PDF](https://fizzdoc.com/remove-pdf-metadata/) |

## All tools

| Format | Tools |
|---|---|
| **PDF** | [Open any file](https://fizzdoc.com/view/) (a quick viewer for PDF, Word, Excel, images and text) · [Edit PDF](https://fizzdoc.com/edit-pdf/) (change text in place, in the PDF’s own font) · [Sign](https://fizzdoc.com/sign-pdf/) (draw or type your signature) · [Redact](https://fizzdoc.com/redact-pdf/) (black out text for good) · [Compress](https://fizzdoc.com/compress-pdf/) · [Merge](https://fizzdoc.com/merge-pdf/) · [Split](https://fizzdoc.com/split-pdf/) · [Extract pages](https://fizzdoc.com/extract-pdf-pages/) · [Reorder pages](https://fizzdoc.com/reorder-pdf-pages/) · [Rotate](https://fizzdoc.com/rotate-pdf/) · [Delete pages](https://fizzdoc.com/delete-pdf-pages/) · [Page numbers](https://fizzdoc.com/add-page-numbers-to-pdf/) · [Watermark](https://fizzdoc.com/watermark-pdf/) · [Unlock](https://fizzdoc.com/unlock-pdf/) (incl. [Aadhaar](https://fizzdoc.com/unlock-aadhaar-pdf/), [e-PAN](https://fizzdoc.com/unlock-pan-card-pdf/), [bank statements](https://fizzdoc.com/unlock-bank-statement-pdf/), [ITR-V](https://fizzdoc.com/unlock-itr-pdf/)) · [Protect (AES-256)](https://fizzdoc.com/protect-pdf/) · [Remove metadata](https://fizzdoc.com/remove-pdf-metadata/) · [OCR](https://fizzdoc.com/ocr-pdf/) · [PDF → Scanned PDF](https://fizzdoc.com/pdf-to-scanned-pdf/) · [Document Scanner](https://fizzdoc.com/document-scanner/) (phone camera to a clean PDF) |
| **PDF conversions** | [PDF → Word](https://fizzdoc.com/pdf-to-word/) · [PDF → PowerPoint](https://fizzdoc.com/pdf-to-powerpoint/) · [PDF → JPG](https://fizzdoc.com/pdf-to-jpg/) · [PDF → PNG](https://fizzdoc.com/pdf-to-png/) · [PDF → Text](https://fizzdoc.com/pdf-to-text/) · [PDF → Markdown](https://fizzdoc.com/pdf-to-markdown/) · [JPG → PDF](https://fizzdoc.com/jpg-to-pdf/) · [PNG → PDF](https://fizzdoc.com/png-to-pdf/) · [Text → PDF](https://fizzdoc.com/text-to-pdf/) · [Markdown → PDF](https://fizzdoc.com/markdown-to-pdf/) |
| **Word** | [Notepad](https://fizzdoc.com/notepad/) (plain text or Markdown with a live preview, checklists, tables and Mermaid diagrams; saved in your browser; .md, .txt, .html or PDF) · [Word → PDF](https://fizzdoc.com/word-to-pdf/) · [Word → HTML](https://fizzdoc.com/word-to-html/) · [Word → Markdown](https://fizzdoc.com/word-to-markdown/) · [Compress](https://fizzdoc.com/compress-word/) · [Remove metadata](https://fizzdoc.com/remove-word-metadata/) · [Extract images](https://fizzdoc.com/extract-images-from-word/) |
| **Excel** | [Excel → PDF](https://fizzdoc.com/excel-to-pdf/) · [Excel → CSV](https://fizzdoc.com/excel-to-csv/) · [CSV → Excel](https://fizzdoc.com/csv-to-excel/) · [Excel → JSON](https://fizzdoc.com/excel-to-json/) · [JSON → Excel](https://fizzdoc.com/json-to-excel/) · [Compress](https://fizzdoc.com/compress-excel/) · [Remove metadata](https://fizzdoc.com/remove-excel-metadata/) · [Extract images](https://fizzdoc.com/extract-images-from-excel/) |
| **PowerPoint** | [Compress](https://fizzdoc.com/compress-powerpoint/) · [Remove metadata](https://fizzdoc.com/remove-powerpoint-metadata/) · [Extract images](https://fizzdoc.com/extract-images-from-powerpoint/) |
| **Images** | [QR Code Generator](https://fizzdoc.com/qr-code-generator/) (logo, colours, frames; for [UPI](https://fizzdoc.com/upi-qr-code-generator/), [Wi-Fi](https://fizzdoc.com/wifi-qr-code-generator/), [WhatsApp](https://fizzdoc.com/whatsapp-qr-code-generator/), [contact cards](https://fizzdoc.com/vcard-qr-code-generator/); never expires) · [QR & Barcode Scanner](https://fizzdoc.com/qr-code-scanner/) (camera, photo or screenshot, offline) · [Remove background](https://fizzdoc.com/remove-background/) (AI on your device, full resolution) · [White background](https://fizzdoc.com/make-background-white/) · [Blur background](https://fizzdoc.com/blur-background/) · [Remove GIF background](https://fizzdoc.com/remove-gif-background/) · [Remove video background](https://fizzdoc.com/remove-video-background/) (no green screen, sound kept) · [WhatsApp sticker maker](https://fizzdoc.com/whatsapp-sticker-maker/) (text in fun fonts and emoji you drag into place) · [Photo editor](https://fizzdoc.com/photo-editor/) (crop to square or story size, turn, light and colour, looks, text and emoji) · [Collage maker](https://fizzdoc.com/collage-maker/) (2 to 9 photos, square, story or A4) · [Passport & ID photo maker](https://fizzdoc.com/passport-photo-maker/) (35×45 mm, 2×2 in, white background, 300 DPI 4×6/A4 sheet, KB limit) · [Compress](https://fizzdoc.com/compress-image/) (to [20 KB](https://fizzdoc.com/compress-image-to-20kb/), [50 KB](https://fizzdoc.com/compress-image-to-50kb/), [100 KB](https://fizzdoc.com/compress-image-to-100kb/) for forms) · [Resize](https://fizzdoc.com/resize-image/) (larger or smaller) · [Convert](https://fizzdoc.com/convert-image/) · [PNG → JPG](https://fizzdoc.com/png-to-jpg/) · [JPG → PNG](https://fizzdoc.com/jpg-to-png/) · [WebP → JPG](https://fizzdoc.com/webp-to-jpg/) · [JPG → WebP](https://fizzdoc.com/jpg-to-webp/) · [Image → Text](https://fizzdoc.com/image-to-text/) (select text right on the photo, like Live Text) · [Mermaid → PNG](https://fizzdoc.com/mermaid-to-png/) · [Mermaid → SVG](https://fizzdoc.com/mermaid-to-svg/) (diagrams from code, with a preview and ready-to-use examples) · [Passport & ID Photo Maker](https://fizzdoc.com/passport-photo-maker/) (35 × 45 mm, 2 × 2 in, print sheets) · [EXIF Viewer & Remover](https://fizzdoc.com/exif-viewer-remover/) (GPS, camera, date) · [Redact Image](https://fizzdoc.com/redact-image/) (black box or blur) |
| **Audio** | [Cut & Split Audio](https://fizzdoc.com/split-audio/) (trim or split an MP3/M4A on a waveform, preview every part) · [Merge Audio](https://fizzdoc.com/merge-audio/) (listen before you download). No re-encoding, so no quality loss · [Convert Audio](https://fizzdoc.com/convert-audio/) (WAV, OPUS, OGG, WebM or FLAC to M4A or MP3) · [Audio to Text](https://fizzdoc.com/audio-to-text/) · [MP3 to Text](https://fizzdoc.com/mp3-to-text/) · [Video to Text](https://fizzdoc.com/video-to-text/) · [Subtitle Generator](https://fizzdoc.com/subtitle-generator/) (SRT/VTT): speech to text in 39 languages, running on your device; each language downloads once, then works offline |
| **Video** | [Video Editor](https://fizzdoc.com/video-editor/) (cut, mute, louder, rotate) · [Compress Video](https://fizzdoc.com/compress-video/) (16 MB for WhatsApp) · [Extract Audio](https://fizzdoc.com/extract-audio-from-video/) · [Merge Videos](https://fizzdoc.com/merge-videos/) (speed, reverse) · [Video for Reels](https://fizzdoc.com/video-for-reels/) (9:16, 1:1, 4:5) · [Add Text](https://fizzdoc.com/add-text-to-video/) · [Add Music](https://fizzdoc.com/add-music-to-video/) · [Filters & Effects](https://fizzdoc.com/video-filters-effects/) (stickers, picture in picture) · [Voice-over](https://fizzdoc.com/video-voiceover/) (voice changer) |

**Google Docs, Sheets and Slides** work too: download as .docx / .xlsx / .pptx and use the matching tool. Nothing is sent to Google.

**Languages:** English · हिन्दी · বাংলা · मराठी · தமிழ் · తెలుగు · Español · Português · Français · Deutsch · Italiano · Nederlands · Polski · Türkçe · Bahasa Indonesia · Tiếng Việt · 日本語 · 한국어 · 简体中文 · [add yours](CONTRIBUTING.md#-translate-fizzdoc-no-coding-needed).

## Command line and library

The PDF, audio, Office and metadata tools also come as a `fizzdoc` command and library that run on your own computer, offline.

```sh
npm install -g fizzdoc        # or: pip install fizzdoc
fizzdoc merge a.pdf b.pdf -o both.pdf
fizzdoc unlock locked.pdf --password secret
fizzdoc mcp                   # the same tools as an MCP server for AI agents
```

| Where | Install |
|---|---|
| [npm](https://www.npmjs.com/package/fizzdoc) | `npm install -g fizzdoc` |
| [PyPI](https://pypi.org/project/fizzdoc/) | `pip install fizzdoc` |
| [Snap Store](https://snapcraft.io/fizzdoc) | `sudo snap install fizzdoc` |
| Arch (AUR) | `yay -S fizzdoc-bin` |
| Debian, Ubuntu (apt) | `curl -1sLf https://dl.cloudsmith.io/public/fizzdoc/fizzdoc/setup.deb.sh \| sudo -E bash` then `sudo apt install fizzdoc` |
| Fedora, RHEL (dnf) | `curl -1sLf https://dl.cloudsmith.io/public/fizzdoc/fizzdoc/setup.rpm.sh \| sudo -E bash` then `sudo dnf install fizzdoc` |
| [Chocolatey](https://community.chocolatey.org/packages/fizzdoc) | `choco install fizzdoc` (also adds the `fizzdoc-mcp` command) |
| Scoop | `scoop install https://github.com/kingrishabdugar/fizzdoc/releases/latest/download/fizzdoc.json` |
| [GitHub Releases](https://github.com/kingrishabdugar/fizzdoc/releases/latest) | Single file for Windows, macOS and Linux, plus `.deb` and `.rpm` |
| [Docker](#self-host-in-30-seconds) | The whole website: `docker run -p 8080:8080 ghcr.io/kingrishabdugar/fizzdoc` |
| winget | Submitted, waiting for the store's review |

See [cli/README.md](cli/README.md).

## Use it from AI agents (MCP)

Fizzdoc also runs as a local [MCP](https://modelcontextprotocol.io) server, so Claude Code, Codex, Claude Desktop, Cursor and other AI agents can merge, split, rotate, protect or unlock PDFs and trim, split or join MP3/M4A **on your machine**, with nothing uploaded.

It's published on npm as [`fizzdoc-mcp`](https://www.npmjs.com/package/fizzdoc-mcp). The tools:

- **PDF:** merge, split, extract, reorder, delete and rotate pages, add or remove a password, remove hidden metadata, page count
- **Audio:** trim, split and join MP3/M4A without re-encoding
- **More PDF:** PDF to text or Markdown, page numbers, text watermark, JPG/PNG to PDF
- **Office:** Word to Markdown or HTML, Excel to CSV or JSON (and back), pull out embedded images, remove author, company and other hidden metadata
- **Compress:** PDFs, Word/Excel/PowerPoint files and images, including a photo under a size in KB for a form
- **Photos and QR:** resize or convert JPG, PNG and WebP, remove GPS and camera data from JPG photos without re-encoding, make a QR code as SVG

```sh
claude mcp add fizzdoc -- npx -y fizzdoc-mcp
```

On Windows, use `claude mcp add fizzdoc -- cmd /c npx -y fizzdoc-mcp`. Setup for Codex and other clients, including `codex mcp add fizzdoc -- npx -y fizzdoc-mcp`, and the full tool list: [mcp/README.md](mcp/README.md). More image tools are on the way ([#61](https://github.com/kingrishabdugar/fizzdoc/issues/61)).

**Agent skill:** [skills/fizzdoc/SKILL.md](skills/fizzdoc/SKILL.md) tells an agent which tool fits which request, and which fizzdoc.com page to suggest for everything else. Install it with `npx skills add kingrishabdugar/fizzdoc`, or copy the folder into your agent's skills folder (for example `~/.claude/skills/fizzdoc` or `~/.codex/skills/fizzdoc`).

## Private by design: verify it yourself

Safe for bank statements, ID cards, payslips, medical records and client files, because:

- **No uploads, ever.** There is no upload endpoint and no backend that could receive a file.
- **The browser enforces it.** Every page ships a Content Security Policy (`connect-src 'self'`) that blocks connections to any other site. The one deliberate exception is [FizzDrop](https://fizzdoc.com/drop/): when you pair two devices, it sends what you choose directly between them (WebRTC, encrypted), with no server in between.
- **No account, no cookies, no analytics, no ads, no trackers.** The only things stored are your theme and whether you've seen the language tip.
- **Nothing is kept.** Close the tab and your file, passwords and results are gone.

Check it yourself:

1. Open any tool, then your browser's developer tools → **Network**.
2. Run a job.
3. You'll see the app's own files load, and **no request carrying your document**.

The test suite does the same in real Chromium on every commit: it runs real jobs (merge, edit, OCR and more) and fails if any request goes to another origin; the merge test also fails on any request that isn't a plain `GET` or that carries a body. The core PDF jobs (merge, split, rotate, delete, protect, unlock) run qpdf in a disposable Web Worker that is terminated afterwards, taking your file, passwords and memory with it.

### Your PDF stays intact

Most browser PDF tools copy pages with a library that silently drops bookmarks, forms and links. Fizzdoc's core PDF tools use [qpdf](https://github.com/qpdf/qpdf) compiled to WebAssembly, which rewrites the document structure instead:

| | Merge | Split / delete | Rotate |
|---|---|---|---|
| Form fields | ✅ from every file | ✅ removed cleanly with their pages | ✅ |
| Internal links | ✅ retargeted | ✅ | ✅ |
| Bookmarks | ✅ first file · ⚠️ warns for later files | ✅ · ⚠️ warns if a target page was removed | ✅ |
| Page quality | Lossless | Lossless | Lossless |

When something genuinely can't be carried over (a digital signature, accessibility tags), Fizzdoc **tells you** instead of dropping it silently.

## How it works

<p align="center">
  <a href="https://fizzdoc.com/architecture.html">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture-dark.png">
      <img src="docs/assets/architecture-light.png" width="900" alt="Fizzdoc architecture: a build step prerenders static pages to Cloudflare Pages; a service worker keeps an offline copy; in the browser tab, the page controller hands files to the qpdf worker, pdf.js / pdf-lib / fflate, the OCR engine and the speech worker, and the result is saved straight back to the visitor's device">
    </picture>
  </a>
</p>

- **Static site, zero backend.** Nothing to scale, nothing to breach, nothing to pay for.
- **Lazy engines.** First load is about 15 KB of gzipped app code; each engine, including the speech model, downloads only when a tool needs it.
- **One registry drives everything.** Add a tool in `src/site.ts` and its page, SEO tags, sitemap entry and footer link appear in all 20 languages.

Explore the interactive [architecture map](https://fizzdoc.com/architecture.html) or read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## FAQ

<details>
<summary><strong>Is it really private? How can I check?</strong></summary>

Yes. There is no server that receives files: the site is static, and every page ships a Content Security Policy that only allows connections to its own origin. Open DevTools → Network, run any tool, and you'll see no request carrying your document. The test suite fails if one ever appears.
</details>

<details>
<summary><strong>Is it really free forever? What's the catch?</strong></summary>

There isn't one. Your browser does the work, so Fizzdoc is just static files that cost almost nothing to host. There are no servers to pay for. No account, no daily limit, no watermark, no ads, no premium tier. And it's open source under Apache-2.0, so anyone can run their own copy.
</details>

<details>
<summary><strong>Is it a free alternative to iLovePDF, Smallpdf, remove.bg or TinyPNG?</strong></summary>

It does the same everyday jobs, free and without uploading your files. There's a page for each, listing the Fizzdoc tools for the jobs people usually go there for: [iLovePDF](https://fizzdoc.com/ilovepdf-alternative/) · [Smallpdf](https://fizzdoc.com/smallpdf-alternative/) · [Adobe Acrobat online](https://fizzdoc.com/adobe-acrobat-online-alternative/) · [PDF24](https://fizzdoc.com/pdf24-alternative/) · [Sejda](https://fizzdoc.com/sejda-alternative/) · [remove.bg](https://fizzdoc.com/remove-bg-alternative/) · [Pixelcut](https://fizzdoc.com/pixelcut-alternative/) · [Photoroom](https://fizzdoc.com/photoroom-alternative/) · [iLoveIMG](https://fizzdoc.com/iloveimg-alternative/) · [TinyPNG](https://fizzdoc.com/tinypng-alternative/) · [CloudConvert](https://fizzdoc.com/cloudconvert-alternative/) · [MP3Cut](https://fizzdoc.com/mp3cut-alternative/). Fizzdoc is independent and not affiliated with any of them; the names belong to their owners.
</details>

<details>
<summary><strong>Does it work offline or on a phone?</strong></summary>

It works in any modern browser on phones, tablets and desktops. Open a tool once while online and it keeps working with Wi-Fi or mobile data turned off. You can also install it as an app: the install button in the header on Chrome and Edge, or Share → Add to Home Screen on iPhone and iPad. Audio to Text, OCR and Remove Background need one online run to download their model, then work offline too.
</details>

<details>
<summary><strong>What doesn't it do (yet)?</strong></summary>

OCR is English-only for now, speech to text hears one language at a time and makes more mistakes with background noise, strong accents and rare names, audio is cut and joined without re-encoding only for MP3, M4A, OPUS and WAV (Convert Audio turns WAV, OPUS, OGG, WebM and FLAC into MP3 or M4A), and PowerPoint → PDF and legacy .doc/.xls/.ppt aren't supported. Edit PDF can only use letters the PDF's font already contains; other lines are covered and redrawn in a standard font, so to hide text for good use [Redact PDF](https://fizzdoc.com/redact-pdf/). See the roadmap below.
</details>

## Self-host in 30 seconds

Fizzdoc is a static site with no backend, so the image is just nginx serving the built files. Every tool, AI model and engine is inside the image: nothing is fetched from a CDN, so it also works on an offline or air-gapped network.

```sh
docker run -d -p 8080:8080 --name fizzdoc ghcr.io/kingrishabdugar/fizzdoc
```

Or with Compose ([docker-compose.yml](docker-compose.yml)):

```sh
docker compose up -d   # http://localhost:8080
```

## Run it locally

<a href="https://codespaces.new/kingrishabdugar/fizzdoc"><img src="https://github.com/codespaces/badge.svg" alt="Open in GitHub Codespaces" height="32"></a>

Or on your machine:

```sh
git clone https://github.com/kingrishabdugar/fizzdoc.git
cd fizzdoc
npm install
npm run dev          # http://localhost:5173
```

```sh
npm run check        # typecheck + unit tests
npm run test:e2e     # production build + real-browser tests
npm run build        # static site in dist/, deploy anywhere
```

Requires Node 22+. Deploys as plain static files to Cloudflare Pages, Netlify, GitHub Pages or any web server.

## Contributing

Fizzdoc is built to be easy to contribute to: **you don't need to know anything about PDFs to help**.

- **Translate**: add or improve a language by editing one JSON file. [How →](CONTRIBUTING.md#-translate-fizzdoc-no-coding-needed)
- **Add a tool**: a new tool is one registry entry, one engine function and a test. [How →](CONTRIBUTING.md#-add-a-new-tool)
- **Good first issues**: issues labelled [`good first issue`](https://github.com/kingrishabdugar/fizzdoc/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) are scoped and ready to pick up, all year round. [Guidelines →](CONTRIBUTING.md#-hacktoberfest-and-good-first-issues)
- **Ideas**: open a [feature request](https://github.com/kingrishabdugar/fizzdoc/issues/new/choose) for the tool you wish existed.
- **Questions**: ask in [Discussions Q&A](https://github.com/kingrishabdugar/fizzdoc/discussions/categories/q-a), or share how you use Fizzdoc in [Show and tell](https://github.com/kingrishabdugar/fizzdoc/discussions/categories/show-and-tell).

Read [CONTRIBUTING.md](CONTRIBUTING.md) to get started. First-time contributors are very welcome.

## Roadmap

- [x] Sign PDF (draw or type a signature)
- [ ] Page thumbnails with drag-and-drop reordering
- [ ] OCR in more languages, downloaded on demand
- [ ] Layout-faithful PDF → Word (tables, columns, images)
- [ ] Fill PDF forms
- [ ] More audio formats (WebM, FLAC) and conversion to MP3 or M4A
- [ ] More tools in the MCP server: OCR, redact ([#61](https://github.com/kingrishabdugar/fizzdoc/issues/61))

Vote with a 👍 on the [issues](https://github.com/kingrishabdugar/fizzdoc/issues) you want most.

## Support the project

If Fizzdoc saved you from uploading something private, **[give it a star](https://github.com/kingrishabdugar/fizzdoc)**. It's the single best way to help more people find a private alternative.

<a href="https://star-history.com/#kingrishabdugar/fizzdoc&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=kingrishabdugar/fizzdoc&type=Date&theme=dark&v=2">
    <img alt="Star history" src="https://api.star-history.com/svg?repos=kingrishabdugar/fizzdoc&type=Date&v=2" width="600">
  </picture>
</a>

### Contributors

<a href="https://github.com/kingrishabdugar/fizzdoc/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=kingrishabdugar/fizzdoc" alt="Contributors">
</a>

## Where Fizzdoc is listed

- [Awesome PWA](https://github.com/hemanth/awesome-pwa): installable web apps
- [Tesseract OCR documentation](https://tesseract-ocr.github.io/tessdoc/User-Projects-%E2%80%93-3rdParty.html): third-party projects, under PDF to searchable PDF
- [Up For Grabs](https://up-for-grabs.net/#/filters?names=fizzdoc): open-source projects with issues for new contributors
- [SaaSHub](https://www.saashub.com/fizzdoc): software directory, under PDF Tools
- MCP server: the [official MCP Registry](https://registry.modelcontextprotocol.io/v0/servers?search=io.github.kingrishabdugar/fizzdoc), [Glama](https://glama.ai/mcp/servers/kingrishabdugar/fizzdoc), [Serverdex](https://serverdex.io/server/io-github-kingrishabdugar-fizzdoc), [Agent Native Registry](https://agentnativeregistry.com/tools/fizzdoc), [mcpservers.org](https://mcpservers.org/servers/github-com-kingrishabdugar-fizzdoc-tree-main-mcp) and [npm](https://www.npmjs.com/package/fizzdoc-mcp)

## Credits

Fizzdoc would not exist without these open-source projects and the people who maintain them:

| Project | What it does in Fizzdoc | By |
|---|---|---|
| [qpdf](https://github.com/qpdf/qpdf) | Merge, split, rotate, encrypt and decrypt PDFs losslessly | [@jberkenbilt](https://github.com/jberkenbilt) and the qpdf contributors |
| [qpdf-wasm](https://github.com/neslinesli93/qpdf-wasm) | qpdf compiled to WebAssembly | [@neslinesli93](https://github.com/neslinesli93) |
| [pdf.js](https://github.com/mozilla/pdf.js) | Renders pages, extracts text, powers the editor | [Mozilla](https://github.com/mozilla) and contributors |
| [pdf-lib](https://github.com/Hopding/pdf-lib) | Writes and edits PDFs, stamps, the OCR text layer | [@Hopding](https://github.com/Hopding) |
| [Tesseract](https://github.com/tesseract-ocr/tesseract) and [tesseract.js](https://github.com/naptha/tesseract.js) | Text recognition, compiled to WebAssembly | [tesseract-ocr](https://github.com/tesseract-ocr) and [naptha](https://github.com/naptha) |
| [BiRefNet](https://github.com/ZhengPeng7/BiRefNet) | The AI model that removes backgrounds (BiRefNet-lite: 512 px export by [studioludens](https://huggingface.co/studioludens/birefnet-lite-512), 1024 px export for “Sharper edges” by [onnx-community](https://huggingface.co/onnx-community/BiRefNet_lite-ONNX)) | [@ZhengPeng7](https://github.com/ZhengPeng7) and co-authors |
| [U²-Net](https://github.com/xuebinqin/U-2-Net) | The light background model for phones with little memory | [@xuebinqin](https://github.com/xuebinqin) |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) | Runs the AI models in the browser, on the GPU (WebGPU) or CPU | [Microsoft](https://github.com/microsoft) and contributors |
| [gifuct-js](https://github.com/matt-way/gifuct-js) and [gifenc](https://github.com/mattdesl/gifenc) | Read and write animated GIFs for GIF background removal | [@matt-way](https://github.com/matt-way) and [@mattdesl](https://github.com/mattdesl) |
| [Mediabunny](https://github.com/Vanilagy/mediabunny) | Reads and writes videos for video background removal, keeping the sound | [@Vanilagy](https://github.com/Vanilagy) |
| [TinyASR](https://github.com/dkaraush/tinyasr) | Speech to text, on the device | [dkaraush](https://github.com/dkaraush) and contributors |
| [fflate](https://github.com/101arrowz/fflate) | Reads and writes Word, Excel, PowerPoint and ZIP files | [@101arrowz](https://github.com/101arrowz) |
| [ggwave](https://github.com/ggerganov/ggwave) | Carries FizzDrop's connection code as sound | [@ggerganov](https://github.com/ggerganov) |
| [Inter](https://github.com/rsms/inter) | The typeface | [@rsms](https://github.com/rsms) |
| [Bangers](https://github.com/googlefonts/bangers), [Baloo 2](https://github.com/EkType/Baloo2), [Kalam](https://github.com/itfoundry/kalam) and [Teko](https://github.com/googlefonts/teko) | The sticker text styles, with Hindi letters in Baloo 2, Kalam and Teko | Vernon Adams, [Ek Type](https://github.com/EkType) and [Indian Type Foundry](https://github.com/itfoundry) |
| [Archify](https://github.com/tt-a1i/archify) | Generates the interactive architecture map | [@tt-a1i](https://github.com/tt-a1i) |

The coffee photo in the examples is by Rachel Michetti, courtesy of Pikolo Espresso Bar (CC0).

Built and tested with [Vite](https://github.com/vitejs/vite), [TypeScript](https://github.com/microsoft/TypeScript), [Vitest](https://github.com/vitest-dev/vitest) and [Playwright](https://github.com/microsoft/playwright). Full license details are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## About the author

Fizzdoc is designed and built by **[Rishab Dugar](https://rishabdugarjain.in)**, a Senior Data Scientist in Bengaluru working on AI systems and production data platforms.
It started from a simple frustration: why should a payslip or a passport scan travel to someone else's server just to be merged or compressed? (How it was built: [Independent work](#independent-work).)

<p>
  <a href="https://rishabdugarjain.in"><img src="https://img.shields.io/badge/Website-rishabdugarjain.in-111111?style=for-the-badge" alt="rishabdugarjain.in"></a>
  <a href="https://github.com/kingrishabdugar"><img src="https://img.shields.io/badge/GitHub-kingrishabdugar-181717?style=for-the-badge&logo=github" alt="GitHub @kingrishabdugar"></a>
</p>

## Independent work

Fizzdoc was designed and built independently by Rishab Dugar, from scratch, after researching how document processing can run entirely in a browser without a server. It is not affiliated with, endorsed by, or derived from any other PDF or document service.

Any resemblance to other products is coincidental. Tools in this category solve the same everyday tasks (merge, split, compress, convert), and Fizzdoc deliberately builds on the best open technologies available for each job, so some overlap in features or wording is natural:

- **PDF structure** (merge, split, rotate, encrypt): [qpdf](https://github.com/qpdf/qpdf) compiled to WebAssembly with Emscripten, run in a disposable Web Worker with files mounted through `WORKERFS`
- **Rendering and text extraction:** Mozilla [pdf.js](https://github.com/mozilla/pdf.js)
- **Writing and editing PDFs:** [pdf-lib](https://github.com/Hopding/pdf-lib)
- **OCR:** Tesseract's LSTM engine via [tesseract.js](https://github.com/naptha/tesseract.js), self-hosted on the site's own origin
- **Word, Excel and PowerPoint:** Office Open XML read and written directly, with [fflate](https://github.com/101arrowz/fflate) for the ZIP containers
- **Images:** the browser's own codecs through `createImageBitmap` and `OffscreenCanvas`
- **Word, text and Markdown → PDF:** the browser's native print-to-PDF pipeline
- **Privacy by construction:** no upload endpoint at all, plus a strict Content Security Policy (`connect-src 'self'`) that the browser enforces
- **Build and tests:** TypeScript, Vite with static prerendering, Vitest and Playwright

Familiar interface patterns, such as a grid of tools per format, drag-and-drop upload and one page per task, are common conventions in document tools rather than borrowed designs. The code in this repository was written for Fizzdoc; the libraries above are used under their own licenses, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

[Apache-2.0](LICENSE) © [Rishab Dugar](https://rishabdugarjain.in). You're free to use, modify and share Fizzdoc, including commercially, as long as you keep the copyright and the [NOTICE](NOTICE) file crediting the original project in every copy or derivative. Fizzdoc stands on the shoulders of the projects listed in [Credits](#credits). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Product names mentioned in this README are trademarks of their owners and are used only for comparison.
