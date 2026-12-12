// Sound and video, through the browser's own encoders (WebCodecs) by way of Mediabunny.
// When the input's streams already fit the target container they are copied, not re-encoded,
// so MOV → MP4 or MKV → WebM is usually a matter of moments. Runs inside a worker.
import {
  Input, Output, Conversion, ALL_FORMATS, BlobSource, BufferTarget,
  Mp4OutputFormat, MovOutputFormat, WebMOutputFormat, MkvOutputFormat,
  Mp3OutputFormat, WavOutputFormat, OggOutputFormat, FlacOutputFormat,
  QUALITY_LOW, QUALITY_MEDIUM, QUALITY_HIGH, QUALITY_VERY_HIGH,
  CanvasSink, VideoSample, VideoSampleSource,
  canEncodeAudio, getFirstEncodableVideoCodec, getFirstEncodableAudioCodec,
} from 'mediabunny';

const QUALITY = { low: QUALITY_LOW, medium: QUALITY_MEDIUM, high: QUALITY_HIGH, best: QUALITY_VERY_HIGH };

const AUDIO_ONLY = { mp3: true, wav: true, m4a: true, ogg: true, flac: true };

function outputFormat(to) {
  switch (to) {
    case 'mp4': return new Mp4OutputFormat({ fastStart: 'in-memory' });
    case 'm4a': return new Mp4OutputFormat({ fastStart: 'in-memory' });
    case 'mov': return new MovOutputFormat({ fastStart: 'in-memory' });
    case 'webm': return new WebMOutputFormat();
    case 'mkv': return new MkvOutputFormat();
    case 'mp3': return new Mp3OutputFormat();
    case 'wav': return new WavOutputFormat();
    case 'ogg': return new OggOutputFormat();
    case 'flac': return new FlacOutputFormat();
  }
  throw new Error(`Recast can't write ${to}.`);
}

// Browsers rarely ship MP3, FLAC or (in Firefox) AAC encoders. Small WebAssembly encoders fill in, loaded only when needed.
const EXTRA = {
  mp3: () => import('@mediabunny/mp3-encoder').then((m) => m.registerMp3Encoder()),
  flac: () => import('@mediabunny/flac-encoder').then((m) => m.registerFlacEncoder()),
  aac: () => import('@mediabunny/aac-encoder').then((m) => m.registerAacEncoder()),
};
const registered = new Set();
async function ensureAudio(codec) {
  if (registered.has(codec) || !EXTRA[codec]) return;
  if (!(await canEncodeAudio(codec))) await EXTRA[codec]();
  registered.add(codec);
}

const AUDIO_CODEC = { mp3: 'mp3', m4a: 'aac', ogg: 'opus', flac: 'flac', wav: null };

export async function prepare(from, to) {
  if (AUDIO_CODEC[to]) await ensureAudio(AUDIO_CODEC[to]);
  if (to === 'gif') await import('gifenc');
}

let current = null;
export function cancel() {
  current?.cancel?.();
}

export async function convert({ blob, from, to, options: o = {}, progress }) {
  if (from === 'gif') return gifToVideo(blob, to, o, progress);
  if (to === 'gif') return videoToGif(blob, o, progress);

  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  const format = outputFormat(to);
  const output = new Output({ format, target: new BufferTarget() });
  const audioOnly = AUDIO_ONLY[to];
  // Only name a quality when you chose one under Adjust: naming one forces a re-encode, and
  // streams that already fit the new container are better copied as they are (instant, lossless).
  const quality = o.quality ? QUALITY[o.quality] : undefined;
  const maxH = +o.maxHeight || 0;
  const vCodecs = format.getSupportedVideoCodecs();
  const aCodecs = format.getSupportedAudioCodecs();

  const wanted = AUDIO_CODEC[to];
  if (wanted) await ensureAudio(wanted);
  const audioPick = async (track) => {
    if (!quality && aCodecs.includes(track.codec) && (!wanted || track.codec === wanted)) return {}; // copy
    let codec = wanted || (await getFirstEncodableAudioCodec(aCodecs));
    if (!codec && aCodecs.includes('aac')) { await ensureAudio('aac'); codec = 'aac'; }
    return { codec: codec || undefined, quality: quality || QUALITY_HIGH, ...(o.mono ? { numberOfChannels: 1 } : {}) };
  };
  const videoPick = async (track) => {
    const shrink = maxH && track.displayHeight > maxH;
    if (!quality && !shrink && vCodecs.includes(track.codec)) return {}; // copy
    const codec = await getFirstEncodableVideoCodec(vCodecs, { width: track.displayWidth, height: track.displayHeight });
    return { codec: codec || undefined, quality: quality || QUALITY_HIGH, ...(shrink ? { height: maxH } : {}) };
  };

  if (audioOnly && !(await input.getPrimaryAudioTrack())) throw new Error('This file has no sound in it, so there is nothing to save as ' + to.toUpperCase() + '.');

  const conversion = await Conversion.init({
    input,
    output,
    showWarnings: false,
    video: audioOnly ? { discard: true } : videoPick,
    audio: audioPick,
    tags: (t) => t,
  });

  if (!conversion.isValid) {
    const why = conversion.discardedTracks.map((d) => `${d.track.type} track: ${reason(d.reason)}`);
    throw new Error(why.length ? `This browser can't make ${to.toUpperCase()} from this file. ${why.join('. ')}.` : 'There is nothing in this file to convert.');
  }
  const notes = conversion.discardedTracks.map((d) => `Left out a ${d.track.type} track (${reason(d.reason)}).`);
  conversion.onProgress = (p) => progress(p);
  current = conversion;
  try {
    await conversion.execute();
  } finally {
    current = null;
  }
  const used = conversion.utilizedTracks.map((t) => t.type);
  if (!audioOnly && !used.includes('video')) notes.push('This file has no picture, so the result is sound only.');
  return { bytes: new Uint8Array(output.target.buffer), notes };
}

function reason(r) {
  return {
    undecodable_source_codec: 'this browser can’t decode it',
    no_encodable_target_codec: 'this browser has no encoder for it',
    unknown_source_codec: 'unknown codec',
    discarded_by_user: 'not needed for this format',
    max_track_count_reached: 'too many tracks',
    max_track_count_of_type_reached: 'too many tracks of this kind',
  }[r] || r.replaceAll('_', ' ');
}

// ------------------------------------------------------------------ video → GIF

async function videoToGif(blob, o, progress) {
  const { GIFEncoder, quantize, applyPalette } = await import('gifenc');
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error('This file has no picture to turn into a GIF.');
  if (!(await track.canDecode())) throw new Error('This browser can’t decode the video in this file.');
  const width = Math.min(+o.width || 480, track.displayWidth);
  const height = Math.max(2, Math.round((width * track.displayHeight) / track.displayWidth));
  const fps = +o.fps || 12;
  const start = await track.getFirstTimestamp();
  const duration = await track.computeDuration();
  const limit = +o.seconds || 15;
  const span = Math.min(duration - start, limit);
  const times = [];
  for (let t = start; t < start + span; t += 1 / fps) times.push(t);
  const sink = new CanvasSink(track, { width, height, fit: 'fill', poolSize: 2 });
  const gif = GIFEncoder();
  let i = 0;
  current = { cancel: () => (current = 'stop') };
  for await (const wc of sink.canvasesAtTimestamps(times)) {
    if (current === 'stop') throw new Error('Cancelled');
    if (!wc) continue;
    const { data } = wc.canvas.getContext('2d').getImageData(0, 0, width, height);
    const palette = quantize(data, 256);
    gif.writeFrame(applyPalette(data, palette), width, height, { palette, delay: Math.round(1000 / fps) });
    progress(++i / times.length);
  }
  current = null;
  gif.finish();
  const notes = [`${width} × ${height}, ${fps} frames a second`];
  if (duration - start > limit) notes.push(`Only the first ${limit} seconds were used. Change this under Adjust.`);
  return { bytes: gif.bytes(), notes };
}

// ------------------------------------------------------------------ animated GIF → video

async function gifToVideo(blob, to, o, progress) {
  if (typeof ImageDecoder === 'undefined') throw new Error('This browser can’t read the frames of a GIF. Try Chrome, Edge or Firefox.');
  const dec = new ImageDecoder({ data: await blob.arrayBuffer(), type: 'image/gif' });
  await dec.tracks.ready;
  const count = dec.tracks.selectedTrack.frameCount;
  const first = (await dec.decode({ frameIndex: 0 })).image;
  const w = first.displayWidth + (first.displayWidth % 2), h = first.displayHeight + (first.displayHeight % 2);
  first.close();

  const format = outputFormat(to);
  const codec = await getFirstEncodableVideoCodec(format.getSupportedVideoCodecs(), { width: w, height: h });
  if (!codec) throw new Error(`This browser has no video encoder for ${to.toUpperCase()}.`);
  const output = new Output({ format, target: new BufferTarget() });
  const source = new VideoSampleSource({ codec, bitrate: QUALITY[o.quality] || QUALITY_HIGH });
  output.addVideoTrack(source);
  await output.start();

  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d');
  let t = 0;
  for (let i = 0; i < count; i++) {
    const { image } = await dec.decode({ frameIndex: i });
    const d = Math.max(0.02, (image.duration || 100000) / 1e6);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(image, 0, 0);
    image.close();
    const sample = new VideoSample(canvas, { timestamp: t, duration: d });
    await source.add(sample);
    sample.close();
    t += d;
    progress((i + 1) / count);
  }
  source.close();
  await output.finalize();
  dec.close();
  return { bytes: new Uint8Array(output.target.buffer), notes: [`${count} frames, ${t.toFixed(1)} seconds`] };
}
