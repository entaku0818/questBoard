#!/bin/sh
# Validate the bundled iOS config without printing its values.
set -eu
firebase="$1"
auth="$2"
fail() {
  echo "error: QuestBoard Firebase configuration invalid ($1). See ios/questBoard/FIREBASE.md." >&2
  exit 1
}
value() {
  /usr/libexec/PlistBuddy -c "Print :$1" "$firebase" 2>/dev/null || fail "$1"
}
[ -f "$firebase" ] || fail "missing GoogleService-Info.plist"
[ "$(value BUNDLE_ID)" = "com.entaku.questBoard" ] || fail BUNDLE_ID
[ "$(value PROJECT_ID)" = "questboard-entaku" ] || fail PROJECT_ID
[ "$(value GOOGLE_APP_ID)" = "1:356855826194:ios:96beeb824d9ecf101e15cb" ] || fail GOOGLE_APP_ID
[ -n "$(value API_KEY)" ] || fail API_KEY
client=$(value CLIENT_ID)
case "$client" in
  *.apps.googleusercontent.com) ;;
  *) fail CLIENT_ID ;;
esac
scheme=$(value REVERSED_CLIENT_ID)
[ "$scheme" = "com.googleusercontent.apps.${client%.apps.googleusercontent.com}" ] || fail REVERSED_CLIENT_ID
callback=$(/usr/libexec/PlistBuddy -c "Print :CFBundleURLTypes:0:CFBundleURLSchemes:0" "$auth" 2>/dev/null) || fail CFBundleURLSchemes
[ "$scheme" = "$callback" ] || fail CFBundleURLSchemes
