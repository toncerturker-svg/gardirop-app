export interface ProvinceLocation {
  plate: number;
  name: string;
  lat: number;
  lon: number;
}

export interface IstanbulDistrict {
  id: string;
  name: string;
  lat: number;
  lon: number;
  semtStilNotu: string;
}

export const TURKIYE_PROVINCES: ProvinceLocation[] = [
  { plate: 1, name: 'Adana', lat: 37.0000, lon: 35.3213 },
  { plate: 2, name: 'Adıyaman', lat: 37.7648, lon: 38.2786 },
  { plate: 3, name: 'Afyonkarahisar', lat: 38.7507, lon: 30.5567 },
  { plate: 4, name: 'Ağrı', lat: 39.7191, lon: 43.0503 },
  { plate: 68, name: 'Aksaray', lat: 38.3687, lon: 34.0370 },
  { plate: 5, name: 'Amasya', lat: 40.6499, lon: 35.8353 },
  { plate: 6, name: 'Ankara', lat: 39.9334, lon: 32.8597 },
  { plate: 7, name: 'Antalya', lat: 36.8969, lon: 30.7133 },
  { plate: 75, name: 'Ardahan', lat: 41.1105, lon: 42.7022 },
  { plate: 8, name: 'Artvin', lat: 41.1828, lon: 41.8183 },
  { plate: 9, name: 'Aydın', lat: 37.8560, lon: 27.8416 },
  { plate: 10, name: 'Balıkesir', lat: 39.6484, lon: 27.8826 },
  { plate: 74, name: 'Bartın', lat: 41.6344, lon: 32.3375 },
  { plate: 72, name: 'Batman', lat: 37.8812, lon: 41.1351 },
  { plate: 69, name: 'Bayburt', lat: 40.2552, lon: 40.2249 },
  { plate: 11, name: 'Bilecik', lat: 40.1451, lon: 29.9799 },
  { plate: 12, name: 'Bingöl', lat: 38.8854, lon: 40.4966 },
  { plate: 13, name: 'Bitlis', lat: 38.4006, lon: 42.1095 },
  { plate: 14, name: 'Bolu', lat: 40.7392, lon: 31.6089 },
  { plate: 15, name: 'Burdur', lat: 37.7203, lon: 30.2908 },
  { plate: 16, name: 'Bursa', lat: 40.1885, lon: 29.0610 },
  { plate: 17, name: 'Çanakkale', lat: 40.1553, lon: 26.4142 },
  { plate: 18, name: 'Çankırı', lat: 40.6013, lon: 33.6134 },
  { plate: 19, name: 'Çorum', lat: 40.5506, lon: 34.9556 },
  { plate: 20, name: 'Denizli', lat: 37.7765, lon: 29.0864 },
  { plate: 21, name: 'Diyarbakır', lat: 37.9144, lon: 40.2306 },
  { plate: 81, name: 'Düzce', lat: 40.8438, lon: 31.1565 },
  { plate: 22, name: 'Edirne', lat: 41.6818, lon: 26.5623 },
  { plate: 23, name: 'Elazığ', lat: 38.6810, lon: 39.2264 },
  { plate: 24, name: 'Erzincan', lat: 39.7500, lon: 39.5000 },
  { plate: 25, name: 'Erzurum', lat: 39.9043, lon: 41.2679 },
  { plate: 26, name: 'Eskişehir', lat: 39.7767, lon: 30.5206 },
  { plate: 27, name: 'Gaziantep', lat: 37.0662, lon: 37.3833 },
  { plate: 28, name: 'Giresun', lat: 40.9128, lon: 38.3895 },
  { plate: 29, name: 'Gümüşhane', lat: 40.4386, lon: 39.5086 },
  { plate: 30, name: 'Hakkari', lat: 37.5833, lon: 43.7333 },
  { plate: 31, name: 'Hatay', lat: 36.2021, lon: 36.1606 },
  { plate: 76, name: 'Iğdır', lat: 39.9167, lon: 44.0333 },
  { plate: 32, name: 'Isparta', lat: 37.7648, lon: 30.5566 },
  { plate: 34, name: 'İstanbul', lat: 41.0082, lon: 28.9784 },
  { plate: 35, name: 'İzmir', lat: 38.4237, lon: 27.1428 },
  { plate: 46, name: 'Kahramanmaraş', lat: 37.5858, lon: 36.9371 },
  { plate: 78, name: 'Karabük', lat: 41.2061, lon: 32.6204 },
  { plate: 70, name: 'Karaman', lat: 37.1759, lon: 33.2287 },
  { plate: 36, name: 'Kars', lat: 40.6167, lon: 43.1000 },
  { plate: 37, name: 'Kastamonu', lat: 41.3887, lon: 33.7827 },
  { plate: 38, name: 'Kayseri', lat: 38.7312, lon: 35.4787 },
  { plate: 71, name: 'Kırıkkale', lat: 39.8468, lon: 33.5153 },
  { plate: 39, name: 'Kırklareli', lat: 41.7333, lon: 27.2167 },
  { plate: 40, name: 'Kırşehir', lat: 39.1425, lon: 34.1709 },
  { plate: 79, name: 'Kilis', lat: 36.7184, lon: 37.1212 },
  { plate: 41, name: 'Kocaeli', lat: 40.8533, lon: 29.8815 },
  { plate: 42, name: 'Konya', lat: 37.8746, lon: 32.4932 },
  { plate: 43, name: 'Kütahya', lat: 39.4167, lon: 29.9833 },
  { plate: 44, name: 'Malatya', lat: 38.3552, lon: 38.3095 },
  { plate: 45, name: 'Manisa', lat: 38.6191, lon: 27.4289 },
  { plate: 47, name: 'Mardin', lat: 37.3212, lon: 40.7245 },
  { plate: 33, name: 'Mersin', lat: 36.8121, lon: 34.6415 },
  { plate: 48, name: 'Muğla', lat: 37.2153, lon: 28.3636 },
  { plate: 49, name: 'Muş', lat: 38.9462, lon: 41.7539 },
  { plate: 50, name: 'Nevşehir', lat: 38.6939, lon: 34.6857 },
  { plate: 51, name: 'Niğde', lat: 37.9667, lon: 34.6833 },
  { plate: 52, name: 'Ordu', lat: 40.9839, lon: 37.8764 },
  { plate: 80, name: 'Osmaniye', lat: 37.0742, lon: 36.2478 },
  { plate: 53, name: 'Rize', lat: 41.0201, lon: 40.5234 },
  { plate: 54, name: 'Sakarya', lat: 40.7569, lon: 30.3783 },
  { plate: 55, name: 'Samsun', lat: 41.2867, lon: 36.3300 },
  { plate: 56, name: 'Siirt', lat: 37.9333, lon: 41.9500 },
  { plate: 57, name: 'Sinop', lat: 42.0231, lon: 35.1531 },
  { plate: 58, name: 'Sivas', lat: 39.7477, lon: 37.0179 },
  { plate: 63, name: 'Şanlıurfa', lat: 37.1591, lon: 38.7969 },
  { plate: 73, name: 'Şırnak', lat: 37.4187, lon: 42.4918 },
  { plate: 59, name: 'Tekirdağ', lat: 40.9833, lon: 27.5167 },
  { plate: 60, name: 'Tokat', lat: 40.3167, lon: 36.5500 },
  { plate: 61, name: 'Trabzon', lat: 41.0027, lon: 39.7168 },
  { plate: 62, name: 'Tunceli', lat: 39.1079, lon: 39.5401 },
  { plate: 64, name: 'Uşak', lat: 38.6823, lon: 29.4082 },
  { plate: 65, name: 'Van', lat: 38.4891, lon: 43.4089 },
  { plate: 77, name: 'Yalova', lat: 40.6500, lon: 29.2667 },
  { plate: 66, name: 'Yozgat', lat: 39.8181, lon: 34.8147 },
  { plate: 67, name: 'Zonguldak', lat: 41.4564, lon: 31.7987 },
];

export const ISTANBUL_DISTRICTS: IstanbulDistrict[] = [
  {
    id: 'nisantasi-sisli',
    name: 'Nişantaşı / Şişli',
    lat: 41.0517,
    lon: 28.9942,
    semtStilNotu:
      'Rafine terzi işçiliği, Quiet Luxury ve monokrom paletler öne çıkar. Dökümlü 140s yün pantolonlar, yapılandırılmış dış giyim ve minimal deri veya tertemiz beyaz sneaker dengesi semtin doğal ritmidir.',
  },
  {
    id: 'kadikoy-moda',
    name: 'Kadıköy / Moda',
    lat: 40.9833,
    lon: 29.0268,
    semtStilNotu:
      'Rahat silüetler, yaratıcı katmanlama ve zahmetsiz sokak estetiği hakimdir. Oversize gömlekler, bomber ceketler, geniş paça pantolonlar ve sahil rüzgarına dayanıklı hafif dış katmanlar tercih edilir.',
  },
  {
    id: 'bebek-besiktas',
    name: 'Bebek / Beşiktaş',
    lat: 41.0770,
    lon: 29.0434,
    semtStilNotu:
      'Boğaz hattının sert esintisine karşı fonksiyonel ama lüks katmanlama gerekir. Athleisure ile Smart Casual geçişli ince trikolar, rüzgar kesici şık bomberlar ve temiz silüetli sneakerlar idealdir.',
  },
  {
    id: 'karakoy-beyoglu',
    name: 'Karaköy / Beyoğlu',
    lat: 41.0256,
    lon: 28.9742,
    semtStilNotu:
      'Endüstriyel doku, çağdaş sanat galerileri ve akşam geçişlerine uygun koyu tonlu editoryal kombinler baskındır. Antrasit/siyah katmanlar, dokulu kumaşlar ve mimari kesimler güçlü durur.',
  },
  {
    id: 'levent-maslak',
    name: 'Levent / Maslak',
    lat: 41.0952,
    lon: 29.0168,
    semtStilNotu:
      'Plaza kanyonu rüzgarına hazırlıklı modern Sartorial ve Smart Casual çizgi öne çıkar. Net omuzlu ceketler, kırışmayan yüksek büküm yün pantolonlar ve ölçülü minimal aksesuarlar uygundur.',
  },
  {
    id: 'eyupsultan',
    name: 'Eyüpsultan',
    lat: 41.0478,
    lon: 28.9339,
    semtStilNotu:
      'Haliç kıyısının serin sabah-akşam geçişlerine uyumlu, sade, abartısız ve ağırbaşlı klasik-minimalist parçalar, mat dokulu dış giyim ve rahat yürüyüş tabanlı ayakkabılar dengeli bir görünüm sunar.',
  },
  {
    id: 'uskudar',
    name: 'Üsküdar',
    lat: 41.0264,
    lon: 29.0153,
    semtStilNotu:
      'Deniz geçişleri ve sahil rüzgarı sebebiyle ısı koruyucu ara katmanlar kritiktir. Zamansız klasik kesimler, toprak ve lacivert/antrasit tonları ile temiz yalın katmanlama öne çıkar.',
  },
  {
    id: 'bakirkoy',
    name: 'Bakırköy',
    lat: 40.9792,
    lon: 28.8772,
    semtStilNotu:
      'Marmara sahil bandının nemli esintisine uyumlu nefes alan pamuk/yün karışımları, konforlu günlük Smart Casual parçalar ve çok yönlü temiz sneaker kurguları tercih edilir.',
  },
  {
    id: 'atasehir',
    name: 'Ataşehir',
    lat: 40.9923,
    lon: 29.1244,
    semtStilNotu:
      'Modern şehir ve iş temposuna uyumlu keskin ama konforlu minimalizm hakimdir. Kaliteli basic üstler, terzi kesim pantolonlar ve hafif teknik veya yün dış katmanlar gün boyu formunu korur.',
  },
  {
    id: 'sariyer',
    name: 'Sarıyer',
    lat: 41.1667,
    lon: 29.0500,
    semtStilNotu:
      'Kuzey Boğaz ve orman mikro-iklimi merkezden 2-3 derece daha serin ve rüzgarlıdır. Gorpcore/Techwear dokunuşlu su itici dış katmanlar, Terrex tabanlı ayakkabılar ve sıcak tutan ara katmanlar önerilir.',
  },
  {
    id: 'suadiye-bagdat',
    name: 'Suadiye / Bağdat Caddesi',
    lat: 40.9625,
    lon: 29.0754,
    semtStilNotu:
      'Özenli Old Money ve güneşli/açık hava yürüyüşlerine uygun rafine Akdeniz minimalizmi görülür. Dökümlü gömlekler, kusursuz paça boyu ve kontrastı dengeli nötr tonlar karakteristiktir.',
  },
  {
    id: 'cihangir-tophane',
    name: 'Cihangir / Tophane',
    lat: 41.0318,
    lon: 28.9836,
    semtStilNotu:
      'Entelektüel, hafif salaş ama kumaş kalitesi yüksek editoryal stil hakimdir. Yokuşlu sokaklara uygun sağlam tabanlı ayakkabılar, oversize dış giyim ve koyu monokrom katmanlar tercih edilir.',
  },
  {
    id: 'etiler-ulus',
    name: 'Etiler / Ulus',
    lat: 41.0806,
    lon: 29.0333,
    semtStilNotu:
      'Yüksek işçilikli Quiet Luxury, logodan arındırılmış tok kumaşlar ve akşam yemeklerine doğrudan uyum sağlayan koyu terzi kesim silüetler semtin standardıdır.',
  },
  {
    id: 'gokturk-kemerburgaz',
    name: 'Göktürk / Kemerburgaz',
    lat: 41.1828,
    lon: 28.8906,
    semtStilNotu:
      'Doğa içi yerleşim ve belirgin gece-gündüz sıcaklık farkı nedeniyle katmanlı Old Money / Outdoor hibrit kurgular, triko-ceket ikilileri ve dayanıklı tabanlı sneakerlar öne çıkar.',
  },
];

export const AESTHETIC_TAGS: string[] = [
  'Minimalist',
  'Streetwear',
  'Old Money',
  'Techwear',
  'Gorpcore',
  'Grunge',
  'Dark Academia',
  'Smart Casual',
  'Vintage',
  'Avant-Garde',
  'Klasik',
  'Athleisure',
  'Skater',
  'Workwear',
  'Sartorial',
  'Quiet Luxury',
  'Bohem',
  'Y2K',
  'Casual',
  'Resmi',
  'Monokrom',
  'Editoryal',
];
