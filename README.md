<p align="center"><img src="assets/logo.png" width="220" alt="Narrador AI - Studio TTS"></p>

# Narrador AI — Studio TTS

Gera narrações com as **vozes do Gemini TTS do Google AI Studio** de forma automática: você cola o roteiro, escolhe a voz (e, se quiser, o estilo e as expressões) e o programa abre o Chrome já logado na sua conta, cria o diálogo, escreve o texto, clica em **Run**, pega o áudio — divide roteiros longos em partes e junta tudo num WAV/MP3 no fim.

Sem IA em tempo de execução: é automação de navegador com seletores fixos (Chrome via CDP + Playwright), igual à ideia de ferramentas como o AutoFlow.

## Recursos

- Painel local em abas: **Gerar narração · Vozes · Conexões · Configurações** (abra pelo `ABRIR.bat`).
- **30 vozes** do Gemini 3.8 Flash TTS com descrição em português e **amostra curta (▶)** para ouvir antes de gerar.
- **Estilo da voz** (Sussurro / Amigável / Narração / Propaganda / Podcast ou texto livre) e **40 expressões** oficiais do AI Studio (`<sigh>`, `<laugh>`, `<short pause>`, `<whispering>`…) com botões em português que inserem a tag em inglês.
- Divide o roteiro em partes (tamanho configurável), gera cada parte, e junta num **WAV** (24 kHz) + **MP3** (se houver ffmpeg no PC).
- **Várias contas Google**: detecta o limite diário do AI Studio (lê o "resets in …"), anota por conta até quando libera e **troca sozinho para a próxima conta**, repetindo a parte que faltou.
- **Conexão com IAs** (Codex, Claude Code…): instrução copiável + CLI `gerar.mjs` para a IA pedir a narração sem abrir o painel.
- **Procurar atualização** no GitHub: botão na tela principal que pisca "Nova atualização" quando há uma versão mais nova publicada nas Releases.
- Salva o WAV/MP3 direto em `Downloads` pelo botão, e "Abrir pasta" mostra a pasta do trabalho.

## Instalar (usuário final)

1. Baixe o `NarradorAIStudio-Setup-x.y.z.exe` na aba **Releases** deste repositório.
2. Rode o instalador (não precisa admin, não precisa instalar Node — vai embutido).
3. Abra pelo atalho **Narrador AI Studio TTS** → aba **Conexões** → **+ Adicionar conta Google** e faça login; na primeira vez aceite os termos do AI Studio e pare na tela principal ("Text to speech").
4. Aba **Gerar narração** → cole o roteiro, escolha a voz e clique em **Gerar narração**.

Requisitos: Windows 10/11 (64 bits), Google Chrome instalado, internet e conta Google. ffmpeg é opcional (só para o MP3).

## Rodar do código (desenvolvimento)

```bash
npm install            # instala playwright-core
node painel.mjs        # sobe o painel em http://127.0.0.1:9556 e abre o Chrome da ferramenta
node gerar.mjs --texto roteiro.txt --voz Bodi --estilo "Narration" --nome aula01
node gerar_amostras.mjs   # (re)gera as amostras curtas das vozes em vozes\ (pausa de 25-60 s entre elas)
```

Compilar o instalador (Inno Setup 6.7+):

```bash
"%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe" build\narrador.iss
```

## Estrutura

| Arquivo | Função |
|---|---|
| `navegador.mjs` | abre/conecta o Chrome da ferramenta (perfil próprio, CDP 9555) |
| `motor.mjs` | automação da tela do Gemini TTS (diálogo novo, voz, estilo, Run, áudio), contas e limite |
| `servidor.mjs` / `painel.html` / `painel.mjs` | painel local (porta 9556) e API |
| `contas.mjs` | contas Google e limite diário por conta (`%LOCALAPPDATA%\AIStudioTTS\contas.json`) |
| `texto.mjs` / `wav.mjs` | divide o roteiro / junta os WAVs, converte MP3 |
| `gerar.mjs` | CLI para IAs |
| `gerar_amostras.mjs` | gera as amostras das vozes |
| `vozes/` | catálogo + amostras (wav/mp3) |
| `build/` | script e imagens do instalador (Inno Setup) |
| `assets/` | logos |

Dados do usuário não vão para o repositório: contas/login ficam em `%LOCALAPPDATA%\AIStudioTTS` e os áudios em `saida\`.
