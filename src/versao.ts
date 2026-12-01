/** Versão instalada nesta build. A cada publicação, atualize a versão e o texto curto de novidades. */

export const VERSAO_APP = '1.5.1'

export const NOVIDADES_APP =
  'O botão + reúne despesa, receita, foto do comprovante e planilha. A aba Avisos fica ao lado de Ajustes.'

export type InfoVersao = {
  versao: string
  buildId: string
  novidades: string
  publicadoEm?: string
}

export function haNovaVersao(
  instalada: Pick<InfoVersao, 'versao' | 'buildId'>,
  publicada: Pick<InfoVersao, 'versao' | 'buildId'> | null | undefined,
): boolean {
  if (!publicada) return false
  return publicada.versao !== instalada.versao || publicada.buildId !== instalada.buildId
}
