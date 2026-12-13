# fizzdoc

Fizzdoc's PDF, audio, Office and image tools for Python and the command line. Everything runs on your own computer: nothing is uploaded, no account, no network.

```sh
pip install fizzdoc
fizzdoc merge a.pdf b.pdf -o both.pdf
```

```python
import fizzdoc

fizzdoc.merge("a.pdf", "b.pdf", output="both.pdf")
fizzdoc.split("big.pdf", every=10)
fizzdoc.extract("big.pdf", pages="1-3, 8")
fizzdoc.unlock("locked.pdf", password="secret")
fizzdoc.trim("song.mp3", start="0:30", end="1:45")
fizzdoc.to_markdown("notes.docx")
fizzdoc.strip("photo.jpg")  # remove EXIF metadata
```

Every command from `fizzdoc --help` works as a function: dashes become underscores (`page-numbers` → `page_numbers`) and options become keyword arguments. Each call returns a dict with the files written, a summary and any notes, and raises `fizzdoc.FizzdocError` with a plain-English message when something is wrong.

The wheel bundles the same single-file `fizzdoc` program that the npm, Snap, Chocolatey, winget, Scoop, apt and dnf packages install. More tools (compress, OCR, redact, background removal) run in your browser at [fizzdoc.com](https://fizzdoc.com). Source: [github.com/kingrishabdugar/fizzdoc](https://github.com/kingrishabdugar/fizzdoc). Apache-2.0.
