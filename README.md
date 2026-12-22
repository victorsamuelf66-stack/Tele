# Telegram Userbot Backend (Node.js + GramJS)

## Arquivos incluídos
- `server-userbot.js`: servidor Express + GramJS (login, listagem de grupos e envio).
- `package.json`: dependências (`express`, `cors`, `dotenv`, `telegram`).
- `.env.example`: modelo de variáveis de ambiente.
- `.gitignore`: ignora `node_modules` e `.env`.
- `Dockerfile`: para deploy em contêiner (Railway, Fly.io ou VPS).
- `render.yaml`: configuração inicial para Render.

## Como rodar
1. `npm install`
2. Copie `.env.example` para `.env` e preencha `API_ID` e `API_HASH`.
3. `npm start`
