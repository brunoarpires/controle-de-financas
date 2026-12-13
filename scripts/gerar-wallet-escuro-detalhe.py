#!/usr/bin/env python3
"""Gera um print SINTÉTICO (tema escuro, 1080x2400) do detalhe de uma transação do Google Carteira.
Dados fictícios. Uso: python3 scripts/gerar-wallet-escuro-detalhe.py tests/fixtures/google-wallet-detalhe-escuro.png"""
import sys, random
from PIL import Image, ImageDraw, ImageFont
R = '/usr/share/fonts/truetype/sand-box/google/Roboto/Roboto-VariableFont_wdth,wght.ttf'
def f(sz, w=400):
    ft = ImageFont.truetype(R, sz)
    try: ft.set_variation_by_axes([w, 100])
    except Exception: pass
    return ft
W, H = 1080, 2400
im = Image.new('RGB', (W, H), (18, 18, 20)); d = ImageDraw.Draw(im)
d.text((40, 30), '10:12', font=f(40, 500), fill=(235, 235, 235)); d.text((900, 30), '83%', font=f(38), fill=(235, 235, 235))
d.line([(60, 190), (120, 190)], fill=(230, 230, 230), width=6); d.polygon([(60, 190), (85, 168), (85, 212)], fill=(230, 230, 230))
d.text((60, 300), 'Queijaria Exemplo', font=f(54, 500), fill=(235, 235, 235))
d.text((60, 390), 'R$ 33,24', font=f(130, 700), fill=(245, 245, 245))
d.text((60, 560), 'domingo, 13 de dez., às 09:53', font=f(40), fill=(190, 190, 195))
d.text((60, 625), 'Compra feita em celular', font=f(40), fill=(190, 190, 195))
d.rounded_rectangle([60, 720, 820, 830], radius=50, fill=(45, 46, 52))
d.rounded_rectangle([90, 745, 170, 805], radius=8, fill=(90, 60, 130))
d.text((200, 750), 'Cartão Banco Exemplo Mastercard ••1234', font=f(34), fill=(235, 235, 235))
# mapa escuro com rótulos
random.seed(3)
d.rectangle([40, 900, 1040, 1620], fill=(32, 36, 44))
for _ in range(26):
    x0, y0 = random.randint(40, 1000), random.randint(900, 1600)
    d.line([(x0, y0), (x0 + random.randint(-400, 400), y0 + random.randint(-250, 250))], fill=(52, 58, 70), width=random.randint(6, 16))
for t, xy in [('Av. Exemplo Sul', (90, 980)), ('R. Prof. Fulano de Tal', (420, 1200)), ('R. Prof. Beltrano Silva', (120, 1420)), ('Praça Modelo', (640, 1040))]:
    d.text(xy, t, font=f(28), fill=(165, 170, 180))
d.text((60, 1560), 'Google', font=f(30, 500), fill=(200, 200, 205)); d.text((560, 1570), 'Map data ©2026 Google', font=f(22), fill=(150, 150, 155))
d.rounded_rectangle([40, 1650, 1040, 2020], radius=36, fill=(30, 31, 36))
d.text((80, 1690), 'Queijaria Exemplo', font=f(46, 500), fill=(235, 235, 235))
d.text((80, 1770), 'R. Exemplo Norte, 100 - Centro, Cidade - SP, 01000-000', font=f(30), fill=(190, 190, 195))
d.rounded_rectangle([80, 1850, 340, 1950], radius=50, outline=(120, 170, 255), width=3); d.text((130, 1878), 'Ligar', font=f(38, 500), fill=(150, 190, 255))
d.text((80, 2060), 'As informações da loja estão incorretas?', font=f(34), fill=(120, 170, 255))
d.text((60, 2180), 'Para proteger sua compra, são mostrados os', font=f(30), fill=(150, 150, 155))
d.text((60, 2225), 'detalhes do cartão virtual, e não os dados reais.', font=f(30), fill=(150, 150, 155))
im.save(sys.argv[1] if len(sys.argv) > 1 else 'google-wallet-detalhe-escuro.png')
