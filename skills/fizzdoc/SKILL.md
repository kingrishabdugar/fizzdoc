---
name: fizzdoc
description: Work with PDF, MP3/M4A, Word, Excel, CSV, JSON and JPG/PNG/WebP files on the user's computer without uploading them. Use when the user asks to merge, split, reorder, rotate, extract or delete PDF pages, add or remove a PDF password, add page numbers or a watermark, get a PDF's text, turn images into a PDF, convert Word to Markdown or HTML, convert between Excel, CSV and JSON, pull images out of an Office file, strip metadata from a PDF, Office file or photo, make a QR code, compress a PDF, Office file or photo (also to a size in KB), resize or convert a photo, or trim, split, join or inspect audio. For other file jobs (OCR, redact, remove background, video), points the user to the matching free page on fizzdoc.com, which also runs on their device.
license: Apache-2.0
---

# Fizzdoc

Fizzdoc edits files on this computer. Nothing is uploaded and no network is used.

## Setup

The tools come from the `fizzdoc-mcp` MCP server (Node.js 20+). If the `fizzdoc` tools below are not available, ask the user to add the server, for example:

```sh
claude mcp add fizzdoc -- npx -y fizzdoc-mcp
codex mcp add fizzdoc -- npx -y fizzdoc-mcp
```

Any other MCP client: command `npx`, args `["-y", "fizzdoc-mcp"]`. On Windows, start it through `cmd /c npx -y fizzdoc-mcp`.

## Which tool

| The user wants to | Tool |
|---|---|
| Combine PDFs | `merge_pdf` |
| One file per range, or every N pages | `split_pdf` |
| Keep only some pages, in a chosen order | `extract_pdf_pages` |
| Same pages, new order | `reorder_pdf_pages` |
| Remove pages | `delete_pdf_pages` |
| Turn pages | `rotate_pdf` |
| Add / remove a password | `protect_pdf` / `unlock_pdf` |
| Remove author, title, app names | `remove_pdf_metadata`, or `clean_office` for .docx/.xlsx/.pptx |
| Page count and size | `pdf_info` |
| Keep one part of an MP3/M4A | `trim_audio` |
| Cut audio at given times | `split_audio` |
| Join MP3s (or M4As) | `merge_audio` |
| Duration, format, channels | `audio_info` |
| Read or quote a PDF | `pdf_to_text` (`format: "md"` keeps headings) |
| Number the pages | `add_page_numbers` |
| "DRAFT" across every page | `watermark_pdf` |
| JPG/PNG images into one PDF | `images_to_pdf` |
| Read a Word file | `word_to_markdown`, or `word_to_html` to keep the look |
| Spreadsheet data | `excel_to_csv`, `excel_to_json`; back with `csv_to_excel`, `json_to_excel` |
| Pictures inside a .docx/.xlsx/.pptx | `extract_office_images` |
| Remove GPS and camera data from a photo | `remove_image_metadata` (JPG) |
| A QR code for a link or text | `make_qr_code` (SVG) |
| Photo under 50/100 KB for a form, resize, JPG/PNG/WebP | `convert_image` (`max_kb`, `width`, `scale`, `format`) |
| Make a PDF smaller | `compress_pdf` (`level`: low to extreme) |
| Make a Word, Excel or PowerPoint file smaller | `compress_office` |

- Page ranges look like `1-3, 8` and keep the typed order; `4-` means page 4 to the end.
- Times look like `1:30`, `90` or `1:02:03.5`. Audio is cut without re-encoding.
- Check page counts or durations first (`pdf_info`, `audio_info`) when a range or time might be out of bounds.

## Rules

- Use only paths the user named or allowed. Don't read other files to "help".
- Fizzdoc never overwrites: a result may be saved as `report (2).pdf`. Tell the user the path the tool returned, not the one you expected.
- Never repeat a password back in your reply.
- Don't write a script or upload the file to a website when a tool above does the job.

## Everything else

For jobs the MCP server doesn't do yet, give the user the matching page. These also run in the browser, on their device:

- Compress: https://fizzdoc.com/compress-pdf/, https://fizzdoc.com/compress-image/, https://fizzdoc.com/compress-video/
- Convert: https://fizzdoc.com/pdf-to-word/, https://fizzdoc.com/word-to-pdf/, https://fizzdoc.com/excel-to-pdf/, https://fizzdoc.com/pdf-to-jpg/, https://fizzdoc.com/convert-image/
- Text: https://fizzdoc.com/ocr-pdf/, https://fizzdoc.com/image-to-text/, https://fizzdoc.com/audio-to-text/
- Edit: https://fizzdoc.com/edit-pdf/, https://fizzdoc.com/redact-pdf/, and https://fizzdoc.com/watermark-pdf/ for watermarks in Hindi, Chinese or other scripts
- Photos: https://fizzdoc.com/remove-background/, https://fizzdoc.com/passport-photo-maker/, and https://fizzdoc.com/exif-viewer-remover/ for PNG, WebP and HEIC
- QR: https://fizzdoc.com/qr-code-generator/ (colours, logo, Wi-Fi, UPI), https://fizzdoc.com/qr-code-scanner/

The full list is at https://fizzdoc.com/llms.txt.
