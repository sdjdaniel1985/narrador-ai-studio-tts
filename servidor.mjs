// Servidor local do painel do Narrador (Google AI Studio TTS).
//   node painel.mjs   -> sobe o painel em http://127.0.0.1:9556 e abre no Chrome da ferramenta.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  conectarStudio, gerarParte, paginaStudio, estadoConta, trocarConta, adicionarOutraConta, definirBase, baseAtual,
} from './motor.mjs';
import { URL_INICIAL, PERFIL, PORTA as PORTA_CHROME, navegadorAberto } from './navegador.mjs';
import { dividirTexto } from './texto.mjs';
import { juntarWavs, infoWav, paraMp3 } from './wav.mjs';
import * as contas from './contas.mjs';

export const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const PAINEL_HTML = path.join(RAIZ, 'painel.html');
const SAIDA = path.join(RAIZ, 'saida');
const VOZES = path.join(RAIZ, 'vozes');
const ASSETS = path.join(RAIZ, 'assets');

// ---------------------------------------------------------------- versao e atualizacao (GitHub Releases)
const REPO_GITHUB = process.env.NARRADOR_REPO || 'sdjdaniel1985/narrador-ai-studio-tts';
const VERSAO = (() => { try { return JSON.parse(fs.readFileSync(path.join(RAIZ, 'package.json'), 'utf8')).version || '0.0.0'; } catch { return '0.0.0'; } })();
const VERSAO_EFETIVA = process.env.NARRADOR_VERSAO || VERSAO;

let atualizacao = { verificadoEm: 0, ok: false, atual: VERSAO_EFETIVA, ultima: null, disponivel: false,
  urlExe: null, nomeExe: null, pagina: null, nota: '', erro: null, baixando: false, baixadoPath: null };

function cmpVersao(a, b) {
  const pa = String(a || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d > 0 ? 1 : -1; }
  return 0;
}

async function checarAtualizacao(forcar = false) {
  const agora = Date.now();
  const espera = atualizacao.ok ? 30 * 60 * 1000 : 4 * 60 * 1000;
  if (!forcar && atualizacao.verificadoEm && agora - atualizacao.verificadoEm < espera) return atualizacao;
  try {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 15000);
    let res;
    try {
      res = await fetch(`https://api.github.com/repos/${REPO_GITHUB}/releases?per_page=10`, {
        headers: { 'user-agent': 'NarradorAIStudio/' + VERSAO_EFETIVA, accept: 'application/vnd.github+json' }, signal: ctrl.signal });
    } finally { clearTimeout(t); }
    if (!res.ok) throw new Error('GitHub respondeu ' + res.status);
    const lista = await res.json();
    const rel = Array.isArray(lista) ? lista.find((r) => !r.draft && !r.prerelease) : null;
    if (!rel) { atualizacao = { ...atualizacao, verificadoEm: agora, ok: true, erro: null, disponivel: false, ultima: null }; return atualizacao; }
    const ultima = String(rel.tag_name || '').replace(/^v/i, '');
    const assets = rel.assets || [];
    const asset = assets.find((a) => /setup.*\.exe$/i.test(a.name)) || assets.find((a) => /\.exe$/i.test(a.name)) || null;
    const novo = cmpVersao(ultima, VERSAO_EFETIVA) > 0;
    atualizacao = { verificadoEm: agora, ok: true, atual: VERSAO_EFETIVA, ultima, disponivel: novo,
      urlExe: asset ? asset.browser_download_url : null, nomeExe: asset ? asset.name : null, pagina: rel.html_url || null,
      nota: rel.name || '', erro: null, baixando: false, baixadoPath: novo ? atualizacao.baixadoPath : null };
  } catch (e) {
    atualizacao = { ...atualizacao, verificadoEm: agora, ok: false, erro: 'Não consegui consultar o GitHub: ' + String(e && e.message || e) };
  }
  return atualizacao;
}

async function baixarAtualizacao() {
  if (!atualizacao.disponivel || !atualizacao.urlExe) throw new Error('Não há atualização disponível para baixar.');
  const dl = path.join(process.env.USERPROFILE || os.homedir(), 'Downloads');
  fs.mkdirSync(dl, { recursive: true });
  const destino = path.join(dl, atualizacao.nomeExe || 'NarradorAIStudio-Setup.exe');
  atualizacao.baixando = true;
  try {
    const res = await fetch(atualizacao.urlExe, { headers: { 'user-agent': 'NarradorAIStudio/' + VERSAO_EFETIVA } });
    if (!res.ok) throw new Error('GitHub respondeu ' + res.status);
    const dados = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(destino, dados);
    atualizacao.baixadoPath = destino;
    return destino;
  } finally { atualizacao.baixando = false; }
}

let sessao = null;
let rodando = false;

function jobVazio() {
  return { ativo: false, fase: 'parado', texto: 0, total: 0, parte: 0, gerando: 0, cancelar: false,
    log: [], erro: null, pasta: null, wav: null, mp3: null, dur: 0, durTotal: 0, nome: null, voz: null, estilo: null,
    inicio: 0, fimEm: 0, contasUsadas: [] };
}
let job = jobVazio();

function log(msg) {
  const h = new Date(); const ts = [h.getHours(), h.getMinutes(), h.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
  job.log.push(`${ts}  ${msg}`);
  if (job.log.length > 400) job.log.splice(0, job.log.length - 400);
}

function falhar(msg) {
  job.erro = msg; job.fase = 'erro'; job.ativo = false; job.fimEm = Date.now(); rodando = false;
  log('ERRO: ' + msg);
}

async function garantirSessao() {
  if (sessao && sessao.navegador && sessao.navegador.isConnected()) {
    sessao.page = await paginaStudio(sessao.contexto);
    return sessao;
  }
  sessao = await conectarStudio();
  return sessao;
}

function slug(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'narracao';
}

function selo() {
  const d = new Date(); const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
}

function hhmm(ms) {
  const d = new Date(ms);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

function textoEspera(seg) {
  const s = Math.max(0, Math.round(seg));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return (h ? h + 'h ' : '') + m + 'min';
}

async function emailDaConta(s) {
  try {
    s.page = await paginaStudio(s.contexto);
    const c = await estadoConta(s.page);
    if (c.conectado && c.email) { contas.garantir(c.email); return { email: c.email, conta: c }; }
    return { email: null, conta: c };
  } catch (e) { return { email: null, conta: null }; }
}

async function rodarJob({ texto, voz, estilo, chars, nome }) {
  const carga = dividirTexto(texto, chars);
  if (!carga.length) { falhar('O roteiro está vazio.'); return; }
  const base = slug(nome);
  const pasta = path.join(SAIDA, `${selo()}_${base}`);
  fs.mkdirSync(pasta, { recursive: true });
  job = { ...jobVazio(), ativo: true, fase: 'preparando', total: carga.length, texto: String(texto).length,
    voz, estilo: estilo || '', nome: base, pasta, inicio: Date.now(), log: [] };
  rodando = true;
  log(`Roteiro: ${String(texto).length} caracteres em ${carga.length} parte(s) (até ${chars} por parte). Voz: ${voz}` + (estilo ? ` | Estilo: ${estilo}` : ''));

  let s;
  try { s = await garantirSessao(); }
  catch (e) { falhar('Não consegui falar com o Chrome da ferramenta: ' + e.message); return; }

  // Confere a conta atual: se ela estiver no limite, já começa por outra conta livre.
  try {
    const at = await emailDaConta(s);
    if (at.email) {
      log(`Conta atual: ${at.email}`);
      const c = contas.ler().contas.find((x) => x.email.toLowerCase() === at.email.toLowerCase());
      if (c && c.limiteAte > Date.now()) {
        const prox = contas.proxima(at.email);
        if (prox) {
          log(`A conta ${at.email} segue no limite diário (até ${hhmm(c.limiteAte)}). Trocando para ${prox.email}...`);
          try { await trocarConta(s.page, prox.email); log(`Agora usando ${prox.email}.`); }
          catch (e) { falhar('Não consegui trocar da conta ' + at.email + ' para ' + prox.email + ': ' + e.message); return; }
        } else {
          log(`Aviso: a conta ${at.email} está no limite diário até ${hhmm(c.limiteAte)} e não há outra conta livre.`);
        }
      }
    } else {
      log('Aviso: nenhuma conta Google conectada foi detectada agora.');
    }
  } catch (e) { /* segue: a parte 1 vai apontar o erro certo */ }

  for (let i = 0; i < carga.length; i++) {
    let gerou = false;
    while (!gerou) {
      if (job.cancelar) { job.fase = 'cancelado'; job.ativo = false; job.fimEm = Date.now(); rodando = false; log('Parado por você.'); return; }
      job.parte = i + 1; job.fase = 'gerando'; job.gerando = 0; job.gerandoDesde = Date.now();
      log(`Parte ${i + 1}/${carga.length}: abrindo diálogo novo, voz "${voz}"...`);
      try {
        s.page = await paginaStudio(s.contexto);
        const r = await gerarParte(s.page, { texto: carga[i], voz, estilo: estilo || '', timeoutMs: 300000, aoProgresso: (sec) => { job.gerando = sec; } });
        const arq = path.join(pasta, `parte_${String(i + 1).padStart(3, '0')}.wav`);
        fs.writeFileSync(arq, r.wav);
        job.durTotal = +(job.durTotal + r.dur).toFixed(2);
        log(`Parte ${i + 1} pronta: ${r.dur.toFixed(1)} s de áudio (o AI Studio levou ${r.esperouSeg}s).`);
        gerou = true;
      } catch (e) {
        if (e && e.limite) {
          // Limite diario do AI Studio: anota na conta, passa para a proxima e repete a mesma parte.
          const at = await emailDaConta(s);
          const email = at.email;
          if (!email) { falhar('O AI Studio avisou limite diário, mas não consegui ver qual conta está ativa: ' + e.message); return; }
          const espera = e.esperaSeg || 8 * 3600;
          const c = contas.marcarLimite(email, espera, e.aiStudio || e.message);
          if (!job.contasUsadas.includes(email)) job.contasUsadas.push(email);
          log(`⏳ Limite diário do AI Studio atingido na conta ${email} (libera às ${hhmm(c.limiteAte)}, faltam ${textoEspera(espera)}).`);
          const prox = contas.proxima(email);
          if (!prox) {
            const resumo = contas.listaComStatus(email)
              .map((x) => `${x.email}: ${x.estado === 'limite' ? 'limite até ' + hhmm(x.limiteAte) : 'livre'}`).join(' · ');
            falhar(`O limite diário do AI Studio acabou em todas as contas conectadas (${resumo}). ` +
              `A conta ${email} libera às ${hhmm(c.limiteAte)}. Adicione outra conta na aba Conexões para continuar antes disso.`);
            return;
          }
          log(`Trocando para a conta ${prox.email} e repetindo a parte ${i + 1}...`);
          try {
            await trocarConta(s.page, prox.email);
            log(`Agora usando ${prox.email}.`);
          } catch (e2) {
            falhar(`Não consegui trocar de ${email} para ${prox.email}: ${e2.message}`);
            return;
          }
          continue; // mesma parte, outra conta
        }
        falhar(`Parte ${i + 1}: ${e.message}`);
        return;
      }
    }
  }

  try {
    job.fase = 'juntando'; job.gerando = 0;
    log('Juntando as partes num arquivo só...');
    const bufs = [];
    for (let i = 1; i <= carga.length; i++) bufs.push(fs.readFileSync(path.join(pasta, `parte_${String(i).padStart(3, '0')}.wav`)));
    const final = juntarWavs(bufs);
    const wavPath = path.join(pasta, `${base}.wav`);
    fs.writeFileSync(wavPath, final);
    job.wav = wavPath;
    const mp3Path = path.join(pasta, `${base}.mp3`);
    if (paraMp3(wavPath, mp3Path)) job.mp3 = mp3Path;
    job.dur = +infoWav(final).dur.toFixed(2);
    job.fase = 'pronto'; job.ativo = false; job.fimEm = Date.now(); rodando = false;
    log(`Pronto: ${Math.floor(job.dur / 60)}m ${(job.dur % 60).toFixed(0)}s de áudio. Arquivo: ${base}.wav` + (job.mp3 ? ' e .mp3' : ''));
  } catch (e) { falhar('Ao juntar as partes: ' + e.message); }
}

function json(res, code, obj) {
  const s = JSON.stringify(obj);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(s);
}

function lerCorpo(req) {
  return new Promise((ok, err) => {
    const partes = []; let tam = 0;
    req.on('data', (c) => { tam += c.length; if (tam > 6 * 1024 * 1024) { err(new Error('Corpo grande demais.')); req.destroy(); } else partes.push(c); });
    req.on('end', () => { try { ok(partes.length ? JSON.parse(Buffer.concat(partes).toString('utf8')) : {}); } catch (e) { err(e); } });
    req.on('error', err);
  });
}

function listaVozes() {
  try {
    const cat = JSON.parse(fs.readFileSync(path.join(VOZES, 'catalogo.json'), 'utf8'));
    return cat.map((v) => {
      const wav = path.join(VOZES, `${v.nome}.wav`), mp3 = path.join(VOZES, `${v.nome}.mp3`);
      return { ...v,
        amostraWav: fs.existsSync(wav) && fs.statSync(wav).size > 2000 ? `/vozes/${v.nome}.wav` : null,
        amostraMp3: fs.existsSync(mp3) && fs.statSync(mp3).size > 2000 ? `/vozes/${v.nome}.mp3` : null };
    });
  } catch { return []; }
}

async function contaAtual() {
  try {
    if (!(await navegadorAberto())) return { ok: true, chrome: false, conectado: false, email: null, logando: false };
    const s = await garantirSessao();
    const p = s.page || await paginaStudio(s.contexto);
    const c = await estadoConta(p);
    if (c.conectado && c.email) contas.garantir(c.email);
    return { ok: true, chrome: true, ...c };
  } catch (e) {
    return { ok: false, chrome: false, conectado: false, email: null, logando: false, erro: String(e && e.message || e) };
  }
}

async function contasResumo() {
  let atual = null;
  try {
    if (await navegadorAberto()) {
      const s = await garantirSessao();
      const p = s.page || await paginaStudio(s.contexto);
      const c = await estadoConta(p);
      if (c.conectado && c.email) { atual = c.email; contas.garantir(atual); }
    }
  } catch { /* ok, mostra o que tem salvo */ }
  return { ok: true, atual, contas: contas.listaComStatus(atual) };
}

export function criarServidor(porta = Number(process.env.AISTUDIO_PAINEL_PORTA || 9556)) {
  const srv = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, `http://127.0.0.1:${porta}`);
      if (req.method === 'GET' && (u.pathname === '/' || u.pathname === '/index.html')) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        res.end(fs.readFileSync(PAINEL_HTML));
        return;
      }
      if (req.method === 'GET' && u.pathname.startsWith('/vozes/')) {
        const nome = decodeURIComponent(u.pathname.slice('/vozes/'.length));
        if (!/^[A-Za-z0-9 _-]+\.(wav|mp3)$/.test(nome)) { json(res, 400, { ok: false, erro: 'Nome inválido.' }); return; }
        const arq = path.join(VOZES, nome);
        if (!fs.existsSync(arq)) { json(res, 404, { ok: false, erro: 'Amostra não encontrada.' }); return; }
        const dados = fs.readFileSync(arq);
        res.writeHead(200, { 'content-type': nome.endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav', 'content-length': dados.length, 'cache-control': 'cache' });
        res.end(dados); return;
      }
      if (req.method === 'GET' && u.pathname === '/api/vozes') { json(res, 200, { ok: true, vozes: listaVozes() }); return; }
      if (req.method === 'GET' && u.pathname === '/api/estado') { json(res, 200, { ok: true, estado: job }); return; }
      if (req.method === 'GET' && u.pathname === '/api/conta') { json(res, 200, await contaAtual()); return; }
      if (req.method === 'GET' && u.pathname === '/api/contas') { json(res, 200, await contasResumo()); return; }
      if (req.method === 'GET' && u.pathname === '/api/info') {
        json(res, 200, { ok: true, raiz: RAIZ, saida: SAIDA, porta, portaChrome: PORTA_CHROME, perfil: PERFIL, urlInicial: URL_INICIAL, versao: VERSAO_EFETIVA, repo: REPO_GITHUB });
        return;
      }
      if (req.method === 'GET' && u.pathname.startsWith('/assets/')) {
        const nome = decodeURIComponent(u.pathname.slice('/assets/'.length));
        if (!/^[A-Za-z0-9_-]+\.png$/.test(nome)) { json(res, 400, { ok: false, erro: 'Nome inválido.' }); return; }
        const arq = path.join(ASSETS, nome);
        if (!fs.existsSync(arq)) { json(res, 404, { ok: false, erro: 'Arquivo não encontrado.' }); return; }
        const dados = fs.readFileSync(arq);
        res.writeHead(200, { 'content-type': 'image/png', 'content-length': dados.length, 'cache-control': 'cache' });
        res.end(dados); return;
      }
      if (req.method === 'GET' && u.pathname === '/api/atualizacao') {
        const a = await checarAtualizacao(u.searchParams.get('forcar') === '1');
        json(res, 200, { ok: true, ...a });
        return;
      }
      if (req.method === 'POST' && u.pathname === '/api/atualizacao/baixar') {
        try { const caminho = await baixarAtualizacao(); json(res, 200, { ok: true, caminho, ...atualizacao }); }
        catch (e) { json(res, 500, { ok: false, erro: String(e && e.message || e) }); }
        return;
      }
      if (req.method === 'POST' && u.pathname === '/api/atualizacao/instalar') {
        const exe = atualizacao.baixadoPath;
        if (!exe || !fs.existsSync(exe)) { json(res, 400, { ok: false, erro: 'Baixe a atualização primeiro.' }); return; }
        json(res, 200, { ok: true, arquivo: exe });
        setTimeout(() => {
          try { spawn(exe, [], { detached: true, stdio: 'ignore' }).unref(); } catch { /* ok */ }
          setTimeout(() => process.exit(0), 600);
        }, 300);
        return;
      }
      if (req.method === 'POST' && u.pathname === '/api/conta/conectar') {
        try {
          const s = await garantirSessao();
          const p = s.page || await paginaStudio(s.contexto);
          if (!/aistudio\.google\.com\/generate-speech/.test(p.url()) && !/accounts\.google\.com/.test(p.url())) {
            await p.goto(definirBase(p.url()), { waitUntil: 'domcontentloaded', timeout: 60000 });
          }
          await p.bringToFront().catch(() => {});
          json(res, 200, { ok: true, url: p.url() });
        } catch (e) { json(res, 500, { ok: false, erro: 'Não consegui abrir o Chrome da ferramenta: ' + (e && e.message || e) }); }
        return;
      }
      if (req.method === 'POST' && u.pathname === '/api/contas/adicionar') {
        try {
          const s = await garantirSessao();
          let p = s.page || await paginaStudio(s.contexto);
          if (!/aistudio\.google\.com/.test(p.url()) && !/accounts\.google\.com/.test(p.url())) {
            await p.goto(definirBase(p.url()), { waitUntil: 'domcontentloaded', timeout: 60000 });
          }
          const url = await adicionarOutraConta(p);
          json(res, 200, { ok: true, url });
        } catch (e) { json(res, 500, { ok: false, erro: String(e && e.message || e) }); }
        return;
      }
      if (req.method === 'POST' && u.pathname === '/api/contas/ativar') {
        try {
          const b = await lerCorpo(req);
          const email = String(b.email || '').trim();
          if (!email) { json(res, 400, { ok: false, erro: 'Informe o e-mail da conta.' }); return; }
          if (rodando || job.ativo) { json(res, 409, { ok: false, erro: 'Tem uma geração rodando; espere terminar para trocar de conta.' }); return; }
          const s = await garantirSessao();
          let p = s.page || await paginaStudio(s.contexto);
          if (!/aistudio\.google\.com/.test(p.url()) && !/accounts\.google\.com/.test(p.url())) {
            await p.goto(definirBase(p.url()), { waitUntil: 'domcontentloaded', timeout: 60000 });
          }
          const atual = await trocarConta(p, email);
          contas.garantir(atual);
          json(res, 200, { ok: true, email: atual });
        } catch (e) { json(res, 500, { ok: false, erro: String(e && e.message || e) }); }
        return;
      }
      if (req.method === 'POST' && u.pathname === '/api/contas/remover') {
        const b = await lerCorpo(req);
        const email = String(b.email || '').trim();
        if (!email) { json(res, 400, { ok: false, erro: 'Informe o e-mail.' }); return; }
        contas.remover(email);
        json(res, 200, { ok: true }); return;
      }
      if (req.method === 'GET' && u.pathname === '/api/arquivo') {
        const tipo = u.searchParams.get('tipo') === 'mp3' ? 'mp3' : 'wav';
        const arq = tipo === 'mp3' ? job.mp3 : job.wav;
        if (!arq || !fs.existsSync(arq)) { json(res, 404, { ok: false, erro: 'Arquivo não encontrado.' }); return; }
        const dados = fs.readFileSync(arq);
        res.writeHead(200, { 'content-type': tipo === 'mp3' ? 'audio/mpeg' : 'audio/wav',
          'content-disposition': `attachment; filename="${path.basename(arq)}"`, 'content-length': dados.length });
        res.end(dados); return;
      }
      if (req.method === 'POST' && u.pathname === '/api/gerar') {
        if (rodando || job.ativo) { json(res, 409, { ok: false, erro: 'Já tem uma geração rodando. Espere terminar ou clique em Parar.' }); return; }
        const b = await lerCorpo(req);
        const texto = String(b.texto || '').trim();
        const voz = String(b.voz || '').trim();
        const estilo = String(b.estilo || '').trim();
        const chars = Math.min(4000, Math.max(200, parseInt(b.chars, 10) || 1500));
        if (!texto) { json(res, 400, { ok: false, erro: 'Cole o roteiro no campo de texto.' }); return; }
        if (!voz) { json(res, 400, { ok: false, erro: 'Escolha uma voz.' }); return; }
        json(res, 200, { ok: true });
        job = jobVazio();
        rodarJob({ texto, voz, estilo, chars, nome: b.nome }).catch((e) => falhar('Falha inesperada: ' + (e && e.message || e)));
        return;
      }
      if (req.method === 'POST' && u.pathname === '/api/parar') {
        if (job.ativo) { job.cancelar = true; log('Vou parar depois desta parte...'); }
        json(res, 200, { ok: true }); return;
      }
      if (req.method === 'POST' && u.pathname === '/api/salvar') {
        // Copia o audio pronto (wav/mp3) para a pasta Downloads do usuario, com o nome certo.
        // (Nao usa o download do navegador: no Chrome controlado pelo Playwright o arquivo sairia com nome de GUID e sem extensao.)
        const b = await lerCorpo(req).catch(() => ({}));
        const tipo = b && b.tipo === 'mp3' ? 'mp3' : 'wav';
        const arq = tipo === 'mp3' ? job.mp3 : job.wav;
        if (!arq || !fs.existsSync(arq)) {
          json(res, 404, { ok: false, erro: tipo === 'mp3' && job.wav ? 'O MP3 não foi gerado (este PC não tem ffmpeg). Use o WAV.' : 'Ainda não há arquivo pronto para salvar.' });
          return;
        }
        try {
          const dl = path.join(process.env.USERPROFILE || os.homedir(), 'Downloads');
          fs.mkdirSync(dl, { recursive: true });
          const destino = path.join(dl, path.basename(arq));
          fs.copyFileSync(arq, destino);
          log(`Arquivo copiado para Downloads: ${destino}`);
          json(res, 200, { ok: true, caminho: destino });
        } catch (e) { json(res, 500, { ok: false, erro: 'Não consegui salvar em Downloads: ' + (e && e.message || e) }); }
        return;
      }
      if (req.method === 'POST' && u.pathname === '/api/abrir') {
        const b = await lerCorpo(req).catch(() => ({}));
        const tipo = b && b.tipo;
        const arqSel = tipo === 'mp3' ? job.mp3 : tipo === 'wav' ? job.wav : null;
        if (arqSel && fs.existsSync(arqSel)) {
          try { spawn('explorer.exe', [path.dirname(arqSel)], { detached: true, stdio: 'ignore' }).unref(); } catch { /* ok */ }
          json(res, 200, { ok: true, caminho: arqSel }); return;
        }
        if (job.pasta && fs.existsSync(job.pasta)) {
          try { spawn('explorer.exe', [job.pasta], { detached: true, stdio: 'ignore' }).unref(); } catch { /* ok */ }
          json(res, 200, { ok: true, caminho: job.pasta }); return;
        }
        json(res, 400, { ok: false, erro: 'Ainda não há pasta de saída.' }); return;
      }
      if (req.method === 'POST' && u.pathname === '/api/sair') {
        json(res, 200, { ok: true }); setTimeout(() => process.exit(0), 150); return;
      }
      json(res, 404, { ok: false, erro: 'Rota não encontrada.' });
    } catch (e) { json(res, 500, { ok: false, erro: String(e && e.message || e) }); }
  });
  return new Promise((ok, err) => {
    srv.once('error', err);
    srv.listen(porta, '127.0.0.1', () => {
      // procura atualizacao sozinho: logo apos abrir e de meia em meia hora
      setTimeout(() => { checarAtualizacao(true).catch(() => {}); }, 2500);
      const timer = setInterval(() => { checarAtualizacao(true).catch(() => {}); }, 30 * 60 * 1000);
      if (timer.unref) timer.unref();
      ok(srv);
    });
  });
}
