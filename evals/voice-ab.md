# Voice comparison (sounds human)

Pick the voice by ear, blind, and check what each one costs in speed.

## How to run it

1. Switch the live assistant to one voice:
   ```
   node scripts/create-assistant.mjs https://dial-in-rho.vercel.app --voice=aura2
   ```
   The options are `aura2` (Deepgram Aura-2 "thalia", the default), `cartesia` (Cartesia Sonic 2) and `elevenlabs` (ElevenLabs Flash v2.5). `aura1` is v1's voice. The Cartesia and ElevenLabs voice ids are common stock voices; if Vapi rejects one, pick another id in that provider's library and update `VOICES` in the script.
2. Make one call in Chrome and say the same five things:
   - "How do I shoot RAW and JPEG?" (greeting, search, first steps)
   - "Not done, where's that?" (clarifying question)
   - "Done." to the end (the remaining steps)
   - "How do I enable the turbo night mode?" (not in the manual)
   - "Can I talk to a person?" (hand-off)
3. Repeat for the other two voices. Ideally someone else switches the voices so you don't know which is which.
4. Read each call's voice latency from Vapi (`artifact.performanceMetrics.voiceLatencyAverage`), or run `node scripts/metrics.mjs`.

## Results

| Voice | Sounds human (1–5, blind) | Voice start-up (ms) | Cost per minute | Notes |
|---|---|---|---|---|
| Deepgram Aura-2 (thalia) | | ~450 (3 test calls, Nov 17; Aura 1 was ~260) | Billed to the Deepgram key | |
| Cartesia Sonic 2 | | | Through Vapi | |
| ElevenLabs Flash v2.5 | | | Through Vapi | |

**Pick:** _to fill in_, then set it as the default in `scripts/create-assistant.mjs` and log it in the PRD decision log.
