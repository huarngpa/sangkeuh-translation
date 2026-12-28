# Sangkeuh Translation

Open [Falam → English](http://127.0.0.1:8765/) or the [OpenAI version](http://127.0.0.1:8766/) and press **Record** once. Allow access to your default microphone. Each Falam line appears as it is recognized and English fills in underneath. Press **Stop** to release the mic and finish pending lines. A new recording clears the previous session.

Keep the browser open and the computer awake. The page requests a screen wake lock where supported. The transcript follows new lines unless you scroll up. The last 100 lines stay in the browser. This is a rolling display and does not save a recording or full transcript. The AV studio remains separate and requires manual publication.

## Compare Falam recognition

The [Falam–English speech fine-tuning plan](docs/fine-tuning.md) covers consented recordings, transcript review, mixed-language testing and deployment criteria.

Open [Compare both](http://127.0.0.1:8766/?compare=1) or select **Compare both · Falam only** before pressing Record. Try one short sentence and press Stop. Each audio segment runs through Omnilingual and MMS locally in sequence. This skips English translation and sends no audio to a hosted provider. Ask a fluent listener to compare names, missing words and meaning with what was spoken.

**Omnilingual · Falam** is the default on both translator pages. It uses the [OmniASR LLM 300M v2 conversion](https://huggingface.co/hf-audio/omniasr-llm-300m-v2) with the explicit `cfm_Latn` language hint. **MMS · Falam** uses the original cfm adapter and is faster on the test Mac. Select it if the pending counter keeps climbing. Neither engine has been validated for your speakers. The first request loads the selected model. Comparison keeps both models in memory. The next normal recording unloads the unused model on that server. Use one server at a time on machines with limited memory. Long clips may take longer to transcribe than their recording duration.

## Run locally

On a Mac with [uv](https://docs.astral.sh/uv/) and [Ollama](https://ollama.com/) installed, start Ollama. From the project directory run the following once for setup, then use `./start.command` for subsequent sessions.

```sh
./setup.sh
./start.command
```

Setup downloads Python dependencies, about 6.5 GB of Omnilingual speech weights, about 4 GB of [MMS speech weights](https://huggingface.co/facebook/mms-1b-all) including the cfm adapter, and the llama3.2 Ollama model if missing. MMS uses CC BY-NC 4.0. Check license suitability before use. Use Control-C in the server terminal to stop.

## Translation providers

[Switch providers and compare results](docs/translation.md). Ollama runs locally by default. Bedrock, OpenAI and Gemini are opt-in and send Falam text off the computer. All tested models made substantial errors. Keep a fluent reviewer in the loop.

For the OpenAI test, run `./start-openai.command` and open [the separate translator on port 8766](http://127.0.0.1:8766/). It sends transcript text to GPT-5.4 with low reasoning by default (set `OPENAI_REASONING=medium` to compare) and incurs API charges. Microphone audio stays on the computer. Port 8765 continues to use the regular configuration.

## Optional AV studio

1. In Chrome, open the [operator studio](http://127.0.0.1:8765/web/studio.html). Choose **Open display** and move that window to an extended monitor. Enter fullscreen. The display starts black.
2. Choose **Load test caption**, then **Send live**. Check readability. Press Escape in the operator window to clear. Captions also expire after 10 seconds.
3. In OBS on this computer, add a browser source using `http://127.0.0.1:8765/display?theme=overlay` at the production resolution for a transparent background.
4. Choose **Enable audio** and allow microphone access. Pick a browser-visible device. Use a mono speech submix for a multichannel interface. The app initially opens the system default to obtain permission and device names. Verify the meter and avoid clipping.
5. Choose **Record phrase**, speak Falam for a few seconds and choose **Stop & transcribe**. Recording stops at 10 seconds. The first request loads the model and can be slow. Correct the transcript if necessary, then click **Draft English** to regenerate. Editing Falam clears the previous English draft.
6. Have a fluent speaker check the English and edit it before **Send live**. Models can confidently invent translations. Type English manually if needed. Test silence, names, numbers and negation before considering live use.

## Continuous capture and diagnostics

A 16 kHz browser worklet retains a short lead-in and splits speech after 1.2 seconds of quiet. After eight seconds it accepts 600 ms pauses, cutting at ten seconds even during uninterrupted speech. Hard cuts may split words. Background noise may trigger unwanted calls. Recognition is sequential, using Apple MPS where available with CPU fallback. Set `ASR_DEVICE=cpu` to force CPU.

Falam appears immediately after recognition. Short segments wait up to 1.8 seconds for speech to resume. During continuing speech the app groups them toward four seconds of audio, with a ten-second grouping window and 400-character limit. Stop flushes the last fragment. Each translation gets the current group plus up to five preceding Falam groups. Recognition gaps reset context. If OpenAI cannot translate a group and a nearby next line becomes available, the app can retry once with that line as extra context when the queue has room. This can add a paid request. Successful translations remain in place. Remote services charge per use and receive that text. Up to three remote translations can run at once. Pending audio and pending text are each bounded at 12 segments. A slow service can cause skipped lines, marked in the transcript. Watch the pending and missed counters. Automatic translation is experimental.

The footer shows the first eight characters of the session ID. Look up that ID in `~/.local/state/sangkeuh-translation/openai.jsonl` or `ollama.jsonl`. The local logs contain UTC times, session and segment IDs, microphone peaks, durations, queue counts, device, context count, response codes, lengths and failure categories. Each log rotates at about 1 MB with two backups. No speech, transcript text, provider responses or keys are logged. Browser events are best effort and cannot reach a stopped server.

## Prototype limits

The main page uses the default mono device. Automatic publication and hardware channel selection are future work. Language accuracy and venue latency are unverified.

The app keeps audio in memory and does not save recordings or transcripts to disk. The operator fields and latest caption can remain in memory after screen expiry. Clear the screen, close the tabs and stop the service after a rehearsal. Use a trusted computer. All windows share one local output, polled every 120 ms. There is no operator login.

Run `.venv/bin/python -m unittest -v` for API tests and `node test_continuous.cjs` for accelerated audio segmentation tests. With Playwright installed and port 8765 running, use `node test_stream.cjs` to simulate three hours of segment arrivals, delayed responses and an overload burst with mocked endpoints. Use `node test_groups.cjs` to check grouping and recovery. With port 8766 running, `node test_compare.cjs /path/to/clip.wav` verifies that both engines receive identical audio and no translation request is made. Use a clip with continuous speech in the first 3.4 seconds. Check the [project plan](docs/plan.md) and [proposed architecture](docs/architecture.md) for the longer-term design.
