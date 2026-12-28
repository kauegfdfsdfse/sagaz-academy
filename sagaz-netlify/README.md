# SAGAZ — Plataforma Oficial de E-Sports

Aplicação full-stack oficial do Pro Player **SAGAZ**, reunindo vitrine competitiva de **Stumble Guys**, catálogo de **Cursos**, **Torneios**, checkout **Pix** com código EMV BR Code + QR Code e timer de expiração de 10 minutos, notificações em tempo real no **Discord** (via Webhook e/ou Bot DM) e **Painel Administrativo** completo.

---

## Estrutura de pastas

```text
.
├── server.ts                        # Servidor Express + Vite middleware (dev) / arquivos estáticos (prod)
├── server/
│   ├── store.ts                     # Banco persistente (fila mutex + gravação atômica), auth scrypt e vagas
│   └── discord.ts                   # Despacho de notificações (Webhook e/ou DM) com retry e deduplicação
├── src/
│   ├── App.tsx                      # Roteamento SPA (#/, #/sobre, #/cursos, #/torneios, #/discord, #/conta, #/admin)
│   ├── index.css                    # Tailwind CSS v4, tipografia e animações GPU
│   ├── main.tsx                     # Ponto de entrada React
│   ├── assets/images/               # Imagens locais empacotadas no build
│   ├── shared/
│   │   ├── types.ts                 # Contratos TypeScript compartilhados entre frontend e backend
│   │   ├── pix.ts                   # Gerador Pix EMV BR Code (CRC16-CCITT), formatadores e sanitização de URLs
│   │   ├── rules.ts                 # Regras puras de expiração, status de pedidos e mensagens Discord
│   │   └── rules.test.ts            # Testes unitários automatizados (node:test)
│   └── components/
│       ├── AnimatedShield.tsx       # Escudo 3D animado com aura, anéis orbitais, partículas e parallax
│       ├── ParticleBackground.tsx   # Fundo animado interativo em Canvas
│       ├── Navbar.tsx               # Barra de navegação responsiva
│       ├── SagazLogo.tsx            # Logotipo SVG da marca
│       ├── PublicPages.tsx          # Páginas Início, Sobre, Cursos, Torneios e Discord
│       ├── DetailModals.tsx         # Modais de detalhes de curso e regulamento de torneio
│       ├── CheckoutModal.tsx        # Modal de criação do pedido Pix
│       ├── PixCheckoutView.tsx      # Tela de pagamento Pix (QR Code, Copia e Cola, aviso de pagamento)
│       ├── DiscordProfileCard.tsx   # Card público do Discord oficial
│       ├── AccountPage.tsx          # Cadastro, login de alunos e histórico de pedidos
│       ├── AdminLogin.tsx           # Login administrativo e criação inicial da senha
│       ├── AdminDashboard.tsx       # Painel administrativo (cursos, torneios, pedidos, Pix, Discord)
│       ├── CountdownClock.tsx       # Contador regressivo sincronizado com o servidor
│       └── SafeImage.tsx            # Renderizador seguro de imagens com fallback
├── .env.example                     # Modelo de variáveis de ambiente (sem segredos reais)
├── .gitignore                       # Regras para ignorar node_modules, dist/, data/ e arquivos .env
├── package.json                     # Dependências e scripts npm
├── package-lock.json                # Lockfile npm para instalação reproduzível
├── bun.lock                         # Lockfile Bun opcional
├── tsconfig.json                    # Configuração TypeScript
├── vite.config.ts                   # Configuração Vite + cópia de assets estáticos para dist/
└── index.html                       # Documento HTML base
```

---

## Requisitos

- **Node.js 20+** (recomendado Node.js 22 LTS)
- **npm 10+** (ou **Bun 1.x**)

---

## Instalação e execução local

```bash
# 1. Clonar o repositório
git clone <URL_DO_SEU_REPOSITORIO>
cd <PASTA_DO_PROJETO>

# 2. Instalar dependências a partir do lockfile
npm ci

# 3. Criar seu arquivo .env local a partir do modelo
cp .env.example .env

# 4. Rodar em modo desenvolvimento (frontend + backend na porta 3000)
npm run dev
```

Acesse `http://localhost:3000` (e `/#/admin` no rodapé para o painel administrativo).

---

## Comandos disponíveis

| Comando | Função |
| --- | --- |
| `npm install` / `npm ci` | Instala todas as dependências do projeto. |
| `npm run dev` | Inicia backend Express + frontend Vite em desenvolvimento na porta `3000`. |
| `npm test` | Executa a suíte de testes unitários (`src/shared/rules.test.ts`). |
| `npm run lint` | Valida a tipagem TypeScript de todo o projeto (`tsc --noEmit`). |
| `npm run build` | Compila o frontend de produção para a pasta `dist/`. |
| `npm start` | Executa o servidor em produção (`NODE_ENV=production`) servindo `dist/` e a API `/api/*`. |
| `npm run clean` | Remove a pasta `dist/` e arquivos temporários de gravação. |

---

## Configuração do banco de dados

Por padrão, todos os dados (cursos, torneios, pedidos, usuários, notificações e configurações) são gravados em **`data/sagaz-db.json`** (caminho configurável via variável `DATABASE_FILE`).

- **Segurança contra concorrência:** todas as alterações usam fila **mutex serializada** e gravação atômica (arquivo temporário + `rename`), evitando corrupção e corrida em reservas simultâneas.
- **Privacidade no Git:** a pasta `data/` está listada no `.gitignore`, garantindo que dados locais, pedidos ou hashes nunca sejam enviados ao GitHub.
- **Banco gerenciado (opcional):** caso deseje migrar para PostgreSQL, Cloud SQL ou Firestore em grande escala, mantenha os contratos em `src/shared/types.ts` e adapte apenas a camada de persistência em `server/store.ts`.

---

## Configuração do Pix e gateway de pagamento

1. **Chave Pix direta:** defina `PIX_KEY`, `PIX_KEY_TYPE` (`email`, `cpf`, `cnpj`, `phone` ou `random`), `PIX_MERCHANT_NAME` e `PIX_MERCHANT_CITY` no `.env` ou pela aba **Pagamentos** em `/#/admin`.
2. **Modo atual (manual / demonstração):** enquanto `PIX_API_KEY` e `PIX_WEBHOOK_SECRET` estiverem vazios, o sistema gera QR Code e Pix Copia e Cola reais para a sua chave e permite que o cliente clique em *"Já paguei via Pix — avisar o SAGAZ"*, enviando o pedido para revisão em `/#/admin`.
3. **Gateway automático em produção:** configure `PIX_API_KEY` e `PIX_WEBHOOK_SECRET` no servidor e aponte o webhook do seu provedor (Mercado Pago, Efí, Asaas, etc.) para:
   ```text
   POST https://seu-dominio.com/api/webhooks/pix
   Header: x-webhook-secret: <PIX_WEBHOOK_SECRET>
   Body JSON:
   {
     "orderId": "SAG-1001",
     "attemptId": "ATT-1001-1",
     "paidAtIso": "2026-12-28T15:00:00.000Z",
     "receiptReference": "E123456789",
     "receiptUrl": "https://seu-provedor.com/comprovante"
   }
   ```

---

## Configuração do Bot e Webhook do Discord

Você pode receber alertas instantâneos de pedidos criados, avisos de pagamento, aprovações, cancelamentos e expirações via **Webhook**, **DM do Bot** ou **ambos**:

### Opção 1 — Webhook de canal (mais rápido)
1. No seu servidor do Discord, abra **Editar Canal → Integrações → Webhooks → Novo Webhook**.
2. Copie a URL do Webhook.
3. Cole em `DISCORD_WEBHOOK_URL` no `.env` (ou na aba **Discord** do `/#/admin`, onde fica oculto no servidor).

### Opção 2 — Bot com DM privada
1. Acesse o [Discord Developer Portal](https://discord.com/developers/applications) e crie uma aplicação com **Bot**.
2. Copie o token do bot e coloque em `DISCORD_BOT_TOKEN` no `.env` (ou no painel admin — nunca no código-fonte).
3. Em **OAuth2 → URL Generator**, marque `bot` e permissões de envio/leitura (`Send Messages`, `View Channels`, `Read Message History`) e adicione o bot ao seu servidor.
4. Ative o **Modo Desenvolvedor** no Discord, clique com o botão direito no seu perfil e copie seu **ID de usuário**, preenchendo em `DISCORD_OWNER_ID`.
5. No painel `/#/admin → Discord`, use o botão **Testar entrega no Discord** para validar imediatamente.

---

## Acesso administrativo (`/#/admin`)

- Defina `ADMIN_USERNAME` e `ADMIN_PASSWORD` nas variáveis de ambiente do servidor antes de publicar.
- Se `ADMIN_PASSWORD` estiver vazia no primeiro acesso, `/#/admin` exibirá um cadastro seguro de senha inicial (armazenada com hash `scrypt` e salt aleatório em `data/sagaz-db.json`).
- **Nunca** coloque senhas, tokens ou chaves no código-fonte nem envie `.env` para o GitHub.

---

## Publicação (Deploy Full-Stack)

Como o projeto reúne **frontend React + backend Express** no mesmo servidor Node.js, publique em qualquer hospedagem compatível com processos Node.js (como **Render**, **Railway**, **Fly.io** ou **Google Cloud Run**):

- **Build command:** `npm ci && npm run build`
- **Start command:** `npm start`
- **Healthcheck path:** `/api/health`
- **Variáveis recomendadas em produção:**
  - `NODE_ENV=production`
  - `PORT=3000`
  - `APP_URL=https://seu-dominio.com`
  - `ADMIN_USERNAME` e `ADMIN_PASSWORD`
  - `SESSION_SECRET` (string aleatória longa)
  - `PIX_KEY`, `PIX_KEY_TYPE`, `PIX_MERCHANT_NAME`, `PIX_MERCHANT_CITY` (e `PIX_API_KEY` / `PIX_WEBHOOK_SECRET` se usar gateway automático)
  - `DISCORD_WEBHOOK_URL` e/ou `DISCORD_BOT_TOKEN` + `DISCORD_OWNER_ID`
- **Disco persistente:** monte um volume persistente apontando para `/app/data` (ou `DATABASE_FILE`) para manter cursos, pedidos e usuários salvos entre deploys.

---

## Como enviar para o GitHub

```bash
# 1. Inicialize o Git (se ainda não existir)
git init

# 2. Confira os arquivos rastreados (garanta que .env e data/ NÃO aparecem)
git status

# 3. Crie o commit inicial e envie para sua branch main
git add .
git commit -m "chore: prepara repositorio completo da plataforma SAGAZ"
git branch -M main
git remote add origin https://github.com/<SEU_USUARIO>/<SEU_REPOSITORIO>.git
git push -u origin main
```
