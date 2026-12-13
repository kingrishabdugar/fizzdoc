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
<h3 align="center">Ferramentas gratuitas e privadas de PDF, fotos, áudio e Office que nunca veem os seus arquivos.</h3>

<p align="center">
  96 ferramentas que funcionam <strong>100% no seu navegador</strong>. Sem uploads. Sem cadastro. Sem marca d'água. Sem limites. Grátis para sempre.
</p>

<p align="center">
  <a href="https://fizzdoc.com/pt/"><strong>Abrir o Fizzdoc →</strong></a> &nbsp;·&nbsp;
  <a href="../../README.md#-all-96-tools"><strong>Todas as ferramentas (English)</strong></a> &nbsp;·&nbsp;
  <a href="#-hospedagem-própria-com-docker">Hospedar por conta própria</a>
</p>

<p align="center">
  <a href="https://fizzdoc.com/pt/"><img src="../assets/hero.png" width="960" alt="Fizzdoc nos modos claro e escuro"></a>
</p>

## ✨ Por que o Fizzdoc

A maioria das ferramentas gratuitas online pede que você envie seu contrato, holerite, extrato bancário ou foto de passaporte para o servidor de outra pessoa. **O Fizzdoc não tem servidor para receber seus arquivos.** Tudo roda dentro da aba do seu navegador.

- 🔒 **Seu arquivo fica no seu dispositivo.** Não existe endereço de upload, e a política de segurança da página bloqueia conexões com qualquer outro site.
- ✈️ **Funciona sem internet.** Abra uma ferramenta uma vez, desligue o Wi-Fi e ela continua funcionando. É um jeito fácil de conferir que nada é enviado.
- ✏️ **Edite o texto do PDF na fonte original.** As linhas alteradas são reescritas dentro do PDF com a mesma fonte, tamanho e cor.
- 🖼️ **Remova o fundo** de fotos, GIFs animados e vídeos, em resolução total, com um modelo de AI que roda no seu dispositivo.
- 🎙️ **Fala para texto no seu dispositivo** com o Whisper: TXT, SRT ou VTT.
- 🆓 **Grátis para sempre.** Sem conta, sem limite diário, sem marca d'água, sem plano premium.
- 🌍 **17 idiomas** no site.
- 📖 **Código aberto** sob a licença Apache-2.0.

## 🧰 O que você pode fazer

- **PDF:** juntar, dividir, comprimir, editar texto, censurar, OCR, desbloquear (incluindo Aadhaar, e-PAN e extratos bancários), proteger, girar, reordenar páginas, números de página, marca d'água, PDF para Word, PowerPoint, texto e imagens, imagens para PDF
- **Imagens:** remover ou trocar o fundo, editor de fotos, criador de colagens, foto de passaporte, comprimir para um tamanho exato (20 KB, 50 KB…), redimensionar, converter, remover metadados, criador de figurinhas para WhatsApp, scanner de documentos
- **Office:** Word e Excel para PDF, Word para HTML ou Markdown, Excel para CSV e JSON e vice-versa
- **Áudio e vídeo:** cortar e juntar MP3/M4A sem perder qualidade, fala para texto e legendas, editor de vídeo, comprimir e juntar vídeos, adicionar música ou texto a um vídeo
- **Mais:** gerador de QR Code (UPI, Wi-Fi, WhatsApp, vCard) e leitor, bloco de notas em Markdown com diagramas

Veja todas as ferramentas no [README em inglês](../../README.md#-all-96-tools) ou em [fizzdoc.com](https://fizzdoc.com/pt/).

## 🐳 Hospedagem própria com Docker

O Fizzdoc é um site estático, sem backend. A imagem é nginx com todas as ferramentas e modelos dentro, então também funciona offline:

```sh
docker run -d -p 8080:8080 --name fizzdoc ghcr.io/kingrishabdugar/fizzdoc
```

Depois abra http://localhost:8080.

## 🤖 Para agentes de AI

`fizzdoc-mcp` é um servidor MCP local, para que agentes de AI possam juntar, dividir, girar, proteger ou desbloquear PDFs e cortar ou juntar áudio na sua máquina, sem enviar nada:

```sh
npx -y fizzdoc-mcp
```

## ⭐ Apoie

Se o Fizzdoc economiza seu tempo, **dê uma estrela ao repositório**. Isso ajuda outras pessoas a encontrá-lo. Bugs e ideias são bem-vindos em [Issues](https://github.com/kingrishabdugar/fizzdoc/issues).

## 📄 Licença

Apache-2.0. Feito por [Rishab Dugar](https://rishabdugarjain.in).
