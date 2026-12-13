/** Textos de OCR (fictícios, sanitizados) da tela de DETALHE de uma transação do Google Carteira, tema escuro. */
export const HOJE_DETALHE = new Date(2026, 11, 13)

/** Como o Tesseract devolve o print sintético (tests/fixtures/google-wallet-detalhe-escuro.png). */
export const carteiraDetalheLimpo = `10:12 83%

<<

Queijaria Exemplo

R$ 33,24

domingo, 13 de dez., às 09:53
Compra feita em celular

Cartão Banco Exemplo Mastercard ••1234

Av. Exemplo Sul

Praça Modelo

R. Prof. Fulano de Tal

R. Prof. Beltrano Silva

Google Map data ©2026 Google

Queijaria Exemplo
R. Exemplo Norte, 100 - Centro, Cidade - SP, 01000-000

Ligar

As informações da loja estão incorretas?

Para proteger sua compra, são mostrados os
detalhes do cartão virtual, e não os dados reais.`

/** Com o ruído típico: "RS", rótulos do mapa embaralhados, lixo no lugar do chip, sem acentos. */
export const carteiraDetalheRuido = `10:12 83%
<<
Queijaria Exemplo
RS 33,24
domingo, 13 de dez., as 09:53
Compra feita em celular
Cartao Banco Exemplo Mastercard «+1234
Av. Exemplo"Sul
rx A ARAQFIA
Praça Modelo
R. Prof. Fulano de Tal
Google Map data, 02026 Google
Queijaria Exemplo
R. Exemplo Norte, 100 - Centro, Cidade - SP 01000-000
As informacoes da loja estao incorretas?`

/** Valor colado ao R$, sem ponto no "dez" e o endereço quebrado em duas linhas. */
export const carteiraDetalheColado = `83%
Queijaria Exemplo
R$33,24
domingo, 13 de dez às 09:53
Compra feita em celular
Cartão Banco Exemplo Mastercard ••1234
R. Prof. Amador Exemplo
Map data ©2026 Google
Queijaria Exemplo
R. Exemplo Norte, 100 - Centro,
Cidade - SP, 01000-000
Ligar
As informações da loja estão incorretas?`

/** O OCR perdeu o "R$" e o valor ficou sozinho na linha. */
export const carteiraDetalheValorSolto = `Queijaria Exemplo
33,24
domingo, 13 de dez., às 09:53
Compra feita em celular
Cartão Banco Exemplo Mastercard ••1234
Queijaria Exemplo
R. Exemplo Norte, 100 - Centro, Cidade - SP, 01000-000`

/** Tema claro, compra on-line, sem nome no topo (só o do cartão da loja). */
export const carteiraDetalheClaroOnline = `9:41
100%
Mercado Exemplo
R$ 1.234,56
quarta, 2 de dez., às 21:05
Compra feita on-line
Cartão Banco Exemplo Visa ••9876
Mercado Exemplo
Av. Modelo, 1500 - Jardim, Cidade - SP, 02000-000
As informações da loja estão incorretas?`

/** Layout antigo (Nome no extrato / cartão virtual), sem endereço — deve continuar igual. */
export const carteiraLayoutAntigo = `09:42
97%
LOJA EXEMPLO LTDA
R$ 40,98
sábado, 28 de nov., às 09:42
Cartão Banco Exemplo Mastercard ••1234
Para proteger sua compra, são mostrados os detalhes do cartão virtual Mastercard ••5678, e não os dados reais do seu cartão.
Nome no extrato
LOJA EXEMPLO LTDA
ID da transação
111111111111:MSC.222222222222
Dúvidas sobre esta transação?
Entrar em contato com o emissor`
