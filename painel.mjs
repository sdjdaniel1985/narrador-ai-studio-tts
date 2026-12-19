// Entrada do aplicativo: sobe o painel local (http://127.0.0.1:9556) e abre a aba no Chrome da ferramenta.
import process from 'node:process';
import { criarServidor } from './servidor.mjs';
import { conectarStudio } from './motor.mjs';

const PORTA = Number(process.env.AISTUDIO_PAINEL_PORTA || 9556);
const URL_PAINEL = `http://127.0.0.1:${PORTA}/`;

let srv = null;
try {
  srv = await criarServidor(PORTA);
} catch (e) {
  if (e && e.code === 'EADDRINUSE') {
    console.log('O painel já estava rodando na porta ' + PORTA + '. Vou só trazer a aba de volta.');
  } else {
    console.error('Não consegui subir o painel na porta ' + PORTA + ':', e && e.message || e);
    process.exit(1);
  }
}

let sessao;
try {
  sessao = await conectarStudio();
} catch (e) {
  console.error('Não consegui abrir o Chrome da ferramenta:', e && e.message || e);
  if (!srv) process.exit(1);
  console.log('O painel continua no ar em ' + URL_PAINEL + ' (abra no navegador).');
  await new Promise(() => {});
}

let aba = sessao.contexto.pages().find((p) => p.url().startsWith(URL_PAINEL) || p.url().startsWith(`http://localhost:${PORTA}/`));
if (!aba) {
  aba = await sessao.contexto.newPage();
  await aba.goto(URL_PAINEL, { waitUntil: 'domcontentloaded' });
} else {
  await aba.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
}
await aba.bringToFront().catch(() => {});

if (!srv) process.exit(0);

console.log('');
console.log('  Narrador — Google AI Studio TTS');
console.log('  Painel:  ' + URL_PAINEL);
console.log('  Deixe esta janela aberta enquanto usa. Ctrl+C (ou fechar a janela) encerra o painel.');
console.log('');
process.on('SIGINT', () => { try { srv.close(); } catch { /* ok */ } process.exit(0); });
