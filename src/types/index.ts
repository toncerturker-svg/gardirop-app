export type GarmentCategory =
  | 'Üst Giyim'
  | 'Alt Giyim'
  | 'Dış Giyim'
  | 'Ayakkabı'
  | 'Aksesuar';

export type GarmentStatus = 'owned' | 'wishlist';

export type NavTab =
  | 'bugun'
  | 'kombin'
  | 'dolabim'
  | 'ekle'
  | 'studyo'
  | 'analiz';

export type LayerRole =
  | 'TEMEL KATMAN'
  | 'ARA KATMAN'
  | 'DIŞ KATMAN'
  | 'ALT GİYİM'
  | 'AYAKKABI'
  | 'AKSESUAR';

export interface WardrobeItem {
  id: string;
  user_id: string;
  name: string;
  brand?: string | null;
  category: GarmentCategory;
  color: string;
  hex_color: string;
  fit: string;
  collar_cut?: string | null;
  size?: string | null;
  /** Barkod (EAN/UPC) ve model / renk kodu: ör. "8684582707704 · G7699AX / ER103" */
  barcode?: string | null;
  /** Eski şemadan kalan kolon (artık arayüzde kullanılmıyor) */
  fabric?: string | null;
  /** Eski şemadan kalan kolon; ek künye için güvenli fallback deposu olarak kullanılır */
  care_guide?: string | null;
  price: number;
  image_url: string;
  /** Çalışma zamanında çözümlenmiş imzalı veya harici görsel URL'si */
  resolved_image_url?: string;
  status: GarmentStatus;
  /** Ürün Linki (referans URL) */
  product_url: string | null;
  needs_details?: boolean;
  is_clean: boolean;
  wear_count: number;
  last_worn_at: string | null;
  created_at: string;
}

export interface CustomStyle {
  id: string;
  user_id: string;
  title: string;
  tags: string[];
  custom_note: string;
  created_at: string;
}

export interface SavedOutfit {
  id: string;
  user_id: string;
  title: string;
  item_ids: string[];
  ai_score: number | null;
  ai_feedback: string | null;
  created_at: string;
}

export interface WeeklyPlan {
  id: string;
  user_id: string;
  plan_date: string;
  note: string;
  item_ids: string[];
  created_at: string;
}

export interface HourlyTempSlot {
  label: string;
  hour: string;
  temperature: number;
  precipitationProb: number;
}

export interface WeatherCurrent {
  temperature: number;
  apparentTemperature: number;
  windSpeed: number;
  precipitation: number;
  weatherCode: number;
  conditionLabel: string;
  minTemp: number;
  maxTemp: number;
  dayNightDiff: number;
  isRainy: boolean;
  hourlySlots: HourlyTempSlot[];
}

export interface DailyForecast {
  date: string;
  minTemp: number;
  maxTemp: number;
  dayNightDiff: number;
  precipitationSum: number;
  precipitationProb: number;
  weatherCode: number;
  conditionLabel: string;
}

export interface LayeredOutfitAssignment {
  item_id: string;
  layer_role: LayerRole;
  order: number;
}

export interface GeneratedOutfitResult {
  title: string;
  selected_item_ids: string[];
  layered_items: LayeredOutfitAssignment[];
  rationale_note: string;
  harmony_note: string;
  layering_note: string;
  proportion_note: string;
}

export interface AnchorMatchOutfit {
  title: string;
  owned_item_ids: string[];
  layered_items: LayeredOutfitAssignment[];
  rationale: string;
}

export interface WishlistMatchResult {
  compatibility_score: number;
  purchase_verdict: string;
  fabric_color_analysis: string;
  outfits: AnchorMatchOutfit[];
}

export interface OutfitEvaluationResult {
  score: number;
  color_critique: string;
  fabric_critique: string;
  proportion_critique: string;
  summary: string;
}

export interface SmartSuitcaseResult {
  capsule_summary: string;
  weather_strategy: string;
  packed_item_ids: string[];
  daily_combinations: {
    day_label: string;
    item_ids: string[];
    note: string;
  }[];
}

export interface WardrobeGapAnalysisResult {
  style_dna_title: string;
  style_dna_summary: string;
  strengths: string[];
  missing_pieces: {
    name: string;
    category: GarmentCategory;
    recommended_fabric: string;
    recommended_color: string;
    reason: string;
  }[];
}
