# Changelog

## 1.6.7 — 30/12/2026

- **Print da compra no cartão de crédito no app do banco**: o print escuro com o valor isolado (ex.: R$ 54,90), "Parcela 1 de 1" e "Contestar esta compra" era lido como nota fiscal e ficava sem valor e sem forma de pagamento. Agora o app reconhece essa tela e preenche valor, crédito, estabelecimento, data e hora. "Parcela 1 de 1" continua como compra à vista. O topo do print também é relido com preparo próprio para letras finas em fundo escuro.

## 1.6.6 — 22/12/2026

- **Leitura lenta da nota fiscal quando a SEFAZ não responde**: a mesma nota era consultada duas vezes na mesma leitura (pelo QR Code e de novo depois do OCR), e cada consulta ainda era repetida. Agora cada nota é consultada uma vez só por leitura, a espera por tentativa caiu de 9 s para 4,5 s e só há nova tentativa quando a conexão é derrubada rápido. Quando a SEFAZ está fora do ar, a leitura segue para o OCR e o CNPJ em poucos segundos.
- **Nome do estabelecimento errado**: quando a SEFAZ falhava, o campo ficava com o nome lido na foto, às vezes um texto sem sentido, mesmo com o nome certo vindo do cadastro do CNPJ. Agora, se a SEFAZ não trouxe o nome, vale o nome fantasia (ou a razão social) do CNPJ. O nome lido na foto só é usado quando nem a SEFAZ nem o CNPJ trazem nome, e textos sem sentido são descartados.

## 1.6.5 — 15/12/2026

- **Ano da data da nota fiscal**: quando a consulta à SEFAZ falha, a data vem só da leitura da foto, e o OCR pode confundir um dígito do ano (ex.: 15/12/2026 lido como 15/12/2028). Agora o app confere o ano e o mês da data com os que estão gravados na chave de acesso da nota (AAMM) e corrige quando não batem, mantendo o dia lido. Sem chave válida, nada muda.

## 1.6.4 — 13/12/2026

- **Comprovante do Google Carteira (tela de detalhe da compra)**: lê o print do celular, inclusive no tema escuro, com nome da loja, valor grande, data e hora, cartão e mapa. Antes o valor não era achado e texto do mapa virava "loja". Agora lê **valor**, **loja**, **endereço** (campo Endereço), **data e hora**, tipo (crédito/débito) e bandeira; só os 4 últimos dígitos do cartão são guardados.
- Quando o print é desse tipo (ou vira comprovante sem valor), relê só o **topo da imagem, ampliado e com alto contraste**. Aceita "R$33,24", "RS 33,24" e o valor sozinho na linha.
- Data com dia impossível lida pelo OCR (ex.: "38 de dez.") deixa de virar uma data inválida.

## 1.6.3 — 09/12/2026

- **Compra parcelada no comprovante da maquininha** (Ton, Stone, Cielo, Rede, Getnet, PagBank, Mercado Pago, SumUp, InfinitePay e Google Wallet): lê "3X SEM JUROS DE R$ 262,84", "PARCELADO LOJA 3X", "PARC: 3X", "3 PARCELAS" etc. e confere que o total ≈ parcelas × valor da parcela. O lançamento usa o **total**, nunca o valor de uma parcela.
- Na revisão, "Parcelado" já vem marcado com o número de parcelas lido (editável), com a dica "3× de R$ 262,84 (a última, R$ 262,85)". Ao salvar, cria uma parcela por mês no cartão de crédito, como no lançamento manual.
- **Corrigido**: via do cliente da Ton — o nome da loja não vira mais "Compra 09/12/2026 • 10:53", o ID passa a ser a autorização (AUT PAG) e a maquininha é reconhecida com "ton" na linha da via; cupom de débito em tabela deixa de ser lido como crédito. "1X", crédito à vista e quantidades de itens ("3x PASTEL") não viram parcelamento.

## 1.6.2 — 08/12/2026

- **Aviso de atualização igual ao do Planner Diário**: mesmo código e mesmos textos. O texto padrão do aviso é "Há uma versão nova do Minhas Finanças. Toque em Atualizar agora para carregar as novidades. Seus dados e o login continuam como estão."

## 1.6.1 — 08/12/2026

- **Leitura de foto de celular melhorada**: QR Code com leitor nativo do aparelho → ZXing (WebAssembly, gratuito, offline) → jsQR, em várias escalas e pedaços da foto; recorta o cupom da mesa, endireita e tira a sombra antes do OCR; respeita a orientação (EXIF) da foto.
- **SEFAZ**: aceita link do QR em `http://`, sem protocolo ou com quebras; mais portais estaduais liberados; nova tentativa em falha temporária; "nota não encontrada" deixa de contar como sucesso vazio.
- **Aviso amarelo** na revisão quando o QR foi lido mas a SEFAZ falhou, ou quando a foto não deu para ler (com dica).
- **PDF de comprovante voltou a funcionar**: o worker do pdf.js agora vai junto com o app (antes vinha de um CDN em endereço inexistente). Texto do PDF mantém as linhas, PDF escaneado é lido em alta resolução, PDF sem tipo (WhatsApp/Drive) é reconhecido e o QR Code da página também é lido. **Tirar foto** abre só a câmera; **Escolher arquivo** aceita imagem ou PDF.

## 1.6.0 — 05/12/2026

- **Suporte a anexar arquivos PDF como comprovantes**: Agora é possível anexar arquivos PDF além de fotos (imagens) em lançamentos de despesas e receitas.
  - Seleção de PDF nos mesmos lugares onde antes só aceitava foto: botão + → Foto/comprovante, formulário de edição de lançamento.
  - Extração automática de texto de PDFs com texto (usando pdf.js).
  - PDFs escaneados (sem texto) são renderizados como imagem e processados via OCR, como fotos normais.
  - PDFs passam pela mesma tela de revisão que imagens, com leitura de valor, data, estabelecimento, forma de pagamento etc.
  - Arquivos PDF são salvos no Storage privado (modo família) ou localmente (modo local), como as fotos.
  - Visualização e download de PDFs anexados aos lançamentos.
  - Backup e sincronização funcionam com anexos PDF.
  - Interface atualizada para deixar claro que aceita "imagem ou PDF".
  - Nova coluna `foto_tipo` no banco de dados para distinguir entre imagens e PDFs.
  - Migration SQL: `supabase/migrations/20261205000000_pdf_comprovantes.sql` adiciona coluna `foto_tipo` na tabela `lancamentos`.

## 1.5.2 — 01/12/2026

- No Início, saem os botões grandes **− Despesa** e **+ Receita**. Para lançar, use só o botão **+** (Despesa, Receita, Foto / comprovante e Planilha).


## 1.5.1 — 01/12/2026

- O botão **+** (flutuante no celular e **Novo lançamento** no computador) abre um menu com **Despesa**, **Receita**, **Foto / comprovante** e **Planilha**.
- Os atalhos de foto e planilha saíram do Início; os botões **− Despesa** e **+ Receita** continuam lá.
- A aba **Avisos** passa para o lado de **Ajustes**. O menu fica: Início, Lançamentos, Orçamento, Avisos, Ajustes.

## 1.5.0 — 01/12/2026

- Nova aba **Avisos** na navegação (Início, Lançamentos, Avisos, Orçamento, Ajustes), com um número nos avisos pendentes. A importação de nota e planilha continua pelos atalhos do Início.
- Aviso de **atualização do app**: `version.json` gerado a cada build (versão, build e um resumo curto), sem cache e fora do precache do service worker. O app consulta ao abrir, ao voltar o foco/visibilidade e a cada 5 minutos, e pede `registration.update()`. O service worker usa `registerType: 'prompt'`. **Atualizar agora** envia `SKIP_WAITING`, limpa só o Cache Storage e recarrega — não mexe em localStorage, IndexedDB nem no login. O aviso desaparece depois da atualização e só volta em uma versão mais nova.
- Outros avisos a partir dos dados do app: orçamento da categoria em 80% ou estourado, parcelas nos próximos 7 dias e mês ainda sem lançamentos (quando já houve lançamentos antes).

## 1.4.0 — 30/11/2026

- O leitor de foto (nota fiscal, Google Wallet, comprovante do banco e via da maquininha) também funciona no lançamento de **receita**, no mesmo fluxo da despesa.
- No formulário de + Receita há o botão **Ler nota ou comprovante**. Aberto nesse contexto, o tipo permanece receita e não vira despesa.
- O parser reconhece sozinho TED/transferência recebida e a **via do estabelecimento** da maquininha (venda do lojista) como receita. Pix recebido continua receita; a via do cliente permanece despesa, a não ser que você abra o leitor como receita.
- Na revisão do comprovante, dá para trocar **Receita ↔ Despesa** antes de salvar; a lista de categorias e o rótulo da conta (**Recebido em** / **Pago com**) acompanham.
- Na importação de planilha, o tipo de cada linha (receita ou despesa) pode ser definido pelo sinal do valor ou em lote, e ainda ajustado na conferência.

## 1.3.0 — 28/11/2026

- Leitor de comprovantes: print de transação do **Google Wallet / Google Pay** (Android, tema escuro), com data sem ano, limpeza de prefixos como `IFD*` e um único olho de valores já existente no app.
- Comprovantes típicos dos apps dos bancos (Nubank, Itaú, Bradesco, Banco do Brasil, Caixa, Santander, Inter, C6, PicPay, Mercado Pago e PagBank): Pix enviado ou recebido, TED, boleto/pagamento de conta e compra no cartão. Pix recebido entra como receita.
- Via do cliente das maquininhas: Stone (já havia), Cielo, Rede, Getnet, PagBank/Moderninha, Mercado Pago Point, SumUp, InfinitePay, Ton, SafraPay e Sicredi. Lê estabelecimento, valor, data/hora, crédito ou débito, parcelas, bandeira e final do cartão; ignora AUT/NSU/DOC/CNPJ como valor.
- Prints em modo escuro (texto claro em fundo escuro) são invertidos antes do OCR no cliente.

## 1.2.0 — 27/11/2026

- Card de **saldo total** no Início: receitas menos despesas de todo o período, acima do seletor de mês.
- Um único olho controla a visibilidade de todos os valores da tela (total, saldo do mês, receitas e despesas). A escolha vale nesta aba (`sessionStorage`); ao abrir o app ou trocar de perfil, os valores voltam a ficar escondidos.
- O total respeita o perfil ativo e o filtro por pessoa (incluindo o titular do VR - Ticket) e não muda ao trocar o mês.

## 1.1.0 — 27/11/2026

- Forma de pagamento **Pix** (tipo de conta `pix`), incluída nos perfis novos e no modo local.
- Leitor do layout **Comprovante do Pix** (Pix Cobrança): usa *Valor pago* e *Para*; ignora *Valor original* e *Vencimento*.
- Ao importar comprovante ou nota, o app sugere a forma de pagamento (Pix, cartão ou dinheiro).
- **VR - Ticket**: conta com titular (integrante do perfil), categoria de receita correspondente, uso por qualquer membro, saldo no Início e rótulo “lançado por / ticket de”.
- Migrações: `supabase/migrations/20261125203000_conta_pix.sql` e `supabase/migrations/20261126160000_vr_ticket.sql`.

## 1.0.0 — 22/11/2026

Versão pública inicial, sem dados pessoais e sem o histórico do repositório privado.
