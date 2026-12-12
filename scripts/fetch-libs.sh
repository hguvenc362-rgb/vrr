#!/usr/bin/env bash
# Three.js, MediaPipe (el takibi) ve el modeli dosyalarini indirir.
# APK'nin icine gomulur, boylece uygulama bu dosyalar icin internete ihtiyac duymaz.
set -euo pipefail

LIB=app/src/main/assets/lib
mkdir -p "$LIB/wasm"

THREE_VER=0.160.0
MP_VER=0.10.14

curl -fL --retry 3 -o "$LIB/three.module.js" \
  "https://cdn.jsdelivr.net/npm/three@${THREE_VER}/build/three.module.js"

curl -fL --retry 3 -o "$LIB/vision_bundle.mjs" \
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}/vision_bundle.mjs"

for f in vision_wasm_internal.js vision_wasm_internal.wasm \
         vision_wasm_nosimd_internal.js vision_wasm_nosimd_internal.wasm; do
  curl -fL --retry 3 -o "$LIB/wasm/$f" \
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}/wasm/$f"
done

curl -fL --retry 3 -o "$LIB/hand_landmarker.task" \
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"

ls -la "$LIB" "$LIB/wasm"
