# Splits the tall listings captures under the 4096px texture limit:
# listings-top.png (2x, top 2048 CSS px) and listings-14x.png / listings-empty-14x.png (whole page at 1.4x).
import os
import sys
from PIL import Image

out = sys.argv[1]
for name in ('listings-full', 'listings-empty'):
    src = os.path.join(out, name + '.png')
    im = Image.open(src)
    if name == 'listings-full':
        im.crop((0, 0, im.width, min(im.height, 4096))).save(os.path.join(out, 'listings-top.png'))
    small = im.resize((round(im.width * 0.7), round(im.height * 0.7)), Image.LANCZOS)
    small.save(os.path.join(out, name.replace('-full', '') + '-14x.png' if name == 'listings-full' else 'listings-empty-14x.png'))
    os.remove(src)
print('  split listings textures')
