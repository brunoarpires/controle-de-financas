-- Migration: Adicionar suporte para anexar PDFs como comprovantes
-- Data: 2026-12-05
-- Descrição: Adiciona coluna foto_tipo para distinguir entre imagens e PDFs

-- Adicionar coluna foto_tipo na tabela lancamentos
ALTER TABLE lancamentos 
ADD COLUMN IF NOT EXISTS foto_tipo TEXT CHECK (foto_tipo IN ('image', 'pdf'));

-- Comentário explicativo
COMMENT ON COLUMN lancamentos.foto_tipo IS 'Tipo do arquivo anexado: image (foto/imagem) ou pdf (documento PDF)';

-- Atualizar registros existentes com foto_path para serem do tipo 'image'
UPDATE lancamentos 
SET foto_tipo = 'image' 
WHERE foto_path IS NOT NULL AND foto_tipo IS NULL;
