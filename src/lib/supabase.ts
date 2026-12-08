import { createClient } from '@supabase/supabase-js';
import {
  decodeGarmentMeta,
  encodeGarmentMeta,
} from './garmentMeta';
import { generateSafeId } from './safeId';
import { withTimeout } from './timeout';
import type {
  CustomStyle,
  GarmentCategory,
  GarmentStatus,
  SavedOutfit,
  WardrobeItem,
  WeeklyPlan,
} from '../types';

const supabaseUrl =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const supabaseAnonKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

export const isSupabaseConfigured =
  Boolean(supabaseUrl && supabaseAnonKey) &&
  !supabaseUrl.includes('YOUR_PROJECT_ID') &&
  !supabaseAnonKey.includes('YOUR_SUPABASE_ANON_KEY');

export const supabase = createClient(
  isSupabaseConfigured ? supabaseUrl : 'https://placeholder.supabase.co',
  isSupabaseConfigured ? supabaseAnonKey : 'placeholder-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  }
);

export const WARDROBE_BUCKET = 'wardrobe-images';

let silhouetteColumnsSupported: boolean | null = null;

function isMissingColumnError(message: string, code?: string): boolean {
  const lower = (message || '').toLowerCase();
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    lower.includes('brand') ||
    lower.includes('collar_cut') ||
    lower.includes('size') ||
    lower.includes('barcode') ||
    lower.includes('needs_details') ||
    lower.includes('schema cache')
  );
}

function getPublicFallbackUrl(storagePath: string): string {
  const { data } = supabase.storage
    .from(WARDROBE_BUCKET)
    .getPublicUrl(storagePath);
  return data?.publicUrl || storagePath;
}

function hydrateGarmentMetadata(raw: WardrobeItem): WardrobeItem {
  const fallbackMeta = decodeGarmentMeta(raw.care_guide);
  return {
    ...raw,
    brand: raw.brand || fallbackMeta?.brand || '',
    collar_cut: raw.collar_cut || fallbackMeta?.collar_cut || '',
    size: raw.size || fallbackMeta?.size || '',
    barcode: raw.barcode || fallbackMeta?.barcode || '',
    needs_details:
      typeof raw.needs_details === 'boolean'
        ? raw.needs_details
        : Boolean(fallbackMeta?.needs_details),
    price: Number(raw.price ?? 0),
  };
}

/**
 * Storage içindeki özel (private) dosya yollarını imzalı URL'ye çevirir
 * ve varsa fallback meta verilerini (brand, collar_cut, size, barcode) çözümler.
 */
export async function hydrateWardrobeImageUrls(
  items: WardrobeItem[]
): Promise<WardrobeItem[]> {
  if (!items.length) return items;

  const storagePaths: string[] = [];
  for (const item of items) {
    if (
      item.image_url &&
      !item.image_url.startsWith('http://') &&
      !item.image_url.startsWith('https://') &&
      !item.image_url.startsWith('data:') &&
      !item.image_url.startsWith('blob:')
    ) {
      storagePaths.push(item.image_url);
    }
  }

  const signedMap = new Map<string, string>();

  if (storagePaths.length > 0) {
    const { data, error } = await supabase.storage
      .from(WARDROBE_BUCKET)
      .createSignedUrls(storagePaths, 60 * 60 * 12);

    if (!error && data) {
      for (const entry of data) {
        if (entry.path && entry.signedUrl) {
          signedMap.set(entry.path, entry.signedUrl);
        }
      }
    }
  }

  return items.map((rawItem) => {
    const item = hydrateGarmentMetadata(rawItem);
    const isExternal =
      !item.image_url ||
      item.image_url.startsWith('http://') ||
      item.image_url.startsWith('https://') ||
      item.image_url.startsWith('data:') ||
      item.image_url.startsWith('blob:');

    return {
      ...item,
      resolved_image_url: isExternal
        ? item.image_url
        : signedMap.get(item.image_url) || getPublicFallbackUrl(item.image_url),
    };
  });
}

export async function uploadGarmentPng(
  userId: string,
  blob: Blob
): Promise<{ storagePath: string; signedUrl: string }> {
  const mimeType =
    blob.type && ['image/png', 'image/jpeg', 'image/webp'].includes(blob.type)
      ? blob.type
      : 'image/png';
  const ext =
    mimeType === 'image/jpeg'
      ? 'jpg'
      : mimeType === 'image/webp'
      ? 'webp'
      : 'png';

  const fileName = `${generateSafeId()}.${ext}`;
  const storagePath = `${userId}/${fileName}`;

  const { error: uploadError } = await withTimeout(
    supabase.storage.from(WARDROBE_BUCKET).upload(storagePath, blob, {
      contentType: mimeType,
      upsert: false,
    }),
    25000,
    'Supabase Storage görsel yükleme işlemi zaman aşımına uğradı (25 sn).'
  );

  if (uploadError) {
    throw new Error(
      `Supabase Storage ("${WARDROBE_BUCKET}") görsel yükleme hatası: ${uploadError.message}`
    );
  }

  const { data: signedData, error: signError } = await withTimeout(
    supabase.storage
      .from(WARDROBE_BUCKET)
      .createSignedUrl(storagePath, 60 * 60 * 12),
    12000,
    'Görsel imzalı URL oluşturma zaman aşımına uğradı.'
  ).catch(() => ({ data: null, error: new Error('timeout') }));

  if (signError || !signedData?.signedUrl) {
    return {
      storagePath,
      signedUrl: getPublicFallbackUrl(storagePath),
    };
  }

  return { storagePath, signedUrl: signedData.signedUrl };
}

export interface InsertWardrobeRecordInput {
  user_id: string;
  name: string;
  brand: string;
  category: GarmentCategory;
  color: string;
  hex_color: string;
  fit: string;
  collar_cut: string;
  size: string;
  barcode: string;
  price: number;
  image_url: string;
  status: GarmentStatus;
  product_url: string | null;
  needs_details: boolean;
  is_clean: boolean;
  wear_count: number;
}

/**
 * Yeni silüet kolonları (brand, collar_cut, size, barcode, needs_details) veritabanında
 * mevcutsa doğrudan yazar; henüz ALTER TABLE çalıştırılmamışsa aynı verileri güvenli
 * meta kaydıyla temel şemaya otomatik fallback yaparak hatasız kaydeder.
 */
export async function insertWardrobeItemSafe(
  input: InsertWardrobeRecordInput
): Promise<WardrobeItem> {
  const encodedMeta = encodeGarmentMeta({
    brand: input.brand,
    collar_cut: input.collar_cut,
    size: input.size,
    barcode: input.barcode,
    needs_details: input.needs_details,
  });

  const legacySilhouetteSummary =
    [input.brand, input.collar_cut, input.size ? `Beden ${input.size}` : '']
      .filter(Boolean)
      .join(' · ') || '-';

  const baseRow = {
    user_id: input.user_id,
    name: input.name,
    category: input.category,
    color: input.color,
    hex_color: input.hex_color,
    fit: input.fit,
    fabric: legacySilhouetteSummary,
    care_guide: encodedMeta,
    price: input.price,
    image_url: input.image_url,
    status: input.status,
    product_url: input.product_url,
    is_clean: input.is_clean,
    wear_count: input.wear_count,
  };

  if (silhouetteColumnsSupported !== false) {
    const extendedRow = {
      ...baseRow,
      brand: input.brand,
      collar_cut: input.collar_cut,
      size: input.size,
      barcode: input.barcode,
      needs_details: input.needs_details,
    };

    const { data, error } = await withTimeout(
      Promise.resolve(
        supabase.from('wardrobe_items').insert(extendedRow).select('*').single()
      ),
      20000,
      'Veritabanı kayıt işlemi zaman aşımına uğradı (20 sn).'
    );

    if (!error && data) {
      silhouetteColumnsSupported = true;
      return hydrateGarmentMetadata(data as WardrobeItem);
    }

    if (error && !isMissingColumnError(error.message, error.code)) {
      throw new Error(
        `Supabase veritabanı ("wardrobe_items") kayıt hatası: ${error.message}`
      );
    }

    silhouetteColumnsSupported = false;
  }

  const { data: fallbackData, error: fallbackError } = await withTimeout(
    Promise.resolve(
      supabase.from('wardrobe_items').insert(baseRow).select('*').single()
    ),
    20000,
    'Veritabanı kayıt işlemi zaman aşımına uğradı (20 sn).'
  );

  if (fallbackError || !fallbackData) {
    throw new Error(
      `Supabase veritabanı ("wardrobe_items") kayıt hatası: ${
        fallbackError?.message || 'Kayıt yanıtı alınamadı.'
      }`
    );
  }

  return hydrateGarmentMetadata({
    ...(fallbackData as WardrobeItem),
    brand: input.brand,
    collar_cut: input.collar_cut,
    size: input.size,
    barcode: input.barcode,
    needs_details: input.needs_details,
  });
}

export interface UpdateWardrobeRecordInput {
  name: string;
  brand: string;
  category: GarmentCategory;
  color: string;
  hex_color: string;
  fit: string;
  collar_cut: string;
  size: string;
  barcode: string;
  price: number;
  product_url: string | null;
  is_clean: boolean;
  needs_details: boolean;
}

export async function updateWardrobeItemSafe(
  id: string,
  input: UpdateWardrobeRecordInput
): Promise<void> {
  const encodedMeta = encodeGarmentMeta({
    brand: input.brand,
    collar_cut: input.collar_cut,
    size: input.size,
    barcode: input.barcode,
    needs_details: input.needs_details,
  });

  const legacySilhouetteSummary =
    [input.brand, input.collar_cut, input.size ? `Beden ${input.size}` : '']
      .filter(Boolean)
      .join(' · ') || '-';

  const basePatch: Record<string, unknown> = {
    name: input.name,
    category: input.category,
    color: input.color,
    hex_color: input.hex_color,
    fit: input.fit,
    fabric: legacySilhouetteSummary,
    care_guide: encodedMeta,
    price: input.price,
    product_url: input.product_url,
    is_clean: input.is_clean,
  };

  if (silhouetteColumnsSupported !== false) {
    const fullPatch = {
      ...basePatch,
      brand: input.brand,
      collar_cut: input.collar_cut,
      size: input.size,
      barcode: input.barcode,
      needs_details: input.needs_details,
    };

    const { error } = await withTimeout(
      Promise.resolve(
        supabase.from('wardrobe_items').update(fullPatch).eq('id', id)
      ),
      20000,
      'Veritabanı güncelleme işlemi zaman aşımına uğradı (20 sn).'
    );

    if (!error) {
      silhouetteColumnsSupported = true;
      return;
    }

    if (!isMissingColumnError(error.message, error.code)) {
      throw new Error(
        `Supabase veritabanı güncelleme hatası: ${error.message}`
      );
    }

    silhouetteColumnsSupported = false;
  }

  const { error: fallbackError } = await withTimeout(
    Promise.resolve(
      supabase.from('wardrobe_items').update(basePatch).eq('id', id)
    ),
    20000,
    'Veritabanı güncelleme işlemi zaman aşımına uğradı (20 sn).'
  );

  if (fallbackError) {
    throw new Error(
      `Supabase veritabanı güncelleme hatası: ${fallbackError.message}`
    );
  }
}

export async function fetchAllWardrobeData() {
  const [itemsRes, stylesRes, outfitsRes, plansRes] = await Promise.all([
    supabase
      .from('wardrobe_items')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase
      .from('custom_styles')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase
      .from('saved_outfits')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase
      .from('weekly_plans')
      .select('*')
      .order('plan_date', { ascending: true }),
  ]);

  if (itemsRes.error) {
    throw new Error(`wardrobe_items okuma hatası: ${itemsRes.error.message}`);
  }
  if (stylesRes.error) {
    throw new Error(`custom_styles okuma hatası: ${stylesRes.error.message}`);
  }
  if (outfitsRes.error) {
    throw new Error(`saved_outfits okuma hatası: ${outfitsRes.error.message}`);
  }
  if (plansRes.error) {
    throw new Error(`weekly_plans okuma hatası: ${plansRes.error.message}`);
  }

  const hydratedItems = await hydrateWardrobeImageUrls(
    (itemsRes.data || []) as WardrobeItem[]
  );

  return {
    items: hydratedItems,
    customStyles: (stylesRes.data || []) as CustomStyle[],
    savedOutfits: (outfitsRes.data || []) as SavedOutfit[],
    weeklyPlans: (plansRes.data || []) as WeeklyPlan[],
  };
}
