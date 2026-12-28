# Sangkeuh Translation

Open [Falam → English](http://127.0.0.1:8765/) and click **Record**. Allow microphone access the first time. Speak a short Falam phrase into the default microphone and pause. English appears automatically with the recognized Falam underneath. The first translation may take a minute.

Recording ends after about a second of quiet or ten seconds total. Click **Stop** to finish earlier. Background noise may prevent silence detection. Results are experimental and stay on the translation page.

## Run locally

On a Mac with [uv](https://docs.astral.sh/uv/) and [Ollama](https://ollama.com/) installed, start Ollama. From the project directory run the following once for setup, then use `./start.command` for subsequent sessions.

```sh
./setup.sh
./start.command
```

Setup downloads Python dependencies, about 4 GB of [MMS speech weights](https://huggingface.co/facebook/mms-1b-all) including the cfm adapter, and the llama3.2 Ollama model if missing. MMS uses CC BY-NC 4.0. Check license suitability before use. Use Control-C in the server terminal to stop.

## Translation providers

[Switch providers and compare results](docs/translation.md). Ollama runs locally by default. Bedrock, OpenAI and Gemini are opt-in and send Falam text off the computer. All tested models made substantial errors. Keep a fluent reviewer in the loop.

For the OpenAI test, run `./start-openai.command` and open [the separate translator on port 8766](http://127.0.0.1:8766/). It sends transcript text to GPT-5.4 with medium reasoning and incurs API charges. Microphone audio stays on the computer. Port 8765 continues to use the regular configuration.

## Optional AV studio

1. In Chrome, open the [operator studio](http://127.0.0.1:8765/web/studio.html). Choose **Open display** and move that window to an extended monitor. Enter fullscreen. The display starts black.
2. Choose **Load test caption**, then **Send live**. Check readability. Press Escape in the operator window to clear. Captions also expire after 10 seconds.
3. In OBS on this computer, add a browser source using `http://127.0.0.1:8765/display?theme=overlay` at the production resolution for a transparent background.
4. Choose **Enable audio** and allow microphone access. Pick a browser-visible device. Use a mono speech submix for a multichannel interface. The app initially opens the system default to obtain permission and device names. Verify the meter and avoid clipping.
5. Choose **Record phrase**, speak Falam for a few seconds and choose **Stop & transcribe**. Recording stops at 10 seconds. The first request loads the model and can be slow. Correct the transcript if necessary, then click **Draft English** to regenerate. Editing Falam clears the previous English draft.
6. Have a fluent speaker check the English and edit it before **Send live**. Models can confidently invent translations. Type English manually if needed. Test silence, names, numbers and negation before considering live use.

## Prototype limits

This version uses browser mono capture, 16 kHz PCM, local CPU recognition and a configurable translation provider. It handles one phrase at a time. Continuous listening, automatic publication and hardware channel selection are future work. Language accuracy and venue latency are unverified.

The app keeps audio in memory and does not save recordings or transcripts to disk. The operator fields and latest caption can remain in memory after screen expiry. Clear the screen, close the tabs and stop the service after a rehearsal. Use a trusted computer. All windows share one local output, polled every 120 ms. There is no operator login.

Run `.venv/bin/python -m unittest -v` for API tests. Check the [project plan](docs/plan.md) and [proposed architecture](docs/architecture.md) for the longer-term design.
