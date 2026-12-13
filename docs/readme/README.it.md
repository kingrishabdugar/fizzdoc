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
<h3 align="center">Strumenti gratuiti e privati per PDF, foto, audio e Office che non vedono mai i tuoi file.</h3>

<p align="center">
  96 strumenti che funzionano <strong>al 100% nel tuo browser</strong>. Nessun upload. Nessuna registrazione. Nessuna filigrana. Nessun limite. Gratis per sempre.
</p>

<p align="center">
  <a href="https://fizzdoc.com/it/"><strong>Apri Fizzdoc →</strong></a> &nbsp;·&nbsp;
  <a href="../../README.md#-all-96-tools"><strong>Tutti gli strumenti (English)</strong></a> &nbsp;·&nbsp;
  <a href="#-self-hosting-con-docker">Self-hosting</a>
</p>

<p align="center">
  <a href="https://fizzdoc.com/it/"><img src="../assets/hero.png" width="960" alt="Fizzdoc in modalità chiara e scura"></a>
</p>

## ✨ Perché Fizzdoc

La maggior parte degli strumenti gratuiti online ti chiede di caricare il tuo contratto, la busta paga, l'estratto conto o la foto del passaporto sul server di qualcun altro. **Fizzdoc non ha nessun server su cui caricare.** Tutto gira dentro la scheda del tuo browser.

- 🔒 **Il tuo file resta sul tuo dispositivo.** Non esiste alcun punto di upload, e la politica di sicurezza della pagina blocca le connessioni a qualsiasi altro sito.
- ✈️ **Funziona senza internet.** Apri uno strumento una volta, spegni il Wi-Fi e continua a funzionare. Un modo facile per verificare che non venga caricato nulla.
- ✏️ **Modifica il testo del PDF con il suo font.** Le righe cambiate vengono riscritte nel PDF con lo stesso font, dimensione e colore.
- 🖼️ **Rimuovi lo sfondo** da foto, GIF animate e video, a piena risoluzione, con un modello di AI che gira sul tuo dispositivo.
- 🎙️ **Da voce a testo sul tuo dispositivo** con Whisper: TXT, SRT o VTT.
- 🆓 **Gratis per sempre.** Nessun account, nessun limite giornaliero, nessuna filigrana, nessun piano premium.
- 🌍 **17 lingue** sul sito.
- 📖 **Open source** con licenza Apache-2.0.

## 🧰 Cosa puoi fare

- **PDF:** unire, dividere, comprimere, modificare il testo, oscurare, OCR, sbloccare (inclusi Aadhaar, e-PAN ed estratti conto), proteggere, ruotare, riordinare le pagine, numeri di pagina, filigrana, da PDF a Word, PowerPoint, testo e immagini, da immagini a PDF
- **Immagini:** rimuovere o cambiare lo sfondo, editor foto, crea collage, foto per passaporto, comprimere a una dimensione esatta (20 KB, 50 KB…), ridimensionare, convertire, rimuovere i metadati, creatore di sticker WhatsApp, scanner di documenti
- **Office:** da Word e Excel a PDF, da Word a HTML o Markdown, da Excel a CSV e JSON e viceversa
- **Audio e video:** tagliare e unire MP3/M4A senza perdere qualità, da audio a testo e sottotitoli, editor video, comprimere e unire video, aggiungere musica o testo a un video
- **Altro:** generatore di QR code (UPI, Wi-Fi, WhatsApp, vCard) e lettore, blocco note Markdown con diagrammi

Trovi tutti gli strumenti nel [README in inglese](../../README.md#-all-96-tools) o su [fizzdoc.com](https://fizzdoc.com/it/).

## 🐳 Self-hosting con Docker

Fizzdoc è un sito statico senza backend. L'immagine è nginx con tutti gli strumenti e i modelli dentro, quindi funziona anche offline:

```sh
docker run -d -p 8080:8080 --name fizzdoc ghcr.io/kingrishabdugar/fizzdoc
```

Poi apri http://localhost:8080.

## 🤖 Per gli agenti AI

`fizzdoc-mcp` è un server MCP locale, così gli agenti AI possono unire, dividere, ruotare, proteggere o sbloccare PDF e tagliare o unire audio sul tuo computer, senza caricare nulla:

```sh
npx -y fizzdoc-mcp
```

## ⭐ Supporto

Se Fizzdoc ti fa risparmiare tempo, **metti una stella al repository**. Aiuta altre persone a trovarlo. Bug e idee sono benvenuti in [Issues](https://github.com/kingrishabdugar/fizzdoc/issues).

## 📄 Licenza

Apache-2.0. Creato da [Rishab Dugar](https://rishabdugarjain.in).
