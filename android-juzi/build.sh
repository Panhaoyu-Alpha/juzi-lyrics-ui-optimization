#!/usr/bin/env bash
# Linux / WSL. Builds an independently installable, locally signed preview by default.
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_HOME:?Set ANDROID_HOME to the Android SDK root}"
tools="${BUILD_TOOLS:-$ANDROID_HOME/build-tools/35.0.0}"
android="${ANDROID_JAR:-$ANDROID_HOME/platforms/android-35/android.jar}"
out=$(mktemp -d "$PWD/build.XXXXXX")
trap 'python3 -c "import shutil,sys; shutil.rmtree(sys.argv[1])" "$out"' EXIT
mkdir -p "$out/java" "$out/classes" "$out/dex" build
if [[ ${1:-preview} == release ]]; then
    cp AndroidManifest.xml "$out/AndroidManifest.xml"
    output=build/juzi-unsigned.apk
else
    sed -e 's/package="cn.juzi.remote"/package="cn.juzi.remote.preview"/' \
        -e 's/cn.juzi.remote.updates/cn.juzi.remote.preview.updates/' \
        -e '/permission.REQUEST_INSTALL_PACKAGES/d' \
        -e '/<provider /d' \
        -e 's/label="桔子好声音"/label="桔子好声音 · 测试"/' AndroidManifest.xml >"$out/AndroidManifest.xml"
    output="$out/aligned.apk"
fi
"$tools/aapt2" compile --dir res -o "$out/res.zip"
"$tools/aapt2" link --manifest "$out/AndroidManifest.xml" -I "$android" --java "$out/java" \
    --custom-package cn.juzi.remote -o "$out/app.apk" "$out/res.zip"
find src "$out/java" -name '*.java' > "$out/sources"
if [[ -n ${ECJ_JAR:-} ]]; then
    java -jar "$ECJ_JAR" -8 -proc:none -encoding UTF-8 -bootclasspath "$android:$tools/core-lambda-stubs.jar" -d "$out/classes" @"$out/sources"
else
    javac -source 8 -target 8 -encoding UTF-8 -bootclasspath "$android:$tools/core-lambda-stubs.jar" -d "$out/classes" @"$out/sources"
fi
(cd "$out/classes" && zip -q -r "$out/classes.jar" .)
"$tools/d8" --min-api 23 --lib "$android" --output "$out/dex" "$out/classes.jar"
python3 - "$out" <<'PY'
from pathlib import Path
import zipfile,sys
out=Path(sys.argv[1])
root=Path('..')
with zipfile.ZipFile(out/'app.apk','a',zipfile.ZIP_DEFLATED,compresslevel=6) as apk:
    apk.write(out/'dex/classes.dex','classes.dex')
    for pattern in ['*.js','*.html','*.css','*manifest.json','mini-host-config.json','data/*.json','assets/**/*','event/**/*','lrc/*.lrc','licenses/**/*']:
        for path in root.glob(pattern):
            if path.is_file():
                apk.write(path,'assets/web/'+path.relative_to(root).as_posix())
PY
"$tools/zipalign" -f 4 "$out/app.apk" "$output"
if [[ ${1:-preview} != release ]]; then
    if [[ ! -f build/preview.keystore ]]; then
        keytool -genkeypair -keystore build/preview.keystore -storepass android -keypass android \
           -alias preview -dname 'CN=Juzi Local Preview' -keyalg RSA -keysize 2048 -validity 3650
    fi
    "$tools/apksigner" sign --ks build/preview.keystore --ks-pass pass:android --out build/juzi-preview.apk "$output"
    "$tools/apksigner" verify --verbose build/juzi-preview.apk
fi
