// Utilidades de WAV: ler o formato e juntar varias partes em um unico arquivo.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

export function infoWav(buf) {
  if (buf.length < 44 || buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WAVE') {
    throw new Error('Arquivo não é um WAV (RIFF/WAVE).');
  }
  let p = 12, fmt = null, dataOff = -1, dataLen = 0;
  while (p + 8 <= buf.length) {
    const id = buf.toString('latin1', p, p + 4);
    const tam = buf.readUInt32LE(p + 4);
    if (id === 'fmt ') fmt = buf.subarray(p + 8, p + 8 + tam);
    if (id === 'data') { dataOff = p + 8; dataLen = Math.min(tam, buf.length - dataOff); }
    p += 8 + tam + (tam % 2);
  }
  if (!fmt || dataOff < 0) throw new Error('WAV sem bloco fmt/data.');
  const canais = fmt.readUInt16LE(2), taxa = fmt.readUInt32LE(4), bits = fmt.readUInt16LE(14);
  const dur = dataLen / (taxa * canais * (bits / 8));
  return { fmt, dataOff, dataLen, canais, taxa, bits, dur };
}

export function juntarWavs(bufs) {
  if (!bufs.length) throw new Error('Nenhuma parte para juntar.');
  const infos = bufs.map(infoWav);
  const ref = infos[0];
  for (const i of infos) {
    if (i.taxa !== ref.taxa || i.canais !== ref.canais || i.bits !== ref.bits) {
      throw new Error('As partes têm formatos diferentes e não dá para juntar sem converter.');
    }
  }
  const pcms = bufs.map((b, k) => b.subarray(infos[k].dataOff, infos[k].dataOff + infos[k].dataLen));
  const pcmLen = pcms.reduce((s, x) => s + x.length, 0);
  const pad = pcmLen % 2;
  const fmt = ref.fmt;
  const header = Buffer.alloc(12 + 8 + fmt.length + 8);
  header.write('RIFF', 0, 'latin1');
  header.writeUInt32LE(4 + header.length - 8 + pcmLen + pad, 4);
  header.write('WAVE', 8, 'latin1');
  header.write('fmt ', 12, 'latin1');
  header.writeUInt32LE(fmt.length, 16);
  fmt.copy(header, 20);
  const dataId = 20 + fmt.length;
  header.write('data', dataId, 'latin1');
  header.writeUInt32LE(pcmLen, dataId + 4);
  return Buffer.concat([header, ...pcms, pad ? Buffer.alloc(pad) : Buffer.alloc(0)]);
}

// Converte WAV -> MP3 se houver ffmpeg no computador (opcional; o WAV fica sempre).
export function paraMp3(wavPath, mp3Path) {
  try {
    const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wavPath, '-codec:a', 'libmp3lame', '-b:a', '192k', mp3Path], { stdio: 'ignore' });
    if (r.status === 0 && fs.existsSync(mp3Path) && fs.statSync(mp3Path).size > 1000) return true;
  } catch { /* sem ffmpeg */ }
  return false;
}
