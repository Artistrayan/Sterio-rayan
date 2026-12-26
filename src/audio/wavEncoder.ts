/**
 * Convert an AudioBuffer to a compact 16 kHz mono PCM WAV for Gemini audio understanding.
 * The conversion is real sample-rate conversion with linear interpolation and channel downmixing.
 */
export function audioBufferToWavBase64(buffer: AudioBuffer, maxSeconds = 60): string {
  if (!buffer.numberOfChannels || buffer.length < 1) {
    throw new Error('صدای ضبط‌شده خالی است.');
  }

  const duration = Math.min(buffer.duration, maxSeconds);
  const targetRate = 16000;
  const outputFrames = Math.max(1, Math.floor(duration * targetRate));
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
    buffer.getChannelData(i)
  );
  const dataBytes = outputFrames * 2;
  const bytes = new Uint8Array(44 + dataBytes);
  const view = new DataView(bytes.buffer);

  const writeAscii = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) bytes[offset + i] = value.charCodeAt(i);
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataBytes, true);

  const sourceRate = buffer.sampleRate;
  for (let i = 0; i < outputFrames; i++) {
    const sourcePosition = (i * sourceRate) / targetRate;
    const leftIndex = Math.min(buffer.length - 1, Math.floor(sourcePosition));
    const rightIndex = Math.min(buffer.length - 1, leftIndex + 1);
    const fraction = sourcePosition - leftIndex;
    let sample = 0;

    for (const channel of channels) {
      const a = channel[leftIndex] || 0;
      const b = channel[rightIndex] || 0;
      sample += a + (b - a) * fraction;
    }

    sample /= channels.length;
    const clamped = Math.max(-1, Math.min(1, sample));
    const pcm = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    view.setInt16(44 + i * 2, pcm, true);
  }

  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)));
  }
  return btoa(binary);
}
