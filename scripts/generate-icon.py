from pathlib import Path
from PIL import Image, ImageDraw
root=Path(__file__).resolve().parents[1]
source=Image.open(root/'scripts/brand-source.jpg').convert('RGB').resize((1024,1024),Image.Resampling.LANCZOS)
mask=Image.new('L',source.size,0)
ImageDraw.Draw(mask).rounded_rectangle((0,0,1023,1023),radius=170,fill=255)
source=source.convert('RGBA');source.putalpha(mask)
source.save(root/'scripts/app-icon.png')
(root/'public').mkdir(exist_ok=True)
source.resize((128,128),Image.Resampling.LANCZOS).save(root/'public/brand-icon.png')
print('Generated app and interface icons from brand-source.jpg')
