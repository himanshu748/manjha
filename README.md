# Manjha: a kite fight you win with your heartbeat

Every January the sky over India fills with kites, and rooftops turn into a giant game of *pech*: two kites cross strings and the sharper *manjha* (kite string) cuts the other loose. Manjha is that kite fight, played with your body.

- **Your breath flies the kite.** The [Presage SmartSpectra SDK](https://github.com/Presage-Security/SmartSpectra) reads your chest movement from the webcam.
- **Your heart sharpens the string.** Breathe slowly and evenly and your pulse starts rising on each inhale and falling on each exhale. Manjha measures that heart-breath sync and turns it into string strength, up to glowing gold.
- **Rival kites cross your string.** Each pech lasts three seconds and the stronger string wins. "Kai Po Che!"
- **Panic and a storm rolls in.** A pulse above your resting level brings clouds, rain, gusts and a weaker string until you settle.

![A kite fight in the storm](docs/pech.png)

## Why it needs SmartSpectra

The core mechanic is the relationship between two live signals from one camera: breathing and heart rate. Motion tracking alone cannot fake string strength.

| Live signal | What it does in the game |
| --- | --- |
| Chest breathing trace (`breathing.upperTrace`) | Moves your kite every frame |
| Pulse rate (`cardio.pulseRate`) | Heart-breath sync, resting pulse and the storm |
| Breathing rate (`breathing.rate`) | Round summary |
| Expressions (`face.expression`, happy score) | A real smile gives a "Shabash!" bonus |
| Validation status | Friendly hints like "Lean back a little so your shoulders show" |

How the pieces fit:

1. **Smooth kite.** The trace arrives in batches, so Manjha buffers about 24 seconds and plays it back about 1.5 seconds late. A "now" bead on the guide shows where your breath is this instant.
2. **Calibration.** Two practice breaths teach the game which way "in" moves the trace for your camera, and record your resting pulse.
3. **Heart-breath sync.** The last 30 seconds of pulse and breathing are resampled to 2 Hz and correlated over a 0 to 4 second lag. A pulse that swings less than 1.5 bpm counts as zero, so noise cannot fake it.
4. **String strength** = 55% sync + 25% time in rhythm + 20% calm (pulse near resting).

## Accessibility

- Hands-free: breath and heart are the only inputs. Esc ends a round.
- Sound cues: rising tone to breathe in, falling tone to breathe out, chimes for wins and losses. Events are announced to screen readers.
- Two paces: Slow (4 in, 6 out) or Gentle (3 in, 4 out).
- Reduce motion (no rain or gusts) and high contrast modes.

![Welcome screen](docs/welcome.png)

## Run it

Requirements: Node 20+, a webcam, and a free SmartSpectra API key from [physiology.presagetech.com](https://physiology.presagetech.com/auth/register). Supported by the SDK: Windows x64, macOS Apple Silicon, Linux x64 or ARM64 (glibc 2.35+).

```bash
npm install
npm start            # paste your key on the start screen, or:
PRESAGE_API_KEY=your_key npm start
```

No camera handy? `npm run demo` drives the game with a synthetic breath and pulse signal. A "Demo signal" badge is shown the whole time so it is never confused with a real reading.

```bash
npm test             # signal engine, heart-breath sync, scoring and metrics parsing tests
```

## Consent and data handling

- **Consent:** the camera starts only after you tick "I agree to turn on my camera for this round" and press Start. It stops when the round ends, when you press Esc or when you close the window.
- **Storage:** Manjha never records, saves or uploads video. Breathing, pulse and expression numbers live in memory for the current round only.
- **Sharing:** Manjha sends nothing to any server of its own. It has no analytics.
- **Retention and deletion:** round data is discarded when the round ends or the app closes. If you choose "Remember on this computer", your API key is stored encrypted with the operating system keychain (Electron `safeStorage`) in the app data folder; clearing the app data deletes it.
- **SDK telemetry:** off by default. Manjha passes `enableTelemetry: false` unless you tick the optional diagnostics box. Per [Presage's telemetry docs](https://presagetech.com/docs/smartspectra-sdk/telemetry-and-privacy), telemetry contains session summaries and readiness reports, never raw frames or measured vitals. The SDK still contacts Presage to validate your API key.
- **AI services:** none. Manjha does not call any LLM or AI service.
- **Not medical:** Manjha is a game. "Heart sync" is a game score, not a health measurement. It makes no diagnosis or treatment claims.
- **Electron hardening:** context isolation and sandbox on, camera permission granted only to the bundled page, navigation and pop-ups blocked.

## Project layout

```
src/main.js              Electron main: window, SmartSpectra IPC bridge, key store
src/preload.js           SmartSpectra preload + a tiny Manjha bridge
src/renderer/app.js      Screens, SDK session, game loop
src/renderer/breath.js   Signal engine: buffering, guide rhythm, heart-breath sync, string strength, scoring
src/renderer/signals.js  Metrics packet parsing + demo breath and pulse signal
src/renderer/game.js     Canvas scene: dusk sky, rooftops, kites, pech, storm
src/renderer/cues.js     Sound cues for playing by ear
test/                    node:test unit tests
```

## License

MIT for Manjha's code. The SmartSpectra SDK is licensed separately by Presage Technologies.
