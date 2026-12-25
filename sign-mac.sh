#!/bin/bash
# Signs the Mac apps and installers, sends them to Apple, and checks the result. build.sh calls this.
#   ./sign-mac.sh app <x.app>          sign every program and library in it, from the inside out
#   ./sign-mac.sh dmg <x.dmg>          sign a disk image
#   ./sign-mac.sh notarize <file|app>  have Apple check it and attach its answer; stops unless Apple accepts it
#   ./sign-mac.sh verify <file|app>    check every signature
#
# With a certificate (see SIGNING.md):  DEV_ID_APP, DEV_ID_INSTALLER, and for Apple's check either NOTARY_PROFILE, or
# NOTARY_KEY (the .p8 file), NOTARY_KEY_ID and NOTARY_ISSUER.
# SIGN_TEST=1, without a certificate: a test signature with the same rules (hardened runtime, permissions). It shows that
# no file is missed and that the apps run under those rules. Macs warn about it like about an unsigned app.
set -euo pipefail
ENTS="$(cd "$(dirname "$0")" && pwd)/chromium/entitlements"
DEV_ID_APP="${DEV_ID_APP:-}"; SIGN_TEST="${SIGN_TEST:-}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
fail(){ echo "  ✗ $*" >&2; [ -z "${GITHUB_ACTIONS:-}" ] || echo "::error title=Signing::$*"; exit 1; }
[ -n "$DEV_ID_APP$SIGN_TEST" ] || fail "no certificate (DEV_ID_APP) and not a test (SIGN_TEST=1)"
if [ -n "$DEV_ID_APP" ]; then WHO="$DEV_ID_APP"; TIME=--timestamp; else WHO=-; TIME=--timestamp=none; fi

machos(){ find "$1" -type f -print0 | xargs -0 file -N | grep -E ': +Mach-O' | sed -E 's/: +Mach-O.*$//' | sed -E 's/ \(for architecture [a-z0-9_]+\)$//' | sort -u; }
# which permissions a program gets. Libraries get none: they run with those of the program that loads them
ents(){ case "$1" in
  *"/Contents/Resources/app/bin/swndi") echo ndi;;
  *"/Contents/Resources/player/bin/dsoffice") echo player;;
  *"Helper (Renderer).app"|*"Helper (GPU).app"|*"Helper (Plugin).app") echo page;;
  *.framework|*/Contents/Resources/*|*.framework/*) ;;
  *.app) echo app;;
esac; }
sign(){ # path
  local e; e="$(ents "$1")"
  if [ -n "$e" ]; then
    cp "$ENTS/$e.plist" "$TMP/e.plist"
    # a test signature has no team, so macOS can't see that the app's own libraries belong to it
    if [ -z "$DEV_ID_APP" ]; then /usr/libexec/PlistBuddy -c "Add :com.apple.security.cs.disable-library-validation bool true" "$TMP/e.plist" >/dev/null 2>&1 || true; fi
    codesign --force --options runtime $TIME --sign "$WHO" --entitlements "$TMP/e.plist" "$1" 2>&1 | grep -v 'replacing existing signature' || true
  else codesign --force --options runtime $TIME --sign "$WHO" "$1" 2>&1 | grep -v 'replacing existing signature' || true; fi
  codesign --verify --strict "$1" || fail "couldn't sign $1"
}

sign_app(){
  local app="$1" f b n=0
  # 1. loose programs and libraries. A bundle's own program is signed together with its bundle
  while IFS= read -r f; do
    case "$f" in */Contents/MacOS/*) continue;; esac
    b="$(basename "$f")"; case "$f" in *"/$b.framework/Versions/"*"/$b") continue;; esac
    sign "$f"; n=$((n+1))
  done < <(machos "$app")
  # 2. frameworks and helper apps, the deepest first. A folder that only looks like an app (no program in it) is just files
  while IFS= read -r b; do
    [ "$b" = "$app" ] && continue
    case "$b" in *.app) [ -d "$b/Contents/MacOS" ] || continue;; esac
    sign "$b"; n=$((n+1))
  done < <(find "$app" -type d \( -name '*.framework' -o -name '*.app' -o -name '*.xpc' \) | awk '{print length($0) "\t" $0}' | sort -rn | cut -f2-)
  # 3. the app
  sign "$app"; echo "  signed $((n+1)) parts of $(basename "$app")$([ -n "$DEV_ID_APP" ] || echo " (test signature)")"
}

verify_app(){
  local app="$1" f info team="" t n=0 bad=0
  codesign --verify --deep --strict "$app" || fail "$(basename "$app"): the signature is broken"
  while IFS= read -r f; do
    n=$((n+1)); info="$(codesign -dvv "$f" 2>&1)" || { echo "  ✗ not signed: $f"; bad=$((bad+1)); continue; }
    codesign --verify --strict "$f" 2>/dev/null || { echo "  ✗ broken signature: $f"; bad=$((bad+1)); }
    echo "$info" | grep -qE 'flags=.*runtime' || { echo "  ✗ no hardened runtime: $f"; bad=$((bad+1)); }
    if [ -n "$DEV_ID_APP" ]; then
      echo "$info" | grep -q '^Authority=Developer ID Application' || { echo "  ✗ not signed with the certificate: $f"; bad=$((bad+1)); }
      echo "$info" | grep -q '^Timestamp=' || { echo "  ✗ no timestamp: $f"; bad=$((bad+1)); }
      t="$(echo "$info" | sed -n 's/^TeamIdentifier=//p')"; [ -z "$team" ] && team="$t"; [ "$t" = "$team" ] || { echo "  ✗ another team ($t): $f"; bad=$((bad+1)); }
      # only the NDI receiver may load other companies' libraries
      case "$f" in */swndi) ;; *) if codesign -d --entitlements - --xml "$f" 2>/dev/null | grep -q disable-library-validation; then echo "  ✗ too many permissions: $f"; bad=$((bad+1)); fi;; esac
    fi
  done < <(machos "$app")
  f="$app/Contents/Resources/app/bin/swndi"
  if [ -f "$f" ]; then codesign -d --entitlements - --xml "$f" 2>/dev/null | grep -q disable-library-validation || { echo "  ✗ NDI's library couldn't be loaded: $f"; bad=$((bad+1)); }; fi
  [ "$n" -gt 5 ] || fail "found only $n programs in $(basename "$app")"
  [ "$bad" = 0 ] || fail "$(basename "$app"): $bad problem(s) with signatures"
  if [ -n "$DEV_ID_APP" ] && [ -n "$NOTARY" ]; then xcrun stapler validate -q "$app" || fail "Apple's approval isn't attached to $(basename "$app")"; spctl --assess --type execute -v "$app" || fail "macOS wouldn't open $(basename "$app")"; fi
  echo "  ✓ $(basename "$app"): all $n programs and libraries are signed"
}

if [ -n "${NOTARY_PROFILE:-}" ]; then NOTARY=(--keychain-profile "$NOTARY_PROFILE")
elif [ -n "${NOTARY_KEY:-}" ]; then NOTARY=(--key "$NOTARY_KEY" --key-id "${NOTARY_KEY_ID:?}"); [ -z "${NOTARY_ISSUER:-}" ] || NOTARY+=(--issuer "$NOTARY_ISSUER")
else NOTARY=""; fi
notarize(){
  local send="$1" out id status
  [ -n "$NOTARY" ] && [ -n "$DEV_ID_APP" ] || { echo "  (not sent to Apple: no notarization key)"; return 0; }
  if [ -d "$1" ]; then send="$TMP/app.zip"; ditto -c -k --keepParent "$1" "$send"; fi
  echo "  Apple is checking $(basename "$1") (this takes a few minutes)…"
  out="$(xcrun notarytool submit "$send" "${NOTARY[@]}" --wait --timeout 45m --output-format json)" || true
  id="$(echo "$out" | sed -nE 's/.*"id" *: *"([^"]+)".*/\1/p' | head -1)"; status="$(echo "$out" | sed -nE 's/.*"status" *: *"([^"]+)".*/\1/p' | head -1)"
  if [ "$status" != Accepted ]; then echo "$out"; [ -z "$id" ] || xcrun notarytool log "$id" "${NOTARY[@]}" || true; fail "Apple didn't accept $(basename "$1") (${status:-no answer})"; fi
  xcrun stapler staple -q "$1" || fail "Apple's approval couldn't be attached to $(basename "$1")"
  echo "  ✓ Apple accepted $(basename "$1")"
}

[ $# = 2 ] && [ -e "$2" ] || fail "usage: ./sign-mac.sh app|dmg|notarize|verify <file>"
P="${2%/}"
case "$1" in
  app) sign_app "$P";;
  dmg) codesign --force $TIME --sign "$WHO" "$P";;
  notarize) notarize "$P";;
  verify) case "$P" in
      *.app) verify_app "$P";;
      *.dmg) codesign --verify --strict "$P" || fail "$(basename "$P") isn't signed"
             if [ -n "$DEV_ID_APP" ] && [ -n "$NOTARY" ]; then xcrun stapler validate -q "$P" && spctl --assess --type open --context context:primary-signature -v "$P" || fail "macOS wouldn't open $(basename "$P")"; fi
             echo "  ✓ $(basename "$P") is signed";;
      *.pkg) if [ -n "$DEV_ID_APP" ]; then pkgutil --check-signature "$P" | grep -q 'Developer ID Installer' || fail "$(basename "$P") isn't signed"
               if [ -n "$NOTARY" ]; then xcrun stapler validate -q "$P" && spctl --assess --type install -v "$P" || fail "macOS wouldn't install $(basename "$P")"; fi; echo "  ✓ $(basename "$P") is signed"
             else echo "  ($(basename "$P"): installer packages can't have a test signature)"; fi
             # what is inside, as it would be installed
             pkgutil --expand-full "$P" "$TMP/pkg"
             while IFS= read -r a; do verify_app "$a"; done < <(find "$TMP/pkg" -type d -name 'StageWall *.app' -prune);;
      *) fail "what is $P?";;
    esac;;
  *) fail "app, dmg, notarize or verify?";;
esac
