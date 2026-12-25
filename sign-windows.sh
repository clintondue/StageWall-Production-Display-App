#!/bin/bash
# Signs the Windows programs and installers, and checks the result. Runs on Linux or a Mac; needs Java, Node.js, curl and,
# to check, osslsigncode. build-windows.sh calls this when WIN_SIGN is set (without it, nothing is signed):
#   WIN_SIGN=real   with your certificate (see SIGNING.md): WIN_STORETYPE, WIN_KEYSTORE, WIN_STOREPASS, WIN_ALIAS, WIN_KEYPASS.
#                   Works with cloud signing (ESIGNER, DIGICERTONE, SIGNPATH, AZUREKEYVAULT, GOOGLECLOUD, AWS…) and .pfx files (PKCS12)
#   WIN_SIGN=test   with a throwaway certificate made here. Windows doesn't trust it; it shows that every file is signed
#   ./sign-windows.sh sign <file|folder>…     a file is always signed; in a folder, every program and library that isn't yet
#   ./sign-windows.sh verify <file|folder>…   every program and library must have a good signature
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"; C="$ROOT/.electron-cache"; mkdir -p "$C"; WIN_SIGN="${WIN_SIGN:-}"
fail(){ echo "  ✗ $*" >&2; [ -z "${GITHUB_ACTIONS:-}" ] || echo "::error title=Signing::$*"; exit 1; }
sha(){ if command -v sha256sum >/dev/null; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi; }
T="$C/test-certificate"; TSA="${WIN_TSA-http://timestamp.digicert.com}"
case "$WIN_SIGN" in
  test)
    if [ ! -f "$T/code.p12" ]; then
      mkdir -p "$T"; (cd "$T"; umask 077
        openssl req -x509 -newkey rsa:3072 -nodes -days 30 -subj "/CN=StageWall TEST root (not trusted)" -keyout ca.key -out ca.pem 2>/dev/null
        openssl req -newkey rsa:3072 -nodes -subj "/CN=StageWall TEST (not trusted)" -keyout code.key -out code.csr 2>/dev/null
        printf 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=critical,codeSigning\n' > ext
        openssl x509 -req -in code.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 30 -extfile ext -out code.pem 2>/dev/null
        openssl pkcs12 -export -inkey code.key -in code.pem -certfile ca.pem -name code -passout pass:test -out code.p12)
    fi
    WIN_STORETYPE=PKCS12; WIN_KEYSTORE="$T/code.p12"; WIN_STOREPASS=test; WIN_ALIAS=code; WIN_KEYPASS="";;
  real) [ -n "${WIN_STORETYPE:-}" ] && [ -n "${WIN_STOREPASS:-}" ] || fail "the Windows certificate's settings are missing (see SIGNING.md)"; [ -n "$TSA" ] || fail "a real signature needs a timestamp (WIN_TSA)";;
  *) fail "WIN_SIGN must be real or test";;
esac
export WIN_STOREPASS WIN_KEYPASS="${WIN_KEYPASS:-}"

# the programs and libraries in a file or folder, as: yes|no (has a signature) <tab> path
LIST='const fs=require("fs"),p=require("path");const pe=f=>{const h=fs.openSync(f),b=Buffer.alloc(4096);fs.readSync(h,b,0,4096,0);fs.closeSync(h);if(b.readUInt16LE(0)!==0x5a4d)return;const o=b.readUInt32LE(60);if(o>3800||b.readUInt32LE(o)!==0x4550)return;const m=b.readUInt16LE(o+24);console.log((b.readUInt32LE(o+24+(m===0x20b?112:96)+4*8+4)?"yes":"no")+"\t"+f)};
const walk=f=>{const s=fs.lstatSync(f);if(s.isDirectory())fs.readdirSync(f).sort().forEach(n=>walk(p.join(f,n)));else if(s.isFile()&&s.size>4096)pe(f)};process.argv.slice(1).forEach(walk)'
list(){ node -e "$LIST" "$@"; }

sign(){ # one file. The same file is signed once and reused, since cloud signing often counts signatures
  local f="$1" from keep=""
  if [ -n "${WIN_SIGNED:-}" ]; then mkdir -p "$WIN_SIGNED"; from="$(sha "$f")"; keep="$WIN_SIGNED/$from"; if [ -f "$keep" ]; then cat "$keep" > "$f"; return; fi; fi
  local a=(--storetype "$WIN_STORETYPE" --storepass env:WIN_STOREPASS --alg SHA-256 --name "StageWall" --replace --quiet)
  [ -z "${WIN_KEYSTORE:-}" ] || a+=(--keystore "$WIN_KEYSTORE"); [ -z "${WIN_ALIAS:-}" ] || a+=(--alias "$WIN_ALIAS")
  [ -z "$WIN_KEYPASS" ] || a+=(--keypass env:WIN_KEYPASS); [ -z "$TSA" ] || a+=(--tsaurl "$TSA" --tsmode RFC3161 --tsretries 5 --tsretrywait 10)
  java -jar "$JSIGN" "${a[@]}" "$f" || fail "couldn't sign $(basename "$f")"
  [ -z "$keep" ] || cp "$f" "$keep"
}
do_sign(){
  local V=7.4 SUM=2abf2ade9ea322acc2d60c24794eadc465ff9380938fca4c932d09e0b25f1c28 n=0 p s f
  command -v java >/dev/null || fail "signing needs Java"
  JSIGN="$C/jsign-$V.jar"
  if [ ! -f "$JSIGN" ] || [ "$(sha "$JSIGN")" != $SUM ]; then
    curl -fsSL --retry 3 -o "$JSIGN.part" "https://github.com/ebourg/jsign/releases/download/$V/jsign-$V.jar"; [ "$(sha "$JSIGN.part")" = $SUM ] || fail "the signing tool doesn't match its checksum"; mv "$JSIGN.part" "$JSIGN"; fi
  for p in "$@"; do
    [ -e "$p" ] || fail "not found: $p"
    if [ -f "$p" ]; then sign "$p"; n=$((n+1)); continue; fi
    while IFS=$'\t' read -r s f; do [ "$s" = yes ] || { sign "$f"; n=$((n+1)); }; done < <(list "$p")
  done
  echo "  signed $n file(s)$([ "$WIN_SIGN" = real ] || echo " (test certificate)")"
}

verify(){
  local s f out n=0 own=0 bad=0 roots=""
  command -v osslsigncode >/dev/null || fail "checking needs osslsigncode"
  for f in /etc/ssl/certs/ca-certificates.crt /etc/ssl/cert.pem; do [ -z "$roots" ] && [ -f "$f" ] && roots="$f"; done
  local ca="$roots"; [ "$WIN_SIGN" != test ] || ca="$T/ca.pem"
  while IFS=$'\t' read -r s f; do
    n=$((n+1)); [ "$s" = yes ] || { echo "  ✗ not signed: $f"; bad=$((bad+1)); continue; }
    out="$(osslsigncode verify -CAfile "$ca" -TSA-CAfile "$roots" -in "$f" 2>&1)" || true
    if [ "$(echo "$out" | sed -nE 's/^ *Current message digest *: *//p' | head -1)" != "$(echo "$out" | sed -nE 's/^ *Calculated message digest *: *//p' | head -1)" ] || ! echo "$out" | grep -q 'Calculated message digest'; then echo "  ✗ changed after signing: $f"; bad=$((bad+1)); continue; fi
    if echo "$out" | grep -qE "Subject: .*O ?= ?Microsoft Corporation"; then continue; fi # Microsoft's own files keep Microsoft's signature
    own=$((own+1)); echo "$out" | grep -qE '^Signature verification: ok' || { echo "  ✗ the certificate isn't accepted: $f"; echo "$out" | tail -4; bad=$((bad+1)); }
    if [ -n "$TSA" ] && { echo "$out" | grep -q 'Timestamp is not available' || ! echo "$out" | grep -qi 'timestamp.*verif.*ok\|timestamp time'; }; then echo "  ✗ no timestamp: $f"; bad=$((bad+1)); fi
  done < <(list "$@")
  [ "$own" -gt 0 ] || fail "nothing here is signed by you: $*"
  [ "$bad" = 0 ] || fail "$bad problem(s) with Windows signatures"
  echo "  ✓ all $n programs and libraries are signed ($own by $([ "$WIN_SIGN" = real ] && echo "your certificate" || echo "the test certificate"), $((n-own)) by Microsoft)"
}

what="${1:-}"; [ $# -ge 2 ] || fail "usage: ./sign-windows.sh sign|verify <file or folder>…"; shift
case "$what" in sign) do_sign "$@";; verify) verify "$@";; *) fail "sign or verify?";; esac
