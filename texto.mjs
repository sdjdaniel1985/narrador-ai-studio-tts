// Divide um roteiro em partes de ate `maxChars` caracteres, cortando em fim de frase/paragrafo.
export function dividirTexto(texto, maxChars = 1500) {
  const limpo = String(texto || '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (!limpo) return [];
  maxChars = Math.max(200, Math.floor(maxChars || 1500));

  // frases: quebra em . ! ? … (mantendo o sinal) e tambem em cada paragrafo
  const frases = [];
  for (const parag of limpo.split(/\n{2,}/)) {
    const pedacos = parag.split(/(?<=[.!?…])\s+/).map((s) => s.trim()).filter(Boolean);
    for (const f of pedacos) frases.push(f);
  }

  const partes = [];
  let atual = '';
  const empurrar = (s) => {
    if (atual && (atual + ' ' + s).length > maxChars) { partes.push(atual); atual = ''; }
    atual = atual ? atual + ' ' + s : s;
  };
  for (const f of frases) {
    if (f.length <= maxChars) { empurrar(f); continue; }
    // frase gigante: quebra por palavra
    for (const palavra of f.split(/\s+/)) {
      if (palavra.length > maxChars) {
        // palavra maior que o limite (link, numero enorme): corta cru
        if (atual) { partes.push(atual); atual = ''; }
        for (let i = 0; i < palavra.length; i += maxChars) partes.push(palavra.slice(i, i + maxChars));
        continue;
      }
      empurrar(palavra);
    }
  }
  if (atual) partes.push(atual);
  return partes;
}
