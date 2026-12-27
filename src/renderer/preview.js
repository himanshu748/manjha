// Preview pixels stay separate from the scene and the replay canvas.
const $ = (id) => document.getElementById(id);
const show = (id, yes) => $(id).classList.toggle('hidden', !yes);
const stop = (stream) => stream?.getTracks().forEach((track) => track.stop());

export function cameraPanel() {
  const tab = $('cameraTab'), video = $('preview'), canvas = $('cameraFrame');
  let check, round, open = false, generation = 0, lastFrame, timeout;

  function clear() {
    generation++;
    clearTimeout(timeout);
    window.patang.stopPreview?.();
    video.srcObject = null;
    canvas.width = 0;
    show('preview', false);
    show('cameraFrame', false);
    show('cameraWait', true);
    $('cameraWait').textContent = 'Connecting…';
  }
  function display(expanded) {
    clear();
    open = expanded;
    const token = generation;
    show('cameraDock', !!(check || round));
    show('cameraBody', open);
    tab.setAttribute('aria-expanded', String(open));
    $('cameraLabel').textContent = check ? 'Close camera' : open ? 'Hide preview' : 'Camera preview';
    $('checkCamera').textContent = check ? 'Stop check' : 'Check camera';
    if (!open) return;
    lastFrame = Date.now();
    const stream = check?.stream || round?.stream;
    if (stream) {
      video.onplaying = () => {
        if (token !== generation) return;
        show('cameraWait', false);
        show('preview', true);
      };
      video.srcObject = stream;
      if (check) timeout = setTimeout(end, 60000);
    } else if (round) {
      window.patang.startPreview(({ pixels, width, height }) => {
        if (token !== generation || !open || !round) return;
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        const data = new ImageData(new Uint8ClampedArray(pixels), width, height);
        canvas.getContext('2d').putImageData(data, 0, 0);
        lastFrame = Date.now();
        show('cameraWait', false);
        show('cameraFrame', true);
      });
    }
  }
  function end() {
    stop(check?.stream);
    check = round = null;
    $('cameraDock').classList.remove('tracking');
    display(false);
  }
  function dismissCheck() {
    if (check) end();
  }
  $('checkCamera').onclick = async () => {
    if (check) return end();
    if (!$('consent').checked || round) return;
    show('error', false);
    const pending = (check = {});
    $('cameraStatus').textContent = 'Fit your face and shoulders inside the picture.';
    display(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (pending !== check) return stop(stream);
      check.stream = stream;
      for (const t of stream.getVideoTracks()) t.onended = dismissCheck;
      display(true);
    } catch (err) {
      if (pending !== check) return;
      end();
      $('error').textContent = err.name === 'NotAllowedError'
        ? 'Camera access denied. Allow Electron in camera settings.'
        : 'No picture. Connect your camera and close other camera apps.';
      show('error', true);
    }
  };
  tab.onclick = () => check ? end() : display(!open);
  $('consent').addEventListener('change', () => {
    if (!$('consent').checked) dismissCheck();
  });
  for (const id of ['learnBtn', 'settingsBtn', 'privacyBtn']) $(id).addEventListener('click', dismissCheck);
  window.addEventListener('pagehide', end);
  return {
    end, dismissCheck,
    get checking() { return !!check; },
    attach(session, expanded) {
      round = session;
      $('cameraStatus').textContent = 'Finding your face and shoulders…';
      display(expanded);
    },
    update(guidance, ready) {
      if (!round) return;
      const status = guidance || (ready ? 'Breath and pulse detected' : 'Looking for breath and pulse…');
      if ($('cameraStatus').textContent !== status) $('cameraStatus').textContent = status;
      $('cameraDock').classList.toggle('tracking', ready && !guidance);
      if (open && !round.stream && lastFrame && Date.now() - lastFrame > 3500) {
        lastFrame = 0;
        canvas.width = 0;
        show('cameraFrame', false);
        show('cameraWait', true);
        $('cameraWait').textContent = 'No picture yet. Try browser camera next round.';
      }
    },
  };
}
