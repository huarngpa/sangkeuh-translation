# Fine-tuning Falam–English speech recognition

**Decision** — Start with a reviewed benchmark. Train a small adapter only if a baseline test shows recurring recognition errors that survive audio and decoding fixes. The first model should write what people actually say, including English inside a Falam sentence. English caption translation remains a separate step.

**Status** — Proposed work. This plan does not enable recording, upload data, provision compute or start training. The quantities and thresholds below are initial targets to review with Sangkeuh.

## 1. Establish what is failing

The app currently uses [OmniASR LLM 300M v2](https://huggingface.co/hf-audio/omniasr-llm-300m-v2) with the Falam hint `cfm_Latn`. MMS was retired from the live app after memory pressure during comparison. Use the historical version at `06ee8c7` separately if an MMS baseline is needed. The existing logs contain timings and character counts. They cannot tell us which words were wrong or recreate past audio.

| Observation | First experiment | Decision |
| --- | --- | --- |
| A speaker reports a t-like sound appearing as an o-like symbol | Save a speaker-approved example with the expected word, raw hypothesis, model and Unicode code points. Compare the API response with the displayed text. | Fix display or encoding errors directly. Treat repeated acoustic substitutions as training candidates. |
| English words disappear, change spelling or become Falam words | Decode the same clips with the Falam hint and with the hint omitted. Include switches in both directions. | Choose the better baseline per test category. A language hint may help Falam while hurting English. |
| Words disappear at chunk boundaries | Compare hand-cut complete phrases against the same continuous audio replayed through [the live segmenter](../web/continuous.js). | Tune segmentation first if the complete phrases work. |
| Accurate transcripts produce poor English | Compare translation of human references and machine transcripts. Include English-only lines, which the current unchanged-output check can reject. | Track translation and English passthrough failures separately from speech errors. |
| Comparison mode falls behind | A 10-second segment took 93 seconds on the 16 GB show Mac with both models loaded. Replay one recognizer at a time in separate processes. | Treat speed and memory as separate release gates. Fine-tuning alone cannot resolve this stall. |

The installed MMS Falam vocabulary contains `t`, `o` and `ò`, but lacks `ṭ`. Omnilingual can represent `ṭ`. This does not establish that any two characters are interchangeable. Preserve distinctions in the [Falam orthography guide](https://orthographyclearinghouse.org/manuals/falamOrthography.pdf#page=21). Never apply a blanket o-to-t replacement. Verify that the training tokenizer can encode and decode each approved spelling before training.

## 2. Build the first benchmark

**First working session** — Sangkeuh and a fluent reviewer agree on the target variety and spelling conventions. Record 10–20 minutes with permission from at least three speakers, as proposed in the [project plan](plan.md). Use these examples for development. Expand to 30–60 reviewed minutes across at least six speakers for an initial benchmark, including separate evaluation speakers.

| Speech to collect | What to listen for |
| --- | --- |
| Natural Falam conversation and announcements | Pace, regional variants, ordinary vocabulary and pauses |
| Mixed Falam and English, ideally at least one third of the pilot | Mid-sentence switches, English AV terms in Falam, Falam names in English and multiple switches |
| Short English-only turns | Correct English spelling and preservation of names, times and quantities |
| Speaker-selected contrast words in full sentences | Plain t, dotted ṭ, o-like sounds, and words differing by one meaningful sound |
| Actual mixer feed, distant microphone, room noise and silence | Missing beginnings, clipping, unwanted speech during silence and background voices |

Collect both uninterrupted passages and short clips. Include spontaneous speech beyond familiar readings. Repeat a few utterances through a close microphone and the AV chain to isolate capture problems. Tag simultaneous speakers separately from one speaker switching languages. Keep overlapping voices as a stress test in the first round.

### Capture and review workflow to build

1. Add a separate, opt-in collection page. Leave the live translator ephemeral. Let the speaker preview, discard or explicitly save each recording. Disable remote translation on this page.
2. Save the original recording when permitted. Derive mono 16 kHz PCM audio for training and keep source offsets. Prefer 2–10 second utterances ending at natural pauses. Flag cut words, noise, clipping and overlap.
3. A fluent reviewer listens and writes the verbatim reference. Keep English in English, preserve names, numbers and disfluencies, and use Unicode NFC. Document punctuation, casing, borrowed words and uncertain spans. Store the model hypothesis separately. Never silently accept it as a label.
4. Have a second fluent reviewer check the entire evaluation set, all disputed words and a sample of training clips. Reconcile disagreements and exclude unresolved labels from training.
5. Export a private, versioned manifest. Verify checksums, permission scope, duration, speaker separation and label completeness before each run.

Example manifest shape with placeholders only. Each saved clip occupies one JSONL line. The time offsets refer to the parent recording. Keep identities and consent records in a separate restricted location.

```json
{"id":"clip-001","speaker":"spk-04","session":"session-02","parent":"rec-03","start_ms":12000,"end_ms":17400,"audio":"clips/001.wav","sha256":"<digest>","reference":"<verbatim mixed speech>","languages":["cfm","en"],"switches":2,"condition":"mixer","review":"approved","permission_id":"grant-04","split":"train"}
```

**Data handling** — Obtain separate permission for recording, training, evaluation, remote processing and redistribution. Record scope, retention date and withdrawal contact before collection. Use restricted encrypted storage outside the repository for voice data, labels, manifests and checkpoints. Exclude bystanders without permission. On withdrawal, quarantine affected clips, remove them from future exports, and trace affected model versions for review and possible retraining. Public audio used for smoke tests requires its own rights review before any training use.

## 3. Freeze the evaluation before tuning

- Assign speakers and their entire sessions to train, development or test before cutting clips. Reserve at least two unseen speakers for final evaluation. Keep repeated prompts, duplicate audio, alternate microphone recordings and augmented copies together. Remove cross-split duplicates. Never use final test examples for prompt design, glossary building or model selection.
- Run MMS, hinted Omnilingual and unhinted Omnilingual on identical inputs. Score each in isolation. Also replay the continuous sessions through the production segmenter. Save raw outputs privately and report aggregate metrics by speaker, language mix and audio source with sample counts.
- Use development data to choose the baseline, normalization rules, checkpoint and decoding settings. Unlock the test set only after selecting a candidate. If it informs further tuning, reserve fresh speakers for the next release decision.

| Measure | How to interpret it |
| --- | --- |
| Word error rate (WER) | Sum substitutions, deletions and insertions, then divide by reference words. Report mixed speech, Falam-only and English-only separately. |
| Character error rate (CER) | Use NFC and consistent case and punctuation rules. Keep diacritics. Count substitutions involving t, ṭ, o, ò and θ separately after alignment. |
| English retention and critical details | Mark English spans in the reviewed references. Count correctly retained English words and exact matches for names, numbers and negation. Report omissions and invented words. |
| Live behavior | Measure recognition time divided by audio duration, median and p95 delay from speech end to visible Falam, peak memory, swap growth, queue depth, drops and false speech on silence. Report cold starts separately. |

## 4. Run a small training experiment

**Entry gate** — Confirm a repeatable recognition deficit on clean, human-reviewed mixed speech. Aim for 5–10 hours of approved training audio from diverse speakers, separate from development and test sets. If the deficit is confined to recording quality, segmentation or a confirmed spelling conversion, fix that first. More hours are useful only if the reviewed examples cover remaining errors.

1. Start from the same Omnilingual checkpoint revision pinned in [setup.sh](../setup.sh). Confirm the base and dataset licenses for the intended use. The [MMS baseline](https://huggingface.co/facebook/mms-1b-all) has a noncommercial license. Review the [upstream training recipes](https://github.com/facebookresearch/omnilingual-asr) and validate compatibility with the installed Transformers conversion.
2. Train on audio paired with the original mixed-language transcript. Match the selected inference hint. Mask prompt, audio placeholders and padding from the training loss. Overfit a tiny training-only batch first to catch incorrect labels, sampling rates or token alignment.
3. Freeze the base model. Try a low-rank adapter on decoder attention projections with rank 8, learning rate 0.0001 and up to three epochs as starting values. Confirm the actual trainable parameter names and count. Select by development mixed-speech WER and check Falam-only regressions. If acoustic confusions persist, compare adapting the upper speech encoder or audio projection in a separate run.
4. Change one factor per run. Track the code commit, base revision, private manifest hash, seed, preprocessing, precision, training settings, runtime, cost and checkpoint. Stop on worsening development scores. Review recurring substitutions with Sangkeuh before expanding collection toward 25–50 hours.
5. Run training away from the show computer. Before renting a GPU, confirm the data permits that environment, measure memory on a short trial and set an explicit spend cap and shutdown time. Remote training does not require remote inference.

## 5. Decide whether to ship

Proposed gates for a **supervised pilot** against the strongest deployable baseline on identical held-out clips:

- Reduce mixed-speech WER by at least 15% relative. For example, 40% to 34% qualifies. Limit Falam-only and English-only WER regressions to two absolute percentage points each.
- Improve English word retention without increasing critical name, quantity or negation errors. Review the actual t/ṭ and o-like substitutions with fluent speakers. If there are too few examples to judge, collect more before claiming improvement.
- Sustain a two-hour replay on the 16 GB Mac with one engine, real-time factor below 1 over the session, no growing queue or swap trend, and no dropped segments or crashes. Measure English caption latency separately against the [live pilot targets](plan.md#2--connect-the-live-pipeline).
- Load the candidate as a versioned option in [speech.py](../speech.py) behind the existing `/speech` endpoint. Keep the baseline selectable. Roll back on quality regressions or unstable resource use. Automatic audience publication remains subject to the broader project gates.

## Implementation order

| Work item | Proposed owner | Completion check |
| --- | --- | --- |
| 1. Agree on spelling, permissions and sample list | Sangkeuh and fluent reviewers | Signed-off guidance and a list of real error pairs |
| 2. Build opt-in clip capture and correction | Engineering | Save, replay, edit, discard and export work without remote requests |
| 3. Build the offline scorer | Engineering and reviewers | Reproducible baseline report on identical clips, one model at a time |
| 4. Collect and review training data | Speakers and reviewers | Approved splits pass consent, leakage and tokenizer checks |
| 5. Train and evaluate one adapter | Engineering | Versioned experiment report with a ship, revise or stop decision |
| 6. Rehearse at the venue | Sangkeuh and engineering | Two-hour test results, review of captions and a demonstrated rollback |
