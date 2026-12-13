import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { ehComprovante, ehCarteiraGoogleDetalhe, interpretarComprovante, ehMaquininha } from '../src/comprovante.ts'
import { interpretarLeitura } from '../src/nota.ts'
import { HOJE_AMOSTRA } from './fixtures-carteira-bancos.ts'
import {
  HOJE_DETALHE, carteiraDetalheLimpo, carteiraDetalheRuido, carteiraDetalheColado, carteiraDetalheValorSolto, carteiraDetalheClaroOnline, carteiraLayoutAntigo,
} from './fixtures-carteira-detalhe.ts'

const opts = { hoje: HOJE_DETALHE }
const ENDERECO = 'R. Exemplo Norte, 100 - Centro, Cidade - SP, 01000-000'

describe('Google Carteira — tela de detalhe da transação', () => {
  it('reconhece a tela (e não confunde com nota fiscal nem com outros comprovantes)', () => {
    for (const t of [carteiraDetalheLimpo, carteiraDetalheRuido, carteiraDetalheColado, carteiraDetalheValorSolto, carteiraDetalheClaroOnline]) {
      assert.equal(ehCarteiraGoogleDetalhe(t), true)
      assert.equal(ehComprovante(t), true)
    }
    assert.equal(ehCarteiraGoogleDetalhe('Valor R$ 33,24\nvia cliente\nStone'), false)
    assert.equal(ehCarteiraGoogleDetalhe('Compra no cartão\nVisa'), false)
  })

  it('lê valor, loja, endereço, data, hora, tipo e bandeira do texto limpo', () => {
    const c = interpretarComprovante(carteiraDetalheLimpo, opts)
    assert.equal(c.valor, 33.24)
    assert.equal(c.favorecido, 'Queijaria Exemplo')
    assert.equal(c.endereco, ENDERECO)
    assert.equal(c.data, '2026-12-13')
    assert.equal(c.hora, '09:53')
    assert.equal(c.tipo, 'credito')
    assert.equal(c.pagamento, 'credito')
    assert.equal(c.bandeira, 'Mastercard')
    assert.equal(c.finalCartao, '1234')
    assert.equal(c.natureza, 'despesa')
    assert.equal(c.descricao, 'Compra no crédito - Queijaria Exemplo')
    assert.equal(c.parcelas, undefined)
  })

  it('ignora rótulos do mapa, "Google", "Map data" e a barra de status mesmo com OCR ruidoso ("RS 33,24")', () => {
    const c = interpretarComprovante(carteiraDetalheRuido, opts)
    assert.equal(c.valor, 33.24)
    assert.equal(c.favorecido, 'Queijaria Exemplo')
    assert.equal(c.endereco, 'R. Exemplo Norte, 100 - Centro, Cidade - SP 01000-000')
    assert.equal(c.data, '2026-12-13')
    assert.equal(c.hora, '09:53')
    assert.equal(c.bandeira, 'Mastercard')
    assert.equal(c.descricao, 'Compra no crédito - Queijaria Exemplo')
  })

  it('aceita "R$33,24" colado, "dez" sem ponto e endereço quebrado em duas linhas', () => {
    const c = interpretarComprovante(carteiraDetalheColado, opts)
    assert.equal(c.valor, 33.24)
    assert.equal(c.favorecido, 'Queijaria Exemplo')
    assert.equal(c.endereco, 'R. Exemplo Norte, 100 - Centro, Cidade - SP, 01000-000')
    assert.equal(c.hora, '09:53')
  })

  it('aceita o valor sozinho na linha quando o OCR perde o "R$"', () => {
    const c = interpretarComprovante(carteiraDetalheValorSolto, opts)
    assert.equal(c.valor, 33.24)
    assert.equal(c.favorecido, 'Queijaria Exemplo')
    assert.equal(c.endereco, ENDERECO)
  })

  it('tema claro, compra on-line e valor com milhar', () => {
    const c = interpretarComprovante(carteiraDetalheClaroOnline, { hoje: new Date(2026, 11, 13) })
    assert.equal(c.valor, 1234.56)
    assert.equal(c.favorecido, 'Mercado Exemplo')
    assert.equal(c.endereco, 'Av. Modelo, 1500 - Jardim, Cidade - SP, 02000-000')
    assert.equal(c.data, '2026-12-02')
    assert.equal(c.hora, '21:05')
    assert.equal(c.bandeira, 'Visa')
    assert.equal(c.finalCartao, '9876')
  })

  it('data sem ano: usa o ano anterior se a data ainda não chegou', () => {
    const c = interpretarComprovante(carteiraDetalheLimpo, { hoje: new Date(2027, 0, 5) })
    assert.equal(c.data, '2026-12-13')
    const d = interpretarComprovante(carteiraDetalheLimpo, { hoje: new Date(2026, 11, 1) })
    assert.equal(d.data, '2025-12-13')
  })

  it('chega na tela de revisão: total, estabelecimento (descrição), endereço e pagamento', () => {
    const r = interpretarLeitura(carteiraDetalheRuido, opts)
    assert.equal(r.total, 33.24)
    assert.equal(r.estabelecimento, 'Compra no crédito - Queijaria Exemplo')
    assert.equal(r.endereco, 'R. Exemplo Norte, 100 - Centro, Cidade - SP 01000-000')
    assert.equal(r.pagamento, 'credito')
    assert.equal(r.data, '2026-12-13')
  })

  it('não guarda o cartão completo (só os 4 últimos dígitos)', () => {
    const c = interpretarComprovante(carteiraDetalheLimpo, opts)
    assert.match(JSON.stringify(c), /"finalCartao":"1234"/)
    assert.doesNotMatch(JSON.stringify(c), /\d{6,}/)
  })
})

describe('Google Carteira — layout antigo e outros comprovantes continuam iguais', () => {
  it('layout com "Nome no extrato"', () => {
    {
      const t = carteiraLayoutAntigo
      const c = interpretarComprovante(t, { hoje: HOJE_AMOSTRA })
      assert.equal(c.valor, 40.98)
      assert.equal(c.data, '2026-11-28')
      assert.equal(c.hora, '09:42')
      assert.equal(c.favorecido, 'Loja Exemplo Ltda')
      assert.equal(c.endereco, undefined)
    }
  })
  it('maquininha não vira Carteira', () => {
    assert.equal(ehMaquininha('Via cliente\nStone\nValor R$ 10,00'), true)
    assert.equal(ehCarteiraGoogleDetalhe('Via cliente\nStone\nVisa\nValor R$ 10,00\n13/12/2026 09:53'), false)
  })
})
