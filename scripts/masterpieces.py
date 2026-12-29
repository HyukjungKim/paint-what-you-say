"""명작 세 점을 선과 붓질로 새로 그려 src/game/masterpieces.ts를 만든다.

사진은 넣지 않는다. 참고 사진의 명암과 결을 읽어 획을 하나씩 놓는다.
참고 자료 (위키미디어 공용의 960px 이미지를 아래 이름으로 한 폴더에 받아 둔다)
- think.jpg  Auguste Rodin, The Thinker (Le Penseur), model 1880, cast 1901, NGA 1005.jpg
- adam_big.jpg (1920px)   Michelangelo - Creation of Adam (cropped).jpg
- sun.jpg    Vincent Willem van Gogh 128.jpg

python3 scripts/masterpieces.py <참고 폴더>   (numpy, scipy, pillow 필요)
"""
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageOps
from scipy.ndimage import binary_opening, gaussian_filter as blur, label, map_coordinates

W, H = 800, 1000
REF = Path(sys.argv[1])


def lum(rgb):
    return (rgb @ np.array([0.299, 0.587, 0.114])) / 255


def flow(gray, s1, s2):
    """밝기가 변하지 않는 쪽, 곧 형태를 따라 흐르는 방향."""
    g = blur(gray, s1)
    gy, gx = np.gradient(g)
    a, b, c = blur(gx * gx, s2), blur(gx * gy, s2), blur(gy * gy, s2)
    return 0.5 * np.arctan2(2 * b, a - c) + np.pi / 2


def trace(x, y, angle, length, step=4, bend=1.0, turn=0.0):
    """방향을 따라 앞뒤로 뻗는 획."""
    sides = []
    for sign in (1, -1):
        px, py, pts, last = x, y, [], None
        for _ in range(int(length / 2 / step)):
            ix, iy = int(px), int(py)
            if not (0 <= ix < W and 0 <= iy < H):
                break
            t = angle[iy, ix] + turn
            d = np.array([np.cos(t), np.sin(t)]) * sign
            if last is not None:
                if d @ last < 0:
                    d = -d
                if d @ last < 0.75:
                    break
                d = last * (1 - bend) + d * bend
                d /= np.hypot(*d)
            last = d
            px, py = px + d[0] * step, py + d[1] * step
            pts.append((px, py))
        sides.append(pts)
    return sides[1][::-1] + [(x, y)] + sides[0]


def path(pts):
    a, m, b = pts[0], pts[len(pts) // 2], pts[-1]
    # 가운데를 지나는 곡선 하나로 줄인다.
    cx, cy = 2 * m[0] - (a[0] + b[0]) / 2, 2 * m[1] - (a[1] + b[1]) / 2
    ax, ay = round(a[0]), round(a[1])
    dx, dy, ex, ey = round(cx) - ax, round(cy) - ay, round(b[0]) - ax, round(b[1]) - ay
    if (dx, dy, ex, ey) == (0, 0, 0, 0):
        return ''
    n = lambda *v: ''.join(('' if i == 0 or k < 0 else ' ') + str(k) for i, k in enumerate(v))
    return f'M{n(ax, ay)}q{n(dx, dy, ex, ey)}'


def engrave(dark, height, theta, gap, swell, cut=0.0, step=7):
    """나란한 선을 긋되 어두운 곳에서 굵어지고 형태를 따라 휘게 한다. 굵기가 변하는 선은 좁고 긴 면으로 적는다."""
    u = np.array([np.cos(theta), np.sin(theta)])
    v = np.array([-u[1], u[0]])
    reach = int(np.hypot(W, H) / 2) + 10
    ts = np.arange(-reach, reach, step, dtype=float)
    out = []
    for off in np.arange(-reach, reach, gap):
        x = W / 2 + u[0] * ts + v[0] * off
        y = H / 2 + u[1] * ts + v[1] * off
        ok = (x >= 0) & (x < W - 1) & (y >= 0) & (y < H - 1)
        if ok.sum() < 3:
            continue
        look = lambda field, a, b: map_coordinates(field, [np.clip(b, 0, H - 1), np.clip(a, 0, W - 1)], order=1)
        lift = (look(height, x, y) - 0.5) * swell
        x, y = x + v[0] * lift, y + v[1] * lift
        d = look(dark, x, y)
        half = np.where(ok, np.clip((d - cut) / (1 - cut), 0, 1) * gap * 0.47, 0)
        on = half > 0.32
        edge = np.flatnonzero(np.diff(np.r_[0, on.astype(int), 0]))
        for a, b in zip(edge[::2], edge[1::2]):
            if b - a < 2:
                continue
            k = slice(a, b)
            top = np.stack([x[k] + v[0] * half[k], y[k] + v[1] * half[k]], 1)
            low = np.stack([x[k] - v[0] * half[k], y[k] - v[1] * half[k]], 1)[::-1]
            pts = np.round(np.r_[top, low] * 4).astype(int)
            text = f'M{pts[0][0]} {pts[0][1]}l'
            first = True
            for dx, dy in np.diff(pts, axis=0):
                text += ('' if first or dx < 0 else ' ') + str(dx) + ('' if dy < 0 else ' ') + str(dy)
                first = False
            out.append(text + 'z')
    return '<path d="' + ''.join(out) + '"/>'


def contours(src, sigma, keep, width, count, where=1.0):
    """형태가 꺾이는 곳에 윤곽선을 긋는다."""
    g = blur(src, sigma)
    gy, gx = np.gradient(g)
    mag = np.hypot(gx, gy)
    mag = np.clip(mag / np.percentile(mag, 99.2), 0, 1)
    mag = mag * where
    angle = flow(src, sigma, sigma * 1.5)
    used = np.zeros((H, W), bool)
    out = []
    order = np.argsort(-mag, axis=None)[:60000]
    for i in order:
        y, x = divmod(int(i), W)
        if mag[y, x] < keep or len(out) >= count:
            break
        if used[y, x]:
            continue
        pts = [q for q in trace(x, y, angle, 60, step=3) if mag[min(H - 1, max(0, int(q[1]))), min(W - 1, max(0, int(q[0])))] > keep * 0.6]
        for q in pts:
            a, b = int(q[1]), int(q[0])
            used[max(0, a - 3):a + 4, max(0, b - 3):b + 4] = True
        if len(pts) > 4:
            out.append(path(pts))
    return f'<path d="{"".join(out)}" fill="none" stroke-width="{width}"/>'


def plate(color, lines, edges):
    return f'<g fill="{color}"><g transform="scale(.25)">{"".join(lines)}</g><g stroke="{color}" stroke-linecap="round">{edges}</g></g>'


BASE = (150, 184, 182)


def painting(rgb, rng, sizes):
    """큰 붓으로 바탕을 깔고, 원작과 다른 곳을 점점 작은 붓으로 덧칠한다."""
    angle = flow(lum(rgb), 1.5, 4)
    img = Image.new('RGB', (W, H), BASE)
    pen = ImageDraw.Draw(img)
    # 물감 수를 정해 둔다.
    q = Image.fromarray(rgb.astype(np.uint8)).quantize(72, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    palette = np.array(q.getpalette()[:72 * 3]).reshape(-1, 3).astype(float)
    order = []
    for width, length, n in sizes:
        ref = np.stack([blur(rgb[..., c], width * 0.3) for c in range(3)], -1)
        now = np.asarray(img, dtype=float)
        err = np.abs(ref - now).mean(-1)
        step = width * 0.62
        cells = []
        for gy in np.arange(0, H, step):
            for gx in np.arange(0, W, step):
                a, b, c, d = int(gy), int(min(H, gy + step + 1)), int(gx), int(min(W, gx + step + 1))
                block = err[a:b, c:d]
                k = int(block.argmax())
                cells.append((block.mean(), c + k % block.shape[1], a + k // block.shape[1]))
        cells.sort(reverse=True)
        # 바탕은 빈틈없이 칠하고, 작은 붓은 많이 다른 곳부터 댄다.
        cells = cells[:n]
        rng.shuffle(cells)
        for _, x, y in cells:
            x, y = int(x), int(y)
            color = ref[y, x] + rng.normal(0, 7, 3)
            k = int(((palette - color) ** 2).sum(1).argmin())
            pts = trace(x, y, angle, length * (0.7 + 0.6 * rng.random()), step=3, turn=rng.normal(0, 0.08))
            pts = [p for p in pts if np.abs(ref[min(H - 1, max(0, int(p[1]))), min(W - 1, max(0, int(p[0])))] - color).mean() < 34] or [(x, y)]
            if len(pts) < 2:
                pts = [(x - 1, y), (x, y), (x + 1, y)]
            pen.line([(float(a), float(b)) for a, b in pts], fill=tuple(int(v) for v in palette[k]), width=round(width), joint='curve')
            order.append(('#%02x%02x%02x' % tuple(int(v) for v in palette[k]), width, path(pts)))
    return order


def group(items):
    """같은 물감과 붓을 묶는다. items: (색, 굵기, 진하기) -> 획"""
    out = []
    for (color, width, tone), paths in items:
        out.append(f'<path d="{"".join(paths)}" stroke="{color}" stroke-width="{width}"' + (f' opacity="{tone}"' if tone < 1 else '') + '/>')
    return '<g fill="none" stroke-linecap="round">' + ''.join(out) + '</g>'


def relief(g, radius):
    """부분마다 명암 차이를 고르게 키워 형태가 읽히게 한다."""
    mean = blur(g, radius)
    dev = np.sqrt(blur((g - mean) ** 2, radius)) + 0.035
    return np.clip(0.5 + (g - mean) / dev * 0.24, 0, 1)


def thinker(rng):
    im = Image.open(REF / 'think.jpg').convert('RGB').crop((95, 105, 935, 1155)).resize((W, H), Image.LANCZOS)
    g = lum(np.asarray(im, dtype=float))
    # 양옆 배경과 밝기가 다른 가장 큰 덩어리만 조각으로 남긴다.
    left, right = blur(g[:, :50].mean(1), 12)[:, None], blur(g[:, -40:].mean(1), 12)[:, None]
    ramp = np.linspace(0, 1, W)[None]
    away = np.abs(blur(g, 1.2) - (left * (1 - ramp) + right * ramp))
    yy, xx = np.mgrid[0:H, 0:W]
    rough = np.where((yy > 860) | ((yy > 780) & (xx < 280)), blur(g, 1) < np.where((xx > 280) & (yy < 915), 0.62, 0.45), away > 0.085)
    rough = binary_opening(rough, iterations=3)
    # 머리와 어깨의 반짝이는 곳은 배경과 밝기가 같아서 모양을 알려 준다.
    hint = Image.new('L', (840, 1050), 0)
    pen = ImageDraw.Draw(hint)
    pen.ellipse((190, 58, 345, 180), fill=255)
    pen.polygon([(208, 235), (300, 200), (340, 300), (300, 420), (225, 330), (184, 285)], fill=255)
    rough |= np.asarray(hint.resize((W, H))) > 128
    parts, _ = label(rough)
    body = parts == np.bincount(parts[parts > 0]).argmax()
    holes, n = label(~body)
    for k in range(1, n + 1):
        spot = holes == k
        if spot.sum() < 2500 and g[spot].mean() < 0.72:
            body |= spot
    body = blur(body.astype(float), 2.5) > 0.5
    tone = np.clip((blur(g, 0.6) - 0.07) / 0.5, 0, 1) ** 0.8
    form = relief(blur(g, 0.6), 30) * 0.45 + tone * 0.55
    dark = np.clip(1.08 - form * 1.36, 0.07, 0.98)
    soft = blur(body.astype(float), 0.8)
    dark = dark * (soft > 0.5)
    height = blur(np.where(body, g, 0.4), 7)
    ground = np.exp(-(((xx - 330) / 300) ** 2 + ((yy - 938) / 15) ** 2)) * 0.6 * ~body
    lines = [engrave(dark, height, 0.62, 4.3, 24), engrave(dark, height, -0.75, 6, 18, cut=0.66), engrave(ground, height * 0 + 0.5, 0.0, 6, 0, cut=0.1)]
    shape = np.where(body, form * 0.55, 1.0)
    return plate('#2b2a2c', lines, contours(shape, 1.3, 0.2, 2.2, 900))


JOIN_L, JOIN_R = (440, 552), (452, 540)


def adam(rng):
    im = Image.open(REF / 'adam_big.jpg').convert('RGB')
    im = im.resize((1920, 872), Image.LANCZOS)
    # 허리에 천을 한 장 둘러 준다.
    cloth = Image.new('L', im.size, 0)
    ImageDraw.Draw(cloth).polygon([(296, 655), (330, 622), (362, 618), (392, 655), (436, 690), (418, 722), (352, 712), (300, 690)], fill=255)
    cloth = cloth.filter(ImageFilter.GaussianBlur(4))
    yy, xx = np.mgrid[0:im.height, 0:im.width]
    folds = 185 + 45 * np.sin((xx * 0.9 + yy * 0.5) / 7 + np.sin(yy / 22))
    im = Image.composite(Image.fromarray(np.stack([folds] * 3, -1).clip(0, 255).astype(np.uint8)), im, cloth)
    # 원작이 끝나는 아래와 왼쪽은 서서히 흐리고, 얼굴 자리는 따로 표시해 더 곱게 새긴다.
    wobble = 14 * np.sin(xx / 47) + 9 * np.sin(xx / 19)
    rim = Image.fromarray((np.clip((im.height - 8 - yy + wobble * 0.5) / 26, 0, 1) * 255).astype(np.uint8))
    heads = Image.new('L', im.size, 0)
    pen = ImageDraw.Draw(heads)
    pen.ellipse((128, 262, 276, 400), fill=255)
    pen.ellipse((1045, 100, 1250, 292), fill=255)
    heads = heads.filter(ImageFilter.GaussianBlur(3))
    # 가로로 긴 그림이라, 두 사람을 따로 키우고 기울여 세로 화면에서 손끝이 만나게 한다.
    def place(area, hand, to, tilt, scale, ends):
        cut = Image.new('L', im.size, 0)
        ImageDraw.Draw(cut).polygon(area, fill=255)
        cut = cut.filter(ImageFilter.GaussianBlur(5))
        t = np.radians(tilt)
        a, b = np.cos(t) / scale, np.sin(t) / scale
        # 화면의 점에서 원작의 점으로 가는 변환
        move = (a, -b, hand[0] - a * to[0] + b * to[1], b, a, hand[1] - b * to[0] - a * to[1])
        go = lambda x: np.asarray(x.transform((W, H), Image.AFFINE, move, Image.BICUBIC), dtype=float)
        return lum(go(im)), go(cut) / 255 * (go(rim) / 255 if ends else 1), go(heads) / 255 * (go(cut) > 200)

    g, fade, face = np.full((H, W), 0.8), np.zeros((H, W)), np.zeros((H, W))
    for layer in [
        place([(727, 340), (900, 330), (1000, 60), (1200, 0), (1920, 0), (1920, 872), (1200, 780), (1000, 625), (860, 470), (727, 460)], (733, 392), JOIN_R, 42, 0.72, False),
        place([(0, 200), (300, 200), (500, 320), (726, 330), (726, 480), (1070, 872), (0, 872)], (720, 395), JOIN_L, 22, 0.74, True),
    ]:
        g = g * (1 - layer[1]) + layer[0] * layer[1]
        fade = np.maximum(fade, layer[1])
        face = np.maximum(face, layer[2])
    form = relief(blur(g, 0.7), 22) * 0.5 + np.clip((blur(g, 0.8) - 0.12) / 0.62, 0, 1) * 0.5
    # 벽은 비우고 인물과 바위만 남긴다.
    busy = np.clip(blur(np.hypot(*np.gradient(blur(g, 1.2))), 11) / 0.012, 0, 1) ** 1.5
    dark = np.clip(1.1 - form * 1.4, 0, 0.96) * fade * busy
    # 벽의 금처럼 외따로 떨어진 얼룩은 지운다.
    spots, _ = label(blur(dark, 2) > 0.1)
    dark = np.where(np.bincount(spots.ravel())[spots] > 6000, dark, 0)
    near = blur((dark > 0.3).astype(float), 16) > 0.035
    face = face > 0.5
    height = blur(g, 7)
    lines = [
        engrave(dark * ~face, height, -0.95, 4.2, 22, cut=0.06),
        engrave(dark * ~face, height, 0.35, 6.5, 18, cut=0.62),
        engrave(dark * face, height, -0.95, 2.7, 10, cut=0.12, step=4),
    ]
    solid = near & (fade > 0.97)
    edges = contours(blur(g, 0.5), 1.2, 0.2, 2.1, 1100, solid & ~face) + contours(blur(g, 0.3), 0.9, 0.36, 1.4, 110, solid & face)
    return plate('#8e3b26', lines, edges)


def sunflowers(rng):
    im = ImageOps.fit(Image.open(REF / 'sun.jpg').convert('RGB'), (W, H), Image.LANCZOS)
    im = ImageEnhance.Brightness(ImageEnhance.Color(im).enhance(1.25)).enhance(1.06)
    rgb = np.asarray(im, dtype=float)
    strokes = painting(rgb, rng, [(34, 80, 2000), (18, 50, 1300), (9, 28, 2300), (4.5, 16, 2300)])
    # 칠한 순서를 지키면서 이웃한 같은 물감만 묶는다. 같은 붓 안에서는 물감별로 모은다.
    out = []
    widths = []
    for c, w, p in strokes:
        if w not in widths:
            widths.append(w)
    for w in widths:
        row = [(c, p) for c, ww, p in strokes if ww == w]
        # 앞뒤가 섞인 붓질처럼 보이도록 몇 벌로 나눈다.
        parts = 5
        for i in range(parts):
            by = defaultdict(list)
            for c, p in row[i * len(row) // parts:(i + 1) * len(row) // parts]:
                by[c].append(p)
            out += [((c, w, 1), ps) for c, ps in by.items()]
    return f'<rect width="{W}" height="{H}" fill="#%02x%02x%02x"/>' % BASE + group(out)


if __name__ == '__main__':
    arts = {name: make(np.random.default_rng(7)) for name, make in [('THINKER', thinker), ('CREATION', adam), ('SUNFLOWERS', sunflowers)]}
    lines = ['/** scripts/masterpieces.py가 만든 파일. 직접 고치지 않는다. */']
    for name, svg in arts.items():
        print(name, len(svg) // 1024, 'KB', file=sys.stderr)
        lines.append(f"export const {name} =\n  '{svg}';")
    (Path(__file__).parent.parent / 'src/game/masterpieces.ts').write_text('\n'.join(lines) + '\n')
