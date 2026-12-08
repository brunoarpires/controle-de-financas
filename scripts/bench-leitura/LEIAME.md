# Teste de leitura de fotos de cupom

Mede o QR Code e o OCR com o código real do app (Chrome headless), em fotos sintéticas
"de celular" com dados fictícios (mesa, inclinação, perspectiva, sombra, reflexo, desfoque,
papel ondulado, 12 MP e orientação EXIF).

```bash
python3 scripts/bench-leitura/gerar_fotos.py /tmp/fotos-cupom 30 medio   # facil | medio | dificil
node scripts/bench-leitura/rodar.mjs /tmp/fotos-cupom /tmp/resultado.json ambos   # qr | ocr | ambos
```

As fotos não vão para o repositório (são grandes); o gerador é determinístico (mesma semente).
