// Gera uma amostra curtinha (uma frase) de cada voz que ainda nao tem amostra -> vozes/<Nome>.wav/.mp3
// Ritmo de pessoa (pausa aleatoria entre as vozes) e troca de conta sozinho se bater no limite diario.
//   node gerar_amostras.mjs [--forcar] [--pausa-min 25] [--pausa-max 60] [--voz Kira]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { conectarStudio, gerarParte, trocarConta, estadoConta, paginaStudio } from './motor.mjs';
import { paraMp3 } from './wav.mjs';
import * as contas from './contas.mjs';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(RAIZ, 'vozes');
const LOG = path.join(DIR, '_amostras.log');
const arg = (nome, padrao) => { const i = process.argv.indexOf('--' + nome); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : padrao; };
const forcar = process.argv.includes('--forcar');
const pausaMin = Math.max(5, Number(arg('pausa-min', 25))) * 1000;
const pausaMax = Math.max(pausaMin / 1000 + 1, Number(arg('pausa-max', 60))) * 1000;
const soUma = arg('voz', null);
fs.mkdirSync(DIR, { recursive: true });
const log = (s) => { const t = new Date().toTimeString().slice(0, 8); fs.appendFileSync(LOG, `${t}  ${s}\n`); console.log(s); };
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

const catalogo = JSON.parse(fs.readFileSync(path.join(DIR, 'catalogo.json'), 'utf8'));
const alvos = catalogo.filter((v) => (!soUma || v.nome === soUma) && (forcar || !(fs.existsSync(path.join(DIR, `${v.nome}.wav`)) && fs.statSync(path.join(DIR, `${v.nome}.wav`)).size > 5000)));
log(`amostras: ${alvos.length} voz(es) a fazer, pausa de ${pausaMin / 1000}-${pausaMax / 1000}s entre elas${forcar ? ' (--forcar)' : ''}`);

const s = await conectarStudio();
let navegador = s.navegador;
let feitas = 0;

for (let k = 0; k < alvos.length; k++) {
  const v = alvos[k];
  const wav = path.join(DIR, `${v.nome}.wav`);
  const texto = `Oi! Eu sou a voz ${v.nome}. Esta é uma amostra rápida da minha narração.`;
  let pronto = false, tentativas = 0;
  while (!pronto && tentativas < 3) {
    tentativas++;
    const t0 = Date.now();
    try {
      const page = await paginaStudio(s.contexto);
      const r = await gerarParte(page, { texto, voz: v.nome, timeoutMs: 180000 });
      fs.writeFileSync(wav, r.wav);
      paraMp3(wav, path.join(DIR, `${v.nome}.mp3`));
      log(`ok ${v.nome} (${k + 1}/${alvos.length}): ${r.dur.toFixed(2)}s de áudio em ${Math.round((Date.now() - t0) / 1000)}s`);
      pronto = true; feitas++;
    } catch (e) {
      if (e && e.limite) {
        // limite diario: anota na conta, troca para a proxima e tenta a mesma voz de novo
        const c = await estadoConta(await paginaStudio(s.contexto));
        const email = c.email;
        if (email) {
          const espera = e.esperaSeg || 8 * 3600;
          const reg = contas.marcarLimite(email, espera, e.aiStudio || e.message);
          log(`⏳ limite diario em ${email} (libera ${new Date(reg.limiteAte).toTimeString().slice(0, 5)})`);
          const prox = contas.proxima(email);
          if (prox) {
            try { await trocarConta(await paginaStudio(s.contexto), prox.email); log(`trocou para ${prox.email}; repetindo ${v.nome}`); tentativas--; continue; }
            catch (e2) { log(`nao consegui trocar para ${prox.email}: ${String(e2 && e2.message || e2).slice(0, 200)}`); break; }
          }
        }
        log(`sem outra conta livre; parando (faltam ${alvos.length - k} vozes).`);
        process.exitCode = 1;
        await navegador.close().catch(() => {});
        process.exit(1);
      }
      log(`FALHOU ${v.nome} (tentativa ${tentativas}): ${String(e && e.message || e).slice(0, 200)}`);
      await pausa(rnd(8000, 15000));
    }
  }
  if (k < alvos.length - 1) {
    const p = rnd(pausaMin, pausaMax);
    log(`... pausa de ${Math.round(p / 1000)}s antes da proxima`);
    await pausa(p);
  }
}
log(`fim: ${feitas} amostra(s) nova(s)`);
await navegador.close().catch(() => {});
process.exit(0);
