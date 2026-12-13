# Publishing fizzdoc

Releases are one click: **Actions → Release → Run workflow**, type the version (e.g. `1.1.0`). The workflow builds the single-file program for Windows, macOS and Linux, creates the GitHub release (archives, `.deb`, `.rpm`, `SHA256SUMS`), starts the Docker image build, and publishes to every channel below whose secret is set. A channel without its secret is skipped, so channels can be turned on one at a time.

| Channel | Package | Repository secret | One-time setup |
|---|---|---|---|
| npm | `fizzdoc`, `fizzdoc-mcp` | `NPM_TOKEN` | npmjs.com → Access Tokens → Granular, publish rights |
| PyPI | `fizzdoc` (wheels with the program inside) | `PYPI_API_TOKEN` | pypi.org → Account settings → API tokens |
| Homebrew + Scoop | `kingrishabdugar/homebrew-tap` (Formula/ and bucket/) | `TAP_GITHUB_TOKEN` | Create the empty public repo `homebrew-tap`; fine-grained token with Contents: write on it |
| Chocolatey | `fizzdoc` | `CHOCO_API_KEY` | community.chocolatey.org → account → API key. Each version is moderated before it is public |
| winget | `RishabDugar.Fizzdoc` | `WINGET_GITHUB_TOKEN` | Fork `microsoft/winget-pkgs`; classic token with `public_repo`. The run opens the pull request there |
| AUR | `fizzdoc-bin` | `AUR_SSH_PRIVATE_KEY` | aur.archlinux.org account with the matching public SSH key |
| Docker | `ghcr.io/kingrishabdugar/fizzdoc` | none | After the first image: Packages → fizzdoc → settings → visibility Public |

The files here are templates: `fill.sh` copies them with `@VERSION@` and `@SHA_<PLATFORM>@` filled in from the release's `SHA256SUMS`.
