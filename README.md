# Sangkeuh Translation

Live translated captions for Falam Chin speech. The goal is for an AV operator to take a speech feed from a mixer, choose an audience language, and put readable captions on a projector or video stream.

**Status — planning only.** The first rehearsal will test one audio feed, one computer and one caption output. English is a proposed first target pending confirmation with Sangkeuh. Each additional language needs its own quality check.

- [Project plan](docs/plan.md) covers the first rehearsal, language experiments and release criteria.
- [System architecture](docs/architecture.md) describes audio routing, operator controls, caption delivery and failure handling.

Start with two independent tests. Run manual captions through the venue display chain. Separately, compare automatic captions against translations reviewed by fluent speakers. Connect the two once both work.

Keep recordings, transcripts, credentials and identifiable test material out of Git.
