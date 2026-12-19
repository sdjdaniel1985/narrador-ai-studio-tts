// Contas Google conhecidas e o limite diario de cada uma (guardado em %LOCALAPPDATA%\AIStudioTTS\contas.json).
// O limite do AI Studio e por conta: quando uma bate no limite diario, o Narrador guarda ate quando
// (lido da propria mensagem do AI Studio) e passa para a proxima conta disponivel.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DIR_DADOS = path.join(process.env.LOCALAPPDATA || os.homedir(), 'AIStudioTTS');
const ARQ = path.join(DIR_DADOS, 'contas.json');
const mesmo = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();

export function ler() {
  try {
    const d = JSON.parse(fs.readFileSync(ARQ, 'utf8'));
    if (Array.isArray(d.contas)) return d;
  } catch { /* sem arquivo ainda */ }
  return { contas: [] };
}

export function salvar(d) {
  fs.mkdirSync(DIR_DADOS, { recursive: true });
  fs.writeFileSync(ARQ, JSON.stringify(d, null, 1));
}

export function disponivel(c, agora = Date.now()) { return !c.limiteAte || c.limiteAte <= agora; }

export function garantir(email) {
  const e = String(email || '').trim();
  if (!e) return null;
  const d = ler();
  let c = d.contas.find((x) => mesmo(x.email, e));
  if (!c) { c = { email: e, limiteAte: 0, limiteMsg: '', desde: Date.now() }; d.contas.push(c); salvar(d); }
  return c;
}

export function marcarLimite(email, esperaSeg, msg) {
  const d = ler();
  let c = d.contas.find((x) => mesmo(x.email, email));
  if (!c) { c = { email, desde: Date.now() }; d.contas.push(c); }
  c.limiteAte = Date.now() + Math.max(30, Math.round(esperaSeg || 8 * 3600)) * 1000;
  c.limiteMsg = String(msg || '').slice(0, 500);
  c.limiteEm = Date.now();
  salvar(d);
  return c;
}

export function limparLimite(email) {
  const d = ler();
  const c = d.contas.find((x) => mesmo(x.email, email));
  if (c) { c.limiteAte = 0; c.limiteMsg = ''; salvar(d); }
}

export function remover(email) {
  const d = ler();
  d.contas = d.contas.filter((x) => !mesmo(x.email, email));
  salvar(d);
}

// Proxima conta livre (que nao seja `excluirEmail`).
export function proxima(excluirEmail) {
  const d = ler(); const agora = Date.now();
  return d.contas.find((c) => disponivel(c, agora) && !mesmo(c.email, excluirEmail)) || null;
}

export function listaComStatus(atualEmail) {
  const d = ler(); const agora = Date.now();
  return d.contas.map((c) => {
    const livre = disponivel(c, agora);
    return {
      email: c.email,
      atual: !!atualEmail && mesmo(c.email, atualEmail),
      estado: livre ? 'disponivel' : 'limite',
      limiteAte: c.limiteAte || 0,
      restanteSeg: livre ? 0 : Math.max(0, Math.round((c.limiteAte - agora) / 1000)),
      mensagem: c.limiteMsg || '',
    };
  });
}
