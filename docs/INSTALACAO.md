# Instalação e Configuração — Minhas Finanças

Este guia detalha como configurar e publicar o app Minhas Finanças (Controle de Finanças) do zero, incluindo modo local sem nuvem e modo família/empresa com Supabase, funções serverless na Vercel e PWA no celular.

## Sumário

- [Pré-requisitos](#pré-requisitos)
- [1. Clonar e instalar dependências](#1-clonar-e-instalar-dependências)
- [2. Modo local (sem nuvem)](#2-modo-local-sem-nuvem)
- [3. Modo família ou empresa (Supabase)](#3-modo-família-ou-empresa-supabase)
  - [3.1. Criar projeto](#31-criar-projeto)
  - [3.2. Executar migrations](#32-executar-migrations)
  - [3.3. Configurar autenticação](#33-configurar-autenticação)
  - [3.4. Storage das fotos](#34-storage-das-fotos)
- [4. Configurar variáveis de ambiente](#4-configurar-variáveis-de-ambiente)
- [5. Testar localmente](#5-testar-localmente)
- [6. Publicar na Vercel](#6-publicar-na-vercel)
- [7. Instalar o PWA no celular](#7-instalar-o-pwa-no-celular)
- [8. Testes](#8-testes)
- [Resolução de problemas](#resolução-de-problemas)

---

## Pré-requisitos

- **Node.js 20 ou superior** ([nodejs.org](https://nodejs.org))
- Conta no **Supabase** ([supabase.com](https://supabase.com)) — apenas para modo família/empresa
- Conta na **Vercel** ([vercel.com](https://vercel.com)) — opcional, mas recomendado para hospedagem
- **OCR.space API Key** ([ocr.space/ocrapi](https://ocr.space/ocrapi)) — opcional, apenas para OCR de fallback quando o Tesseract falhar

---

## 1. Clonar e instalar dependências

```bash
git clone https://github.com/seu-usuario/minhas-financas.git
cd minhas-financas
npm install
```

---

## 2. Modo local (sem nuvem)

O app funciona **sem configurar nada**: os dados ficam só no aparelho (IndexedDB via Dexie). Cada navegador/aparelho tem a própria cópia.

```bash
npm run dev
```

Abra [http://localhost:5173](http://localhost:5173) e comece a usar.

**Importante:**
- Sem login nem conta — os dados moram no navegador.
- Use **Ajustes → Baixar backup** para gerar um arquivo JSON (inclui fotos em base64).
- **Restaurar backup** traz os dados de volta ou passa para outro aparelho.
- Limpar os dados do site no navegador apaga tudo. **Faça backups**.

---

## 3. Modo família ou empresa (Supabase)

Com um projeto Supabase (gratuito até 500 MB de banco e 1 GB de Storage), cada pessoa cria a **própria conta** (e-mail e senha) e entra em um **perfil compartilhado**.

### 3.1. Criar projeto

1. Acesse [supabase.com](https://supabase.com) e faça login.
2. Clique em **New Project**.
3. Escolha:
   - **Nome do projeto**: ex. `minhas-financas`
   - **Senha do banco de dados**: guarde-a em local seguro
   - **Região**: recomendado **South America (São Paulo)** para menor latência no Brasil
4. Aguarde a criação do projeto (pode levar alguns minutos).

### 3.2. Executar migrations

As migrations criam todas as tabelas, funções, triggers e políticas de segurança (Row Level Security) necessárias.

**Opção 1: SQL Editor (via interface web)**

1. No painel do Supabase, vá em **SQL Editor**.
2. Abra cada arquivo de [`supabase/migrations/`](../supabase/migrations/) **na ordem** (do mais antigo para o mais recente, seguindo a data no nome do arquivo):
   - `20261023000000_familia.sql`
   - `20261101130000_perfis.sql`
   - `20261105000000_lancamentos_parcelas.sql`
   - `20261125203000_conta_pix.sql`
   - `20261126160000_vr_ticket.sql`
   - `20261205000000_pdf_comprovantes.sql`
3. Cole o conteúdo de cada arquivo no editor e clique em **Run**.
4. Repita até executar todas as migrations.

**Opção 2: Supabase CLI (recomendado)**

```bash
# Faça login no Supabase CLI
npx supabase login

# Ligue o projeto local ao projeto remoto
npx supabase link --project-ref SEU-PROJECT-REF

# Execute todas as migrations
npx supabase db push
```

Troque `SEU-PROJECT-REF` pelo identificador do projeto (encontrado em **Project Settings → General**).

### 3.3. Configurar autenticação

1. Vá em **Authentication → URL Configuration**.
2. Configure:
   - **Site URL**: URL do app publicado (ex. `https://seu-app.vercel.app`)
   - **Redirect URLs**: Adicione:
     - `https://seu-app.vercel.app/**`
     - `http://localhost:5173/**` (para desenvolvimento local)

Isso permite que o Supabase Auth redirecione os usuários após login/logout e ao clicar nos links de confirmação e recuperação de senha.

**Confirmação de e-mail:**
O padrão do Supabase exige que o usuário clique no e-mail de confirmação. Para grupos pequenos, você pode desabilitar isso em **Authentication → Providers → Email → Confirm email**. O e-mail grátis tem limite por hora; para muitos cadastros, configure um SMTP próprio.

### 3.4. Storage das fotos

As fotos dos comprovantes e notas vão para um bucket privado chamado `notas`.

1. Vá em **Storage**.
2. Clique em **New bucket**.
3. Configure:
   - **Name**: `notas`
   - **Public bucket**: **desmarque** (deve ser privado)
4. Clique em **Create bucket**.

As políticas de segurança (RLS) já foram criadas pelas migrations: apenas membros do perfil podem enviar e ver as fotos daquele perfil.

---

## 4. Configurar variáveis de ambiente

Copie o arquivo de exemplo:

```bash
cp .env.example .env
```

Edite o `.env`:

**Para modo família/empresa (obrigatório):**

```env
# URL e chave anon do Supabase
VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
VITE_SUPABASE_ANON_KEY=sua-chave-anon-publica
```

**Onde encontrar `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`?**

No painel do Supabase:
- **Project Settings → API**
- Copie a **Project URL** (campo `URL`)
- Copie a chave **anon public** (campo `anon` / `public`, começa com `eyJ...` ou `sb_publishable_...`)

**Nunca** coloque a chave `service_role` no frontend ou no `.env` — ela deve ficar apenas como secret do Supabase ou variável de ambiente no servidor.

**Para OCR.space (opcional, apenas no servidor):**

```env
# Fallback OCR.space quando o Tesseract falha (opcional)
# Nunca use prefixo VITE_ — a chave não pode ir para o navegador
OCR_SPACE_API_KEY=sua-chave-free-ocr-space
```

Essa chave é opcional. Se não configurar, o app continua funcionando com SEFAZ + Tesseract no aparelho. Adicione apenas se quiser um OCR de reforço.

**Sem essas variáveis:**
O app funciona no **modo local** (dados só neste aparelho, sem login).

---

## 5. Testar localmente

```bash
npm run dev
```

Abra [http://localhost:5173](http://localhost:5173) no navegador.

**Modo local:**
- Use direto, sem criar conta.

**Modo família/empresa:**
- Crie uma conta com e-mail e senha.
- Crie um perfil (família ou empresa).
- Adicione lançamentos, categorias, orçamento.
- Teste a leitura de nota (use uma foto de exemplo).
- Convide outra pessoa (ou abra em outro navegador/aba anônima).

---

## 6. Publicar na Vercel

### Importar o projeto

1. Acesse [vercel.com](https://vercel.com) e faça login.
2. Clique em **Add New → Project**.
3. Importe o repositório do GitHub.
4. A Vercel detecta automaticamente que é um projeto **Vite** e configura:
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`

### Configurar variáveis de ambiente

Na tela de configuração do projeto (ou depois em **Settings → Environment Variables**), adicione:

**Para modo família/empresa:**
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

**Para OCR.space (opcional):**
- `OCR_SPACE_API_KEY` (sem prefixo `VITE_`)

### Deploy

Clique em **Deploy**. A cada `git push` na branch `main`, a Vercel faz deploy automático.

### Atualizar URLs no Supabase

Depois do primeiro deploy, copie a URL da Vercel (ex. `https://seu-app.vercel.app`) e atualize:

1. **Supabase → Authentication → URL Configuration**:
   - **Site URL**: `https://seu-app.vercel.app`
   - **Redirect URLs**: `https://seu-app.vercel.app/**`

### Funções serverless

O app usa duas funções na pasta `/api`:

- **`/api/nfce`**: Consulta a página pública da SEFAZ para ler a NFC-e. Não precisa de chave nem configuração extra. Usa uma allowlist de domínios `*.gov.br` para evitar SSRF.
- **`/api/ocr`**: Fallback opcional para OCR.space quando o Tesseract falhar. Só funciona se `OCR_SPACE_API_KEY` estiver configurada no servidor.

Essas funções funcionam automaticamente na Vercel. Em hospedagem estática (GitHub Pages etc.), as rotas `/api/*` não existem e o app cai direto no OCR local (Tesseract no aparelho).

---

## 7. Instalar o PWA no celular

Depois de publicar o app:

### Android (Chrome)

1. Abra a URL do app no Chrome.
2. Toque no menu **⋮** (canto superior direito).
3. Selecione **Instalar app** (ou "Adicionar à tela inicial").
4. Confirme e o app aparece na tela inicial como um app nativo.

### iPhone (Safari)

1. Abra a URL do app no Safari.
2. Toque no botão **Compartilhar** (ícone de quadrado com seta).
3. Selecione **Adicionar à Tela de Início**.
4. Confirme e o app aparece na tela inicial.

---

## 8. Testes

O projeto inclui testes automatizados para validar os parsers de nota fiscal e comprovantes:

```bash
# Testes unitários dos parsers (tesseract.js e QR Code)
npm test

# Testes de API e RLS (precisa de ambiente Supabase local ou de teste)
npm run test:api

# Testes end-to-end do modo família (convite, permissões, sincronização)
npm run test:e2e-familia
```

**Para testes locais com Supabase:**

O projeto inclui um ambiente de teste **sem Docker** (Postgres 15+, GoTrue e PostgREST locais; Storage emulado):

```bash
# Aplique as migrações no banco de teste
psql -f supabase/tests/rls_test.sql

# Inicie o ambiente local
npm run supabase:local

# Rode os testes de API
VITE_SUPABASE_URL=http://localhost:54321 VITE_SUPABASE_ANON_KEY=$(node scripts/supabase-local.mjs --anon) npm run test:api

# Build e preview para testes e2e
npm run build && npx vite preview --port 4174 &
npm run test:e2e-familia
```

Você também pode rodar `supabase/tests/rls_test.sql` no SQL Editor de um projeto de **teste** do Supabase (ele executa dentro de uma transação e desfaz no final, sem alterar dados reais).

---

## Resolução de problemas

### O app não carrega / tela branca

- Verifique o console do navegador (F12) em busca de erros.
- Se estiver no modo nuvem, confirme que `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` estão corretos.
- Limpe o cache e recarregue a página (Ctrl+Shift+R).

### Erro "Row Level Security" ou "permission denied"

- **Migrations**: Verifique se **todas** as migrations foram executadas na ordem correta.
- **SQL Editor**: Rode as migrations novamente (são idempotentes; podem ser rodadas múltiplas vezes).
- Confirme que o bucket `notas` está **privado** (não público).

### Erros de autenticação no Supabase

- **Redirect URLs**: Verifique se a URL do app está em **Authentication → URL Configuration → Redirect URLs**.
- **Site URL**: Confirme que o **Site URL** aponta para a URL correta do app.
- **Link de confirmação**: Se o usuário não receber o e-mail, verifique a caixa de spam ou desabilite a confirmação em **Authentication → Providers → Email**.

### Leitura de nota não funciona

- **QR Code ilegível**: O app precisa de um QR legível na foto ou PDF. Se estiver tremido, escuro ou muito pequeno, o jsQR pode falhar.
- **UF não suportada**: São Paulo tem parser específico. Outras UFs dependem da allowlist e de parser (adicione sob demanda).
- **SEFAZ fora do ar**: Se a consulta falhar, o app tenta OCR no aparelho (Tesseract). Se quiser reforço, configure `OCR_SPACE_API_KEY`.
- **PDFs escaneados**: PDFs sem texto são renderizados como imagem e processados via OCR (pode demorar um pouco mais).
- **Internet**: A consulta SEFAZ, BrasilAPI (CNPJ) e OCR.space (opcional) precisam de internet.

### OCR.space não funciona

- Verifique se a chave `OCR_SPACE_API_KEY` está configurada no servidor (Vercel → Settings → Environment Variables).
- **Nunca** use prefixo `VITE_` nessa chave — ela não pode ir para o navegador.
- Sem a chave, o app continua funcionando com Tesseract no aparelho.

### Função `/api/nfce` retorna erro 500

- Verifique os logs da função na Vercel (**Deployment → Functions → /api/nfce**).
- Confirme que a URL da SEFAZ está na allowlist (domínios `sefaz.*.gov.br` e afins).
- Se a UF ainda não tem parser, o app cai no OCR local.

### Dados locais sumidos

- No modo local, limpar os dados do site no navegador apaga tudo.
- **Sempre faça backups**: **Ajustes → Baixar backup**.
- Para ter os dados em vários aparelhos de forma contínua, use o modo família/empresa (sincroniza via nuvem).

### Sincronização offline não sobe

- Verifique a internet: o app mostra quantas alterações ainda estão na fila (canto da tela).
- Abra o console do navegador (F12) e procure por erros de rede.
- Se houver conflitos (duas pessoas editando o mesmo lançamento offline), **vale a última gravação que chegar na nuvem**.
- Alterações recusadas (por exemplo, membro tentando editar o que não é dele) são descartadas.

### Biometria não aparece

- **Contexto seguro**: A biometria (WebAuthn) só funciona em HTTPS (ou `localhost`).
- **Navegador**: O navegador precisa oferecer autenticador de plataforma (`PublicKeyCredential`).
- **Aparelho**: O celular ou computador precisa ter biometria configurada (digital ou rosto).

### Backup não restaura tudo

- **Modo família/empresa**: Restaurar como **membro** pode recusar itens que só o administrador cria (categorias e contas).
- Faça login como administrador para restaurar backups completos.

---

## Referências úteis

- [Documentação do Supabase](https://supabase.com/docs)
- [Supabase CLI](https://supabase.com/docs/guides/cli)
- [Vercel](https://vercel.com/docs)
- [Vite PWA Plugin](https://vite-pwa-org.netlify.app/)
- [Tesseract.js](https://tesseract.projectnaptha.com/)
- [jsQR](https://github.com/cozmo/jsqr)
- [BrasilAPI](https://brasilapi.com.br)
- [OCR.space API](https://ocr.space/ocrapi)

---

Se encontrar problemas não listados aqui, abra uma [issue no GitHub](https://github.com/seu-usuario/minhas-financas/issues). Boa sorte! 🚀
