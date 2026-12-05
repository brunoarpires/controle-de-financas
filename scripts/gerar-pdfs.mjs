#!/usr/bin/env node
import { mdToPdf } from 'md-to-pdf';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');

const pdfConfig = {
  pdf_options: {
    format: 'A4',
    margin: {
      top: '20mm',
      right: '20mm',
      bottom: '20mm',
      left: '20mm',
    },
    printBackground: true,
  },
  stylesheet: join(__dirname, 'pdf-style.css'),
};

async function gerarPDF(inputPath, outputPath) {
  console.log(`Gerando ${outputPath}...`);
  try {
    await mdToPdf(
      { path: inputPath },
      {
        dest: outputPath,
        ...pdfConfig,
      }
    );
    console.log(`✓ ${outputPath} gerado com sucesso!`);
  } catch (error) {
    console.error(`✗ Erro ao gerar ${outputPath}:`, error.message);
    process.exit(1);
  }
}

async function main() {
  console.log('Gerando PDFs da documentação...\n');

  await gerarPDF(
    join(root, 'docs/INSTALACAO.md'),
    join(root, 'docs/INSTALACAO.pdf')
  );

  await gerarPDF(
    join(root, 'docs/GUIA-DO-USUARIO.md'),
    join(root, 'docs/GUIA-DO-USUARIO.pdf')
  );

  console.log('\n✓ Todos os PDFs foram gerados!');
}

main();
