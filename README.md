# Manjha

It’s Makar Sankranti. You promised to come downstairs after one last flight, but the next rooftop has just sent up a challenger. Your red kite rises. A blue kite dives. The strings cross.

**Breathe in to climb, out to descend.** Keep your rhythm for three seconds. If your gold bar matches or beats the rival’s blue bar at zero, their kite drifts away. *Kai Po Che!*

[**Play now in your browser**](https://himanshu748.github.io/manjha/) · [**Watch the live SmartSpectra demo on DEV**](https://dev.to/himanshu_748/manjha-i-flew-a-makar-sankranti-kite-with-my-breath-4ig0) · [Offline ZIP](https://raw.githubusercontent.com/himanshu748/manjha/main/docs/Manjha-Rooftop.zip) · [Record your own round](submission/demo-script.md)

Manjha is a hands-free 3D kite game built with Presage SmartSpectra, Three.js and Electron for the [DEV SmartSpectra challenge](https://dev.to/challenges/presage-2026-12-09).

## Browser practice

[Start a practice duel](https://himanshu748.github.io/manjha/) on your phone or computer. The browser game uses **simulated signals**. You don’t need a camera, key or download.

Hold Space or press and hold the on-screen button to climb. Release to descend. Keep your red kite inside the ring. When the timer reaches zero, you cut the rival’s string if your gold bar matches or beats the blue one.

Face the Rookie, Trickster and Rooftop King in three eight-second duels with rise times of 3, 4 and 5 seconds. Turn on **Ghost** to see your previous path for each rival. Paths stay in this tab. Uncheck Ghost to erase them.

A practice duel lasts eight seconds of active play. Switching tabs pauses the flight and releases the controls. On slow devices, the game temporarily lowers the scene resolution while keeping text and controls sharp. Scoring and replays use the same fixed 60 Hz simulation at every frame rate.

To play offline, [download the ZIP](https://raw.githubusercontent.com/himanshu748/manjha/main/docs/Manjha-Rooftop.zip), unzip it and open **Manjha.html**. The file includes the game, fonts and 3D renderer.

To build from source after installing dependencies, run `npm run build:web` and open `dist/index.html`. To refresh the downloadable archive, run `python3 scripts/pack-web.py`.

## Rooftop duels

- The Rookie pulls steadily. The Trickster fakes a dive. Staying in the ring during the feint can remove up to 12 points of pressure. The Rooftop King pulls hardest near zero.
- Follow the ring through the last 1.2 seconds to add up to 16 points to the base, capped at 100. Displayed ties go to you. The first decision comes eight seconds into active flight, after desktop calibration.
- Browser practice opens a replay after each duel. The desktop keeps flight uninterrupted. Choose **Replay duels** on the results screen. Select a duel and scrub through the final three seconds. Gold tracks your string, blue the rival, and dots your altitude. Reduced motion disables automatic playback and the snap camera move.
- Desktop duel snapshots contain only derived values in memory. Leaving results clears them. No video recording is needed.

![Simulated Trickster duel replay showing a four-point comeback](docs/duel-review.jpg)

[Watch the simulated Trickster duel](docs/trickster-simulation.mp4) · [Read the scoring logic](src/renderer/duel.js) · [Earlier live demo before the three rivals were added](docs/manjha-live.mp4)

## Play on desktop

Use Node 22 or 24, npm and a desktop display. The native SDK supports Apple Silicon Macs, Windows x64 and Linux x64 or ARM64 with glibc 2.35+. The SDK installer fetches binaries for several platforms. Allow a few hundred MB for the initial download.

```sh
git clone https://github.com/himanshu748/manjha.git
cd manjha
npm ci
npm start
```

**Live camera.** Get your own [Presage key](https://physiology.presagetech.com/auth/login). Enter it in the masked field, or set `PRESAGE_API_KEY` in the environment or a local, untracked `.env` file. The lookup order is environment, file, saved key. Choose **Change** to override a configured key for this session. A user-supplied key is never bundled in the repository.

Use a webcam capable of 30 fps. Close other camera apps. Tick the camera consent box, then choose **Check camera** to check your lighting and framing. This optional local check lasts up to one minute. It uses no microphone, Presage session or recording. Keep your face and shoulders visible. Stop the check with **Esc**, **Close camera** or by unchecking consent.

Press **Start flying** to begin. The **Camera preview** tab above **End round** lets you check framing during calibration and play. The green light means both breath and pulse are available. Amber means the game is waiting or has guidance. Closing the tab during a round hides the picture while sensing continues. **End round** stops the camera. The built-in recorder excludes this panel. A separate desktop screen recorder may capture it.

Direct mode lets the SDK own the camera. The preview requests at most eight small frames per second from that same session. If the SDK supplies no picture, enable **Use browser camera instead of direct capture** under **Play your way** for the next round. The browser option may run more slowly.

**No camera or key.** Choose **Try demo** or run `npm run demo` and select **Watch demo**. This plays a synthetic round, labelled on screen and in exported clips. It never substitutes simulated readings into a camera round.

## How to win

Open **Learn to cut** to try a camera-free practice duel. Hold Space while the ring rises and release when it falls. This control simulates a breath only in the lesson. In a live game, follow the inhale and exhale timer with your breathing.

![The interactive practice duel](docs/lesson.png)

1. Take two comfortable practice breaths with the cue. Use the pace selector for either 4 seconds in and 6 out, or 3 in and 4 out. Practice determines the direction of the trace. Pulse can join later.
2. Follow the glowing bead. Keep the red kite marked YOU inside the ring. It turns mint when you are in rhythm. Your kite trails the current breath slightly to smooth out packets. Pick up gold diamonds for 20 points. If you enable **Smile bonus** under **Play your way**, a smile can give 30 points with an eight-second cooldown.
3. When a rival crosses your line, **pech** begins. At zero, if your gold bar is as long as the blue bar or longer, the game cuts the rival automatically. No button is needed. A win earns 100 points. Losing a kite sends up a replacement. A higher pulse relative to your baseline brings wind and rain.
4. The round takes 150 seconds of active play. Press **Esc** or **End round** at any time. A fresh live round requires fresh consent. You can also enable sound cues, high contrast and reduced motion.

## Signals and implementation

| SmartSpectra data | Game response |
| --- | --- |
| Chest trace, `breathing.upperTrace` | Drives the folded paper kite and the recorded breath bar |
| `cardio.pulseRate` | Starting pulse, string strength, storm and sync indicator |
| Stable `breathing.rate` values | First and last readings in the summary |
| Happy expression score | Smile bonus |
| Validation status | Positioning, lighting and camera feedback |

[The native sensor](src/sensor.js) runs separately from the game. The [renderer](src/renderer/app.js) decodes metrics, gates scoring on fresh signals and coordinates the screens. [Signal processing](src/renderer/breath.js) normalizes a 24-second chest history and estimates heart–breath sync from the last 30 seconds. It samples at 2 Hz, checks lags from 0 to 4 seconds, and ignores pulse swings under 1.5 bpm. While pulse or sync is unavailable, the **Breath only** indicator means string strength comes from recent breathing rhythm alone. With both signals and enough samples, base string strength weights sync at 55%, recent rhythm at 25% and proximity to starting pulse at 20%. These are game mechanics, not clinical measures.

[The 3D scene](src/renderer/game.js) uses a perspective camera, folded sails, animated tails and a [procedural skyline](src/renderer/world.js). A labelled Canvas fallback works without WebGL 2.

## Troubleshooting

- **Camera denied or unavailable.** Allow Electron camera access in system settings. If direct mode cannot open the camera, enable the browser camera, consent again and retry.
- **Low frame rate or error 14.** Turn off the browser camera, close other camera apps and increase lighting. The SDK targets 30 fps. Avoid resource-heavy background tasks.
- **Signal loss.** Calibration allows 90 seconds to pick up breathing. A missing pulse clears sync and keeps flight running on breath. A lost breath trace, missing face or multiple faces freezes your score, duel and recording. They resume when tracking returns. After 90 seconds without steering, Manjha stops the camera and holds your round. Select **Allow camera & resume** to reconnect or **End round** to see your results and save the clip. This also works after a camera disconnect during play.
- **Key or plan error.** Use **Change** to enter a valid key and check access in your Presage dashboard.

## Consent, storage and sharing

- Manjha starts the camera only after consent and an explicit camera check or round start. Esc, ending a round, a terminal error or closing the window ends capture. SmartSpectra processes frames locally. The game never saves or uploads camera frames or microphone audio.
- Signal history is held in memory for the active round. Derived duel samples for the replay include height, pulse when available, ring match, sync and string strengths. Leaving results clears them. The game has no analytics server and calls no external AI service.
- **Record gameplay and readings locally** is off by default. It records the rendered game and selected data including pulse, sync, breath motion and score into a silent WebM. The recorder has no face preview or key field. A clip stays in memory until you leave results. Only **Save gameplay video** writes a file. The save dialog suggests Movies on macOS or the system video folder elsewhere. After saving, the game shows the file path. Click **Show in Finder** or **Show in folder** to locate it. Delete the saved file to remove it. Review it before sharing. See [the recording guide](submission/demo-script.md).
- Pace, camera mode, smile bonus, sound, motion and contrast preferences persist locally. **Remember** uses Electron safeStorage and is disabled if secure storage is unavailable. **Forget** deletes the saved key. Remove any environment or file override separately. Clearing the application's data also resets preferences.
- The SDK contacts Presage to authenticate and check usage. Manjha explicitly disables telemetry by default. Optional diagnostics may include account-linked session summaries and, for readiness tests, device reports. They exclude camera frames and measured vitals. Presage controls retention of those reports and logs. [Presage telemetry and privacy](https://presagetech.com/docs/smartspectra-sdk/telemetry-and-privacy).
- Manjha is a game. It does not diagnose or treat any condition. Breathe comfortably and stop at any time.

## Developer checks

```sh
npm test
npm run build
npm run test:desktop
npm run test:web
node scripts/compare.mjs
```

The comparison script isolates the scoring rule with synthetic inputs. With a fixed five-beat pulse elevation, the same on-cue path scores 98 against the King’s 67 at 80% sync and 54 at 0% sync. With no pulse input, the accessible breath-only fallback scores 100 on that path. The fallback uses a different rule. These are deterministic software tests and say nothing about clinical accuracy.

Browser tests use Chrome on macOS or the executable specified by CHROME_PATH. The comparison script uses synthetic inputs. Desktop tests need a display. They run in a temporary Electron profile using simulated inputs and a denied camera permission. No real camera, key or network service is needed after installation.

## Credits

MIT for this project's code. [SmartSpectra](https://github.com/Presage-Security/SmartSpectra) has its own licence. Rendering uses [Three.js](https://threejs.org/). The bundled Outfit and Fraunces fonts are distributed by Fontsource under the SIL Open Font License.
