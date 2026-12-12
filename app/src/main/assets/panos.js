// 360 / genis panorama listesi. Resimler Wikimedia Commons'tan internetten yuklenir.
// type: 'equirect' = tam 360x180 kure; 'partial' = genis panorama (hfov = yatay gorus acisi, yaklasik).
// Kendi 360 resimlerini eklemek icin ayni bicimde yeni satir ekle.
export const PANOS = [
  {
    "name": "Taj Mahal",
    "country": "Hindistan",
    "type": "partial",
    "hfov": 130,
    "thumb": "https://upload.wikimedia.org/wikipedia/commons/thumb/6/65/Taj_Mahal_Sunset.jpg/500px-Taj_Mahal_Sunset.jpg",
    "full": "https://upload.wikimedia.org/wikipedia/commons/thumb/6/65/Taj_Mahal_Sunset.jpg/3840px-Taj_Mahal_Sunset.jpg"
  },
  {
    "name": "Machu Picchu",
    "country": "Peru",
    "type": "partial",
    "hfov": 150,
    "thumb": "https://upload.wikimedia.org/wikipedia/commons/thumb/9/9f/99_-_Machu_Picchu_-_Juin_2009.edit3.jpg/500px-99_-_Machu_Picchu_-_Juin_2009.edit3.jpg",
    "full": "https://upload.wikimedia.org/wikipedia/commons/thumb/9/9f/99_-_Machu_Picchu_-_Juin_2009.edit3.jpg/3840px-99_-_Machu_Picchu_-_Juin_2009.edit3.jpg"
  },
  {
    "name": "Kolezyum",
    "country": "Italya",
    "type": "partial",
    "hfov": 170,
    "thumb": "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Colosseo_di_Roma_panoramic.jpg/500px-Colosseo_di_Roma_panoramic.jpg",
    "full": "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Colosseo_di_Roma_panoramic.jpg/3840px-Colosseo_di_Roma_panoramic.jpg"
  },
  {
    "name": "Giza Piramitleri",
    "country": "Misir",
    "type": "partial",
    "hfov": 70,
    "thumb": "https://upload.wikimedia.org/wikipedia/commons/thumb/a/af/All_Gizah_Pyramids.jpg/500px-All_Gizah_Pyramids.jpg",
    "full": "https://upload.wikimedia.org/wikipedia/commons/thumb/a/af/All_Gizah_Pyramids.jpg/3840px-All_Gizah_Pyramids.jpg"
  },
  {
    "name": "Laon Katedrali (tam 360)",
    "country": "Fransa",
    "type": "equirect",
    "hfov": 360,
    "thumb": "https://upload.wikimedia.org/wikipedia/commons/thumb/0/08/Laon_Cathedral_Interior_360x180,_Picardy,_France_-_Diliff.jpg/500px-Laon_Cathedral_Interior_360x180,_Picardy,_France_-_Diliff.jpg",
    "full": "https://upload.wikimedia.org/wikipedia/commons/thumb/0/08/Laon_Cathedral_Interior_360x180,_Picardy,_France_-_Diliff.jpg/3840px-Laon_Cathedral_Interior_360x180,_Picardy,_France_-_Diliff.jpg"
  }
];
