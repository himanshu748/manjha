// One native SDK session per utility process. Electron transfers the preload
// port here so camera frames never queue in the main UI process.
const { SmartSpectraSDK, PixelFormat, MetricType, CameraSelection } = require('@smartspectra/node-sdk');
const parent = process.parentPort;
const { thumbnail } = require('./thumbnail');
let preview,
  requested = false;
let sdk, port, closing, stopping;
let frames = 0,
  lastValidation;
const send = (data) => {
  if (
    process.env.MANJHA_TRACE &&
    (data.kind === 'error' ||
      data.kind === 'processingStatus' ||
      (data.kind === 'validationStatus' && lastValidation !== data.code))
  ) {
    if (data.kind === 'validationStatus') lastValidation = data.code;
    parent.postMessage(data.kind + ':' + (data.code ?? data.status));
  }
  if (!closing && port) port.postMessage(data);
};
function stop() {
  if (!stopping) stopping = sdk ? sdk.stopAsync() : Promise.resolve();
  return stopping;
}
async function close() {
  if (closing) return;
  closing = true;
  preview?.close();
  try {
    await stop();
  } catch {}
  try {
    await sdk?.destroy();
  } finally {
    port?.close();
    parent.postMessage('drained');
    process.exit(0);
  }
}
async function receive({ data }) {
  if (closing) return;
  const { kind, replyId } = data;
  if (process.env.MANJHA_TRACE && ['start', 'startCamera', 'stop', 'destroy'].includes(kind))
    parent.postMessage(kind);
  try {
    switch (kind) {
      case 'configure': {
        if (sdk) throw Error('Already configured');
        const { apiKey, enableTelemetry } = data.options;
        sdk = new SmartSpectraSDK({
          apiKey: String(apiKey).slice(0, 1024),
          requestedMetrics: [
            MetricType.CHEST_BREATHING,
            MetricType.BREATHING_RATE,
            MetricType.PULSE_RATE,
            ...(data.options.requestedMetrics?.includes(MetricType.EXPRESSIONS)
              ? [MetricType.EXPRESSIONS]
              : []),
          ],
          enableTelemetry: enableTelemetry === true,
        });
        sdk.on('videoOutput', (buf, w, h, stride, format) => {
          if (!requested || !preview || stopping || closing) return;
          requested = false;
          const image = thumbnail(buf, w, h, stride, format);
          if (image) preview.postMessage(image);
        });
        sdk.on('processingStatus', (status) => send({ kind: 'processingStatus', status }));
        sdk.on('validationStatus', (code, timestampUs) =>
          send({ kind: 'validationStatus', code, timestampUs }),
        );
        sdk.on('metrics', (bytes, timestampUs) =>
          send({ kind: 'metrics', buffer: Uint8Array.from(bytes).buffer, timestampUs }),
        );
        sdk.on('error', (code, _message, retryable) => send({ kind: 'error', code, retryable }));
        return;
      }
      case 'startCamera':
        sdk.useCamera(CameraSelection.default, { width: 1280, height: 720, fps: 30 });
        sdk.start();
        return;
      case 'start':
        sdk.useCustomInput();
        sdk.start();
        if (process.env.MANJHA_TRACE) parent.postMessage('started');
        break;
      case 'frame': {
        if (stopping) return;
        if (process.env.MANJHA_TRACE && ++frames % 150 === 1)
          parent.postMessage(
            'frame ' +
              frames +
              ' ' +
              data.width +
              ' ' +
              data.buffer?.byteLength +
              ' ' +
              typeof data.timestampUs,
          );
        const { width, height, stride, timestampUs, buffer } = data;
        if (
          !Number.isInteger(width) ||
          !Number.isInteger(height) ||
          width < 1 ||
          height < 1 ||
          width > 4096 ||
          height > 4096 ||
          stride !== width * 4 ||
          buffer?.byteLength !== stride * height ||
          !Number.isSafeInteger(timestampUs)
        )
          return;
        sdk.sendFrame(Buffer.from(buffer), width, height, stride, PixelFormat.kRGBA, timestampUs);
        return;
      }
      case 'stop':
        await stop();
        break;
      case 'destroy':
        await close();
        return;
      default:
        return;
    }
    send({ kind: 'ack', replyId, ok: true });
  } catch (e) {
    const code = Number(e.code) || 0;
    if (process.env.MANJHA_TRACE && frames < 5)
      parent.postMessage('error ' + kind + ' ' + e.name + ' ' + code);
    if (replyId !== undefined)
      send({ kind: 'ack', replyId, ok: false, error: { code, message: 'Sensor command failed' } });
    else if (kind !== 'frame') send({ kind: 'error', code, retryable: false });
  }
}
parent.on('message', (e) => {
  if (e.data === 'close') {
    close();
    return;
  }
  if (e.data === 'preview' && e.ports[0]) {
    preview?.close();
    const channel = e.ports[0];
    preview = channel;
    requested = false;
    channel.on('message', ({ data }) => {
      if (channel === preview && data === 'next') requested = true;
    });
    channel.on('close', () => {
      if (preview === channel) preview = null;
    });
    channel.start();
    return;
  }
  if (port || !e.ports[0]) return;
  if (process.env.MANJHA_TRACE) parent.postMessage('attached');
  port = e.ports[0];
  port.on('message', receive);
  port.on('close', close);
  port.start();
});
