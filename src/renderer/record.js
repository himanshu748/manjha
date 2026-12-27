// Draw only the WebGL game and a short, explicit list of HUD fields.
// Never capture the window, media devices, user input, preview or desktop.
export class Replay {
  constructor(demo) {
    this.demo = demo;
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1280;
    this.canvas.height = 720;
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.stream = this.canvas.captureStream(15);
    this.chunks = [];
    const recorder = (this.recorder = new MediaRecorder(this.stream, {
      mimeType: 'video/webm;codecs=vp8',
      videoBitsPerSecond: 3000000,
    }));
    recorder.ondataavailable = (e) => {
      if (e.data.size) this.chunks.push(e.data);
    };
    this.result = new Promise((resolve) => {
      recorder.onstop = () => {
        this.stream.getTracks().forEach((track) => track.stop());
        resolve(this.failed || !this.chunks.length ? null : new Blob(this.chunks, { type: 'video/webm' }));
        this.chunks = [];
      };
      recorder.onerror = () => {
        this.failed = true;
      };
    });
    recorder.start(1000);
    this.last = -Infinity;
  }
  frame(now, sky, { pulse, sync, status, time, score, cut, cue, lift, duel, ring }) {
    if (now - this.last < 64) return;
    this.last = now;
    const g = this.ctx;
    g.drawImage(sky, 0, 0, 1280, 720);
    if (ring) {
      g.strokeStyle = '#fff6d8';
      g.setLineDash([7, 4]);
      g.lineWidth = 3;
      g.beginPath();
      g.arc(ring.x * 1280, ring.y * 720, 40, 0, 2 * Math.PI);
      g.stroke();
      g.setLineDash([]);
    }
    if (duel) {
      g.fillStyle = '#1a102bea';
      g.fillRect(480, 94, 320, 78);
      g.font = '500 18px Outfit';
      duel.forEach((value, i) => {
        const y = 111 + 30 * i;
        g.fillStyle = '#fff';
        g.fillText(i ? 'Rival' : 'You', 496, y + 12);
        g.fillStyle = '#ffffff33';
        g.fillRect(549, y, 180, 12);
        g.fillStyle = i ? '#72e3ee' : '#ffe885';
        g.fillRect(549, y, 180 * value, 12);
        g.fillText(Math.round(value * 100) + '%', 740, y + 12);
      });
    }
    g.fillStyle = '#1a102bea';
    g.fillRect(0, 0, 1280, 77);
    g.fillRect(0, 634, 1280, 86);
    g.fillStyle = '#ffda8c';
    g.font = '600 38px Fraunces';
    g.fillText('Manjha', 34, 50);
    g.fillStyle = '#fff';
    g.font = '500 22px Outfit';
    g.fillText(this.demo ? 'DEMO   /   Synthetic signal' : 'LIVE   /   Presage SmartSpectra', 220, 46);
    g.fillText('Pulse  ' + pulse + '     Heart sync  ' + sync + '     Kites cut  ' + cut, 680, 46);
    g.fillText(status, 34, 687, 477);
    g.fillText('Score   ' + score + '      ' + time, 1020, 687);
    g.fillStyle = '#ffda8c';
    g.fillText(cue, 535, 687);
    g.fillStyle = '#fff3';
    g.fillRect(685, 671, 228, 10);
    if (lift !== null) {
      g.fillStyle = '#71e1cb';
      g.fillRect(685, 671, 228 * lift, 10);
    }
  }
  pause() {
    if (this.recorder.state === 'recording') this.recorder.pause();
  }
  resume() {
    if (this.recorder.state === 'paused') this.recorder.resume();
  }
  stop() {
    if (this.recorder.state !== 'inactive') this.recorder.stop();
    return this.result;
  }
}
