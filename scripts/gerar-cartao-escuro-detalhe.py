#!/usr/bin/env python3
"""Gera um print SINTÉTICO (tema escuro, 1080x2400) do detalhe de uma compra no cartão de um app bancário.
Dados fictícios. Uso: python3 scripts/gerar-cartao-escuro-detalhe.py tests/fixtures/cartao-detalhe-escuro.png"""
import os, sys
from PIL import Image, ImageDraw, ImageFont
R = '/usr/share/fonts/truetype/sand-box/google/Roboto/Roboto-VariableFont_wdth,wght.ttf'
def f(sz, w=400):
    if not os.path.exists(R):
        return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', sz)
    ft = ImageFont.truetype(R, sz)
    try:
        axes = ft.get_variation_axes()
        ft.set_variation_by_axes([w if a['name'] in (b'Weight', 'Weight') else a['default'] for a in axes])
    except Exception:
        pass
    return ft

im = Image.new('RGB', (1080, 2400), (0, 0, 0)); d = ImageDraw.Draw(im)
d.text((72, 40), '10:12', font=f(40, 500), fill=(235, 235, 235))
d.text((955, 40), '83%', font=f(38), fill=(235, 235, 235))
d.rectangle([0, 120, 1080, 516], fill=(36, 36, 38))
d.line([(58, 216), (112, 216)], fill=(235, 235, 235), width=5)
d.line([(58, 216), (82, 192)], fill=(235, 235, 235), width=5)
d.line([(58, 216), (82, 240)], fill=(235, 235, 235), width=5)
d.text((50, 382), 'DROGARIA EXEMPLO', font=f(58), fill=(245, 245, 245))
d.text((640, 382), 'CIDADE', font=f(58), fill=(245, 245, 245))
d.text((52, 452), '30 de dezembro de 2026, 03:05', font=f(34), fill=(190, 190, 190))
d.polygon([(56, 590), (110, 590), (102, 626), (64, 626)], outline=(200, 200, 200), width=4)
d.line([(83, 566), (66, 590)], fill=(200, 200, 200), width=4)
d.line([(83, 566), (100, 590)], fill=(200, 200, 200), width=4)
d.text((144, 586), 'Assistência médica e odontológica', font=f(36), fill=(185, 185, 185))
d.text((48, 722), 'R$ 54,90', font=f(112, 100), fill=(245, 245, 245))
d.rounded_rectangle([48, 858, 326, 928], radius=12, outline=(65, 150, 205), width=3)
d.text((70, 872), 'Parcela 1 de 1', font=f(34), fill=(210, 225, 235))
d.rounded_rectangle([48, 2048, 1032, 2218], radius=50, fill=(38, 38, 40))
d.text((192, 2110), 'Contestar esta compra', font=f(42), fill=(185, 185, 185))
d.line([(936, 2112), (958, 2133), (936, 2154)], fill=(200, 200, 200), width=4)
im.save(sys.argv[1] if len(sys.argv) > 1 else 'cartao-detalhe-escuro.png')
