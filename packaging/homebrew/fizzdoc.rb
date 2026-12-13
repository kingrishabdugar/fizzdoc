# Filled in by .github/workflows/release.yml and pushed to kingrishabdugar/homebrew-tap.
class Fizzdoc < Formula
  desc "PDF, audio, Office and image tools that run on your own computer"
  homepage "https://fizzdoc.com"
  version "@VERSION@"
  license "Apache-2.0"

  on_macos do
    on_arm do
      url "https://github.com/kingrishabdugar/fizzdoc/releases/download/v@VERSION@/fizzdoc-@VERSION@-macos-arm64.tar.gz"
      sha256 "@SHA_MACOS_ARM64@"
    end
    on_intel do
      url "https://github.com/kingrishabdugar/fizzdoc/releases/download/v@VERSION@/fizzdoc-@VERSION@-macos-x64.tar.gz"
      sha256 "@SHA_MACOS_X64@"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/kingrishabdugar/fizzdoc/releases/download/v@VERSION@/fizzdoc-@VERSION@-linux-arm64.tar.gz"
      sha256 "@SHA_LINUX_ARM64@"
    end
    on_intel do
      url "https://github.com/kingrishabdugar/fizzdoc/releases/download/v@VERSION@/fizzdoc-@VERSION@-linux-x64.tar.gz"
      sha256 "@SHA_LINUX_X64@"
    end
  end

  def install
    bin.install "fizzdoc"
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/fizzdoc --version")
  end
end
