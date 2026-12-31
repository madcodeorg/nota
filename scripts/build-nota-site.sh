#!/usr/bin/env bash
# Build the same public site for GitHub Pages and S3, without deploying it.
set -euo pipefail

if [ "$#" -gt 1 ]; then
  echo "Usage: $0 [NEW_DIRECTORY]" >&2
  exit 2
fi
destination=${1:-_site}
if [ -e "$destination" ] || [ -L "$destination" ]; then
  echo "Refusing to overwrite existing site directory: $destination" >&2
  exit 1
fi
root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d "$(dirname "$destination")/.nota-site.XXXXXXXX")"
trap 'rm -rf "$work"' EXIT

(
  cd "$work"
  # The working checkout can be private. Always use the public release catalog.
  export RUNNER_TEMP="$PWD" GITHUB_REPOSITORY=madcodeorg/nota
  mkdir _site
  cp -R "$root/public/." _site/
  echo thenota.app > _site/CNAME
  touch _site/.nojekyll

  gh api "repos/$GITHUB_REPOSITORY/releases" --paginate |
    jq -s 'add | map(select(.draft | not))' > site-releases.json
  bash "$root/scripts/site-release-feeds.sh" stable
  bash "$root/scripts/site-release-feeds.sh" beta

  version="$(jq -er '
    map(select((.prerelease | not) and (.tag_name | test("^v[0-9]+\\.[0-9]+\\.[0-9]+$"))))
    | max_by(.published_at).tag_name | ltrimstr("v")
  ' site-releases.json)"
  sed "s#\\(data-nota-version[^>]*>\\)[0-9][0-9.]*#\\1${version}#" _site/launch.html > _site/index.html

  jq 'map({
    tag: .tag_name,
    version: (.tag_name | ltrimstr("v")),
    prerelease: .prerelease,
    date: .published_at,
    notes: (.body // ""),
    url: .html_url,
    assets: [.assets[] | select(.name | test("^nota-.+-(macos|windows|linux)-(arm64|x64)\\.")) | {
      name: .name,
      size: .size,
      sha256: ((.digest // "") | ltrimstr("sha256:")),
      url: .browser_download_url
    }]
  })' site-releases.json > _site/releases.json
  echo "Stable v$version, $(jq length _site/releases.json) published releases"
)
mv "$work/_site" "$destination"
