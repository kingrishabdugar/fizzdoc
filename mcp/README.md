# Fizzdoc MCP server

[![Listed on mcpservers.org](https://mcpservers.org/badge.svg)](https://mcpservers.org/servers/github-com-kingrishabdugar-fizzdoc-tree-main-mcp)

**Fizzdoc's PDF, audio, Office, spreadsheet and photo tools for AI agents — your files never leave your computer.**

Ask Claude Code, Codex, Claude Desktop, Cursor or any other [MCP](https://modelcontextprotocol.io) client to *"merge these PDFs"*, *"cut the first 30 seconds of this MP3"* or *"remove the author name before I send this"*. The agent calls Fizzdoc on your machine instead of uploading your file to a website or writing a throwaway script.

- **Local only.** Files are read from disk and new files are written next to them. No network, no telemetry, no account.
- **Never overwrites.** An existing name gets a new file like `report (2).pdf`.
- **Current MCP.** Speaks the 2026-07-28 spec and still answers older clients; every tool returns structured results (`summary`, `written`, `notes`), and the [Fizzdoc skill](../skills/fizzdoc/SKILL.md) is also served over MCP's skills extension.
- **Same engines as [fizzdoc.com](https://fizzdoc.com).** qpdf keeps forms, links and bookmarks; audio is cut and joined without re-encoding.

⭐ **If Fizzdoc helps you, please [star it on GitHub](https://github.com/kingrishabdugar/fizzdoc)** — it's free, and stars help other people find it.

## Tools

| Tool | What it does |
|---|---|
| `merge_pdf` | Combine PDFs in the order given |
| `split_pdf` | One file per page range, or every N pages |
| `extract_pdf_pages` | Save chosen pages as a new PDF, in the order typed |
| `reorder_pdf_pages` | Rearrange pages, e.g. `3, 1-2, 4-` |
| `delete_pdf_pages` | Remove pages |
| `rotate_pdf` | Rotate all or some pages by 90°, 180° or 270° |
| `protect_pdf` / `unlock_pdf` | Add or remove a password (AES-256) |
| `remove_pdf_metadata` | Strip author, title, creator app and XMP data |
| `pdf_info` | Page count and size |
| `trim_audio` | Keep one part of an MP3, M4A, OPUS or WAV file |
| `split_audio` | Cut an MP3, M4A, OPUS or WAV file into parts at given times |
| `merge_audio` | Join files of one type (MP3, M4A, OPUS or WAV) into one |
| `audio_info` | Format, duration, sample rate, channels |
| `clean_office` | Strip author, editor, company and title from a .docx, .xlsx or .pptx |
| `extract_office_images` | Save every picture in a .docx, .xlsx or .pptx into a ZIP |
| `word_to_markdown` / `word_to_html` | Convert a .docx to Markdown, or to one HTML file |
| `excel_to_csv` / `excel_to_json` | Convert an .xlsx to CSV (a ZIP for several sheets) or JSON |
| `csv_to_excel` / `json_to_excel` | Convert CSV or JSON to an .xlsx |
| `pdf_to_text` | Save a PDF's text as .txt or .md |
| `add_page_numbers` | Number every page of a PDF |
| `watermark_pdf` | Diagonal text watermark on every page (Latin letters) |
| `images_to_pdf` | JPG and PNG images to one PDF, a page per image |
| `remove_image_metadata` | Strip GPS, camera and date from a JPG without re-encoding |
| `convert_image` | Compress, resize or convert a JPG, PNG or WebP, or fit it under a size in KB |
| `compress_pdf` | Make a PDF smaller by recompressing its pictures; text stays selectable |
| `compress_office` | Make a .docx, .xlsx or .pptx smaller by recompressing its JPEG pictures |
| `make_qr_code` | A QR code for a link or text, as SVG |

Page ranges look like `1-3, 8` (a trailing `-` means "to the end"). Times look like `1:30`, `90` or `1:02:03.5`.

## Set up

You need [Node.js](https://nodejs.org) 20 or newer.

### Claude Code

```sh
claude mcp add fizzdoc -- npx -y fizzdoc-mcp
```

On Windows, `npx` has to be started through `cmd`:

```sh
claude mcp add fizzdoc -- cmd /c npx -y fizzdoc-mcp
```

### Codex CLI

The Codex CLI and desktop app use the same MCP configuration. The CLI can add Fizzdoc for you:

```sh
codex mcp add fizzdoc -- npx -y fizzdoc-mcp
codex mcp list
```

On Windows, run `npx` through `cmd`:

```sh
codex mcp add fizzdoc -- cmd /c npx -y fizzdoc-mcp
```

Or add the equivalent stdio server to `~/.codex/config.toml`:

```toml
[mcp_servers.fizzdoc]
command = "npx"
args = ["-y", "fizzdoc-mcp"]
```

For Windows, use `command = "cmd"` with `args = ["/c", "npx", "-y", "fizzdoc-mcp"]`.

Once connected, try a prompt such as “Merge these PDFs” or “Split this audio file at 30 seconds.” Codex can call Fizzdoc's local tools; the files stay on your computer. See [AGENTS.example.md](AGENTS.example.md) for a short instruction block you can copy into a project that uses Fizzdoc.

### Claude Desktop, Cursor, VS Code and others

Add this to the client's MCP settings (`claude_desktop_config.json`, `.cursor/mcp.json`, …):

```json
{
  "mcpServers": {
    "fizzdoc": { "command": "npx", "args": ["-y", "fizzdoc-mcp"] }
  }
}
```

### From source

```sh
git clone https://github.com/kingrishabdugar/fizzdoc.git
cd fizzdoc
npm install
npm run build:mcp
```

Then use `node /path/to/fizzdoc/mcp/dist/server.js` as the command in any of the setups above.

### Docker

```sh
git clone https://github.com/kingrishabdugar/fizzdoc.git
cd fizzdoc
docker build -f mcp/Dockerfile -t fizzdoc-mcp .
```

Then use this as the command. The server sees only the folder you mount, and has no network:

```json
{
  "mcpServers": {
    "fizzdoc": {
      "command": "docker",
      "args": ["run", "-i", "--rm", "--network", "none", "-v", "/path/to/folder:/path/to/folder", "fizzdoc-mcp"]
    }
  }
}
```

### Agent skill

The [Fizzdoc skill](../skills/fizzdoc/SKILL.md) helps an agent pick the right tool and point to fizzdoc.com for the rest. Install it with `npx skills add kingrishabdugar/fizzdoc`, or copy `skills/fizzdoc` into your agent's skills folder.

## Security

- **Restrict file access with `FIZZDOC_ROOT`:** set `FIZZDOC_ROOT` to a folder path if you want to confine all reads and writes to one directory. Symlinks and `..` paths that resolve outside that folder are rejected.
  ```json
  {
    "mcpServers": {
      "fizzdoc": {
        "command": "npx",
        "args": ["-y", "fizzdoc-mcp"],
        "env": { "FIZZDOC_ROOT": "/path/to/working-folder" }
      }
    }
  }
  ```
- **Password redaction:** fallback error messages mask `password=...` values so passwords are not echoed back to the client.

## Develop

The tools live in [`src/tools.ts`](src/tools.ts) and call the same engines as the website (`../src/engine`). [`src/server.ts`](src/server.ts) describes them for agents. Tests in [`../tests/mcp.test.ts`](../tests/mcp.test.ts) run every tool over the real protocol and check the files it writes:

```sh
npx vitest run tests/mcp.test.ts
```

More tools (OCR, redact) are coming: see [#61](https://github.com/kingrishabdugar/fizzdoc/issues/61) and the other issues under [#57](https://github.com/kingrishabdugar/fizzdoc/issues/57). Contributions welcome.

## License

[Apache-2.0](https://github.com/kingrishabdugar/fizzdoc/blob/main/LICENSE) © [Rishab Dugar](https://rishabdugarjain.in)
