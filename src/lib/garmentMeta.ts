import type { WardrobeItem } from '../types';

export const FIT_PRESETS: string[] = [
  'Regular',
  'Oversize',
  'Relaxed',
  'Baggy',
  'Tailored',
  'Boxy',
  'Slim',
  'Cropped',
];

export const COLLAR_CUT_PRESETS: string[] = [
  'Bisiklet Yaka',
  'Polo Yaka',
  'V Yaka',
  'Gömlek Yaka',
  'Fermuarlı Yaka',
  'Yarım Fermuarlı',
  'Kapüşonlu',
  'Balıkçı Yaka',
  'Bomber Yaka',
  'Düz Paça',
  'Geniş Paça',
  'Pileli',
  'Kargo',
];

export const SIZE_PRESETS: string[] = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

/** Eski sürümde toplu yüklemelerde kullanılan işaret (geriye dönük uyumluluk) */
export const PENDING_DETAILS_MARKER = 'meta:pending-details';
const META_PREFIX = 'atelier-meta:';

/** Renk hiçbir kaynaktan çözülemezse kullanılan nötr ton (asla varsayılan siyah değil) */
export const NEUTRAL_UNKNOWN_HEX = '#B5B5B5';

const PLACEHOLDER_HEXES = new Set(['#1F1F1F', '#242424', '#262626', '#000000']);

export interface GarmentExtendedMeta {
  brand: string;
  collar_cut: string;
  size: string;
  barcode: string;
  needs_details: boolean;
}

/**
 * Ek kolonlar (brand, collar_cut, size, barcode, needs_details) veritabanına henüz
 * eklenmemişse bilgiler artık kullanılmayan care_guide metin kolonunda güvenle saklanır.
 */
export function encodeGarmentMeta(meta: GarmentExtendedMeta): string {
  return `${META_PREFIX}${JSON.stringify(meta)}`;
}

export function decodeGarmentMeta(
  raw: string | null | undefined
): Partial<GarmentExtendedMeta> | null {
  if (!raw || !raw.startsWith(META_PREFIX)) return null;
  try {
    const parsed = JSON.parse(raw.slice(META_PREFIX.length));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function isValidHex(hex?: string | null): hex is string {
  return typeof hex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(hex.trim());
}

export function isPlaceholderHex(hex?: string | null): boolean {
  return !isValidHex(hex) || PLACEHOLDER_HEXES.has(hex.trim().toUpperCase());
}

export function isItemPendingDetails(item: WardrobeItem): boolean {
  if (item.status !== 'owned') return false;
  return item.needs_details === true || item.product_url === PENDING_DETAILS_MARKER;
}

export function getReferenceUrl(item: WardrobeItem): string {
  const url = (item.product_url || '').trim();
  return url.startsWith('http://') || url.startsWith('https://') ? url : '';
}

/** Kart ve listelerde kullanılan kısa silüet künyesi: Marka · Kalıp · Yaka · Beden */
export function describeSilhouette(item: WardrobeItem): string {
  return [item.brand, item.fit, item.collar_cut, item.size ? `Beden ${item.size}` : '']
    .map((v) => (v || '').trim())
    .filter(Boolean)
    .join(' · ');
}

function normalizeText(value: string): string {
  return value
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .trim();
}

interface ColorEntry {
  keys: string[];
  name: string;
  hex: string;
}

/**
 * Gerçek kumaş tonlarına göre renk sözlüğü. Daha spesifik (çok kelimeli) tonlar önce gelir.
 */
const COLOR_DICTIONARY: ColorEntry[] = [
  { keys: ['er103', 'ecru', 'ekru', 'natural white', 'dogal beyaz'], name: 'Ekru', hex: '#EAE5D9' },
  { keys: ['off white', 'off-white', 'kirik beyaz', 'cream', 'krem', 'vanilla'], name: 'Kırık Beyaz', hex: '#F2EFE6' },
  { keys: ['gr360', 'grey melange', 'gray melange', 'gri melanj', 'melange', 'melanj'], name: 'Melanj Gri', hex: '#A3A5A8' },
  { keys: ['anthracite', 'antrasit', 'charcoal', 'dark grey', 'dark gray', 'koyu gri'], name: 'Antrasit', hex: '#3A3B3D' },
  { keys: ['light grey', 'light gray', 'acik gri'], name: 'Açık Gri', hex: '#C9CACC' },
  { keys: ['grey', 'gray', 'gri'], name: 'Melanj Gri', hex: '#A3A5A8' },
  { keys: ['optic white', 'white', 'beyaz'], name: 'Beyaz', hex: '#F4F4F2' },
  { keys: ['black', 'siyah', 'noir'], name: 'Siyah', hex: '#141414' },
  { keys: ['navy', 'lacivert', 'dark blue', 'koyu mavi'], name: 'Lacivert', hex: '#1F2A44' },
  { keys: ['light blue', 'acik mavi', 'buz mavisi', 'sky blue'], name: 'Açık Mavi', hex: '#A9C3DE' },
  { keys: ['indigo', 'denim', 'raw denim'], name: 'İndigo Denim', hex: '#3B4A6B' },
  { keys: ['blue', 'mavi'], name: 'Mavi', hex: '#4A6FA5' },
  { keys: ['stone', 'tas rengi', 'sand', 'kum'], name: 'Taş Rengi', hex: '#CBBFA8' },
  { keys: ['beige', 'bej'], name: 'Bej', hex: '#D4C4A8' },
  { keys: ['camel', 'taba', 'cognac', 'konyak'], name: 'Camel', hex: '#B08A5B' },
  { keys: ['brown', 'kahverengi', 'kahve', 'chocolate'], name: 'Kahverengi', hex: '#5C4033' },
  { keys: ['khaki', 'haki', 'olive', 'zeytin'], name: 'Haki', hex: '#6B6B47' },
  { keys: ['green', 'yesil'], name: 'Yeşil', hex: '#3E6B48' },
  { keys: ['burgundy', 'bordo', 'wine'], name: 'Bordo', hex: '#6D1F2A' },
  { keys: ['red', 'kirmizi'], name: 'Kırmızı', hex: '#B3262E' },
  { keys: ['pink', 'pembe'], name: 'Pembe', hex: '#E7B8C1' },
  { keys: ['yellow', 'sari'], name: 'Sarı', hex: '#E3C565' },
  { keys: ['orange', 'turuncu'], name: 'Turuncu', hex: '#D9772B' },
  { keys: ['purple', 'mor', 'lilac', 'lila'], name: 'Mor', hex: '#5E4A7A' },
];

/** Etiket renk kodu ön ekleri (ör. ER103 -> ecru, GR360 -> grey) */
const COLOR_CODE_PREFIXES: [string, string][] = [
  ['ER', 'ecru'],
  ['EC', 'ecru'],
  ['OW', 'off white'],
  ['GR', 'grey'],
  ['GY', 'grey'],
  ['AN', 'anthracite'],
  ['BK', 'black'],
  ['NV', 'navy'],
  ['WT', 'white'],
  ['WH', 'white'],
  ['BG', 'beige'],
  ['BE', 'beige'],
  ['KH', 'khaki'],
  ['BR', 'brown'],
  ['CM', 'camel'],
  ['GN', 'green'],
  ['RD', 'red'],
];

function findDictionaryEntry(text: string): ColorEntry | null {
  const normalized = normalizeText(text);
  if (!normalized) return null;
  for (const entry of COLOR_DICTIONARY) {
    if (entry.keys.some((k) => normalized.includes(normalizeText(k)))) {
      return entry;
    }
  }
  return null;
}

/**
 * HEX değerinden Türkçe editoryal renk adını tahmin eder.
 * Açık / kırık beyaz / ekru / melanj tonlarını ayrı sınıflandırır.
 */
export function estimateTurkishColorFromHex(hex: string): string {
  if (!isValidHex(hex)) return 'Belirsiz Ton';
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const lum = (max + min) / 2;
  const warm = r - b;

  if (delta < 22) {
    if (lum < 38) return 'Siyah';
    if (lum < 80) return 'Antrasit';
    if (lum < 140) return 'Koyu Gri';
    if (lum < 195) return 'Melanj Gri';
    if (lum < 232) return warm > 6 ? 'Ekru' : 'Açık Gri';
    return warm > 5 ? 'Kırık Beyaz' : 'Beyaz';
  }

  let hue = 0;
  if (max === r) hue = ((g - b) / delta) % 6;
  else if (max === g) hue = (b - r) / delta + 2;
  else hue = (r - g) / delta + 4;
  hue = Math.round(hue * 60);
  if (hue < 0) hue += 360;

  if (hue >= 18 && hue < 48) {
    if (lum > 200) return 'Ekru';
    if (lum > 160) return 'Bej';
    if (lum < 75) return 'Kahverengi';
    return 'Camel';
  }
  if (hue >= 48 && hue < 75) return lum > 160 ? 'Krem' : 'Haki';
  if (hue >= 75 && hue < 165) return lum < 95 ? 'Koyu Haki' : 'Yeşil';
  if (hue >= 165 && hue < 255) {
    if (lum < 70) return 'Lacivert';
    if (lum > 170) return 'Açık Mavi';
    return 'Mavi';
  }
  if (hue >= 255 && hue < 330) return 'Mor';
  return lum < 95 ? 'Bordo' : 'Kırmızı';
}

export type ColorSource = 'dictionary' | 'code' | 'candidate' | 'measured' | 'unknown';

/**
 * Renk adı, etiket renk kodu, kaynak HEX önerisi ve görselden ölçülen HEX'i birleştirerek
 * gerçekçi bir renk adı + HEX üretir. Hiçbir koşulda varsayılan "Mat Siyah / #1F1F1F" basılmaz.
 */
export function resolveColorAndHex(input: {
  colorName?: string;
  colorCode?: string;
  hexCandidate?: string;
  measuredHex?: string;
  preferMeasured?: boolean;
}): { colorName: string; hex: string; source: ColorSource } {
  const name = (input.colorName || '').trim();
  const code = (input.colorCode || '').trim();

  if (input.preferMeasured && !isPlaceholderHex(input.measuredHex)) {
    const measured = input.measuredHex!.toUpperCase();
    return {
      colorName: name || estimateTurkishColorFromHex(measured),
      hex: measured,
      source: 'measured',
    };
  }

  const dictHit = findDictionaryEntry(`${name} ${code}`);
  if (dictHit) {
    return { colorName: dictHit.name, hex: dictHit.hex, source: 'dictionary' };
  }

  const prefixMatch = code.toUpperCase().match(/^([A-Z]{2})\d+/);
  if (prefixMatch) {
    const mapped = COLOR_CODE_PREFIXES.find(([p]) => p === prefixMatch[1]);
    const entry = mapped ? findDictionaryEntry(mapped[1]) : null;
    if (entry) {
      return { colorName: entry.name, hex: entry.hex, source: 'code' };
    }
  }

  if (!isPlaceholderHex(input.hexCandidate)) {
    const hex = input.hexCandidate!.toUpperCase();
    return {
      colorName: name || estimateTurkishColorFromHex(hex),
      hex,
      source: 'candidate',
    };
  }

  if (!isPlaceholderHex(input.measuredHex)) {
    const hex = input.measuredHex!.toUpperCase();
    return {
      colorName: name || estimateTurkishColorFromHex(hex),
      hex,
      source: 'measured',
    };
  }

  return {
    colorName: name || 'Belirsiz Ton',
    hex: NEUTRAL_UNKNOWN_HEX,
    source: 'unknown',
  };
}
