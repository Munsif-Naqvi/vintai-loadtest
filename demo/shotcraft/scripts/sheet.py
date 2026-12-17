# Contact sheet of QA stills: python3 -I scripts/sheet.py out.jpg cols a.png b.png ...
import sys
from PIL import Image, ImageDraw
out, cols, files = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
cw, ch = 760, 428
rows = (len(files) + cols - 1) // cols
S = Image.new('RGB', (cols * cw, rows * (ch + 20)), 'white')
d = ImageDraw.Draw(S)
for i, f in enumerate(files):
    im = Image.open(f).convert('RGB')
    im.thumbnail((cw - 8, ch - 8))
    x, y = (i % cols) * cw, (i // cols) * (ch + 20)
    S.paste(im, (x + 4, y + 4))
    d.text((x + 6, y + ch + 2), f.split('/')[-1], fill='black')
S.save(out, quality=82)
