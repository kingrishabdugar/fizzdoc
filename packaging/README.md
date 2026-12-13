# Publishing fizzdoc

Releases are one click: **Actions → Release → Run workflow**, type the version (e.g. `1.1.0`). The workflow builds the single-file program for Windows, macOS and Linux, creates the GitHub release (archives, `.deb`, `.rpm`, the Scoop manifest `fizzdoc.json`, `SHA256SUMS`), starts the Docker image build, and publishes to every channel below whose secret is set. A channel without its secret is skipped, so channels can be turned on one at a time.

| Channel | Package | Repository secret | One-time setup |
|---|---|---|---|
| npm | `fizzdoc`, `fizzdoc-mcp` | `NPM_TOKEN` (first release), then variable `NPM_TRUSTED_PUBLISHING=true` | First: a granular token for all packages. Then on npmjs.com, each package → Settings → Trusted publisher → GitHub Actions, `kingrishabdugar/fizzdoc`, workflow `release.yml`; delete the token |
| PyPI | `fizzdoc` (wheels with the program inside) and `fizzdoc-mcp` (adds the `fizzdoc-mcp` command, for `uvx`) | `PYPI_API_TOKEN` | pypi.org → Account settings → API tokens |
| Scoop | `fizzdoc.json` on the release | none | `scoop install <release URL>/fizzdoc.json` |
| apt + dnf | Cloudsmith repo `fizzdoc/fizzdoc` | `CLOUDSMITH_API_KEY` (+ variable `CLOUDSMITH_REPO` if the owner/repo differs) | cloudsmith.com open-source plan; create the repository; API key from the account settings |
| Snap | `fizzdoc` | `SNAPCRAFT_STORE_CREDENTIALS` | snapcraft.io: register the name `fizzdoc`; on Linux/WSL run `snapcraft export-login --snaps=fizzdoc --acls package_access,package_push,package_update,package_release -` |
| Chocolatey | `fizzdoc` | `CHOCO_API_KEY` | community.chocolatey.org → account → API key. Each version is moderated before it is public |
| winget | `RishabDugar.Fizzdoc` | `WINGET_GITHUB_TOKEN` | Fork `microsoft/winget-pkgs`; classic token with `public_repo`. The run opens the pull request there |
| AUR | `fizzdoc-bin` | `AUR_SSH_PRIVATE_KEY` | aur.archlinux.org account with the matching public SSH key |
| Docker | `ghcr.io/kingrishabdugar/fizzdoc` | none | After the first image: Packages → fizzdoc → settings → visibility Public |

Every package installs one program; `fizzdoc mcp` runs the MCP server, and the packages add a `fizzdoc-mcp` command where the format allows (Scoop alias, Chocolatey shim, Snap app `fizzdoc.mcp`, a small script in the .deb/.rpm/AUR, the `fizzdoc-mcp` PyPI package). winget users run `fizzdoc mcp`.

The files here are templates: `fill.sh` copies them with `@VERSION@` and `@SHA_<PLATFORM>@` filled in from the release's `SHA256SUMS`.
