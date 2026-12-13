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
<h3 align="center">免费、私密的 PDF、照片、音频和 Office 工具，绝不会看到你的文件。</h3>

<p align="center">
  96 个工具，<strong>100% 在浏览器中运行</strong>。无需上传。无需注册。没有水印。没有限制。永久免费。
</p>

<p align="center">
  <a href="https://fizzdoc.com/"><strong>打开 Fizzdoc →</strong></a> &nbsp;·&nbsp;
  <a href="../../README.md#-all-96-tools"><strong>全部工具（English）</strong></a> &nbsp;·&nbsp;
  <a href="#-docker-自行部署">自行部署</a>
</p>

<p align="center">
  <a href="https://fizzdoc.com/"><img src="../assets/hero.png" width="960" alt="浅色和深色模式下的 Fizzdoc"></a>
</p>

## ✨ 为什么选 Fizzdoc

大多数免费在线文件工具会让你把合同、工资单、银行对账单或护照照片上传到别人的服务器。**Fizzdoc 没有可上传的服务器**。一切都在你的浏览器标签页里运行。

- 🔒 **文件留在你的设备上**。没有上传接口，页面的安全策略还会阻止连接到任何其他网站。
- ✈️ **断网也能用**。打开一次工具，关掉 Wi-Fi，它仍然能继续工作。这是确认没有任何内容被上传的简单办法。
- ✏️ **用 PDF 自带的字体编辑文字**。改过的行会在 PDF 内部用它自己的字体、字号和颜色重新写入。
- 🖼️ **去除背景**，支持照片、GIF 动图和视频，保持原始分辨率，使用在你设备上运行的 AI 模型。
- 🎙️ 用 Whisper 在**你的设备上把语音转成文字**：TXT、SRT 或 VTT。
- 🆓 **永久免费**。无需账号，没有每日限制，没有水印，没有付费版。
- 🌍 网站支持 **17 种语言**。
- 📖 基于 Apache-2.0 的**开源**项目。

## 🧰 你可以做什么

- **PDF:** 合并、拆分、压缩、编辑文字、涂黑、OCR、解锁（包括 Aadhaar、e-PAN 和银行对账单）、加密保护、旋转、调整页面顺序、页码、水印、PDF 转 Word、PowerPoint、文本和图片、图片转 PDF
- **图片:** 去除或更换背景、照片编辑、拼图、护照照片、压缩到指定大小（20 KB、50 KB…）、调整尺寸、格式转换、删除元数据、WhatsApp 贴纸制作、文档扫描
- **Office:** Word 和 Excel 转 PDF，Word 转 HTML 或 Markdown，Excel 与 CSV、JSON 互转
- **音频和视频:** 无损剪切和拼接 MP3/M4A、语音转文字和字幕、视频编辑、视频压缩和合并、给视频添加音乐或文字
- **更多:** 二维码生成器（UPI、Wi-Fi、WhatsApp、vCard）和扫描器、支持图表的 Markdown 记事本

所有工具请见 [English README](../../README.md#-all-96-tools) 或 [fizzdoc.com](https://fizzdoc.com/)。

## 🐳 Docker 自行部署

Fizzdoc 是没有后端的静态网站。镜像基于 nginx，所有工具和模型都在里面，所以也可以离线使用：

```sh
docker run -d -p 8080:8080 --name fizzdoc ghcr.io/kingrishabdugar/fizzdoc
```

然后打开 http://localhost:8080 。

## 🤖 给 AI 智能体

`fizzdoc-mcp` 是本地 MCP 服务器，AI 智能体可以在你的电脑上合并、拆分、旋转、加密或解锁 PDF，以及剪切或拼接音频，全程不上传任何内容：

```sh
npx -y fizzdoc-mcp
```

## ⭐ 支持项目

如果 Fizzdoc 帮你省了时间，请**给仓库点个星**。这能让更多人找到它。欢迎在 [Issues](https://github.com/kingrishabdugar/fizzdoc/issues) 中提交问题和想法。

## 📄 许可证

Apache-2.0。作者 [Rishab Dugar](https://rishabdugarjain.in)。
