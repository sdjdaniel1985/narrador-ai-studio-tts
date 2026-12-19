// Linha de comando do Narrador: gera uma narracao inteira (divide em partes, gera cada uma no
// Google AI Studio e junta tudo). Feita para ser chamada por uma IA (Codex, Claude Code...) ou pelo terminal.
//
//   node gerar.mjs --texto roteiro.txt --voz Bodi [--estilo "Narration"] [--chars 1500] [--nome aula01] [--saida pasta]
//
// No fim imprime uma linha comecando com "RESULTADO: " seguida de um JSON com "ok", "wav", "mp3", "dur", "partes".
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { conectarStudio, gerarParte, paginaStudio } from './motor.mjs';
import { dividirTexto } from './texto.mjs';
import { juntarWavs, infoWav, paraMp3 } from './wav.mjs';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = (i + 1 < argv.length && !argv[i + 1].startsWith('--')) ? argv[++i] : '1';
      out[k] = v;
    } else if (!out.texto) out.texto = a;
    else if (!out.voz) out.voz = a;
  }
  return out;
}

function slug(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'narracao';
}
function selo() {
  const d = new Date(); const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
}

const a = args(process.argv.slice(2));
if (!a.texto || !a.voz) {
  console.error('Uso: node gerar.mjs --texto <arquivo.txt ou texto> --voz <Nome> [--estilo "Narration"] [--chars 1500] [--nome <nome>] [--saida <pasta>]');
  process.exit(2);
}

let texto;
if (fs.existsSync(a.texto) && fs.statSync(a.texto).isFile()) texto = fs.readFileSync(a.texto, 'utf8');
else if (/\.txt$/i.test(a.texto) && !/\s/.test(a.texto)) { console.error('ERRO: não achei o arquivo de texto: ' + a.texto); process.exit(2); }
else texto = a.texto;

const chars = Math.min(4000, Math.max(200, parseInt(a.chars, 10) || 1500));
const estilo = String(a.estilo || '').trim();
const carga = dividirTexto(texto, chars);
if (!carga.length) { console.error('ERRO: o texto está vazio.'); process.exit(2); }
const base = slug(a.nome || path.basename(texto.split('\n')[0]).slice(0, 30) || 'narracao');
const pasta = path.resolve(a.saida || path.join(RAIZ, 'saida', `${selo()}_${base}`));
fs.mkdirSync(pasta, { recursive: true });

console.log(`Narrador: ${texto.length} caracteres, ${carga.length} parte(s) de até ${chars}, voz ${a.voz}` + (estilo ? `, estilo ${estilo}` : '') + `. Saída: ${pasta}`);

let navegador;
try {
  const s = await conectarStudio();
  navegador = s.navegador;
  let page = await paginaStudio(s.contexto);
  for (let i = 0; i < carga.length; i++) {
    console.log(`Parte ${i + 1}/${carga.length}: gerando...`);
    page = await paginaStudio(s.contexto);
    const r = await gerarParte(page, { texto: carga[i], voz: a.voz, estilo, timeoutMs: 300000 });
    fs.writeFileSync(path.join(pasta, `parte_${String(i + 1).padStart(3, '0')}.wav`), r.wav);
    console.log(`Parte ${i + 1} pronta: ${r.dur.toFixed(1)} s de áudio (${r.esperouSeg}s no AI Studio).`);
  }
  const bufs = carga.map((_, i) => fs.readFileSync(path.join(pasta, `parte_${String(i + 1).padStart(3, '0')}.wav`)));
  const final = juntarWavs(bufs);
  const wav = path.join(pasta, `${base}.wav`);
  fs.writeFileSync(wav, final);
  const mp3 = path.join(pasta, `${base}.mp3`);
  const temMp3 = paraMp3(wav, mp3);
  const dur = +infoWav(final).dur.toFixed(2);
  console.log('RESULTADO: ' + JSON.stringify({ ok: true, wav, mp3: temMp3 ? mp3 : null, dur, partes: carga.length }));
} catch (e) {
  console.error('ERRO: ' + String(e && e.message || e));
  console.log('RESULTADO: ' + JSON.stringify({ ok: false, erro: String(e && e.message || e) }));
  process.exitCode = 1;
} finally {
  if (navegador) await navegador.close().catch(() => {});
}
