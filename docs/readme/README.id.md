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
<h3 align="center">Alat PDF, foto, audio, dan Office yang gratis dan privat, tidak pernah melihat file Anda.</h3>

<p align="center">
  96 alat yang berjalan <strong>100% di browser Anda</strong>. Tanpa unggah. Tanpa daftar. Tanpa watermark. Tanpa batas. Gratis selamanya.
</p>

<p align="center">
  <a href="https://fizzdoc.com/id/"><strong>Buka Fizzdoc →</strong></a> &nbsp;·&nbsp;
  <a href="../../README.md#-all-96-tools"><strong>Semua alat (English)</strong></a> &nbsp;·&nbsp;
  <a href="#-hosting-sendiri-dengan-docker">Hosting sendiri</a>
</p>

<p align="center">
  <a href="https://fizzdoc.com/id/"><img src="../assets/hero.png" width="960" alt="Fizzdoc dalam mode terang dan gelap"></a>
</p>

## ✨ Kenapa Fizzdoc

Kebanyakan alat file online gratis meminta Anda mengunggah kontrak, slip gaji, rekening koran, atau foto paspor ke server orang lain. **Fizzdoc tidak punya server untuk menerima unggahan.** Semuanya berjalan di dalam tab browser Anda.

- 🔒 **File Anda tetap di perangkat Anda.** Tidak ada titik unggah, dan kebijakan keamanan halaman memblokir koneksi ke situs lain mana pun.
- ✈️ **Tetap jalan tanpa internet.** Buka satu alat sekali, matikan Wi-Fi, dan alat itu tetap berfungsi. Cara mudah untuk memastikan tidak ada yang diunggah.
- ✏️ **Edit teks PDF dengan font aslinya.** Baris yang diubah ditulis ulang di dalam PDF dengan font, ukuran, dan warna aslinya.
- 🖼️ **Hapus latar belakang** dari foto, GIF animasi, dan video, dengan resolusi penuh, memakai model AI yang berjalan di perangkat Anda.
- 🎙️ **Suara ke teks di perangkat Anda** dengan Whisper: TXT, SRT, atau VTT.
- 🆓 **Gratis selamanya.** Tanpa akun, tanpa batas harian, tanpa watermark, tanpa paket premium.
- 🌍 **17 bahasa** di situs web.
- 📖 **Open source** di bawah Apache-2.0.

## 🧰 Yang bisa Anda lakukan

- **PDF:** gabung, pisah, kompres, edit teks, sensor, OCR, buka kunci (termasuk Aadhaar, e-PAN, dan rekening koran), proteksi, putar, urutkan ulang halaman, nomor halaman, watermark, PDF ke Word, PowerPoint, teks, dan gambar, gambar ke PDF
- **Gambar:** hapus atau ganti latar belakang, editor foto, pembuat kolase, foto paspor, kompres ke ukuran tepat (20 KB, 50 KB…), ubah ukuran, konversi, hapus metadata, pembuat stiker WhatsApp, pemindai dokumen
- **Office:** Word dan Excel ke PDF, Word ke HTML atau Markdown, Excel ke CSV dan JSON dan sebaliknya
- **Audio dan video:** potong dan gabung MP3/M4A tanpa kehilangan kualitas, suara ke teks dan subtitle, editor video, kompres dan gabung video, tambah musik atau teks ke video
- **Lainnya:** pembuat kode QR (UPI, Wi-Fi, WhatsApp, vCard) dan pemindai, notepad Markdown dengan diagram

Lihat semua alat di [README bahasa Inggris](../../README.md#-all-96-tools) atau di [fizzdoc.com](https://fizzdoc.com/id/).

## 🐳 Hosting sendiri dengan Docker

Fizzdoc adalah situs statis tanpa backend. Image-nya nginx dengan semua alat dan model di dalamnya, jadi bisa dipakai offline juga:

```sh
docker run -d -p 8080:8080 --name fizzdoc ghcr.io/kingrishabdugar/fizzdoc
```

Lalu buka http://localhost:8080.

## 🤖 Untuk agen AI

`fizzdoc-mcp` adalah server MCP lokal, sehingga agen AI bisa menggabung, memisah, memutar, memproteksi, atau membuka kunci PDF, dan memotong atau menggabung audio di komputer Anda, tanpa mengunggah apa pun:

```sh
npx -y fizzdoc-mcp
```

## ⭐ Dukungan

Kalau Fizzdoc menghemat waktu Anda, **beri bintang pada repo ini**. Itu membantu orang lain menemukannya. Bug dan ide dipersilakan di [Issues](https://github.com/kingrishabdugar/fizzdoc/issues).

## 📄 Lisensi

Apache-2.0. Dibuat oleh [Rishab Dugar](https://rishabdugarjain.in).
