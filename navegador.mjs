// Abre e controla um Chrome exclusivo da ferramenta (perfil separado do Chrome normal).
// O Chrome e aberto de forma comum e a ferramenta se conecta a ele pela porta de depuracao local.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';

export const URL_INICIAL = process.env.AISTUDIO_URL || 'https://aistudio.google.com/generate-speech';
export const PORTA = Number(process.env.AISTUDIO_PORTA || 9555);
export const PERFIL = process.env.AISTUDIO_PERFIL || path.join(process.env.LOCALAPPDATA || os.homedir(), 'AIStudioTTS', 'Chrome');

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

export function localizarChrome() {
  if (process.env.AISTUDIO_CHROME) return process.env.AISTUDIO_CHROME;
  const env = process.env;
  const candidatos = process.platform === 'win32'
    ? [
        path.join(env.PROGRAMFILES || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
        env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      ]
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
      : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'];
  const achado = candidatos.find((c) => c && fs.existsSync(c));
  if (!achado) throw new Error('Nao encontrei o Google Chrome. Informe o caminho em AISTUDIO_CHROME.');
  return achado;
}

async function portaResponde(porta) {
  try {
    const r = await fetch(`http://127.0.0.1:${porta}/json/version`, { signal: AbortSignal.timeout(1500) });
    return r.ok;
  } catch { return false; }
}

export async function navegadorAberto() { return portaResponde(PORTA); }

export async function abrirNavegador({ url = URL_INICIAL } = {}) {
  if (await portaResponde(PORTA)) return { abriuAgora: false };
  fs.mkdirSync(PERFIL, { recursive: true });
  const argumentos = [
    `--remote-debugging-port=${PORTA}`,
    `--user-data-dir=${PERFIL}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--start-maximized',
    url,
  ];
  const processo = spawn(localizarChrome(), argumentos, { detached: true, stdio: 'ignore' });
  processo.unref();
  for (let i = 0; i < 40; i++) {
    await pausa(500);
    if (await portaResponde(PORTA)) return { abriuAgora: true };
  }
  throw new Error(`O Chrome abriu mas nao respondeu na porta ${PORTA}. Feche as janelas do Chrome da ferramenta e tente de novo.`);
}

export async function conectar({ url } = {}) {
  await abrirNavegador(url ? { url } : undefined);
  const navegador = await chromium.connectOverCDP(`http://127.0.0.1:${PORTA}`);
  const contexto = navegador.contexts()[0];
  if (!contexto) {
    await navegador.close().catch(() => {});
    throw new Error('Nao consegui acessar o Chrome da ferramenta. Feche-o e tente de novo.');
  }
  return { navegador, contexto };
}

export async function fecharNavegador() {
  try {
    const ctrl = new AbortController();
    const r = await fetch(`http://127.0.0.1:${PORTA}/json/version`, { signal: ctrl.signal });
    if (r.ok) {
      const { webSocketDebuggerUrl } = await r.json();
      // pede ao proprio Chrome para fechar
      const ws = new WebSocket(webSocketDebuggerUrl);
      await new Promise((res) => { ws.onopen = () => { ws.send(JSON.stringify({ id: 1, method: 'Browser.close' })); setTimeout(res, 1500); }; ws.onerror = res; });
    }
  } catch { /* ok */ }
}

// Uso direto:  node navegador.mjs            -> abre o Chrome da ferramenta na tela do Gemini TTS
import { fileURLToPath } from 'node:url';
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const r = await abrirNavegador();
  console.log(r.abriuAgora ? `Chrome aberto na porta ${PORTA}.` : `Chrome da ferramenta ja estava aberto (porta ${PORTA}).`);
}
