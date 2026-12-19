// Automacao da tela Gemini TTS do Google AI Studio: abre um dialogo novo, escolhe a voz,
// escreve o texto, clica em Run e pega o WAV gerado (o audio fica no proprio DOM como data URL).
import { conectar, abrirNavegador, URL_INICIAL } from './navegador.mjs';

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

// O Google guarda a "conta da vez" no caminho: /u/0/, /u/1/... Se navegar para o endereco sem /u/N/, volta para a primeira conta.
// Por isso todas as navegacoes usam a base da URL atual (com o /u/N/ certo da conta escolhida).
let BASE_ATUAL = URL_INICIAL;
export function definirBase(url) {
  const m = String(url || '').match(/^(https:\/\/aistudio\.google\.com(?:\/u\/\d+)?)/);
  if (m) BASE_ATUAL = m[1] + '/generate-speech';
  return BASE_ATUAL;
}
export function baseAtual() { return BASE_ATUAL; }

export async function paginaStudio(contexto) {
  const paginas = contexto.pages();
  let p = paginas.find((x) => /aistudio\.google\.com\/generate-speech/.test(x.url()))
    || paginas.find((x) => /aistudio\.google\.com/.test(x.url()))
    || paginas.find((x) => /accounts\.google\.com/.test(x.url()) && /aistudio/.test(x.url()));
  if (!p) {
    p = await contexto.newPage();
    await p.goto(BASE_ATUAL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  }
  definirBase(p.url());
  return p;
}

// Estado da conta Google na aba do AI Studio (usa o botao "Conta do Google: Nome (email)" do canto).
export async function estadoConta(page) {
  try {
    const info = await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((x) => /^(Conta do Google:|Google Account:)/.test(x.getAttribute('aria-label') || ''));
      const m = b ? (b.getAttribute('aria-label') || '').match(/\(([^)]+)\)\s*$/) : null;
      return { email: m ? m[1] : null, url: location.href, titulo: document.title };
    });
    const noLogin = /accounts\.google\.com/.test(info.url);
    return { conectado: !!info.email && !noLogin, email: info.email || null, logando: noLogin, url: info.url };
  } catch (e) {
    return { conectado: false, email: null, logando: false, url: '', erro: String(e && e.message || e) };
  }
}

async function dialogoAberto(page) {
  return page.evaluate(() => document.querySelector('app-root')?.getAttribute('aria-hidden') === 'true');
}

async function esperarSemDialogo(page) {
  for (let i = 0; i < 20; i++) {
    if (!(await dialogoAberto(page))) return true;
    await pausa(150);
  }
  return false;
}

// O menu "Style" (mat-menu) nao marca aria-hidden no app-root, entao o fechamento dele e conferido pelo proprio menu.
async function menuEstiloAberto(page) {
  return page.evaluate(() => {
    const vis = (el) => !!el && !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    if (vis(document.querySelector('textarea[aria-label="Describe the voice style"]'))) return true;
    return [...document.querySelectorAll('.cdk-overlay-container .mat-mdc-menu-panel')].some(vis);
  });
}

// Volta para a tela inicial do Gemini TTS (cards "Create new dialog") e abre um dialogo novo.
export async function telaNova(page) {
  definirBase(page.url());
  await page.goto(BASE_ATUAL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await pausa(300);
  if (/accounts\.google\.com/.test(page.url())) {
    throw new Error('A conta Google não está conectada no Chrome da ferramenta. Abra a aba Conexões do painel e clique em "Conectar conta Google".');
  }
  const card = page.locator('[data-testid="create-new-dialog-card"]');
  const pronto = await card.waitFor({ state: 'visible', timeout: 30000 }).then(() => true).catch(() => false);
  if (!pronto) {
    // o AI Studio pode ter restaurado o dialogo anterior: "New chat" (+) volta para a tela inicial
    const novo = page.locator('button[aria-label="New chat"], button[aria-label="Novo chat"]').first();
    await novo.click({ timeout: 10000 }).catch(() => {});
    await card.waitFor({ state: 'visible', timeout: 30000 });
  }
  await card.click();
  await page.locator('textarea[aria-label="Speech block text"]').waitFor({ state: 'visible', timeout: 20000 });
  await pausa(300);
}

// Texto do primeiro campo de fala (o bloco "Speech block text").
export async function escreverTexto(page, texto) {
  const ta = page.locator('textarea[aria-label="Speech block text"]').first();
  await ta.waitFor({ state: 'visible', timeout: 15000 });
  // se sobrou algum menu aberto por cima, fecha antes
  if (await menuEstiloAberto(page)) { await page.keyboard.press('Escape'); await pausa(350); }
  await ta.fill(texto);
  const valor = await ta.inputValue();
  if (valor !== texto) throw new Error('O texto não ficou exatamente no campo de fala.');
}

// Abre o seletor de voz da direita, procura a voz pelo nome, escolhe, e fecha a caixinha clicando fora (esquerda).
export async function escolherVoz(page, voz) {
  const nome = String(voz || '').trim();
  if (!nome) return null;
  const busca = page.locator('input[aria-label="Search voices"], input[placeholder^="Search"]').first();
  if (!(await busca.count())) {
    const abrir = page.locator('button[aria-label="Open voice settings"], button[aria-label="Abrir configurações de voz"], button.active-voice-card-trigger').first();
    await abrir.waitFor({ state: 'visible', timeout: 15000 });
    if (!(await dialogoAberto(page))) {
      await abrir.click({ timeout: 4000 }).catch(async () => { await abrir.evaluate((el) => el.click()); });
    }
    await busca.waitFor({ state: 'visible', timeout: 10000 });
  }
  await busca.fill(nome);
  await page.waitForTimeout(900);
  const achou = await page.evaluate((nome) => {
    const alvo = nome.trim().toLowerCase();
    const botoes = [...document.querySelectorAll('section[aria-label="Available voices"] button')];
    const nomeDe = (b) => (b.getAttribute('aria-label') || '').replace(/\s*\((Current|Atual)\)\s*$/i, '').trim();
    const exato = botoes.find((b) => nomeDe(b).toLowerCase() === alvo)
      || botoes.find((b) => nomeDe(b).toLowerCase().startsWith(alvo));
    if (!exato) return null;
    exato.click();
    return nomeDe(exato);
  }, nome);
  if (!achou) {
    const parecidas = await page.evaluate(() => [...new Set([...document.querySelectorAll('section[aria-label="Available voices"] button')]
      .map((b) => (b.getAttribute('aria-label') || '').replace(/\s*\((Current|Atual)\)\s*$/i, '').trim())
      .filter((n) => n && !/^(Favorite|Favorit|Remix|Play|Play voice|Play current)/i.test(n)))].slice(0, 12));
    throw new Error(`Não achei a voz "${nome}" no AI Studio.` + (parecidas.length ? ' Nomes na lista: ' + parecidas.join(', ') : ''));
  }
  await page.waitForTimeout(500);
  // fecha a caixinha do jeito que o dono faz: clique fora, do lado esquerdo da tela
  if (await dialogoAberto(page)) {
    await page.mouse.click(560, 560);
    await pausa(400);
  }
  if (await dialogoAberto(page)) {
    const fechar = page.locator('button[aria-label="Fechar painel"], button[aria-label="Close run settings panel"]').first();
    await fechar.click({ timeout: 5000 }).catch(() => {});
    await pausa(300);
  }
  if (await dialogoAberto(page)) { await page.keyboard.press('Escape'); await pausa(400); }
  if (!(await esperarSemDialogo(page))) throw new Error('A caixinha de voz não fechou.');
  // confere que o bloco de fala ficou com a voz escolhida
  const rotulo = await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].map((x) => x.innerText.replace(/\s+/g, ' ').trim()).find((t) => /^Speaker 1\s*-/.test(t));
    return b || '';
  });
  if (!rotulo.toLowerCase().includes(achou.toLowerCase())) {
    throw new Error(`A voz não foi aplicada (o bloco mostra "${rotulo}", esperava "${achou}").`);
  }
  return achou;
}

// Abre o popup "Style" do bloco de fala, escreve o estilo (em ingles, como o AI Studio espera) e fecha clicando fora.
export async function aplicarEstilo(page, estilo) {
  const texto = String(estilo || '').trim();
  if (!texto) return '';
  const campo = page.locator('textarea[aria-label="Describe the voice style"]').first();
  if (!(await campo.count()) || !(await campo.isVisible().catch(() => false))) {
    const botao = page.locator('button[aria-label="Style"], button[aria-label="Estilo"]').first();
    await botao.waitFor({ state: 'visible', timeout: 15000 });
    if (!(await dialogoAberto(page))) {
      await botao.click({ timeout: 4000 }).catch(async () => { await botao.evaluate((el) => el.click()); });
    }
    await campo.waitFor({ state: 'visible', timeout: 10000 });
  }
  await campo.fill(texto);
  await page.waitForTimeout(450);
  // Fecha o menu de estilo: Escape fecha o mat-menu na hora (o clique fora e' instavel);
  // se ainda estiver aberto, clica no proprio chip (alterna) e, por ultimo, fora.
  await page.keyboard.press('Escape');
  await pausa(350);
  if (await menuEstiloAberto(page)) {
    const chipBtn = page.locator('button[aria-label="Style"], button[aria-label="Estilo"]').first();
    await chipBtn.click({ timeout: 3000 }).catch(() => {});
    await pausa(350);
  }
  for (let i = 0; i < 8 && (await menuEstiloAberto(page)); i++) {
    await page.mouse.click(330, 600);
    await pausa(300);
  }
  if (await menuEstiloAberto(page)) throw new Error('A caixinha de estilo não fechou.');
  const chip = await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => /^(Style|Estilo)\b/.test(x.getAttribute('aria-label') || '')
      || /^(Style|Estilo)\b/.test((x.innerText || '').replace(/\s+/g, ' ').trim()));
    return b ? (b.innerText || '').replace(/\s+/g, ' ').trim().replace(/\s*arrow_drop_down\s*$/i, '') : '';
  });
  return chip;
}

// Clica em Run e espera o audio (elemento <audio> com src data:audio/wav;base64...).
// O AI Studio preenche o <audio> em pedacos: o audio so esta completo quando o botao "Stop"
// sumiu E a duracao ficou parada por alguns segundos (antes disso o valor ainda e parcial).
export async function clicarRun(page, { timeoutMs = 240000, aoProgresso } = {}) {
  const run = page.locator('button.ctrl-enter-submits').first();
  await run.waitFor({ state: 'visible', timeout: 15000 });
  const srcAntes = await page.evaluate(() => { const a = document.querySelector('audio'); return a ? a.src : ''; }).catch(() => '');
  await run.click();
  const inicio = Date.now();
  let avisouErro = null;
  let ultimaDur = -1, estavelDesde = 0;
  for (;;) {
    const estado = await page.evaluate((srcAntes) => {
      const a = document.querySelector('audio');
      const s = a ? (a.getAttribute('src') || '') : '';
      const dur = a ? (Number(a.duration) || 0) : 0;
      const srcOk = !!a && s.startsWith('data:audio') && s.length > 4000 && s !== srcAntes && a.readyState >= 1 && dur > 0.05;
      const txt = document.body.innerText;
      const erro = [...document.querySelectorAll('mat-snack-bar-container, .mat-mdc-snack-bar-label, [class*="error"], [role="alert"]')]
        .map((e) => (e.innerText || '').trim()).filter(Boolean).join(' | ').slice(0, 300);
      const botoes = [...document.querySelectorAll('button')].filter((b) => b.offsetParent)
        .map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim());
      const rodando = botoes.some((t) => /progress_activity|^(Stop|Cancel|Cancelar|Parar)\b/i.test(t)) ||
        /Stop\b|Running|Gerando|Generating/i.test(txt.slice(-400));
      return { srcOk, dur, erro, rodando };
    }, srcAntes).catch(() => ({ srcOk: false, dur: 0, erro: '', rodando: true }));
    if (estado.erro && !estado.rodando) { avisouErro = estado.erro; break; }
    if (estado.srcOk && !estado.rodando) {
      if (estado.dur !== ultimaDur) { ultimaDur = estado.dur; estavelDesde = Date.now(); }
      else if (Date.now() - estavelDesde >= 3500) break; // duracao parada ha 3,5 s: audio completo
    } else { ultimaDur = -1; estavelDesde = 0; }
    if (Date.now() - inicio > timeoutMs) {
      const t = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(-500)).catch(() => '');
      throw new Error('O AI Studio não devolveu o áudio a tempo. Tela: ' + t);
    }
    if (aoProgresso) aoProgresso(Math.round((Date.now() - inicio) / 1000));
    await pausa(500);
  }
  if (avisouErro) {
    const err = new Error('O AI Studio recusou a geração: ' + avisouErro);
    err.aiStudio = avisouErro;
    err.limite = ehErroDeLimite(avisouErro);
    err.esperaSeg = err.limite ? esperaDoAviso(avisouErro) : null;
    throw err;
  }
  const out = await page.evaluate(() => {
    const a = document.querySelector('audio');
    return { src: a.src, dur: Number(a.duration) || 0 };
  });
  const i = out.src.indexOf(',');
  const wav = Buffer.from(out.src.slice(i + 1), 'base64');
  if (wav.length < 2000 || wav.toString('latin1', 0, 4) !== 'RIFF') throw new Error('O áudio recebido não parece um WAV válido.');
  return { wav, dur: out.dur, esperouSeg: Math.round((Date.now() - inicio) / 1000) };
}

// Ciclo completo de uma parte: tela nova -> voz -> estilo -> texto -> Run -> WAV.
export async function gerarParte(page, { texto, voz, estilo, timeoutMs, aoProgresso } = {}) {
  await telaNova(page);
  if (voz) await escolherVoz(page, voz);
  if (estilo) await aplicarEstilo(page, estilo);
  await escreverTexto(page, texto);
  return clicarRun(page, { timeoutMs, aoProgresso });
}

// ---- limite diario do AI Studio e troca de conta Google ----

// O aviso de cota do AI Studio (pt/en): "Quota exceeded: you have reached the daily limit..."
export function ehErroDeLimite(msg) {
  return /quota exceeded|reached the daily limit|daily limit|resource[ _]exhausted|limite di[aá]rio|limite de requisi|limite de solicita|too many requests|cota excedida|limite atingido/i.test(String(msg || ''));
}

// Quanto tempo o aviso manda esperar ("resets in 7 horas e 24 minutos" / "in 45 minutes" / "try again tomorrow").
export function esperaDoAviso(msg) {
  const s = String(msg || '').toLowerCase();
  let seg = 0, achou = false;
  const re = /(\d+)\s*(dias?|days?|horas?|hours?|hrs?|minutos?|minutes?|mins?|segundos?|seconds?|secs?)/g;
  for (const m of s.matchAll(re)) {
    const n = +m[1], u = m[2];
    seg += /^(d|dia|day)/.test(u) ? n * 86400 : /^(h)/.test(u) ? n * 3600 : /^(m)/.test(u) ? n * 60 : n;
    achou = true;
  }
  if (achou && seg > 0) return seg;
  if (/try again tomorrow|tente novamente amanh|mais tarde hoje|amanh/i.test(s)) {
    const d = new Date(); const am = new Date(d); am.setHours(24, 5, 0, 0);
    return Math.max(60, Math.round((am - d) / 1000));
  }
  return 8 * 3600;
}

async function clicarSeguro(loc) {
  await loc.click({ timeout: 5000 }).catch(async () => { await loc.evaluate((el) => el.click()); });
}

// Na tela do AI Studio: menu da conta (canto) -> "Trocar de conta" -> tela de escolha de conta do Google.
export async function abrirEscolhaDeConta(page) {
  if (/accounts\.google\.com/.test(page.url())) return page.url();
  const btn = page.locator('button[aria-label^="Conta do Google"], button[aria-label^="Google Account"]').first();
  await btn.waitFor({ state: 'visible', timeout: 20000 });
  await clicarSeguro(btn);
  const item = page.locator('button:has-text("Trocar de conta"), button:has-text("Switch account")').first();
  await item.waitFor({ state: 'visible', timeout: 8000 });
  await clicarSeguro(item);
  await page.waitForURL(/accounts\.google\.com/, { timeout: 25000 }).catch(() => {});
  await pausa(1000);
  return page.url();
}

// Troca a conta ativa do AI Studio para o e-mail informado (a conta precisa estar salva no perfil do Chrome).
export async function trocarConta(page, email) {
  const alvo = String(email || '').trim();
  if (!alvo) throw new Error('Troca de conta sem e-mail.');
  await abrirEscolhaDeConta(page);
  let achou = false;
  for (let i = 0; i < 30; i++) {
    achou = await page.evaluate((em) => [...document.querySelectorAll('[role="link"]')].some((e) => (e.innerText || '').toLowerCase().includes(em.toLowerCase())), alvo).catch(() => false);
    if (achou) break;
    await pausa(500);
  }
  if (!achou) throw new Error('A conta ' + alvo + ' não apareceu na lista do Google. Adicione essa conta na aba Conexões.');
  const clicou = await page.evaluate((em) => {
    const a = em.toLowerCase();
    const link = [...document.querySelectorAll('[role="link"]')].find((e) => (e.innerText || '').toLowerCase().includes(a));
    if (!link) return false; link.click(); return true;
  }, alvo);
  if (!clicou) throw new Error('Não consegui clicar na conta ' + alvo + ' na lista do Google.');
  // espera o Google voltar para o AI Studio carregando a conta escolhida (pode demorar; às vezes pede a senha)
  let c = null, viuSenha = false;
  const fim = Date.now() + 70000;
  await pausa(800);
  while (Date.now() < fim) {
    const url = page.url();
    if (/accounts\.google\.com/.test(url)) {
      const txt = await page.evaluate(() => (document.body ? document.body.innerText : '')).catch(() => '');
      if (/digite sua senha|enter your password|confirme sua senha|confirm your password|sua senha/i.test(txt)) viuSenha = true;
      await pausa(500); continue;
    }
    if (/aistudio\.google\.com/.test(url)) {
      c = await estadoConta(page);
      if (c.conectado) break;
    }
    await pausa(500);
  }
  if (!c || !c.conectado) {
    if (viuSenha) throw new Error('O Google está pedindo a senha de ' + alvo + '. Entre manualmente na janela do Chrome da ferramenta e tente de novo.');
    throw new Error('A troca para ' + alvo + ' não completou a tempo (tela atual: ' + (await page.evaluate(() => location.href).catch(() => page.url())) + ').');
  }
  if (!/generate-speech/.test(page.url())) await page.goto(definirBase(page.url()), { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
  c = await estadoConta(page);
  if (!c.conectado || c.email.toLowerCase() !== alvo.toLowerCase()) {
    throw new Error('A conta ativa depois da troca é ' + (c.email || 'nenhuma') + ', não ' + alvo + '.');
  }
  return c.email;
}

// Leva o Chrome para a tela "Usar outra conta" do Google; a pessoa digita o login nessa janela (o perfil guarda a conta).
export async function adicionarOutraConta(page) {
  await abrirEscolhaDeConta(page);
  let clicou = false;
  for (let i = 0; i < 24 && !clicou; i++) {
    clicou = await page.evaluate(() => {
      const alvo = [...document.querySelectorAll('[role="link"], [role="button"], button, div, span')]
        .find((e) => /^(Usar outra conta|Use another account|Adicionar outra conta|Add another account)$/i.test((e.innerText || '').trim()));
      if (!alvo) return false; alvo.click(); return true;
    }).catch(() => false);
    if (!clicou) await pausa(500);
  }
  if (!clicou) throw new Error('Não achei o botão "Usar outra conta" na tela do Google.');
  await pausa(1500);
  await page.bringToFront().catch(() => {});
  return page.url();
}

export async function conectarStudio() {
  await abrirNavegador();
  const { navegador, contexto } = await conectar();
  const page = await paginaStudio(contexto);
  return { navegador, contexto, page };
}
