#!/usr/bin/env bash
# Makes the Mac download to share, in dist/out: signed with the developer certificate, checked by Apple, and tried out.
# Run it on the Mac that has the certificate and a saved sign-in for Apple's check (`xcrun notarytool store-credentials`):
#   SNOWPALS_SIGN="Developer ID Application: ..." NOTARY_PROFILE=<its name> npm run release:mac
# Nothing is published: put "dist/out/Snow Pals.dmg" on the release afterwards.
set -euo pipefail
: "${SNOWPALS_SIGN:?Set this to the certificate to sign with}"
: "${NOTARY_PROFILE:?Set this to the name of the saved sign-in for notarytool}"
cd "$(dirname "$0")/.."
dmg="dist/out/Snow Pals.dmg"

npm run dist
codesign --force --timestamp --sign "$SNOWPALS_SIGN" "$dmg"
answer="$(xcrun notarytool submit "$dmg" --keychain-profile "$NOTARY_PROFILE" --wait --no-progress | tee /dev/stderr)"
# A refusal is explained by: xcrun notarytool log <id> --keychain-profile <its name>
grep -q 'status: Accepted' <<< "$answer" || { echo "FAILED: Apple did not accept it"; exit 1; }
xcrun stapler staple "$dmg"
spctl --assess --type open --context context:primary-signature --verbose=2 "$dmg"
./scripts/check-mac.sh
echo "Ready to share: $dmg"
