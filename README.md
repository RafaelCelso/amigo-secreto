# Amigo Secreto

PWA mobile-first para sorteios de amigo secreto em família, com visual de jogo de cartas: ao revelar quem você tirou, aparece uma carta 3D com os "atributos" da pessoa (presente desejado, roupa, calçado, faixa de preço, curiosidade).

**Stack:** Next.js 16 (App Router, Server Actions) · Tailwind CSS 4 · Framer Motion · Drizzle ORM + `pg` · Neon Postgres · Neon Auth (e-mail/senha).

## Rodando localmente

```bash
npm install
neon deploy          # provisiona Postgres + Auth e grava .env.local
npm run db:migrate   # aplica as migrations (conexão direta)
npm run dev
```

Além das variáveis que o `neon deploy` grava, o app precisa de duas que você gera (veja `.env.example`):

- `NEON_AUTH_COOKIE_SECRET` — segredo dos cookies de sessão (32+ caracteres).
- `ASSIGNMENT_SECRET` — chave AES-256 (32 bytes em base64) que criptografa os pares do sorteio. **Não troque depois de sortear**, senão os sorteios existentes ficam ilegíveis.

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

## Scripts

| Script | O que faz |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js |
| `npm test` | Testes do algoritmo de sorteio (Vitest) |
| `npm run db:generate` | Gera migration a partir de `src/db/schema.ts` |
| `npm run db:migrate` | Aplica migrations |

## Como funciona

- **Sorteio** (`src/lib/draw.ts`): grafo bipartido com bloqueios; checa viabilidade por emparelhamento perfeito (Kuhn) e sorteia atribuindo primeiro quem tem menos opções, só confirmando escolhas que mantêm o resto possível (sem becos sem saída). Mensagens claras quando as regras tornam o sorteio impossível.
- **Sigilo**: cada par é gravado criptografado (AES-256-GCM, com o evento + quem tirou como AAD). Nenhuma tela ou API mostra os pares ao organizador; só quem tirou (ou o responsável por um dependente) recebe a carta, e só depois da revelação.
- **Dependentes**: participantes sem celular têm um responsável que vê e edita a carta por eles.
- **Recados anônimos**: um fio por par; quem envia é resolvido só no servidor.
- **Avatares**: redimensionados no navegador e guardados no Postgres (o Object Storage do Neon não está disponível na região deste projeto).

## Deploy na Vercel

Configure no projeto da Vercel as variáveis de `.env.local` (`DATABASE_URL`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET`, `ASSIGNMENT_SECRET`) e adicione o domínio `*.vercel.app` como domínio confiável no Neon Auth:

```bash
neon neon-auth domain add https://SEU-APP.vercel.app
```

Para produção, o Neon recomenda SMTP próprio para e-mails de autenticação.
