# Vending Manager

Aplicação de gestão de máquinas de vending com armazenamento partilhado em PostgreSQL e acesso privado por chave de acesso (*passkey*).

## Desenvolvimento

Use Node.js 24 e pnpm. Instale as dependências com `pnpm install --frozen-lockfile`.

1. Configure `DATABASE_URL` com a ligação a uma base Neon dedicada e vazia. Use `VENDING_ORIGIN=http://localhost:3000` para teste local.
2. Gere um código aleatório de 32 bytes e guarde em `VENDING_SETUP_CODE_HASH` o SHA-256 do código, em hexadecimal. Guarde o código original em privado para registar a primeira chave de acesso.
3. Execute `pnpm db:initialize` e `pnpm dev` com as variáveis disponíveis no ambiente.
4. Abra `/login`, introduza o código de configuração e registe a primeira chave. Depois do primeiro registo, o código perde a validade. Para acrescentar outra chave, use **Adicionar chave de acesso** no painel após iniciar sessão.

## Vercel

Defina `DATABASE_URL`, `VENDING_ORIGIN` (a origem HTTPS do domínio de produção) e `VENDING_SETUP_CODE_HASH` em Production. O build de produção inicializa a base dedicada se estiver vazia. A inicialização pode ser repetida e recusa bases que já tenham uma tabela de máquinas sem o esquema esperado. Gere o SQL sem o aplicar com `node scripts/prepare-postgres-schema.mjs`.

Execute `pnpm test`, `pnpm typecheck` e `pnpm build` antes de publicar. Use uma base separada para ensaiar as operações e confirme o acesso em ambos os dispositivos depois da publicação.
