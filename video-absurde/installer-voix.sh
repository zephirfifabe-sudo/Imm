#!/usr/bin/env bash
# Télécharge les voix françaises neuronales (Piper) et le moteur sherpa-onnx.
set -euo pipefail
cd "$(dirname "$0")"
pip install -q "sherpa-onnx==1.13.8" numpy  # la 2.x ne lit plus le texte directement
mkdir -p modeles
for m in fr_FR-upmc-medium fr_FR-siwis-medium fr_FR-tom-medium; do
  if [ ! -d "modeles/vits-piper-$m" ]; then
    echo "Téléchargement de la voix $m…"
    curl -sSL "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-$m.tar.bz2" | tar xj -C modeles
  fi
done
echo "Voix installées."
