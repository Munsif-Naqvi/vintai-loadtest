// Curated demo data: fictional UK suppliers with realistic wholesale bales.
// Photos are looked up in demo/photos/<listing key>.jpg (plus -2.jpg, -3.jpg);
// a listing without photos is still created, just without images.

export const BUYER = {
  key: 'buyer',
  email: 'buyer',
  displayName: 'Rewind Vintage Store',
  shipping: {
    recipientName: 'Sam Patel',
    country: 'GB',
    phone: '07700 900123',
    addressLine1: '14 Brick Lane',
    city: 'London',
    postalCode: 'E1 6RF',
  },
}

export const SUPPLIERS = [
  {
    key: 'northern',
    displayName: 'Northern Rag Co.',
    hero: true,
    listings: [
      { key: 'carhartt-jackets', title: 'Carhartt workwear jackets, detroit & chore', brand: 'Carhartt', category: 'Jackets & Coats', pieces: 20, price: 540, grade: 'B', qty: 12, hero: true,
        description: '20 Carhartt jackets: Detroit, chore and active styles. Mostly brown duck and black, sizes M to XXL. Honest wear and some fading, no rips.' },
      { key: 'levis-denim', title: "Levi's 501 & 505 jeans, mixed washes", brand: "Levi's", category: 'Bottoms & Trousers', pieces: 40, price: 420, grade: 'A', qty: 8,
        description: "40 pairs of Levi's 501 and 505. Mid and light washes, waists 28 to 38. Sorted and checked, no broken zips." },
      { key: 'nike-sweatshirts', title: 'Nike 90s centre swoosh sweatshirts', brand: 'Nike', category: 'Sweatshirts & Hoodies', pieces: 30, price: 390, grade: 'B', qty: 6,
        description: '30 Nike crewnecks and hoodies, mostly 90s and early 2000s. Some fading and small marks, all wearable.' },
      { key: 'ralph-shirts', title: 'Ralph Lauren button-down shirts', brand: 'Ralph Lauren', category: 'Shirts & T-Shirts', pieces: 50, price: 360, grade: 'A', qty: 10,
        description: '50 Ralph Lauren oxford and poplin shirts, small pony logo. Stripes, checks and plains. Freshly sorted.' },
      { key: 'mixed-fleece', title: 'Branded fleece mix, TNF, Columbia, Patagonia', brand: 'Mixed', category: 'Fleeces & Knitwears', pieces: 35, price: 310, grade: 'B', qty: 7,
        description: '35 branded fleeces: The North Face, Columbia, Patagonia and similar. Some pilling, no holes.' },
    ],
  },
  {
    key: 'thameside',
    displayName: 'Thameside Vintage Wholesale',
    listings: [
      { key: 'adidas-trackjackets', title: 'Adidas track jackets, 80s to 00s', brand: 'Adidas', category: 'Jackets & Coats', pieces: 30, price: 450, grade: 'A', qty: 5,
        description: '30 Adidas track tops, three-stripe and trefoil. Bright colourways, sizes S to XL.' },
      { key: 'tommy-tees', title: 'Tommy Hilfiger logo tees', brand: 'Tommy Hilfiger', category: 'Shirts & T-Shirts', pieces: 60, price: 240, grade: 'B', qty: 9,
        description: '60 Tommy Hilfiger T-shirts, flag logo and spell-out prints. Light fading on some.' },
      { key: 'mixed-shorts', title: 'Summer shorts mix, denim and sports', brand: 'Mixed', category: 'Shorts', pieces: 60, price: 180, grade: 'C', qty: 4,
        description: '60 pairs of shorts, cut-off denim and sports shorts. Grade C: marks and wear, priced to move.' },
    ],
  },
  {
    key: 'clyde',
    displayName: 'Clyde Bale House',
    listings: [
      { key: 'wrangler-jackets', title: 'Wrangler denim jackets', brand: 'Wrangler', category: 'Jackets & Coats', pieces: 25, price: 380, grade: 'A', qty: 6,
        description: '25 Wrangler trucker jackets, blue and black denim. Classic fits, solid condition.' },
      { key: 'knit-mix', title: 'Chunky knitwear mix, wool & cotton', brand: 'Mixed', category: 'Fleeces & Knitwears', pieces: 40, price: 290, grade: 'B', qty: 8,
        description: '40 jumpers and cardigans. Aran, fair isle and cable knits, mostly wool blends.' },
      { key: 'carhartt-pants', title: 'Carhartt double-knee work trousers', brand: 'Carhartt', category: 'Bottoms & Trousers', pieces: 25, price: 480, grade: 'B', qty: 3,
        description: '25 pairs of Carhartt double-knee and carpenter trousers. Honest workwear fading.' },
    ],
  },
  {
    key: 'brum',
    displayName: 'Brum Vintage Supply',
    listings: [
      { key: 'nike-windbreakers', title: 'Nike windbreakers & shell jackets', brand: 'Nike', category: 'Jackets & Coats', pieces: 30, price: 420, grade: 'A', qty: 5,
        description: '30 Nike windbreakers and shell jackets, colour-block 90s styles. Zips all working.' },
      { key: 'sports-tees', title: 'Football & sports tees mix', brand: 'Mixed', category: 'Shirts & T-Shirts', pieces: 70, price: 260, grade: 'B', qty: 10,
        description: '70 sports tees: football shirts, team and event prints. Some cracking on prints.' },
      { key: 'unbranded-hoodies', title: 'Unbranded hoodies & crewnecks', brand: 'Unbranded', category: 'Sweatshirts & Hoodies', pieces: 50, price: 150, grade: 'C', qty: 0,
        description: '50 plain and printed hoodies, no big brands. Grade C, ideal for upcycling.' },
    ],
  },
  {
    key: 'severn',
    displayName: 'Severn Textile Traders',
    listings: [
      { key: 'ralph-knits', title: 'Ralph Lauren cable knit jumpers', brand: 'Ralph Lauren', category: 'Fleeces & Knitwears', pieces: 25, price: 520, grade: 'A', qty: 4,
        description: '25 Ralph Lauren cotton cable-knit jumpers. Navy, cream and green. Excellent condition.' },
      { key: 'levis-jackets', title: "Levi's trucker jackets, type III", brand: "Levi's", category: 'Jackets & Coats', pieces: 20, price: 460, grade: 'B', qty: 5,
        description: "20 Levi's trucker jackets, mostly type III. Mid washes, some light distressing." },
      { key: 'mixed-outerwear', title: 'Winter outerwear mix, puffers & parkas', brand: 'Mixed', category: 'Jackets & Coats', pieces: 20, price: 340, grade: 'B', qty: 6,
        description: '20 puffers, parkas and padded coats. Mixed brands, all checked for tears.' },
    ],
  },
]

// What the supplier's "camera" shows. Files in demo/photos/camera/; any that
// are missing are drawn as a simple placeholder card instead.
export const CAMERA_SCENES = {
  bale: 'bale.jpg',
  front: 'front.jpg',
  detail: 'detail.jpg',
  back: 'back.jpg',
}
