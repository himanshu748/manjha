---
title: "Manjha | I flew a Makar Sankranti kite with my breath"
published: false
tags: devchallenge, presagechallenge, gamedev, electron
---

*This is a submission for the [Presage SmartSpectra SDK Challenge: Round Two](https://dev.to/challenges/presage-2026-12-09).*

## What I Built

“One more kite. Then we’ll come downstairs.”

It’s Makar Sankranti. The sun is slipping behind the water tanks, there’s a plate of til chikki on the parapet, and somebody on the next terrace has spotted your red kite. A blue one dips underneath it. The strings cross.

This is the part of a rooftop kite fight called a *pech*. Everybody looks up. For a few seconds, nobody knows which kite will drift away. Then one rooftop erupts. **“Kai Po Che!”** We cut it!

I built **Manjha** around those few seconds. In a kite fight, *manjha* is the string that can cut a rival’s line. In my game, how well you follow the breathing rhythm and how closely your pulse moves with your breath determine how strong that string is.

A funny thing happens when the rival dives in. The instinct is to hold your breath. That’s a terrible way to fly this kite.

You breathe in to climb and out to descend. The red kite follows your chest movement, picked up by a webcam through Presage SmartSpectra. Keep it inside the ring. When the strings cross, keep breathing for three more seconds. If your gold bar matches or beats the blue bar at zero, their kite breaks free and your rooftop gets 100 points. The cut is automatic.

## Demo

**[Watch my 40-second live SmartSpectra round (MP4)](https://raw.githubusercontent.com/himanshu748/manjha/main/docs/manjha-live.mp4)** · [Open the video on GitHub](https://github.com/himanshu748/manjha/blob/main/docs/manjha-live.mp4)

This is one continuous stretch of my round, from the first climb to the second cut. Watch the mint bar at the bottom. It follows my chest movement. The gold countdown next to it is the rhythm I’m trying to match.

- **0:04** — My pulse rises above the starting level. Rain sweeps across the rooftops.
- **0:19** — The strings cross. Watch the two bars as the three-second timer runs down.
- **0:22** — *Kai Po Che!* The first kite breaks free.
- **0:36** — A second cut. So much for “one more kite.”

I chose to share these 40 seconds of gameplay and the readings shown on screen. The built-in recorder leaves my face, microphone and API key out of the clip.

## Code

[Public repository and setup instructions](https://github.com/himanshu748/manjha)

Clone the repository, run `npm ci`, then `npm start`. Enter [your SmartSpectra key](https://physiology.presagetech.com/auth/login), review the camera consent and start. For a camera-free first flight, choose **Learn to cut**. Hold Space while the ring rises, then let go when it falls. In live play, your breath takes over. **Try demo** plays a separate, clearly labelled simulation.

## How It Responds to Human Signals

I used the [SmartSpectra Node SDK](https://presagetech.com/docs/smartspectra-sdk/nodejs). The camera and game have different timing needs. A skyline can afford to skip a frame. A pulse measurement is much more sensitive to dropped frames. After I hit a low-frame-rate warning, I moved camera capture into a separate process so the SDK can consume frames directly. The renderer receives the measurements and updates the game.

- **Flight.** The chest trace arrives in batches. Manjha normalizes the recent range and plays the trace back with a short delay. The glowing bead shows the current breathing cue and your kite follows behind. Two practice breaths calibrate which direction is up.
- **String.** I compare the pulse and breathing curves over a sliding 30-second window. I sample both twice per second and check offsets from zero to four seconds. The highest positive correlation becomes the sync score. A pulse range below 1.5 bpm scores zero sync.
- **Duels.** Once there are enough readings, sync contributes 55% of your string strength, following the guide contributes 25% and staying close to your starting pulse contributes 20%. When the strings cross, the countdown starts. At zero, if your gold bar matches or beats the blue bar, the rival’s kite breaks free. You never press a button to cut.
- **Weather.** If pulse rises above the starting level, gusts and rain build. An optional smile bonus is off by default to reduce camera processing. At the end, stable breathing-rate samples give a before-and-after comparison.
- **Signal loss.** If pulse drops out, the game clears sync and scores only the rhythm of your live breathing. Losing the breath trace pauses the duel and recording. You can reposition yourself and resume without losing your score. After 90 seconds without steering, the camera turns off. You can explicitly reconnect or finish and save your clip.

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
