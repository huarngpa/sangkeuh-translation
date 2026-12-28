# Project plan

## What the first show should feel like

Sangkeuh connects a speech-only mixer feed to the show computer. During sound check he selects the input and channel, sees the level meter move, and sends a test caption to a preview monitor. He checks line breaks from the back of the room. When ready, he takes captions live. One control immediately blanks the screen. If automation fails, a bilingual operator can type captions using the same output.

The first release covers translated text. Dubbed audio, phone distribution and simultaneous audience languages can follow after the live workflow is proven. The [speech fine-tuning plan](fine-tuning.md) starts with a reviewed benchmark for mixed Falam–English speech and defines when to train an adapter.

## Decisions for the first sound check

| Confirm with Sangkeuh | Working assumption | Why it matters |
| --- | --- | --- |
| Computer, OS, mixer/interface, driver and channel numbers | One computer sees a mono speech input | Determines whether a native capture adapter or mixer submix is needed |
| Destination and software, video resolution and available outputs | Extended desktop or same-machine OBS browser source | Determines fullscreen vs transparent overlay and safe margins |
| Falam variety, spelling, mixed languages and first audience language | Falam Chin to English, one speaker at a time | Determines reviewers, examples and glossary |
| Internet reliability, permission to process speech remotely, recording consent and intended commercial use | Local processing, no recording, no remote calls | Constrains model choice, hardware and testing |
| Staffing, acceptable delay and error tolerance | Operator previews first and can blank at any time | Determines whether automatic publication is appropriate |

## Build in stages

### 1A — Prove the AV path

Build a local operator page and a separate read-only display. Add input and channel selection, a meter with clipping indication, manual caption entry, preview, take live, pause and clear. Include a scripted caption source for demos without a microphone. See the [architecture](architecture.md) for control semantics.

**Rehearsal check** — Route the selected mic, then speak into an unselected channel to verify isolation. Send short and long captions with Falam diacritics. Try the actual projector or production switcher path. Unplug the interface, reload the display and press clear during a pending update. Pass when the audience sees only intended text, clear works immediately, stale text stays gone and manual entry survives audio loss.

### 1B — Test language quality in parallel

1. With explicit permission, prepare 10–20 minutes of representative clips from at least three speakers. Include natural pacing, background music, silence, names, numbers, negation and code-switching. For a preliminary test without recording permission, use a live read-through and score in the room.
2. Have fluent reviewers provide Falam text and intended target meaning. Agree on spelling and punctuation normalization. Reserve an unseen speaker or session for evaluation. Keep examples used to tune prompts or glossaries out of the evaluation set.
3. Test recognition alone. [Hugging Face’s language index](https://huggingface.co/languages) identifies Falam Chin as `cfm`. [Meta MMS-1B-All](https://huggingface.co/facebook/mms-1b-all) lists `cfm` and CC BY-NC 4.0. Treat it as a candidate for permitted evaluation only. Check usage rights before adoption and measure speed on the actual computer. Language coverage alone gives no live quality guarantee.
4. Test translation on human transcripts first. Compare a locally runnable multilingual model against a bilingual reference. If remote processing is approved, optionally compare a hosted model on the same examples. Record exact model versions and settings. Verify the model handles Falam specifically. Never silently substitute another Chin language.
5. Repeat translation on machine transcripts. Compare errors with step 4 to identify which stage needs work. If translation works only on clean text, try operator corrections. If neither path is usable, keep manual captions and investigate better models or consented data.

**Deliverable** — A report with aggregate results by speaker and condition, model licenses, hardware, cost per hour, failure examples cleared for sharing and a recommendation for manual, assisted or automatic operation. No translation provider is selected yet.

### 2 — Connect the live pipeline

Feed short speech segments into the best permitted recognition and translation adapters. Show drafts privately. Begin with operator approval. Run a 30-minute private rehearsal against the real mix, including continuous speech, silence, a device disconnect and a stalled model. Compare the projected output with reviewer notes.

| Proposed pilot check | How to score |
| --- | --- |
| Meaning preserved in at least 90% of 100 or more held-out phrases | Bilingual reviewer marks each usable, misleading or missing. Count missing phrases as failures. Report raw counts and critical errors separately. |
| No unresolved critical errors | Review reversed meaning, incorrect names or quantities and invented speech during silence. A critical failure blocks automatic publication pending fixes and retest. |
| Median delay ≤ 3 seconds and 95th percentile ≤ 6 seconds | Measure from actual phrase end to visible translated text, including silence detection. Report approval time separately and include it in assisted totals. Count dropped phrases. |
| Reliable display and recovery | No stale or duplicate captions during the rehearsal. Clear within 250 ms on a healthy local connection. Confirm readability from the back row. |

Track character and word error rates as recognition diagnostics. Use reviewer judgments for the audience decision. These thresholds are proposals for rehearsal, not measured results. Agree on them with Sangkeuh before testing. If quality or delay misses the target, stay in assisted or manual mode and retest with fresh material.

### 3 — Pilot and expand

Run a supervised event with an assigned operator and a fallback plan. Save only approved aggregate metrics and review issues afterward. For each new target, test direct Falam translation first. Compare an English intermediate step only if needed, measuring added delay and meaning loss. Validate fonts, direction, wrapping and glossary with a reader of that language before enabling it. Add simultaneous outputs only after measuring resource use per target.
