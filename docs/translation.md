# Swapping Falam translation providers

Speech recognition stays on this computer. The server loads one translator at startup. The interface is `async translate(text: str) -> str` for Falam Chin to English. A provider can decline a translation or report a service failure. The common wrapper rejects empty, oversized, incomplete and certain unusable results. It cannot verify meaning.

Copy `.env.example` to `.env`, set the provider and optionally its model, then restart the service and reload the browser. Environment variables override the file. Keep keys server-side. The browser shows the provider and refuses to send a translation through a provider different from the one it loaded. There is no automatic fallback.

| TRANSLATION_PROVIDER | Default model | Requirements |
| --- | --- | --- |
| ollama | llama3.2 | Local Ollama on port 11434 |
| bedrock | openai.gpt-oss-120b-1:0 | AWS SDK credentials, region and permission to invoke the selected model |
| openai | gpt-5.4 | OPENAI_API_KEY or private key file |
| gemini | gemini-2.5-flash | GEMINI_API_KEY |

The OpenAI adapter reads `OPENAI_API_KEY` first, then `~/.config/sangkeuh-translation/openai_api_key` (a single raw key with file mode 600). To try it for one session, run `TRANSLATION_PROVIDER=openai ./start.command`. Storing the key alone leaves the app in local mode.

To try Kimi for one session with existing AWS access, stop the local server first, then run the following.

```sh
TRANSLATION_PROVIDER=bedrock TRANSLATION_MODEL=moonshotai.kimi-k2.5 ./start.command
```

Remote providers receive the recognized or typed Falam text and translation instructions. Expect provider charges and data processing. Use public or consented material. To switch back, stop and restart without overrides or remote settings in .env.

## Repeat a comparison

```sh
.venv/bin/python benchmark.py docs/smoke.jsonl ollama
.venv/bin/python benchmark.py docs/smoke.jsonl bedrock:moonshotai.kimi-k2.5 bedrock:deepseek.v3.2
```

Each line of the input has an id, falam text and expected English meaning. Only falam goes into the prompt. Each output line includes the model, draft or failure, expected meaning and elapsed seconds. Review meaning with a fluent speaker. The first service error stops further calls for that provider. Smoke examples are short excerpts from [Falam Common Language Bible, Luke 1](https://www.bible.com/bible/389/LUK.1.FCL), Bible Society of Myanmar. The file contains three of the eight initial checks.

## First comparison, December 28, 2026

Eight separate fragments from Luke 1 verses 1, 5, 7, 12, 13 (three fragments) and 15. Compared with the [English passage](https://www.biblegateway.com/passage/?search=Luke+1%3A1-15&version=KJV) for key meaning, including who did what, relationships and negatives. Missing or incomplete answers count as failures. These are preliminary judgments by the coding assistant on one passage, without native-speaker review. They do not measure general accuracy. Latency includes the provider call and excludes recognition.

| Model | Main meaning preserved | Median seconds |
| --- | --- | --- |
| Local llama3.2 | 0/8 | 0.67 |
| Bedrock openai.gpt-oss-120b-1:0 | 0/8 | 2.04 |
| Bedrock qwen.qwen3-next-80b-a3b | 0/8 | 0.37 |
| Bedrock deepseek.v3.2 | 3/8 | 0.79 |
| Bedrock moonshotai.kimi-k2.5 | 3/8 | 0.51 |
| Bedrock mistral.mistral-large-3-675b-instruct | 0/8 | 0.37 |

DeepSeek passed 1, 12 and 13b. Kimi passed 12, 13a and 13b. Both missed the elderly couple's circumstances in verse 7. Gemini was tested with simulated responses only. The direct OpenAI follow-up used the same eight texts and translation instructions.

A separate Kimi check through the app used eight machine transcripts of the [MegaVoice Luke sample in the Parte variety](https://megavoice.com/media-cloud/m037894-luke-cfm-falam-chin-audio-bible/). Four returned no translation. Only the pair of names clearly matched. These are different excerpts and a different variety from the clean-text test. There is no verbatim reference for scoring recognition. Obtain matched audio, verbatim Falam and English meaning from fluent speakers before judging recognition or choosing an automatic caption provider.


## Direct OpenAI follow-up

| GPT-5.4 settings | Main meaning preserved | Median seconds |
| --- | --- | --- |
| Original API defaults, 512 output tokens | 2/8 | 1.20 |
| Medium reasoning, 2,048 output tokens | 6/8 | 4.49 |

The original settings passed verses 12 and 13b. Medium reasoning also passed 1, 5, 7 and 13a. It changed the instruction to name the child into a statement of his name in 13c and missed the prohibition on drinking wine and strong drink in 15. The slowest translation took 21.18 seconds. This was the original medium reasoning configuration. This small sample of familiar scripture may overstate performance on spontaneous speech.

On the eight separate machine transcripts from the Parte recording, medium reasoning returned six drafts and declined two. Some fragments matched names and the introduction of Zechariah, while others changed the meaning. Median translation time alone was 8.50 seconds. The app received only previously generated text for this test. No new audio was recorded. The two sets differ, so their results cannot isolate speech recognition errors.


## Continuous mode tuning

The live GPT-5.4 default is now low reasoning. To compare, run `OPENAI_REASONING=medium ./start-openai.command`. The comparison used the same eight Luke excerpts in order with up to three preceding excerpts. Median API time was 1.73 seconds at low effort and 2.49 seconds at medium. Both preserved the main meaning on most examples, though low rendered strong drink as beer in verse 15. These familiar passages are a small smoke test. They cannot establish accuracy for a live event.

Continuous mode uses up to five previous groups, plus an optional following group for a single recovery attempt. Match diagnostics by session and starting segment. A grouped line may cover multiple segments. A translation event with `following: true` is a recovery attempt for that same line. Count the last result per group when evaluating recovery.

## Speech experiments before training

The app uses one local checkpoint. The Falam hint and automatic language settings share its weights. The old dual-model comparison is retired. The live model can fall behind on sustained speech even with one model, so measure pending segments during rehearsals.

On one [public Parte recording](https://megavoice.com/media-cloud/m037894-luke-cfm-falam-chin-audio-bible/) joined to a synthetic English AV sentence, both modes recovered the English words. The two settings differed on names and number formatting. A constructed clip cannot establish accuracy for natural switches. The Falam hint remains the default. Collect fluent corrections on the review page before changing that decision.

The [hosted OmniASR CTC 7B v2 demo](https://huggingface.co/spaces/hugging-apps/hf-audio-omniasr-ctc-7b-v2) processed three public clips in 3.95, 0.53 and 0.41 seconds including network time. It used ɛ in both names on the first clip. It is a different decoder architecture and has no verified spelling advantage. No user recordings were uploaded. This demo is not part of the app.

[Chinland InfoTech](https://chinlandinfotech.com/projects) lists Falam speech recognition. [Chin Voice Lab](https://chinvoicelab.com/) requires sign-in. Public API access, retention and usage rights still need verification. Any future remote speech test with participant audio requires appropriate consent.
