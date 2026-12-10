/** Versão instalada nesta build. A cada publicação, atualize a versão e o texto curto de novidades. */

export const VERSAO_APP = '1.6.3'

export const NOVIDADES_APP =
  'Leitura de comprovantes de compra parcelada (3x, 6x…) e do nome da loja nas maquininhas.'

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
