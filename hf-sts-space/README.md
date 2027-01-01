---
title: Rayan Persian Speech-to-Singing
emoji: 🎙️
colorFrom: yellow
colorTo: orange
sdk: gradio
sdk_version: 5.50.0
python_version: 3.10
app_file: app.py
pinned: false
---

# Rayan Persian Speech-to-Singing — GPU validation stage

Private diagnostic service for the dedicated Persian speech-to-singing pipeline.

This stage verifies the private Space API and its requested ZeroGPU runtime. It does **not** contain a speech-to-singing model and does not generate audio. The capability endpoint therefore remains not ready until a licensed model, automatic melody/F0 planner, Persian validation and real WAV inference tests are deployed.
