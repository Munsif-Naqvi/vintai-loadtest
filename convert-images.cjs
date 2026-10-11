const sharp = require('sharp');

(async () => {
  await sharp('public/hero-garment.jpg')
    .rotate()
    .resize({ width: 900, height: 1200, fit: 'inside' })
    .webp({ quality: 80 })
    .toFile('public/hero-garment.webp');

  await sharp('public/reseller-marketing.png')
    .resize({ width: 1200 })
    .webp({ quality: 80 })
    .toFile('public/reseller-marketing.webp');
})();
