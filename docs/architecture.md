# Live caption architecture

**Proposed first deployment** — One AV computer runs a local service, a private operator browser and a presentation view. Keep the house sound system independent so stopping the app cannot interrupt the audience audio. The [project plan](plan.md) defines the rehearsal gates.

```mermaid
flowchart LR
    Mixer[Mixer] --> PA[House audio]
    Mixer -->|Speech aux or USB channel| Input[Capture and meter]
    Input --> VAD[Speech segmentation]
    VAD --> ASR[Falam recognition]
    ASR --> MT[Target translation]
    MT --> State[Session controller]
    State -->|Drafts and health| Desk[Operator]
    Desk -->|Approve, type, clear| State
    State -->|Published captions only| View[Display page]
    View --> Screen[Extended display or projector]
    View --> OBS[OBS browser source]
```

## Venue routing

- Prefer a speech-only aux send or isolated USB channel. Check the device, channel and sample rate during setup. For a multichannel console, select the intended channel before downmixing. If the driver does not expose that channel, route a dedicated submix to an available interface. Never play captured audio back into the mixer.
- Open `/operator` on the control monitor. Select input and target, verify signal and clipping, and test against a private preview. Start blank. Require an explicit action to go live.
- For a projector, extend the desktop and put `/display` fullscreen on the second output with a solid background. For OBS on the same computer, use `/display?theme=overlay` as a transparent browser source above video. Match the production canvas. Use a two-line lower third with adjustable margins, type size and contrast. Split long text at phrase boundaries before publishing. Test Unicode rendering and avoid cutting a word or grapheme in half.
- A separate production computer can take the show computer’s video output through the venue’s capture chain. Networked display clients are outside the initial scope.

## Components and boundaries

Start with a Python service using FastAPI, WebSockets and a PortAudio capture adapter such as sounddevice. Serve both views as lightweight HTML, CSS and JavaScript. This keeps audio selection and model experiments in Python and gives production software a URL. Prove driver compatibility on the venue computer before committing to this stack.

| Component | Responsibility | Test substitute |
| --- | --- | --- |
| Audio source | Capture timestamped frames at the device rate into a bounded buffer. Keep inference out of the audio callback. | Replay a permitted WAV file or generated silence |
| Segmenter | Resample to the recognizer’s required format, detect voice activity and assign utterance IDs | Scripted phrase boundaries |
| Recognizer | Return Falam text, timing and finality for each segment | Timed transcript fixture |
| Translator | Accept finalized text, source, target and optional reviewed terminology. Return plain target text or an explicit failure. | Lookup table of approved examples |
| Session controller | Own mode, publication order, expiry, health and operator actions | Deterministic clock and delayed responses |
| Display | Render current published state only, acknowledge paint and blank on expiry | Browser test recording visible text and timing |

Run heavy inference in a separate worker process so controls stay responsive. Local adapters are the default. A remote adapter requires explicit configuration and permission for the data it receives. Never switch to a cloud provider automatically.

## Timing and ordering

1. Start with 20 ms frames, 200 ms of pre-roll, about 400 ms of trailing silence and a four-second forced split for long speech. Tune on Falam samples. Add overlap only with duplicate suppression. A batch model can process completed segments while the next segment is captured.
2. Stamp each segment with a monotonic start and end time. Record queue wait, recognition, translation, operator wait and display acknowledgement. Use a video of a timed test or an observer to verify actual screen delay. A browser acknowledgement cannot measure the projector’s own delay.
3. Limit pending work to two segments per stage initially. Drop the oldest waiting segment on overflow and alert the operator. Expire automatic results older than six seconds from speech end. Keep processing current speech. Show gaps and drop counts privately.
4. Publish in increasing segment order. If a newer segment has already aired, discard older completions. Only publish finalized translations in automatic mode. Allow an explicit operator replacement of the current caption.

## Control and display protocol

The controller owns a session ID, a generation counter and a monotonically increasing publication sequence. Each worker result carries its original session, generation and segment ID. Invalidate outstanding work on clear, pause, input or target change, manual takeover and stop. Ignore late replies from earlier generations.

| Action | Audience result |
| --- | --- |
| Preview | Blank while the operator reviews drafts |
| Take live | Publish the selected draft or typed caption |
| Auto | Publish future final translations only after the operator enables this mode |
| Clear | Blank immediately, discard pending work and allow fresh speech in the current mode |
| Pause | Blank and block publication until explicitly resumed |
| Stop | Blank, release capture and discard session content |

Serve a read-only display socket separately from the operator socket. Send a complete snapshot on connect and on each publication. Example display payload with illustrative text follows.

```json
{
  "session": "rehearsal-01",
  "generation": 3,
  "sequence": 42,
  "language": "en",
  "text": "Welcome, everyone.",
  "remainingMs": 4500
}
```

Use empty text and zero remaining time for blank. The server calculates remaining lifetime at send time. The client starts a local expiry timer, cancels the preceding timer on replacement and ignores older sequences within a session. Reconnect to the current snapshot without replaying history. Send a heartbeat each second. Blank on disconnect or after three missed heartbeats. A new session always starts blank.

## Failure handling and privacy

- On audio loss, blank automatic output, alert the operator and keep manual controls available. Require a fresh meter check before restarting capture. Never pick a different microphone silently.
- On model timeout, skip the segment. After repeated failures, pause automation and offer manual entry. Keep provider errors, source text and drafts off the audience screen.
- Bind to loopback only. Validate Host and Origin, require a per-session operator credential for commands and keep provider keys server-side. Render captions as text. Give the display no control privileges.
- Keep audio and text in volatile buffers by default. Exclude content from logs and crash reports. Use aggregate timing and error counts for diagnostics. For approved evaluation recordings, agree on who may access them and when to delete them before collection.

## First integration test

Start with simulated input. Publish a manual line, delay the next translation, clear, then release the delayed result. Verify that both an existing display and a newly opened display remain blank. Publish a fresh line, disconnect the service and verify local blanking. Repeat with the real venue output before adding automatic publication.
