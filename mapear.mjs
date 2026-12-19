// Despeja o estado atual da pagina do AI Studio (URL, botoes, campos, opcoes) num arquivo em mapa/
// Uso: node mapear.mjs [nome]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { PORTA } from './navegador.mjs';

const nome = (process.argv[2] || 'estado').replace(/[^a-z0-9_-]/gi, '_');
const pasta = path.join(path.dirname(new URL(import.meta.url).pathname.slice(1)), 'mapa');
fs.mkdirSync(pasta, { recursive: true });

const navegador = await chromium.connectOverCDP(`http://127.0.0.1:${PORTA}`);
const contexto = navegador.contexts()[0];
const paginas = contexto.pages();
const pagina = paginas[paginas.length - 1];
await pagina.bringToFront().catch(() => {});

const info = await pagina.evaluate(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const descrever = (e) => {
    const r = e.getBoundingClientRect();
    return {
      tag: e.tagName.toLowerCase(),
      role: e.getAttribute('role') || undefined,
      aria: e.getAttribute('aria-label') || undefined,
      texto: (e.innerText || e.textContent || '').trim().slice(0, 90) || undefined,
      placeholder: e.getAttribute('placeholder') || e.getAttribute('aria-placeholder') || undefined,
      dataTestid: e.getAttribute('data-testid') || undefined,
      id: e.id || undefined,
      cls: (e.className && typeof e.className === 'string') ? e.className.slice(0, 120) : undefined,
      cont: e.getAttribute('contenteditable') || undefined,
      box: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
    };
  };
  const seletor = 'button, [role="button"], a, textarea, input, [contenteditable="true"], [role="textbox"], [role="combobox"], select, [role="option"], [role="listbox"], [role="menuitem"], [role="tab"], [aria-label]';
  const uteis = [...document.querySelectorAll(seletor)].filter(vis).map(descrever);
  return { url: location.href, titulo: document.title, uteis, texto: document.body.innerText.slice(0, 6000) };
});

const base = path.join(pasta, `${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}_${nome}`);
fs.writeFileSync(base + '.json', JSON.stringify(info, null, 2));
fs.writeFileSync(base + '.html', await pagina.content());
console.log('URL:', info.url, '|', info.titulo);
console.log('elementos uteis:', info.uteis.length, '->', base + '.json');
for (const u of info.uteis.slice(0, 60)) console.log(' ', u.tag, JSON.stringify([u.aria, u.texto, u.placeholder, u.dataTestid, u.role].filter(Boolean)), u.box.join(','));
await navegador.close().catch(() => {});
