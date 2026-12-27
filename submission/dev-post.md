---
title: "Manjha | A rooftop kite fight powered by breath and heartbeat"
published: false
tags: devchallenge, presagechallenge, gamedev, electron
---

*This is a submission for the [Presage SmartSpectra SDK Challenge: Round Two](https://dev.to/challenges/presage-2026-12-09).*

## What I Built

In January, the rooftops fill up for Makar Sankranti. Two kites cross strings, everyone watches the same patch of sky, and then one kite drifts away. That's a *pech*. The winning rooftop shouts “Kai Po Che!”

I wanted to put those three seconds of suspense into a game. In **Manjha**, you fly a paper kite by breathing. Your heartbeat helps determine whether your string holds. The closer the rival gets, the harder it is to stick to a steady rhythm.

Try **Learn to cut** first. You can rehearse a duel without switching on a camera. Hold Space as the ring rises, then release as it falls. Once you know what a winning cut looks like, your breath takes over in live mode.

The city, kites and strings are built in Three.js. Each kite has a folded sail, a curved spar and a tail that moves behind it. Look for the gold diamonds on the dotted path. They give you something to chase between duels.

## Demo

![A three-second duel in the synthetic preview](https://raw.githubusercontent.com/himanshu748/manjha/main/docs/pech.png)

[Watch the synthetic gameplay preview](https://github.com/himanshu748/manjha/blob/main/docs/preview.mp4). The preview uses simulated inputs and is labelled throughout. The live mode requires a webcam and a Presage key.

## Code

[Public repository and setup instructions](https://github.com/himanshu748/manjha)

Clone the repository, run `npm ci`, then `npm start`. Enter [your SmartSpectra key](https://physiology.presagetech.com/auth/login), review the camera consent and start. With no key, choose **Try demo** to explore the controls and scoring. The two modes never switch automatically.

## How It Responds to Human Signals

I used the [SmartSpectra Node SDK](https://presagetech.com/docs/smartspectra-sdk/nodejs). The camera and game have different timing needs. A skyline can afford to skip a frame. A pulse measurement is much more sensitive to dropped frames. After I hit a low-frame-rate warning, I moved camera capture into a separate process so the SDK can consume frames directly. The renderer receives the measurements and updates the game.

- **Flight.** The chest trace arrives in batches. Manjha normalizes the recent range and plays the trace back with a short delay. The glowing bead shows the current breathing cue and your kite follows behind. Two practice breaths calibrate which direction is up.
- **String.** I compare the pulse and breathing curves over a sliding 30-second window. I sample both twice per second and check offsets from zero to four seconds. The highest positive correlation becomes the sync score. A pulse range below 1.5 bpm scores zero sync.
- **Duels.** Once there are enough readings, sync contributes 55% of your string strength, following the guide contributes 25% and staying close to your starting pulse contributes 20%. When the strings cross, the countdown starts. At zero, if your gold bar matches or beats the blue bar, the rival’s kite breaks free. You never press a button to cut.
- **Weather.** If pulse rises above the starting level, gusts and rain build. An optional smile bonus is off by default to reduce camera processing. At the end, stable breathing-rate samples give a before-and-after comparison.
- **Signal loss.** If pulse drops out, the game clears sync and scores only the rhythm of your live breathing. Losing the breath trace pauses the duel and recording. You can reposition yourself and resume without losing your score. After 90 seconds without steering the camera turns off. You can explicitly reconnect or finish and save your clip.

[Sensor integration](https://github.com/himanshu748/manjha/blob/main/src/sensor.js) · [Scoring and signal processing](https://github.com/himanshu748/manjha/blob/main/src/renderer/breath.js)

## Prize Categories

**Best Game or Interactive Experience.** In a pech, there's no boost button. The player has to keep following the breathing cue even as the rival dives in and the clock counts down.

**Best Accessibility or Wellbeing Use.** I built this for people who want a hands-free game or a short breathing break at a desk. During flight, no keyboard or mouse input is required. Rising and falling tones mark the breathing phases. Duels have audio cues and screen reader announcements. There are two paces, high contrast and a reduced-motion option. You can stop whenever you want.

## Consent and Data Handling

- The camera starts after explicit consent and either Check camera or Start. The optional framing check runs locally for up to a minute without starting a Presage session. During play the preview can be hidden while sensing continues. Esc, ending the round, a terminal error or closing the window ends capture.
- SmartSpectra processes camera frames locally. Manjha does not save or upload them or record microphone audio. The SDK contacts Presage for authentication and usage checks.
- Signal histories stay in memory during play. The results disappear when you leave the summary. There is no Manjha analytics server.
- Optional gameplay recording is off by default. It captures the rendered game, including displayed pulse, sync and breathing motion. It excludes the preview, camera image and key. An external screen recorder can capture the preview. The clip stays in memory until you leave results. Choosing Save writes a local file you can delete. Sharing a clip is a separate choice.
- Preferences are stored locally. Remembering a key is optional and uses Electron safeStorage. Use **Forget** to remove it. Environment variables and local configuration files are managed separately.
- Manjha explicitly disables SDK telemetry unless you opt in for that round. Presage describes account-linked session summaries and device readiness reports, excluding raw frames and measured vitals. Presage controls retention and deletion. [SDK telemetry and privacy](https://presagetech.com/docs/smartspectra-sdk/telemetry-and-privacy).
- Claude and Codex assisted with development. The game calls no generative AI service. Heart sync is a game score with no medical purpose.
