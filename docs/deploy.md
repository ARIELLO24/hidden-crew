# Deploy de demonstração

O jogo tem duas partes que precisam de hospedagens diferentes:

| Parte | Onde | Por quê |
| --- | --- | --- |
| Cliente (React + Vite + Phaser) | Vercel, plano Hobby (gratuito) | Arquivos estáticos com HTTPS e CDN. |
| Servidor (Node + Socket.IO) | Render, Web Service gratuito | Processo Node contínuo com WebSocket. Funções serverless da Vercel não mantêm conexões abertas. |

Arquivos de configuração no repositório: `vercel.json`, `render.yaml` e `.node-version`.

## Limitações do plano gratuito do Render (conferidas em 2026-12-14)

- O serviço dorme após 15 minutos sem requisição HTTP nem mensagem WebSocket. A primeira conexão depois disso leva cerca de 1 minuto.
- 750 horas de instância por mês por workspace.
- O Render pode reiniciar serviços gratuitos a qualquer momento. Como as salas ficam em memória, **partidas em andamento são perdidas** num reinício ou quando o serviço dorme.

## Instância publicada (2026-12-14)

- Cliente: https://hidden-crew.vercel.app (projeto `hidden-crew` na Vercel, publicado pela CLI).
- Servidor: https://hidden-crew-server-i6lw.onrender.com (Blueprint do Render; o sufixo `-i6lw` foi gerado pelo Render).
- `ALLOWED_ORIGINS=https://hidden-crew.vercel.app`; `VITE_SERVER_URL=https://hidden-crew-server-i6lw.onrender.com`.
- Vercel e Render estão ligados ao repositório GitHub: cada push no `master` publica cliente e servidor. Outros branches geram só previews na Vercel (sem modo online, ver abaixo).

## Passo a passo

A ordem importa: o servidor precisa da URL do cliente (`ALLOWED_ORIGINS`) e o cliente precisa da URL do servidor (`VITE_SERVER_URL`).

### 1. Servidor no Render

1. Em https://dashboard.render.com, **New → Blueprint**, conecte o GitHub e escolha o repositório `hidden-crew`.
2. O Render lê o `render.yaml` e pede o valor de `ALLOWED_ORIGINS`. Se ainda não souber a URL da Vercel, use `https://hidden-crew.vercel.app` por enquanto e corrija no passo 3.
3. Depois do deploy, anote a URL do serviço (algo como `https://hidden-crew-server.onrender.com`) e confira `https://…onrender.com/health` → `{"status":"ok",…}`.

### 2. Cliente na Vercel

1. Em https://vercel.com/new, importe o repositório `hidden-crew`. Deixe **Root Directory** na raiz: o `vercel.json` já define instalação, build e pasta de saída.
2. Em **Environment Variables**, adicione:
   - `VITE_SERVER_URL` = URL HTTPS do Render, sem barra no final.
   - `ENABLE_EXPERIMENTAL_COREPACK` = `1` (faz a Vercel usar a versão do pnpm fixada no `package.json`).
3. Deploy. O build falha de propósito com uma mensagem clara se `VITE_SERVER_URL` faltar ou não for HTTPS.

### 3. Fechar o circuito

1. No Render, ajuste `ALLOWED_ORIGINS` para a URL exata da Vercel (ex.: `https://hidden-crew.vercel.app`, sem barra). Várias origens são separadas por vírgula.
2. Abra o jogo, crie uma sala e entre com o código em outra janela ou navegador.

URLs de preview da Vercel (`…-git-branch-….vercel.app`) não estão em `ALLOWED_ORIGINS`, então só o treinamento funciona nelas. Isso é intencional.

## Segurança em produção

- HTTPS no cliente (Vercel) e WSS no servidor (Render termina o TLS).
- `ALLOWED_ORIGINS` restringe HTTP e WebSocket; conexões de outras origens são recusadas (verificado localmente).
- Nenhum segredo é necessário: as variáveis acima são públicas por natureza (`VITE_*` vai para o bundle do navegador).
- Cabeçalhos no cliente: `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`.
- `/health` expõe só contagem de salas e jogadores.
