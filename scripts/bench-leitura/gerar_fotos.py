"""Gera fotos sintéticas "de celular" de cupons NFC-e (dados fictícios) para medir a leitura.
Uso: python3 scripts/bench-leitura/gerar_fotos.py <pasta-saida> [quantidade]
Cada foto simula: papel térmico (texto acinzentado), fundo de mesa, rotação, perspectiva,
sombra, desfoque, ruído, 12 MP e, em parte delas, orientação via EXIF (como o celular grava).
"""
import json, math, random, sys, os
import numpy as np, cv2, qrcode
from PIL import Image, ImageDraw, ImageFont

out = sys.argv[1]; N = int(sys.argv[2]) if len(sys.argv) > 2 else 24
NIVEL = sys.argv[3] if len(sys.argv) > 3 else 'facil'
DIFICIL = NIVEL in ('dificil', 'medio')  # cupom longo (QR pequeno), térmico apagado, papel curvo, reflexo
os.makedirs(out, exist_ok=True)
FONTE = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono{}.ttf'
F = lambda s, b=False: ImageFont.truetype(FONTE.format('-Bold' if b else ''), s)

def dv11(nums, pesos):
    s = sum(int(n) * p for n, p in zip(nums, pesos)); r = s % 11
    return '0' if r < 2 else str(11 - r)
def cnpj_ficticio(rnd):
    b = ''.join(str(rnd.randint(0, 9)) for _ in range(8)) + '0001'
    d1 = dv11(b, [5,4,3,2,9,8,7,6,5,4,3,2]); d2 = dv11(b + d1, [6,5,4,3,2,9,8,7,6,5,4,3,2])
    return b + d1 + d2
def dv_chave(ch):
    s, p = 0, 2
    for c in reversed(ch): s += int(c) * p; p = 2 if p == 9 else p + 1
    r = s % 11; return '0' if r < 2 else str(11 - r)
brl = lambda v: f'{v:,.2f}'.replace(',', 'X').replace('.', ',').replace('X', '.')

LOJAS = ['MERCADO EXEMPLO LTDA', 'PADARIA FICTICIA SILVA', 'DROGARIA MODELO ME', 'SUPERMERCADO TESTE SA', 'HORTIFRUTI DEMO LTDA', 'POSTO AMOSTRA LTDA']
PRODS = ['ARROZ TIPO 1 5KG', 'FEIJAO CARIOCA 1KG', 'LEITE INTEGRAL 1L', 'CAFE TORRADO 500G', 'BANANA PRATA KG', 'SABAO EM PO 1KG', 'PAO FRANCES KG', 'QUEIJO MUSSARELA', 'DETERGENTE 500ML', 'MACARRAO 500G', 'TOMATE KG', 'OVOS BRANCOS DZ']

def cupom(rnd, i):
    W = 1240; img = Image.new('L', (W, 4200), 255); d = ImageDraw.Draw(img); y = [50]
    tinta = rnd.randint(20, 110) if not DIFICIL else rnd.randint(70, 150)  # térmico apagado = cinza
    def t(s, f, c=False):
        x = (W - d.textlength(s, font=f)) / 2 if c else 50
        d.text((x, y[0]), s, font=f, fill=tinta); y[0] += int(f.size * 1.35)
    loja = rnd.choice(LOJAS); cnpj = cnpj_ficticio(rnd)
    dia, mes, hh, mm = rnd.randint(1, 28), rnd.randint(1, 11), rnd.randint(7, 21), rnd.randint(0, 59)
    t(loja, F(40, True), True); t(f'CNPJ: {cnpj[:2]}.{cnpj[2:5]}.{cnpj[5:8]}/{cnpj[8:12]}-{cnpj[12:]}', F(38), True)
    t('RUA DAS FLORES, 123 - CENTRO - SANTOS/SP', F(34), True); t('-' * 46, F(36))
    t('Documento Auxiliar da Nota Fiscal', F(36), True); t('de Consumidor Eletronica', F(36), True); t('-' * 46, F(36))
    itens = [(p, round(rnd.uniform(2, 40), 2)) for p in rnd.sample(PRODS * 3, rnd.randint(3, 8) if not DIFICIL else rnd.randint(14, 30))]
    for k, (n, v) in enumerate(itens, 1): t(f'{k:03d} {n:<26} {brl(v):>9}', F(37))
    tot = round(sum(v for _, v in itens), 2)
    t('-' * 46, F(36)); t(f'QTD. TOTAL DE ITENS {len(itens):>22}', F(37))
    t(f'Valor a pagar R$ {brl(tot):>24}', F(40, True))
    t(f'Cartao de Debito {brl(tot):>25}', F(37)); t('-' * 46, F(36))
    serie = rnd.randint(1, 999); nnf = rnd.randint(1, 999999)
    base = f'35{26:02d}{mes:02d}{cnpj}65{serie:03d}{nnf:09d}1{rnd.randint(0, 99999999):08d}'
    chave = base + dv_chave(base)
    t(f'NFC-e n {nnf:09d} Serie {serie:03d}', F(36), True)
    t(f'Emissao: {dia:02d}/{mes:02d}/2026 {hh:02d}:{mm:02d}:{rnd.randint(0,59):02d}', F(36), True)
    t('Consulte pela Chave de Acesso em', F(32), True); t('https://www.nfce.fazenda.sp.gov.br/consulta', F(30), True)
    t(' '.join(chave[k:k+4] for k in range(0, 44, 4)), F(32), True)
    hexh = ''.join(rnd.choice('0123456789ABCDEF') for _ in range(40))
    proto = rnd.choice(['https', 'https', 'http'])
    url = f'{proto}://www.nfce.fazenda.sp.gov.br/qrcode?p={chave}|2|1|1|{hexh}'
    q = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=9, border=4)
    q.add_data(url); q.make(fit=True)
    qi = q.make_image(fill_color=(tinta,) * 3, back_color='white').convert('L')
    img.paste(qi, ((W - qi.width) // 2, y[0] + 10)); y[0] += qi.height + 40
    t('Obrigado pela preferencia!', F(34), True)
    img = img.crop((0, 0, W, y[0] + 40))
    return np.array(img), dict(url=url, total=tot, data=f'2026-{mes:02d}-{dia:02d}', cnpj=cnpj, chave=chave)

def foto(rnd, rec, dif):
    FW, FH = 3000, 4000
    # fundo: mesa (madeira/pedra) com textura
    cor = np.array(rnd.choice([(120, 95, 70), (170, 165, 160), (60, 60, 65), (200, 190, 170)]), np.float32)
    bg = np.ones((FH, FW, 3), np.float32) * cor
    bg += cv2.GaussianBlur(np.random.default_rng(rnd.randint(0, 9999)).normal(0, 25, (FH // 8, FW // 8, 1)).astype(np.float32), (0, 0), 3).repeat(8, 0).repeat(8, 1)[..., None]
    h, w = rec.shape
    frac = rnd.uniform(0.82, 0.97) if dif < 0.5 else rnd.uniform(0.6, 0.85)
    k = frac * FH / h
    if w * k > 0.75 * FW: k = 0.75 * FW / w
    nw, nh = w * k, h * k
    cx, cy = FW / 2 + rnd.uniform(-150, 150), FH / 2 + rnd.uniform(-100, 100)
    ang = math.radians(rnd.uniform(-4, 4) * (1 + 2 * dif))
    src = np.float32([[0, 0], [w, 0], [w, h], [0, h]])
    pts = []
    for (sx, sy) in [(-1, -1), (1, -1), (1, 1), (-1, 1)]:
        px, py = sx * nw / 2, sy * nh / 2
        jit = 0.07 * dif * nw
        px += rnd.uniform(-jit, jit); py += rnd.uniform(-jit, jit)
        pts.append([cx + px * math.cos(ang) - py * math.sin(ang), cy + px * math.sin(ang) + py * math.cos(ang)])
    M = cv2.getPerspectiveTransform(src, np.float32(pts))
    papel = np.dstack([rec.astype(np.float32)] * 3) * np.float32([1.0, 0.99, 0.96])
    warp = cv2.warpPerspective(papel, M, (FW, FH), flags=cv2.INTER_CUBIC, borderValue=0)
    mask = cv2.warpPerspective(np.ones((h, w), np.float32), M, (FW, FH))[..., None]
    im = bg * (1 - mask) + warp * mask
    # luz: gradiente + sombra de mão/celular
    yy, xx = np.mgrid[0:FH, 0:FW].astype(np.float32)
    g = 0.75 + 0.25 * ((xx / FW) * rnd.uniform(-1, 1) + (yy / FH) * rnd.uniform(-1, 1) + 1) / 2
    if dif > 0.3:
        sx, sy, r = rnd.uniform(0, FW), rnd.uniform(0, FH), rnd.uniform(700, 1600)
        sh = 1 - rnd.uniform(0.25, 0.5) * np.clip(1 - np.hypot(xx - sx, yy - sy) / r, 0, 1) ** 0.6
        g = g * sh
    im = im * g[..., None] * np.float32(rnd.choice([(1.0, 0.97, 0.9), (0.95, 0.97, 1.0), (1, 1, 1)]))
    if DIFICIL:
        # papel ondulado/curvo
        amp, per = (rnd.uniform(10, 45), rnd.uniform(900, 2200)) if NIVEL == 'dificil' else (rnd.uniform(3, 12), rnd.uniform(1800, 3500))
        mx = (xx + amp * np.sin(yy / per * 2 * np.pi)).astype(np.float32); my = (yy + 0.5 * amp * np.sin(xx / per * 2 * np.pi)).astype(np.float32)
        im = cv2.remap(im.astype(np.float32), mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        if rnd.random() < 0.5:  # reflexo do flash/lâmpada
            gx, gy, gr = rnd.uniform(FW*0.3, FW*0.7), rnd.uniform(FH*0.3, FH*0.8), rnd.uniform(250, 600)
            im += (rnd.uniform(60, 120) * np.exp(-((xx-gx)**2 + (yy-gy)**2) / (2*gr*gr)))[..., None]
    s = (0.6 + 2.6 * dif * rnd.random()) if not DIFICIL else rnd.uniform(1.0, 3.8)
    im = cv2.GaussianBlur(im, (0, 0), s)
    im += np.random.default_rng(rnd.randint(0, 9999)).normal(0, 3 + 6 * dif, im.shape).astype(np.float32)
    return np.clip(im, 0, 255).astype(np.uint8), round(s, 2)

if __name__ == '__main__':
    rnd = random.Random(2026); gab = []
    for i in range(N):
        dif = i / max(1, N - 1)
        rec, info = cupom(rnd, i)
        im, sigma = foto(rnd, rec, dif)
        pil = Image.fromarray(im)
        modo = ['normal', 'normal', 'exif6', 'normal', 'girada180', 'exif6'][i % 6]
        nome = f'foto{i:02d}.jpg'
        if modo == 'exif6':
            # sensor deitado: pixels em paisagem + EXIF Orientation=6 (como o iPhone/Android salvam)
            pil = pil.transpose(Image.ROTATE_90)
            ex = Image.Exif(); ex[0x0112] = 6
            pil.save(os.path.join(out, nome), quality=88, exif=ex)
        else:
            if modo == 'girada180': pil = pil.rotate(180)
            pil.save(os.path.join(out, nome), quality=88)
        gab.append(dict(arquivo=nome, dificuldade=round(dif, 2), modo=modo, desfoque=sigma, **info))
        print(nome, modo, round(dif, 2), sigma, info['total'])
    json.dump(gab, open(os.path.join(out, 'gabarito.json'), 'w'), indent=1, ensure_ascii=False)
