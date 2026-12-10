/** Textos sanitizados (dados fictícios) de comprovantes de compra parcelada no cartão de crédito. */

export const tonParcelado = `VIA CLIENTE                               ton
CLINICA EXEMPLO
CPF: 000.000.000-00
RUA EXEMPLO, Nº 89
BAIRRO - CEP 11000000 - SANTOS/SP
COMPRA                  09/12/2026 • 10:53
+-------------------------------------------+
| CRÉDITO                        R$ 788,53  |
|-------------------------------------------|
| 3X SEM JUROS DE                R$ 262,84  |
+-------------------------------------------+
MASTERCARD ****1234        AUT PAG: 112233
Parcelado sem juros     SN: 1234567890 • 6.7.3.0
Aprovado com senha                     RRN:
EC: 123456789       aB1cD2eF3gH4iJ5kL6mN
ID: 12345678901234  AID: A0000000041010D07613
Crédito             ONL - Contactless EMV
ARQC: 1A2B3C4D5E6F7A8B`

/** Mesmo comprovante, como o OCR costuma devolver (sem moldura, acentos soltos, "3 X", ponto no lugar da vírgula). */
export const tonParceladoRuidoso = `VIA CLIENTE   ton
CLINICA EXEMPLO
CPF: 000.000.000-00
RUA EXEMPLO, N° 89
COMPRA 09/12/2026 e 10:53
CREDITO R$ 788.53
3 X SEM JUROS DE R$ 262.84
MASTERCARD ****1234 AUT PAG: 112233
Parcelado sem juros SN: 1234567890
Aprovado com senha
EC: 123456789`

/** A linha da parcela veio sem "R$" e o valor desceu para a linha de baixo. */
export const tonParceladoValorAbaixo = `VIA CLIENTE ton
CLINICA EXEMPLO
COMPRA 09/12/2026 10:53
CREDITO R$ 788,53
3X SEM JUROS DE
R$ 262,84
MASTERCARD ****1234 AUT PAG: 112233`

/** Só o valor da parcela e a quantidade (sem o total impresso). */
export const apenasParcela = `VIA CLIENTE ton
MERCADO EXEMPLO
COMPRA 09/12/2026 18:20
3X SEM JUROS DE R$ 100,00
VISA ****1111 AUT PAG: 111222`

/** A linha da parcela vem ANTES do total. */
export const parcelaAntesDoTotal = `VIA CLIENTE
LOJA EXEMPLO
CIELO
12/12/2026 15:05
CREDITO PARCELADO LOJA
4X DE R$ 62,50
TOTAL R$ 250,00
VISA ****2222
AUT: 445566`

/** Parcelado com juros: o total da compra é menor que n × parcela. */
export const parceladoComJuros = `VIA DO CLIENTE
STONE
OFICINA EXEMPLO
10/12/2026 09:10
CREDITO PARCELADO EMISSOR 6X COM JUROS DE R$ 180,00
VALOR: R$ 1.000,00
ELO ****3333
AUT: 778899`

/** Só total e quantidade ("PARCELADO LOJA 3X"), sem valor da parcela. */
export const totalEQuantidade = `VIA DO CLIENTE
GETNET
PAPELARIA EXEMPLO LTDA
CNPJ: 11.222.333/0001-81
09/12/2026 11:11
CREDITO PARCELADO LOJA 3X
VALOR: R$ 90,00
VISA ****4444
AUT: 123123`

export const creditoAVistaTon = `VIA CLIENTE ton
CLINICA EXEMPLO
COMPRA 09/12/2026 • 10:53
CRÉDITO R$ 788,53
1X
MASTERCARD ****1234 AUT PAG: 112233
Crédito à vista`

export const creditoUmaVezComValor = `VIA CLIENTE ton
CLINICA EXEMPLO
COMPRA 09/12/2026 • 10:53
CRÉDITO R$ 120,00
1X SEM JUROS DE R$ 120,00
MASTERCARD ****1234 AUT PAG: 112233`

export const debitoTon = `VIA CLIENTE ton
CLINICA EXEMPLO
COMPRA 09/12/2026 • 10:53
DÉBITO R$ 55,00
MASTERCARD ****1234 AUT PAG: 112233`

export const nfceComItensEm3x = `SUPERMERCADO EXEMPLO LTDA
CNPJ: 11.222.333/0001-81
DOCUMENTO AUXILIAR DA NOTA FISCAL DE CONSUMIDOR ELETRONICA
CODIGO DESCRICAO QTD UN VL UNIT VL TOTAL
001 REFRIGERANTE 2L 3x UN 7,00 21,00
002 SABAO EM PO 3X R$ 12,90 38,70
Qtde. total de itens 2
Valor total R$ 59,70
Forma de pagamento Valor pago
Cartão de Crédito 59,70
Chave de acesso
3523 1111 2222 3300 0181 6500 1000 0000 0110 0000 0017
Consumidor final`

/** Cupom de maquininha de uma compra à vista cujo item (impresso) tem "3x". Não vira parcelamento. */
export const comprovanteComQuantidade = `VIA CLIENTE
CIELO
LANCHONETE EXEMPLO
09/12/2026 12:30
CREDITO A VISTA
3x PASTEL R$ 18,00
VALOR: R$ 18,00
VISA ****5555
AUT: 987987`

export type CasoParcelado = { maquina: string; texto: string; valor: number; parcelas: number; valorParcela?: number }

export const outrasMaquinas: CasoParcelado[] = [
  { maquina: 'Stone', valor: 300, parcelas: 3, valorParcela: 100, texto: `STONE
LOJA EXEMPLO LTDA
VIA CLIENTE
09/12/2026 14:00
CREDITO PARCELADO 3X
VALOR R$ 300,00
PARCELA 3X R$ 100,00
MASTERCARD ****6666
AUT: 112233` },
  { maquina: 'Cielo', valor: 450, parcelas: 6, valorParcela: 75, texto: `LOJA EXEMPLO
CIELO
VIA DO CLIENTE
VISA
CREDITO PARCELADO LOJA
PARC: 6X
************7777
09/12/2026 14:32
DOC: 123456
AUT: 654321
VALOR: R$ 450,00
6 PARCELAS DE R$ 75,00` },
  { maquina: 'Rede', valor: 1200, parcelas: 10, valorParcela: 120, texto: `REDE
MOVEIS EXEMPLO
VIA CLIENTE
09/12/2026 16:45
CREDITO PARC. LOJA 10X
R$ 1.200,00
10X R$ 120,00
ELO ****8888
NSU: 998877` },
  { maquina: 'Getnet', valor: 99.9, parcelas: 3, valorParcela: 33.3, texto: `GETNET
FARMACIA EXEMPLO
VIA CLIENTE
09/12/2026 08:20
CREDITO PARCELADO EMISSOR 3X
VALOR R$ 99,90
3X DE R$ 33,30
VISA ****9999
AUT: 334455` },
  { maquina: 'PagSeguro', valor: 600, parcelas: 12, valorParcela: 50, texto: `PAGSEGURO
MODERNINHA
LOJA EXEMPLO ME
VIA DO CLIENTE
MASTERCARD
CREDITO PARCELADO 12X
************1010
09/12/2026 20:00
NSU: 555666
AUTO: 777888
R$ 600,00` },
  { maquina: 'Mercado Pago', valor: 240, parcelas: 4, valorParcela: 60, texto: `MERCADO PAGO POINT
LOJA EXEMPLO
VIA CLIENTE
09/12/2026 10:10
CREDITO EM 4 PARCELAS DE R$ 60,00
VALOR TOTAL R$ 240,00
VISA ****1212
AUT: 202020` },
  { maquina: 'SumUp', valor: 80, parcelas: 2, valorParcela: 40, texto: `SUMUP
Cafe Exemplo
VIA CLIENTE
09/12/2026 09:09
Crédito parcelado 2x
Total R$ 80,00
2x R$ 40,00
Mastercard ****1313
AUT: 303030` },
  { maquina: 'InfinitePay', valor: 1500, parcelas: 5, valorParcela: 300, texto: `INFINITEPAY
Studio Exemplo
VIA CLIENTE
09/12/2026 13:13
CREDITO PARCELADO 5X
VALOR: R$ 1.500,00
5X DE R$ 300,00
ELO ****1414
AUT: 404040` },
  { maquina: 'Google Wallet', valor: 210, parcelas: 3, valorParcela: 70, texto: `Compra aprovada
Loja Exemplo
R$ 210,00
Mastercard •••• 1515
Crédito em 3x de R$ 70,00
09/12/2026, 21:15
Nome no extrato: LOJA EXEMPLO` },
]
