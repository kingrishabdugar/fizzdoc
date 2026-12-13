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
<h3 align="center">Herramientas gratuitas y privadas para PDF, fotos, audio y Office que nunca ven tus archivos.</h3>

<p align="center">
  96 herramientas que funcionan <strong>100% en tu navegador</strong>. Sin subidas. Sin registro. Sin marca de agua. Sin límites. Gratis para siempre.
</p>

<p align="center">
  <a href="https://fizzdoc.com/es/"><strong>Abrir Fizzdoc →</strong></a> &nbsp;·&nbsp;
  <a href="../../README.md#-all-96-tools"><strong>Todas las herramientas (English)</strong></a> &nbsp;·&nbsp;
  <a href="#-autoalojamiento-con-docker">Autoalojar</a>
</p>

<p align="center">
  <a href="https://fizzdoc.com/es/"><img src="../assets/hero.png" width="960" alt="Fizzdoc en modo claro y oscuro"></a>
</p>

## ✨ Por qué Fizzdoc

La mayoría de las herramientas gratuitas en línea te piden subir tu contrato, tu nómina, tu extracto bancario o la foto de tu pasaporte al servidor de otra persona. **Fizzdoc no tiene ningún servidor al que subir nada.** Todo se ejecuta dentro de la pestaña de tu navegador.

- 🔒 **Tu archivo se queda en tu dispositivo.** No hay ningún punto de subida, y la política de seguridad de la página bloquea las conexiones a cualquier otro sitio.
- ✈️ **Funciona sin internet.** Abre una herramienta una vez, apaga el Wi-Fi y sigue funcionando. Es una forma fácil de comprobar que no se sube nada.
- ✏️ **Edita el texto del PDF con su propia fuente.** Las líneas cambiadas se reescriben dentro del PDF con su misma fuente, tamaño y color.
- 🖼️ **Quita el fondo** de fotos, GIF animados y vídeos, a resolución completa, con un modelo de AI que se ejecuta en tu dispositivo.
- 🎙️ **Voz a texto en tu dispositivo** con Whisper: TXT, SRT o VTT.
- 🆓 **Gratis para siempre.** Sin cuenta, sin límites diarios, sin marca de agua, sin plan premium.
- 🌍 **17 idiomas** en el sitio web.
- 📖 **Código abierto** con licencia Apache-2.0.

## 🧰 Qué puedes hacer

- **PDF:** unir, dividir, comprimir, editar texto, censurar, OCR, desbloquear (incluidos Aadhaar, e-PAN y extractos bancarios), proteger, rotar, reordenar páginas, números de página, marca de agua, PDF a Word, PowerPoint, texto e imágenes, imágenes a PDF
- **Imágenes:** quitar o cambiar el fondo, editor de fotos, creador de collages, foto de pasaporte, comprimir a un tamaño exacto (20 KB, 50 KB…), redimensionar, convertir, quitar metadatos, creador de stickers para WhatsApp, escáner de documentos
- **Office:** Word y Excel a PDF, Word a HTML o Markdown, Excel a CSV y JSON y de vuelta
- **Audio y vídeo:** cortar y unir MP3/M4A sin perder calidad, voz a texto y subtítulos, editor de vídeo, comprimir y unir vídeos, añadir música o texto a un vídeo
- **Más:** generador de códigos QR (UPI, Wi-Fi, WhatsApp, vCard) y lector, bloc de notas en Markdown con diagramas

Mira todas las herramientas en el [README en inglés](../../README.md#-all-96-tools) o en [fizzdoc.com](https://fizzdoc.com/es/).

## 🐳 Autoalojamiento con Docker

Fizzdoc es un sitio estático sin backend. La imagen es nginx con todas las herramientas y modelos dentro, así que también funciona sin conexión:

```sh
docker run -d -p 8080:8080 --name fizzdoc ghcr.io/kingrishabdugar/fizzdoc
```

Luego abre http://localhost:8080.

## 🤖 Para agentes de AI

`fizzdoc-mcp` es un servidor MCP local, para que los agentes de AI puedan unir, dividir, rotar, proteger o desbloquear PDF y cortar o unir audio en tu equipo, sin subir nada:

```sh
npx -y fizzdoc-mcp
```

## ⭐ Apoyo

Si Fizzdoc te ahorra tiempo, **dale una estrella al repositorio**. Ayuda a que otras personas lo encuentren. Los errores y las ideas son bienvenidos en [Issues](https://github.com/kingrishabdugar/fizzdoc/issues).

## 📄 Licencia

Apache-2.0. Hecho por [Rishab Dugar](https://rishabdugarjain.in).
