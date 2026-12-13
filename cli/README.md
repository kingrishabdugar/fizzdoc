# fizzdoc

Fizzdoc's PDF, audio, Office and image tools as a JavaScript library and a command line. Everything runs on your own computer: nothing is uploaded, no account, no network.

## Install

| | |
|---|---|
| npm | `npm install -g fizzdoc` (or `npx fizzdoc --help`) |
| pip | `pip install fizzdoc` |
| Homebrew | `brew install kingrishabdugar/tap/fizzdoc` |
| Scoop | `scoop bucket add fizzdoc https://github.com/kingrishabdugar/homebrew-tap` then `scoop install fizzdoc` |
| Chocolatey | `choco install fizzdoc` |
| winget | `winget install RishabDugar.Fizzdoc` |
| Arch (AUR) | `yay -S fizzdoc-bin` |
| Debian, Ubuntu | `sudo apt install ./fizzdoc_<version>_amd64.deb` from the [releases](https://github.com/kingrishabdugar/fizzdoc/releases) |
| Fedora, RHEL | `sudo dnf install ./fizzdoc-<version>.x86_64.rpm` from the releases |
| Anything else | a single file for Windows, macOS or Linux from the [releases](https://github.com/kingrishabdugar/fizzdoc/releases) |

## Command line

```sh
fizzdoc merge a.pdf b.pdf -o both.pdf
fizzdoc split big.pdf --every 10
fizzdoc extract big.pdf --pages "1-3, 8"
fizzdoc unlock locked.pdf --password secret
fizzdoc trim song.mp3 --start 0:30 --end 1:45
fizzdoc to-markdown notes.docx
fizzdoc strip photo.jpg          # remove EXIF metadata
fizzdoc qr "https://fizzdoc.com"
```

Run `fizzdoc --help` for every command. New files are written next to the input and never overwrite an existing file. Add `--json` for machine-readable output.

## Library

```js
import { mergePdf, splitPdf, unlockPdf, trimAudio, wordToMarkdown } from 'fizzdoc';

const { written, summary } = await mergePdf(['a.pdf', 'b.pdf'], 'both.pdf');
await splitPdf('big.pdf', { every: 10 });
await unlockPdf('locked.pdf', 'secret');
await trimAudio('song.mp3', '0:30', '1:45');
```

Each function returns `{ written, summary, notes }` and throws an error that `describe(error)` turns into a plain-English message. Set `FIZZDOC_ROOT` to keep every read and write inside one folder.

PDFs are handled by qpdf compiled to WebAssembly, so merges and splits are lossless and keep forms, links and bookmarks; audio is cut and joined without re-encoding. More tools (compress, OCR, redact, background removal) run in your browser at [fizzdoc.com](https://fizzdoc.com). For AI agents there is [fizzdoc-mcp](https://www.npmjs.com/package/fizzdoc-mcp).

Apache-2.0 · [Source](https://github.com/kingrishabdugar/fizzdoc)
