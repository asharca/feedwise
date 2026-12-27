#!/usr/bin/env bash
# Run in the publish job after downloading both signed artifacts to dist/.
set -euo pipefail
cd dist
version=${VERSION:?}
tag="app-v$version"
[[ ${GITHUB_REF_NAME:?} == "$tag" ]]
release="https://github.com/${GITHUB_REPOSITORY:?}/releases"
apk="Feedwise-$version.apk"
dmg="Feedwise-$version.dmg"
[[ -s $apk && -s $dmg && -s signature.txt ]]
signature=$(<signature.txt)
[[ $signature == *'sparkle:edSignature="'* && $signature == *"length=\"$(stat -c %s "$dmg")\""* ]]

# Compare against both installed-client feeds while holding the publish concurrency lock.
mkdir previous
gh release download updates -p android.json -p appcast.xml -D previous
previous_code=$(jq -er '.versionCode' previous/android.json)
previous_mac=$(sed -n 's:.*<sparkle\:version>\([^<]*\)</sparkle\:version>.*:\1:p' previous/appcast.xml)
[[ -n $previous_mac ]]
if [[ $(printf '%s\n' "$previous_mac" "$version" | sort -V | tail -1) != "$version" ]]; then
  echo 'Refusing to downgrade macOS' >&2
  exit 1
fi
jq -e --arg version "$version" --argjson previous "$previous_code" --arg url "$release/download/$tag/$apk" '
  select(.versionName == $version and .versionCode >= $previous and
         .versionCode == ($version | split(".") | map(tonumber) | .[0]*10000 + .[1]*100 + .[2]))
  | .url = $url' android.json > manifest.json
mv manifest.json android.json
cat > appcast.xml <<EOF
<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle">
  <channel>
    <title>Feedwise</title>
    <item>
      <title>$version</title>
      <sparkle:version>$version</sparkle:version>
      <sparkle:shortVersionString>$version</sparkle:shortVersionString>
      <sparkle:minimumSystemVersion>14.0</sparkle:minimumSystemVersion>
      <sparkle:fullReleaseNotesLink>$release/tag/$tag</sparkle:fullReleaseNotesLink>
      <enclosure url="$release/download/$tag/$dmg" type="application/octet-stream" $signature />
    </item>
  </channel>
</rss>
EOF

# gh stages all assets in a draft before publishing. A retry may reuse only identical binaries.
if gh release view "$tag" --json isDraft,assets > published.json; then
  for file in "$apk" "$dmg"; do
    digest=$(sha256sum "$file" | cut -d' ' -f1)
    jq -e --arg file "$file" --arg digest "sha256:$digest" \
      '(.isDraft == false) and any(.assets[]; .name == $file and .digest == $digest)' published.json >/dev/null
  done
else
  gh release create "$tag" "$apk" "$dmg" --verify-tag --generate-notes --title "Feedwise $version" --notes-file - <<'EOF'
Android 8.0 及以上请下载 APK。macOS 14 及以上请下载 DMG，支持 Apple 芯片和 Intel。

Mac 版未经 Apple 公证。请将 Feedwise 拖入「应用程序」，首次打开若被拦截，可到「系统设置 → 隐私与安全性」点「仍要打开」。
EOF
fi

# GitHub replaces individual assets. Restore the previous pair if either replacement fails.
if ! gh release upload updates android.json appcast.xml --clobber; then
  gh release upload updates previous/android.json previous/appcast.xml --clobber
  exit 1
fi
