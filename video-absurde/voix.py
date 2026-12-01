"""Synthèse vocale neuronale (voix Piper, via sherpa-onnx), 100 % hors ligne.

Usage : python3 voix.py travail.json
travail.json = {"modele": "fr_FR-upmc-medium", "locuteur": 1, "vitesse": 1.0,
                "phrases": [{"texte": "...", "sortie": "plan_0.wav"}, ...]}
"""
import json, sys, wave, os
import numpy as np
import sherpa_onnx

ICI = os.path.dirname(os.path.abspath(__file__))
travail = json.load(open(sys.argv[1], encoding="utf-8"))
nom = travail.get("modele", "fr_FR-upmc-medium")
dossier = os.path.join(ICI, "modeles", f"vits-piper-{nom}")
if not os.path.isdir(dossier):
    sys.exit(f"Voix « {nom} » absente : lance ./installer-voix.sh")

tts = sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(
    model=sherpa_onnx.OfflineTtsModelConfig(
        vits=sherpa_onnx.OfflineTtsVitsModelConfig(
            model=os.path.join(dossier, f"{nom}.onnx"),
            tokens=os.path.join(dossier, "tokens.txt"),
            data_dir=os.path.join(dossier, "espeak-ng-data"),
            noise_scale=travail.get("expressivite", 0.667),
        ),
        num_threads=4,
    ),
))
for p in travail["phrases"]:
    audio = tts.generate(p["texte"], sid=int(travail.get("locuteur", 0)), speed=float(travail.get("vitesse", 1.0)))
    pcm = (np.clip(np.array(audio.samples), -1, 1) * 32767).astype(np.int16)
    with wave.open(p["sortie"], "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(audio.sample_rate)
        w.writeframes(pcm.tobytes())
