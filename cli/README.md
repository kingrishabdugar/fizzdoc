# fizzdoc

Fizzdoc's PDF, audio, Office and image tools as a JavaScript library and a command line. Everything runs on your own computer: nothing is uploaded, no account, no network.

## Install

| | |
|---|---|
| npm | `npm install -g fizzdoc` (or `npx fizzdoc --help`) |
| pip | `pip install fizzdoc` |
| Scoop | `scoop install https://github.com/kingrishabdugar/fizzdoc/releases/latest/download/fizzdoc.json` |
| Chocolatey | `choco install fizzdoc` |
| winget | `winget install RishabDugar.Fizzdoc` |
| Arch (AUR) | `yay -S fizzdoc-bin` |
| Snap | `sudo snap install fizzdoc` |
| Debian, Ubuntu (apt) | `curl -1sLf https://dl.cloudsmith.io/public/fizzdoc/fizzdoc/setup.deb.sh \| sudo -E bash` then `sudo apt install fizzdoc` |
| Fedora, RHEL (dnf) | `curl -1sLf https://dl.cloudsmith.io/public/fizzdoc/fizzdoc/setup.rpm.sh \| sudo -E bash` then `sudo dnf install fizzdoc` |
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
fizzdoc compress scan.pdf --level high
fizzdoc compress photo.jpg --max-kb 100
fizzdoc resize photo.jpg --width 1200
fizzdoc convert photo.png --format webp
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

PDFs are handled by qpdf compiled to WebAssembly, so merges and splits are lossless and keep forms, links and bookmarks; audio is cut and joined without re-encoding; images are compressed with MozJPEG, libwebp and a PNG encoder compiled to WebAssembly. More tools (OCR, redact, background removal) run in your browser at [fizzdoc.com](https://fizzdoc.com).

## For AI agents (MCP)

Every package above also runs Fizzdoc as a local MCP server for Claude, Codex, Cursor and other agents: `fizzdoc mcp`. pip, Scoop, Chocolatey, apt, dnf and the AUR also add a `fizzdoc-mcp` command (Snap: `fizzdoc.mcp`), and `uvx fizzdoc-mcp` or `npx -y fizzdoc-mcp` run it without installing anything:

```json
{ "mcpServers": { "fizzdoc": { "command": "fizzdoc", "args": ["mcp"] } } }
```

The apt and dnf repositories are hosted for free by [Cloudsmith](https://cloudsmith.com) for open-source projects.

Apache-2.0 · [Source](https://github.com/kingrishabdugar/fizzdoc)
