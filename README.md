# Minhas Finanças

Projeto pessoal que comecei nas férias, pela necessidade de ter mais controle das minhas finanças — e de um app em português, com valores em **R$** e datas **dd/mm/aaaa**, que funcionasse no celular e no computador e pudesse ser compartilhado com a família ou a empresa.

O código está aberto (licença MIT) para quem quiser rodar no próprio ambiente. As telas abaixo usam **dados fictícios** (Supermercado Exemplo, Padaria Pão Quente, Família Silva etc.).

## 📚 Documentação

- **[Guia do Usuário](docs/GUIA-DO-USUARIO.pdf)** [(texto)](docs/GUIA-DO-USUARIO.md) — Como usar o app no dia a dia
- **[Instalação e Configuração](docs/INSTALACAO.pdf)** [(texto)](docs/INSTALACAO.md) — Como configurar e publicar o app

---

![Controle de Finanças](docs/screenshots/capa-1200x627.png)

| Início (desktop) | Lançamentos (celular) | Leitor de NFC-e (desktop) |
|---|---|---|
| ![Dashboard](docs/screenshots/desktop-dashboard.png) | ![Lançamentos](docs/screenshots/mobile-lancamentos.png) | ![Leitor de nota](docs/screenshots/desktop-leitor-nota.png) |

| Orçamento (desktop) | Novo lançamento | Revisão da NFC-e (celular) |
|---|---|---|
| ![Orçamento](docs/screenshots/desktop-orcamento.png) | ![Novo lançamento](docs/screenshots/desktop-novo-lancamento.png) | ![Leitor no celular](docs/screenshots/mobile-leitor-nota.png) |

| Avisos (computador) | Atualização disponível | Avisos (celular) |
|---|---|---|
| ![Avisos](docs/screenshots/desktop-avisos.png) | ![Atualizar](docs/screenshots/desktop-avisos-atualizacao.png) | ![Avisos no celular](docs/screenshots/mobile-avisos-atualizacao.png) |

Mais telas em [`docs/screenshots/`](docs/screenshots).

---

## ✨ Principais funcionalidades

- 🏠 **Início:** saldo total e do mês, receitas × despesas, gráfico por categoria, evolução dos últimos 6 meses, alertas de orçamento e últimos lançamentos
- 💸 **Lançamentos:** lista de receitas e despesas com filtros, busca, foto/PDF do comprovante e parcelas (até 48)
- 🧾 **Leitura de nota fiscal** (NFC-e): QR Code, consulta SEFAZ, OCR no aparelho e tela de revisão; **suporta PDFs** (extração de texto com pdf.js ou OCR de PDFs escaneados) e **foto de celular** (recorte, endireitamento, QR Code com leitor nativo/ZXing/jsQR)
- 🧾 **Leitura de comprovantes:** Google Wallet, apps dos bancos (Nubank, Itaú, Bradesco, BB, Caixa, Santander, Inter, C6, PicPay, Mercado Pago, PagBank), via da maquininha (Stone, Cielo, Rede, Getnet, etc.); **aceita imagens e PDFs**
- 📊 **Orçamento** mensal por categoria com barras de progresso e alerta ao chegar a 80% e ao estourar
- 📥 **Importar planilha** (CSV ou Excel): escolhe colunas, define tipo por sinal, ajusta na conferência; **backup** em JSON (com fotos)
- 🏷️ **Categoria automática:** sugere pela descrição e aprende com as correções
- 🔔 **Avisos:** versão nova do app, orçamento estourado, parcelas próximas, mês sem lançamentos
- 🎫 **VR - Ticket:** titular por integrante, uso por qualquer membro, saldo no painel
- 👨‍👩‍👧 **Modo família** e 🏢 **modo empresa:** contas próprias, perfil compartilhado, convite, papéis de administrador e membro
- 📴 **Modo local:** funciona só no aparelho, sem conta e sem configurar nuvem
- 🔐 **Segurança:** trava com biometria neste aparelho (WebAuthn) e, no modo nuvem, Row Level Security no banco e bucket privado das fotos
- 🌙 Tema claro, escuro ou automático; instalável como **PWA**

Veja mais detalhes no **[Guia do Usuário](docs/GUIA-DO-USUARIO.md)**.

---

## 🏗️ Stack técnica

React 19, TypeScript, Vite, Tailwind CSS, Dexie (IndexedDB), Supabase (Auth, Postgres com RLS, Storage), Recharts, SheetJS (xlsx), tesseract.js, jsQR, ZXing (wasm), pdf.js, vite-plugin-pwa (Workbox), Vercel Functions (/api/nfce, /api/ocr) e BrasilAPI (CNPJ).

Veja a **[documentação de instalação](docs/INSTALACAO.md)** para detalhes completos sobre configuração e publicação.

---

## 📝 Novidades

Veja o histórico completo de versões no [CHANGELOG.md](CHANGELOG.md).

**Última versão: v1.6.0 (05/12/2026)**
- **Suporte a anexar arquivos PDF como comprovantes**: extração de texto com pdf.js, PDFs escaneados via OCR, mesma tela de revisão, salvos no Storage ou localmente.

---

## 📄 Licença

[MIT](LICENSE)
