/** Versão instalada nesta build. A cada publicação, atualize a versão e o texto curto de novidades. */

export const VERSAO_APP = '1.6.0'

export const NOVIDADES_APP =
  'Agora aceita PDF de comprovante, além de foto. Docs separadas (PDF).'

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
