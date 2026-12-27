"""
App Store 用のスクリーンショットに見出しを付ける（6.9インチ：1320×2868、透明なしの PNG）。
  python3 scripts/store-compose.py
- もとの画面は scripts/store-screenshots.ts で screenshots/store-raw/ に撮っておく
- できあがりは screenshots/store/01-….png（6.9インチ 1320×2868）と、
  screenshots/store-6.3/01-….png（中型ディスプレイ 6.1・6.3インチ用 1206×2622。縦横の比がほぼ同じなので縮めるだけ）
- 色は src/app/styles/tokens.css にそろえる（生成りの地・たすきオレンジ・墨）。文字は macOS のヒラギノ角ゴシック
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "screenshots" / "store-raw"
OUT = ROOT / "screenshots" / "store"

W, H = 1320, 2868
PAPER = (247, 243, 232)  # --c-paper
BRAND = (255, 107, 26)  # --c-brand
INK = (22, 24, 29)  # --c-ink
INK2 = (85, 91, 104)  # --c-ink-2
FONT_DIR = Path("/System/Library/Fonts")
F_HEAD = ImageFont.truetype(str(FONT_DIR / "ヒラギノ角ゴシック W8.ttc"), 118)
F_SUB = ImageFont.truetype(str(FONT_DIR / "ヒラギノ角ゴシック W6.ttc"), 50)

# （もとの画面, 見出し（\n で改行）, 小見出し）
SLIDES = [
    ("event-home", "新春イベント\n開催中！", "H根駅伝の順位予想・山上り・お年玉"),
    ("scout", "スカウトで\n選手をゲット", "山の神・世界レベル・留学生の限定スカウトも"),
    ("success-main", "選手を育てて\n三大駅伝へ", "練習・記録会・合宿で4年間を駆け抜けろ"),
    ("watch-hakone-5ku", "1秒ごとに動く\n駅伝を3Dで観戦", "坂・天気・調子で展開が変わる"),
    ("success-ability", "練習で\n能力アップ", "スピード・スタミナ・上り適性、特殊能力も"),
    ("watch-qualifier", "予選会は\n手に汗にぎる", "10kmごとの通過順位を速報"),
    ("success-camp", "夏合宿で\n一気に強く", "高地・海沿い・山あいの町から選べる"),
    ("result-hakone", "目指せ\n総合優勝！", "区間賞や自チームの成績もチェック"),
    ("modes", "監督・OB駅伝・\nオンラインも", "卒業した選手はカードになってまた走れる"),
]

# 画面の置き場所（幅 1000 = もとの 1320 の約76%）
SHOT_W = 1000
SHOT_H = round(SHOT_W * 2868 / 1320)
SHOT_X = (W - SHOT_W) // 2
SHOT_Y = 610
RADIUS = 56
BORDER = 10
SHADOW = 18  # 判子のようにずらした墨の影


def sash(draw: ImageDraw.ImageDraw) -> None:
    """たすきに見立てた斜めのオレンジの帯（左上から右下へ）"""
    band = 300
    draw.polygon([(-200, 900), (-200, 900 + band), (W + 200, 2100 + band), (W + 200, 2100)], fill=BRAND)


def rounded_mask(size: tuple[int, int], r: int) -> Image.Image:
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, size[0] - 1, size[1] - 1], r, fill=255)
    return m


def compose(raw: str, head: str, sub: str) -> Image.Image:
    img = Image.new("RGB", (W, H), PAPER)
    d = ImageDraw.Draw(img)
    sash(d)

    # 見出し（中央ぞろえ）
    y = 130
    for line in head.split("\n"):
        tw = d.textlength(line, font=F_HEAD)
        d.text(((W - tw) / 2, y), line, font=F_HEAD, fill=INK)
        y += 150
    tw = d.textlength(sub, font=F_SUB)
    d.text(((W - tw) / 2, y + 20), sub, font=F_SUB, fill=INK2)

    # 画面：墨の影 → 墨の枠 → 画面
    x0, y0 = SHOT_X, SHOT_Y
    d.rounded_rectangle([x0 - BORDER + SHADOW, y0 - BORDER + SHADOW, x0 + SHOT_W + BORDER + SHADOW, y0 + SHOT_H + BORDER + SHADOW], RADIUS + BORDER, fill=INK)
    d.rounded_rectangle([x0 - BORDER, y0 - BORDER, x0 + SHOT_W + BORDER, y0 + SHOT_H + BORDER], RADIUS + BORDER, fill=INK)
    shot = Image.open(RAW / f"{raw}.png").convert("RGB").resize((SHOT_W, SHOT_H), Image.LANCZOS)
    img.paste(shot, (x0, y0), rounded_mask((SHOT_W, SHOT_H), RADIUS))
    return img


OUT_MID = ROOT / "screenshots" / "store-6.3"
MID_SIZE = (1206, 2622)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    OUT_MID.mkdir(parents=True, exist_ok=True)
    for i, (raw, head, sub) in enumerate(SLIDES, 1):
        img = compose(raw, head, sub)
        out = OUT / f"{i:02d}-{raw}.png"
        img.save(out, "PNG")
        mid = OUT_MID / f"{i:02d}-{raw}.png"
        img.resize(MID_SIZE, Image.LANCZOS).save(mid, "PNG")
        print("saved", out, "/", mid)


if __name__ == "__main__":
    main()
