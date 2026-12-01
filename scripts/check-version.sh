#!/bin/sh
# Checks whether a newer version of the chat-widget-builder skill exists for this project.
# Uses the Node script next to this file; without Node it only reports the latest version.
#   sh check-version.sh [same options as check-version.mjs]
VERSION_URL="https://raw.githubusercontent.com/Walkover-Web-Solution/chat-widget-builder-skill/main/version.json"
DIR="$(cd "$(dirname "$0")" && pwd)"

if command -v node >/dev/null 2>&1; then
    exec node "$DIR/check-version.mjs" "$@"
fi

echo "Node.js was not found, so releases cannot be compared with this project's version."
if ! BODY="$(curl -fsSL "$VERSION_URL")"; then
    echo "Could not fetch $VERSION_URL. This does not mean the integration is up to date."
    exit 2
fi
echo "Latest published version: $(printf '%s' "$BODY" | sed -n 's/^  "version": "\([^"]*\)".*/\1/p' | head -n 1)"
echo "Released: $(printf '%s' "$BODY" | sed -n 's/^  "released": "\([^"]*\)".*/\1/p' | head -n 1)"
echo "Release notes: $(printf '%s' "$BODY" | sed -n 's/^  "release_notes_url": "\([^"]*\)".*/\1/p' | head -n 1)"
echo "Compare it with the \"version\" in .msg91/chat-widget.json in your project."
exit 10
