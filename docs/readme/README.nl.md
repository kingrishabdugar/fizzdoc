<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg">
    <img src="../assets/logo-light.svg" width="300" alt="Fizzdoc">
  </picture>
</p>

<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="README.hi.md">हिन्दी</a> ·
  <a href="README.bn.md">বাংলা</a> ·
  <a href="README.mr.md">मराठी</a> ·
  <a href="README.ta.md">தமிழ்</a> ·
  <a href="README.te.md">తెలుగు</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.ko.md">한국어</a> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.it.md">Italiano</a> ·
  <a href="README.nl.md">Nederlands</a> ·
  <a href="README.pl.md">Polski</a> ·
  <a href="README.tr.md">Türkçe</a> ·
  <a href="README.id.md">Bahasa Indonesia</a> ·
  <a href="README.vi.md">Tiếng Việt</a>
</p>
<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="README.hi.md">हिन्दी</a> ·
  <a href="README.bn.md">বাংলা</a> ·
  <a href="README.mr.md">मराठी</a> ·
  <a href="README.ta.md">தமிழ்</a> ·
  <a href="README.te.md">తెలుగు</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.ko.md">한국어</a> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.it.md">Italiano</a> ·
  <a href="README.nl.md">Nederlands</a> ·
  <a href="README.pl.md">Polski</a> ·
  <a href="README.tr.md">Türkçe</a> ·
  <a href="README.id.md">Bahasa Indonesia</a> ·
  <a href="README.vi.md">Tiếng Việt</a>
</p>
<h3 align="center">Gratis en privé PDF-, foto-, audio- en Office-tools die je bestanden nooit zien.</h3>

<p align="center">
  96 tools die <strong>voor 100% in je browser</strong> draaien. Geen uploads. Geen aanmelding. Geen watermerk. Geen limieten. Voor altijd gratis.
</p>

<p align="center">
  <a href="https://fizzdoc.com/nl/"><strong>Fizzdoc openen →</strong></a> &nbsp;·&nbsp;
  <a href="../../README.md#-all-96-tools"><strong>Alle tools (English)</strong></a> &nbsp;·&nbsp;
  <a href="#-zelf-hosten-met-docker">Zelf hosten</a>
</p>

<p align="center">
  <a href="https://fizzdoc.com/nl/"><img src="../assets/hero.png" width="960" alt="Fizzdoc in lichte en donkere modus"></a>
</p>

## ✨ Waarom Fizzdoc

De meeste gratis online bestandstools laten je je contract, loonstrook, bankafschrift of paspoortfoto uploaden naar de server van iemand anders. **Fizzdoc heeft geen server om naartoe te uploaden.** Alles draait binnen het tabblad van je browser.

- 🔒 **Je bestand blijft op je apparaat.** Er is geen upload-eindpunt, en het beveiligingsbeleid van de pagina blokkeert verbindingen met andere sites.
- ✈️ **Werkt zonder internet.** Open een tool één keer, zet de Wi-Fi uit, en hij blijft werken. Een makkelijke manier om te controleren dat er niets wordt geüpload.
- ✏️ **Bewerk PDF-tekst in het eigen lettertype.** Gewijzigde regels worden in de PDF herschreven met het eigen lettertype, de grootte en de kleur.
- 🖼️ **Verwijder achtergronden** van foto's, geanimeerde GIF's en video's, in volledige resolutie, met een AI-model dat op je apparaat draait.
- 🎙️ **Spraak naar tekst op je apparaat** met Whisper: TXT, SRT of VTT.
- 🆓 **Voor altijd gratis.** Geen account, geen dagelijkse limieten, geen watermerk, geen premiumabonnement.
- 🌍 **17 talen** op de website.
- 📖 **Open source** onder Apache-2.0.

## 🧰 Wat je kunt doen

- **PDF:** samenvoegen, splitsen, comprimeren, tekst bewerken, zwart lakken, OCR, ontgrendelen (ook Aadhaar, e-PAN en bankafschriften), beveiligen, roteren, pagina's herschikken, paginanummers, watermerk, PDF naar Word, PowerPoint, tekst en afbeeldingen, afbeeldingen naar PDF
- **Afbeeldingen:** achtergrond verwijderen of wijzigen, foto-editor, collagemaker, paspoortfoto, comprimeren tot een exacte grootte (20 KB, 50 KB…), formaat wijzigen, converteren, metadata verwijderen, WhatsApp-stickermaker, documentscanner
- **Office:** Word en Excel naar PDF, Word naar HTML of Markdown, Excel naar en van CSV en JSON
- **Audio en video:** MP3/M4A knippen en samenvoegen zonder kwaliteitsverlies, spraak naar tekst en ondertitels, video-editor, video's comprimeren en samenvoegen, muziek of tekst aan een video toevoegen
- **Meer:** QR-codegenerator (UPI, Wi-Fi, WhatsApp, vCard) en scanner, Markdown-notitieblok met diagrammen

Bekijk alle tools in de [Engelse README](../../README.md#-all-96-tools) of op [fizzdoc.com](https://fizzdoc.com/nl/).

## 🐳 Zelf hosten met Docker

Fizzdoc is een statische site zonder backend. De image is nginx met alle tools en modellen erin, dus het werkt ook offline:

```sh
docker run -d -p 8080:8080 --name fizzdoc ghcr.io/kingrishabdugar/fizzdoc
```

Open daarna http://localhost:8080.

## 🤖 Voor AI-agents

`fizzdoc-mcp` is een lokale MCP-server, zodat AI-agents op je eigen machine PDF's kunnen samenvoegen, splitsen, roteren, beveiligen of ontgrendelen en audio kunnen knippen of samenvoegen, zonder iets te uploaden:

```sh
npx -y fizzdoc-mcp
```

## ⭐ Steun

Bespaart Fizzdoc je tijd? **Geef de repo een ster.** Dat helpt anderen om het te vinden. Bugs en ideeën zijn welkom in [Issues](https://github.com/kingrishabdugar/fizzdoc/issues).

## 📄 Licentie

Apache-2.0. Gemaakt door [Rishab Dugar](https://rishabdugarjain.in).
