#!/bin/bash
# Puts the APK in a folder on the phone or emulator that is connected, opens it,
# and fails if it does not stay open. Takes a picture of the first screen.
set -u
APP=com.sandboxmoney.ludobaithak
mkdir -p shots
fail() {
  echo "::error::$1"
  adb logcat -d -b crash | tail -60
  # The reason in short, on the run's own page.
  adb logcat -d -b crash | grep -E 'FATAL|Exception|Error|Caused by' | head -8 | cut -c1-400 | sed 's/^/::error::/'
  adb exec-out screencap -p > shots/failed.png
  exit 1
}
adb install -r "$(find "$1" -name '*.apk' | head -1)" || fail 'The APK could not be installed'
adb logcat -c
adb shell am start -W -n "$APP/.MainActivity" || fail 'The app could not be opened'
sleep 25
adb exec-out screencap -p > shots/first-screen.png
[ -n "$(adb shell pidof "$APP")" ] || fail 'The app closed by itself soon after it was opened'
adb logcat -d -b crash | grep -q "$APP" && fail 'The app crashed'
# The page itself: one that fails to start leaves the app open and empty. The first screen offers two languages.
seen=
for _ in 1 2 3 4 5 6; do
  adb shell uiautomator dump /sdcard/screen.xml > /dev/null 2>&1
  seen=$(adb exec-out cat /sdcard/screen.xml 2> /dev/null)
  echo "$seen" | grep -q 'English' && echo 'The app opened, stayed open and shows its first screen.' && exit 0
  sleep 5
done
echo "$seen" | head -c 3000
fail 'The app is open but does not show its first screen'
