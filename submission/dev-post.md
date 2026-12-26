---
title: Manjha: a kite fight you win with your heartbeat (Presage SmartSpectra)
published: false
tags: devchallenge, presagechallenge, gamedev, electron
---

*This is a submission for the [Presage SmartSpectra SDK Challenge: Round Two](https://dev.to/challenges/presage-2026-12-09).*

## What I Built

Every January in India the sky fills with kites for Makar Sankranti, and the rooftops turn into a giant game of *pech*: two kites cross strings and whoever has the sharper *manjha* (glass-coated kite string) cuts the other one loose. The winner shouts "Kai Po Che!"

**Manjha** is that kite fight, played with your body instead of your hands.

- **Your breath flies the kite.** Your webcam reads the rise and fall of your chest and the kite climbs and dips with it.
- **Your heart sharpens the string.** When you breathe slowly and evenly, your pulse naturally speeds up a little on each inhale and slows down on each exhale. Manjha measures how closely your pulse follows your breath. The better the sync, the stronger your string, until it glows gold.
- **Rival kites dive in and cross your string.** Each *pech* lasts three seconds. Strongest string wins. Cut their kite and the sky cheers "Kai Po Che!"
- **Panic and the weather turns.** If your pulse climbs above your resting level, clouds roll in, rain falls, gusts shake your kite and your string weakens. The only way out is to slow down.

No controller, no keyboard, no mouse. You cannot fake your way through it by bobbing your shoulders, because the string strength comes from your heart rate, not from motion.

## Demo

<!-- YouTube or Loom link here: live camera, real Presage signals -->

![A kite fight in the storm](PECH_IMAGE_URL)

`npm run demo` also plays a full round on a synthetic breath and pulse signal, clearly badged "Demo signal", for anyone without a camera. The video above uses the real SDK.

## Code

{% github himanshu748/Patang %}

Repo: REPO_URL (setup steps are in the README: `npm install`, then `npm start` with your SmartSpectra API key). The signal engine has unit tests (`npm test`).

## How It Responds to Human Signals

### Why this needs Presage

Plenty of games can track a moving chest with a webcam. What makes Manjha work is that SmartSpectra gives me **breathing and heart rate together, from the same camera, at the same time**. The core mechanic is the relationship between the two signals, so it only exists because both arrive in one stream.

| Live signal | Use in the game |
| --- | --- |
| `breathing.upperTrace` (chest trace) | Moves your kite every frame |
| `cardio.pulseRate` | Heart-breath sync (string strength), resting pulse, storm |
| `breathing.rate` | End-of-round summary |
| `face.expression` happy score | "Shabash!" smile bonus |
| `validationStatus` codes | On-screen coaching ("Lean back a little so your shoulders show") |

### How it works

**1. Smooth kite from a batched trace.** Trace points arrive in packets with absolute timestamps. Manjha keeps about 24 seconds of history and plays it back about 1.5 seconds late, adapting that delay to how far behind the newest packet is. The kite never stutters, and a bead on the guide string shows "now", so the delay reads as a kite trailing on its string instead of lag.

**2. Learn the player in 20 seconds.** Two practice breaths with the guide. Manjha correlates the raw trace with the guide to learn which way an inhale moves it for your camera angle, and takes your median pulse as your resting level.

**3. Heart-breath sync.** Every frame, Manjha resamples the last 30 seconds of pulse and breathing to 2 Hz and finds the best correlation between them over a 0 to 4 second lag (the heart follows the breath by a beat or two). A flat pulse with less than 1.5 bpm of swing counts as zero, so noise cannot fake it.

```js
export function stringStrength({ coherence = 0, rhythm = 0, arousalBpm = 0 }) {
  const calm = Math.max(0, 1 - arousalBpm / 15); // 15 bpm over resting = full storm
  return clamp01(0.55 * coherence + 0.25 * rhythm + 0.2 * calm);
}
```

**4. The SDK call.**

```js
const sdk = new SmartSpectraSDK({
  apiKey,
  requestedMetrics: [...breathingMetrics, ...cardioMetrics, MetricType.EXPRESSIONS],
  enableTelemetry: false, // opt-in only
});
sdk.on('metrics', (buf) => onPacket(readMetrics(decodeMetrics(buf))));
await sdk.start();
```

## Prize Categories

I'm entering **Best Game or Interactive Experience** and **Best Accessibility or Wellbeing Use**.

**Best Game or Interactive Experience.** Your breath and heartbeat are the whole controller. Breath moves the kite, heart-breath sync sets your string strength, and your pulse sets the weather. What makes it fun is the tension of a *pech*: a rival kite dives in, the strings lock, you have three seconds and the only way to win is to stay calm. Panic and the sky turns on you. Win and the rooftops shout "Kai Po Che!"

**Best Accessibility or Wellbeing Use.** Manjha is for anyone who wants a short, playful break that gets them breathing slowly, such as students before an exam or people at a desk all day, and for players who can't use a keyboard, mouse or controller. The need is simple: slow breathing is easy to skip and boring to practise, so Manjha makes it a game you want to win. How I designed it to be usable and respectful:

- **Hands-free.** Breath and heart are the only inputs. Esc ends a round if you need to.
- **Play by ear.** Optional sound cues: a rising tone means breathe in, a falling tone means breathe out, with chimes for a win or a lost kite. Round events are announced to screen readers.
- **Two paces.** Slow (4 seconds in, 6 out) or Gentle (3 in, 4 out) for anyone who finds long breaths hard.
- **Reduce motion** turns off rain and gusts. **High contrast** thickens strings and switches to solid, bright colours.
- **The reward is calm.** The game literally pays you for slowing your breath and settling your pulse. It never punishes a high heart rate with a fail screen, it only makes the sky stormy until you settle.

## Consent and Data Handling

- **Consent:** the camera starts only after you tick "I agree to turn on my camera for this round" and press Start. It stops when the round ends, on Esc, or when the window closes.
- **Storage:** no video is recorded, saved or uploaded. Breathing, pulse and expression values live in memory for the current round only.
- **Sharing:** Manjha has no server and no analytics of its own, and its code never uploads video or your readings. The SmartSpectra SDK contacts Presage to validate your API key, and sends SDK telemetry only if you turn it on (below).
- **Retention and deletion:** round data is gone when the round ends or the app closes. An API key is stored only if you tick "Remember on this computer", encrypted with the OS keychain via Electron `safeStorage`; clearing the app data deletes it. Settings (pace, sound, motion, contrast) are kept in local storage.
- **SDK telemetry:** off by default (`enableTelemetry: false`). An optional checkbox turns it on. Per Presage's telemetry docs it contains session summaries and readiness reports, not raw frames or measured vitals. The SDK still contacts Presage to validate the API key.
- **Optional AI services:** none used.
- **Not medical:** Manjha is a game. "Heart sync" is a game score, not a health measurement, and it makes no diagnosis or treatment claims.

## Agent Session

<!-- Optional: upload a Claude Code transcript at https://dev.to/agent_sessions/new and embed it here, or remove this section. -->

## What's next

A two-player rooftop mode where two people fight their kites against each other with their own heartbeats, and a classroom mode that paces a whole room through one calm minute before an exam.
