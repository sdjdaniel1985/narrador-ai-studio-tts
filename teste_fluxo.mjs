import fs from 'node:fs';
import path from 'node:path';
import { conectarStudio, gerarParte } from './motor.mjs';
const t0 = Date.now();
const { navegador, page } = await conectarStudio();
console.log('conectado em', ((Date.now()-t0)/1000).toFixed(1), 's |', page.url());
const saida = path.join(process.cwd(), 'saida', 'teste');
fs.mkdirSync(saida, { recursive: true });
const partes = [
  { voz: 'Bodi', texto: 'Primeira parte do teste: a narração começa agora.' },
  { voz: 'Nika', texto: 'Segunda parte do teste: agora com outra voz, no mesmo pedido.' },
];
for (let i = 0; i < partes.length; i++) {
  const t = Date.now();
  const r = await gerarParte(page, { ...partes[i], aoProgresso: (s) => { if (s % 5 === 0) console.log('   ... gerando', s + 's'); } });
  const arq = path.join(saida, `parte_${String(i+1).padStart(3,'0')}.wav`);
  fs.writeFileSync(arq, r.wav);
  console.log(`parte ${i+1} ok: ${(r.wav.length/1024).toFixed(0)} KB, dur ${r.dur.toFixed(2)}s, esperou ${r.esperouSeg}s, total ${((Date.now()-t)/1000).toFixed(1)}s ->`, arq);
}
await navegador.close().catch(()=>{});
