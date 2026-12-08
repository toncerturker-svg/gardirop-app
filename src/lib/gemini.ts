import { resolveColorAndHex } from './garmentMeta';
import { fetchWithTimeout } from './timeout';
import type {
  AnchorMatchOutfit,
  DailyForecast,
  GarmentCategory,
  GeneratedOutfitResult,
  LayeredOutfitAssignment,
  LayerRole,
  OutfitEvaluationResult,
  SmartSuitcaseResult,
  WardrobeGapAnalysisResult,
  WardrobeItem,
  WeatherCurrent,
  WishlistMatchResult,
} from '../types';

const GEMINI_TEXT_MODELS = [
  'gemini-2.5-flash',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
] as const;

/**
 * Tekli / yüksek kalite yüklemede birincil model gemini-3-pro-image -> yedek gemini-3.1-flash-image
 * Toplu / hızlı kuyruk modunda birincil model gemini-3.1-flash-image -> yedek gemini-3-pro-image
 */
const QUALITY_IMAGE_MODEL_CHAIN = [
  'gemini-3-pro-image',
  'gemini-3.1-flash-image',
] as const;

const FAST_IMAGE_MODEL_CHAIN = [
  'gemini-3.1-flash-image',
  'gemini-3-pro-image',
] as const;

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

let cachedActiveTextModel: string | null = null;
let bulkImageQuotaExhaustedReason: string | null = null;

export function resetBulkImageQuotaCircuit(): void {
  bulkImageQuotaExhaustedReason = null;
}

/**
 * KOŞULSUZ TOP-DOWN FLAT-LAY STÜDYO RE-STAGING TALİMATI
 * Arka plan silme/kesme değil; görseli 90° tepeden yeniden stüdyo kadrajlama standardı.
 */
export const TOP_DOWN_FLAT_LAY_RESTAGING_PROMPT = `TASK: Re-stage this clothing item into a pristine, luxury editorial e-commerce 90-DEGREE TOP-DOWN FLAT-LAY studio product photograph. Do NOT merely cut out or mask the existing photo — completely re-stage the garment's posture and perspective into a flat studio layout while keeping 100% faithful product identity.

1. CAMERA ANGLE & PLACEMENT:
- Strict 90-degree overhead bird's-eye view (orthographic top-down camera looking straight down).
- Lay the garment completely flat, centered, straight, and symmetrical on a smooth horizontal studio table. Eliminate all perspective tilt, camera angle distortion, and awkward foreshortening.

2. FORM & FOLDING GEOMETRY:
- Upperwear / Outerwear (t-shirts, polos, shirts, sweatshirts, hoodies, knitwear, jackets): Balance both shoulders evenly, align the torso straight vertically, unfold both sleeves cleanly and symmetrically outward at a natural slight angle (classic COS / SSENSE flat-lay retail presentation), lay the collar or hood neat and flat, and let any drawstrings hang naturally and symmetrically.
- Bottoms (trousers, jeans, shorts): Align the waistband straight horizontally and extend both legs flat, smooth, and parallel from hip to hem.
- Footwear / Accessories: Present in a clean, balanced editorial studio profile.
- Smooth out messy storage creases, crumples, and bed/hanger folds while keeping realistic fabric weight and natural seam structure.

3. COMPLETE ISOLATION & DE-CLUTTERING:
- Completely remove any human model or mannequin (head, face, neck, hands, arms, legs, skin).
- Remove any secondary outfit items visible in the source photo (e.g., if the main item is a top/jacket, remove the trousers/skirt; if trousers, remove the top/shoes).
- Remove all hangers, plastic tag loops, price tags, bedsheets, couches, floors, room clutter, and ALL mobile screenshot UI elements (phone status bar, clock, battery icons, store navigation buttons, heart/share icons, price banners, or overlaid text).

4. STUDIO SURFACE & LIGHTING:
- Place the garment on a solid, plain, matte warm off-white / ultra-light neutral studio surface (#F4F3EF).
- Render a very subtle, natural soft contact shadow directly underneath the garment edges so it sits grounded on the surface, with even, diffused softbox studio lighting, zero harsh flash glare, and zero jagged cutout edges.

5. 100% STRICT PRODUCT FIDELITY (ZERO HALLUCINATION):
- Preserve the EXACT original base color shade, melange heather grain, rib-knit / fleece / twill / wool weave texture, stripe spacing, chest or back graphic prints, typographic lettering (every single letter, font, and kerning 100% unchanged), brand logos, embroidery, zipper tape & teeth color, buttons, kangaroo or side pockets, and ribbed cuffs/hem without inventing, altering, or removing a single detail.`;

export const USER_STYLE_SYSTEM_PROFILE = `Kullanıcı 1.97 boyunda, 76 kilo, düzenli fitness yapan geniş omuzlu genç bir erkek. Genelde dökümlü/terzi kesim pantolonlar (örneğin 140'S yün, pileli veya düz paça), oversize/regular/boxy üstler, polo veya fermuarlı yakalar, bomber ceketler ve temiz sneakerlar (Air Force 1 veya Terrex tarzı) tercih ediyor.
KESİN KOMBİN VE KATMANLAMA KURALLARI:
1. Kombinleri zorunlu olarak 3 parçayla SINIRLAMA; hava sıcaklığına, gece-gündüz sıcaklık farkına, seçilen tarza ve mevcut temiz parçalara göre 2, 3, 4, 5 veya daha fazla parçalı katmanlı kombinler kur (örneğin kot pantolon + beyaz tişört + mavi sweatshirt + siyah ceket + sneaker).
2. Katmanları içten dışa mantıklı giyim sırasıyla kur: TEMEL KATMAN -> ARA KATMAN -> DIŞ KATMAN -> ALT GİYİM -> AYAKKABI -> AKSESUAR.
3. STİL, KALIP VE YAKA ÇAKIŞMASINI ENGELLE: Terzi kesim / pileli pantolonlar ile uyumsuz sportif/teknik parçaları zorla eşleştirme. Üst üste uyumsuz yakaları (ör. kapüşonlu üstüne dar polo yaka) çakıştırma. Dolapta stile uygun dış katman yoksa SIRF KATMAN TAMAMLAMAK İÇİN UYUMSUZ DIŞ GİYİM EKLEME.
4. Kullanıcının 1.97m uzun gövde-bacak oranını ve geniş omuz proporsiyonunu dengele; alternatif varsa son 10 günde giyilen (last_worn_at) parçaları tekrar etme ve SADECE kullanıcının veritabanındaki status='owned' VE is_clean=true (temiz) olan parçalarını kullan.
5. Yanıtlarında kesinlikle emoji kullanma; SSENSE ve COS editoryal moda diliyle net, rafine Türkçe metinler üret.`;

const VALID_CATEGORIES: GarmentCategory[] = [
  'Üst Giyim',
  'Alt Giyim',
  'Dış Giyim',
  'Ayakkabı',
  'Aksesuar',
];

const LAYER_ROLE_ORDER: Record<LayerRole, number> = {
  'TEMEL KATMAN': 1,
  'ARA KATMAN': 2,
  'DIŞ KATMAN': 3,
  'ALT GİYİM': 4,
  AYAKKABI: 5,
  AKSESUAR: 6,
};

function getConfiguredGeminiApiKey(): string {
  const raw = (
    import.meta.env.VITE_GEMINI_API_KEY as string | undefined
  )?.trim();
  if (!raw || raw.includes('YOUR_GEMINI_API_KEY')) {
    throw new Error(
      'VITE_GEMINI_API_KEY tanımlı değil. Lütfen .env.local dosyanızda API anahtarınızın bulunduğundan emin olun.'
    );
  }
  return raw;
}

interface InlineImageWire {
  mimeType?: string;
  mime_type?: string;
  data?: string;
}

interface GeminiPart {
  text?: string;
  thought?: boolean;
  inlineData?: InlineImageWire;
  inline_data?: InlineImageWire;
}

interface GeminiApiErrorPayload {
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

interface GroundingChunk {
  web?: {
    uri?: string;
    title?: string;
  };
}

interface GeminiApiResponsePayload {
  candidates?: {
    finishReason?: string;
    content?: {
      parts?: GeminiPart[];
    };
    groundingMetadata?: {
      groundingChunks?: GroundingChunk[];
    };
  }[];
  promptFeedback?: {
    blockReason?: string;
  };
}

function formatReadableGeminiError(status: number, rawMessage: string): string {
  const msg = rawMessage.trim();
  const lower = msg.toLowerCase();

  if (status === 400 && lower.includes('api key not valid')) {
    return 'Gemini API anahtarı geçersiz (HTTP 400). .env.local içindeki VITE_GEMINI_API_KEY değerini kontrol edin.';
  }
  if (status === 401 || status === 403) {
    return `HTTP ${status} Yetki Hatası: ${
      msg ? msg.slice(0, 140) : 'API anahtarının erişim izni yok.'
    }`;
  }
  if (status === 429) {
    return `HTTP 429 Kota / Plan Limiti Aşıldı${
      msg ? ` (${msg.slice(0, 130)})` : ''
    }`;
  }
  if (status === 503 || status === 502 || status === 504) {
    return `HTTP ${status} Servis Yoğunluğu`;
  }
  return `HTTP ${status}${msg ? `: ${msg.slice(0, 140)}` : ''}`;
}

function base64ToValidatedImageBlob(
  base64: string,
  mimeType = 'image/png'
): Blob | null {
  const cleaned = base64.replace(/\s+/g, '');
  if (cleaned.length < 256) return null;

  try {
    const binary = atob(cleaned);
    const len = binary.length;
    if (len < 180) return null;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mimeType || 'image/png' });
  } catch {
    return null;
  }
}

export interface StudioFlatLayAttempt {
  blob: Blob | null;
  modelUsed: string | null;
  errorReason: string | null;
}

/**
 * Koşulsuz Top-Down Flat-Lay Stüdyo Görseli Üretici:
 * - Tekil modda (mode='quality'): gemini-3-pro-image -> gemini-3.1-flash-image zincirini çalıştırır.
 * - Toplu modda (mode='fast'): gemini-3.1-flash-image -> gemini-3-pro-image zincirini çalıştırır.
 * - responseModalities: ["IMAGE", "TEXT"] ile görsel parçasını ister ve dönen base64/inlineData verisini doğrular.
 * - Her iki model de başarısız olursa "Gemini Flat-Lay üretimi başarısız: [hata nedeni] — yedek arka plan temizliği uygulandı"
 *   mesajını üretir.
 */
export async function transformToStudioFlatLayWithGemini(
  base64Image: string,
  mimeType = 'image/png',
  options?: {
    mode?: 'quality' | 'fast';
    signal?: AbortSignal;
    onModelTry?: (modelName: string) => void;
  }
): Promise<StudioFlatLayAttempt> {
  const isFastBulk = options?.mode === 'fast';

  if (isFastBulk && bulkImageQuotaExhaustedReason) {
    return {
      blob: null,
      modelUsed: null,
      errorReason: `Gemini Flat-Lay üretimi başarısız: ${bulkImageQuotaExhaustedReason} — yedek arka plan temizliği uygulandı`,
    };
  }

  let apiKey: string;
  try {
    apiKey = getConfiguredGeminiApiKey();
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'VITE_GEMINI_API_KEY tanımlı değil';
    return {
      blob: null,
      modelUsed: null,
      errorReason: `Gemini Flat-Lay üretimi başarısız: ${msg} — yedek arka plan temizliği uygulandı`,
    };
  }

  const modelChain = isFastBulk
    ? FAST_IMAGE_MODEL_CHAIN
    : QUALITY_IMAGE_MODEL_CHAIN;

  const body = JSON.stringify({
    contents: [
      {
        role: 'user',
        parts: [
          { text: TOP_DOWN_FLAT_LAY_RESTAGING_PROMPT },
          {
            inlineData: {
              mimeType,
              data: base64Image,
            },
          },
        ],
      },
    ],
    generationConfig: {
      responseModalities: ['IMAGE', 'TEXT'],
    },
  });

  const modelErrors: string[] = [];
  let allFailedWith429 = true;

  for (const modelName of modelChain) {
    if (options?.signal?.aborted) {
      throw new Error('İşlem kullanıcı tarafından iptal edildi.');
    }

    options?.onModelTry?.(modelName);

    try {
      const response = await fetchWithTimeout(
        `${GEMINI_API_BASE}/${modelName}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body,
        },
        20000,
        `${modelName} 20 sn zaman aşımı`,
        options?.signal
      );

      if (!response.ok) {
        if (response.status !== 429) {
          allFailedWith429 = false;
        }
        let errText = '';
        try {
          const errJson = (await response.json()) as GeminiApiErrorPayload;
          errText = errJson?.error?.message || '';
        } catch {
          errText = await response.text().catch(() => '');
        }

        modelErrors.push(
          `${modelName} (${formatReadableGeminiError(response.status, errText)})`
        );
        // Birincil model hata/kota verdiyse zincirdeki ikinci güncel Gemini görsel modelini dene
        continue;
      }

      allFailedWith429 = false;
      const payload = (await response.json()) as GeminiApiResponsePayload;

      if (payload.promptFeedback?.blockReason) {
        modelErrors.push(
          `${modelName} (Güvenlik filtresi: ${payload.promptFeedback.blockReason})`
        );
        continue;
      }

      const parts = payload.candidates?.[0]?.content?.parts || [];
      let validatedBlob: Blob | null = null;

      for (const part of parts) {
        const inline = part.inlineData || part.inline_data;
        if (inline && typeof inline.data === 'string' && inline.data.length > 256) {
          const detectedMime =
            inline.mimeType || inline.mime_type || 'image/png';
          validatedBlob = base64ToValidatedImageBlob(inline.data, detectedMime);
          if (validatedBlob) break;
        }
      }

      if (validatedBlob) {
        bulkImageQuotaExhaustedReason = null;
        return {
          blob: validatedBlob,
          modelUsed: modelName,
          errorReason: null,
        };
      }

      modelErrors.push(`${modelName} (Yanıtta geçerli inlineData görseli dönmedi)`);
    } catch (err) {
      if (options?.signal?.aborted) {
        throw err;
      }
      allFailedWith429 = false;
      modelErrors.push(
        `${modelName} (${
          err instanceof Error ? err.message : 'Bağlantı zaman aşımı'
        })`
      );
    }
  }

  const combinedReason =
    modelErrors.join(' | ') || 'Görsel modelleri yanıt döndürmedi';

  if (isFastBulk && allFailedWith429 && modelErrors.length > 0) {
    bulkImageQuotaExhaustedReason = combinedReason;
  }

  return {
    blob: null,
    modelUsed: null,
    errorReason: `Gemini Flat-Lay üretimi başarısız: ${combinedReason} — yedek arka plan temizliği uygulandı`,
  };
}

/**
 * Hem "AQ." ön ekli hem de "AIza" ön ekli Gemini anahtarlarını doğrudan
 * generativelanguage.googleapis.com üzerinden 18 sn zaman aşımı korumasıyla çalıştırır.
 */
async function requestGeminiContent(params: {
  parts: GeminiPart[];
  temperature?: number;
  systemInstruction?: string;
  useGoogleSearch?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<{ text: string; groundingUrls: string[] }> {
  const apiKey = getConfiguredGeminiApiKey();

  const candidateModels: string[] = cachedActiveTextModel
    ? [
        cachedActiveTextModel,
        ...GEMINI_TEXT_MODELS.filter((m) => m !== cachedActiveTextModel),
      ]
    : [...GEMINI_TEXT_MODELS];

  const requestBody: Record<string, unknown> = {
    ...(params.systemInstruction
      ? {
          systemInstruction: {
            parts: [{ text: params.systemInstruction }],
          },
        }
      : {}),
    contents: [
      {
        role: 'user',
        parts: params.parts,
      },
    ],
    generationConfig: params.useGoogleSearch
      ? {
          temperature: params.temperature ?? 0.15,
        }
      : {
          temperature: params.temperature ?? 0.3,
          responseMimeType: 'application/json',
        },
    ...(params.useGoogleSearch ? { tools: [{ google_search: {} }] } : {}),
  };

  let lastErrorMessage = 'Gemini API yanıt vermedi.';
  const perCallTimeout = params.timeoutMs ?? 18000;

  for (const modelName of candidateModels) {
    if (params.signal?.aborted) {
      throw new Error('İşlem kullanıcı tarafından iptal edildi.');
    }

    const endpoint = `${GEMINI_API_BASE}/${modelName}:generateContent`;

    let response: Response;
    try {
      response = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(requestBody),
        },
        perCallTimeout,
        `Gemini API (${modelName}) ${Math.round(
          perCallTimeout / 1000
        )} sn içinde yanıt vermedi.`,
        params.signal
      );
    } catch (networkErr) {
      throw new Error(
        networkErr instanceof Error
          ? networkErr.message
          : 'Gemini API ağ bağlantı veya zaman aşımı hatası.'
      );
    }

    if (!response.ok) {
      let apiMsg = '';
      try {
        const errJson = (await response.json()) as GeminiApiErrorPayload;
        apiMsg = errJson?.error?.message || '';
      } catch {
        apiMsg = await response.text().catch(() => '');
      }

      lastErrorMessage = formatReadableGeminiError(response.status, apiMsg);

      if (
        response.status === 404 ||
        response.status === 503 ||
        response.status === 429
      ) {
        if (cachedActiveTextModel === modelName) {
          cachedActiveTextModel = null;
        }
        continue;
      }

      throw new Error(lastErrorMessage);
    }

    const payload = (await response.json()) as GeminiApiResponsePayload;

    if (payload.promptFeedback?.blockReason) {
      throw new Error(
        `Gemini güvenlik filtresi isteği durdurdu (${payload.promptFeedback.blockReason}).`
      );
    }

    const candidate = payload.candidates?.[0];
    const responseParts = candidate?.content?.parts || [];
    const combinedText = responseParts
      .filter((p) => !p.thought && typeof p.text === 'string')
      .map((p) => p.text)
      .join('')
      .trim();

    const groundingUrls = (
      candidate?.groundingMetadata?.groundingChunks || []
    )
      .map((c) => c.web?.uri?.trim() || '')
      .filter((u) => u.startsWith('http://') || u.startsWith('https://'));

    if (!combinedText) {
      throw new Error(
        'Gemini API boş metin yanıtı döndürdü. Lütfen isteğinizi tekrar deneyin.'
      );
    }

    cachedActiveTextModel = modelName;
    return { text: combinedText, groundingUrls };
  }

  throw new Error(lastErrorMessage);
}

async function requestGeminiJson(params: {
  parts: GeminiPart[];
  temperature?: number;
  systemInstruction?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<string> {
  const res = await requestGeminiContent(params);
  return res.text;
}

function normalizeCategory(raw: string | undefined): GarmentCategory {
  if (!raw) return 'Üst Giyim';
  const exact = VALID_CATEGORIES.find(
    (c) => c.toLowerCase() === raw.trim().toLowerCase()
  );
  if (exact) return exact;

  const lower = raw.toLowerCase();
  if (
    lower.includes('pantolon') ||
    lower.includes('jean') ||
    lower.includes('denim') ||
    lower.includes('şort') ||
    lower.includes('trouser') ||
    lower.includes('alt')
  ) {
    return 'Alt Giyim';
  }
  if (
    lower.includes('ceket') ||
    lower.includes('kaban') ||
    lower.includes('mont') ||
    lower.includes('bomber') ||
    lower.includes('trençkot') ||
    lower.includes('coat') ||
    lower.includes('jacket') ||
    lower.includes('dış')
  ) {
    return 'Dış Giyim';
  }
  if (
    lower.includes('ayakkabı') ||
    lower.includes('sneaker') ||
    lower.includes('bot') ||
    lower.includes('loafer')
  ) {
    return 'Ayakkabı';
  }
  if (
    lower.includes('aksesuar') ||
    lower.includes('çanta') ||
    lower.includes('kemer') ||
    lower.includes('şapka') ||
    lower.includes('saat') ||
    lower.includes('atkı')
  ) {
    return 'Aksesuar';
  }
  return 'Üst Giyim';
}

function normalizeLayerRole(
  rawRole: string | undefined,
  fallbackCategory: GarmentCategory,
  upperIndex: number
): LayerRole {
  const upper = (rawRole || '').trim().toUpperCase();
  if (upper.includes('TEMEL')) return 'TEMEL KATMAN';
  if (upper.includes('ARA')) return 'ARA KATMAN';
  if (upper.includes('DIŞ') || upper.includes('DIS')) return 'DIŞ KATMAN';
  if (upper.includes('ALT')) return 'ALT GİYİM';
  if (upper.includes('AYAK')) return 'AYAKKABI';
  if (upper.includes('AKSES')) return 'AKSESUAR';

  if (fallbackCategory === 'Alt Giyim') return 'ALT GİYİM';
  if (fallbackCategory === 'Dış Giyim') return 'DIŞ KATMAN';
  if (fallbackCategory === 'Ayakkabı') return 'AYAKKABI';
  if (fallbackCategory === 'Aksesuar') return 'AKSESUAR';
  return upperIndex === 0 ? 'TEMEL KATMAN' : 'ARA KATMAN';
}

function stripEmojis(input: string): string {
  return input
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function parseJsonResponse<T>(rawText: string | undefined): T {
  if (!rawText || !rawText.trim()) {
    throw new Error('Yapay zeka boş yanıt döndürdü.');
  }
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        // Aşağıdaki hataya düş
      }
    }
    throw new Error(
      'Yapay zeka yanıtı beklenen JSON biçiminde okunamadı. Lütfen tekrar deneyin.'
    );
  }
}

function inferBrandHintFromCodes(
  eanBarcode: string,
  modelCode: string
): string {
  const ean = eanBarcode.replace(/\s+/g, '');
  const model = modelCode.trim().toUpperCase();

  if (
    /^[A-Z]\d{4}A[XZ]$/i.test(model) ||
    ean.startsWith('868458') ||
    ean.startsWith('868193')
  ) {
    return 'DeFacto';
  }
  if (
    /^[WS]\d[A-Z0-9]{4,}Z\d$/i.test(model) ||
    ean.startsWith('868138') ||
    ean.startsWith('8682')
  ) {
    return 'LC Waikiki';
  }
  if (ean.startsWith('8698') || /^0\d{4,6}-\d{4,5}$/.test(model)) {
    return 'Mavi';
  }
  if (/^\d{4}\/\d{3}$/.test(model)) {
    return 'Zara';
  }
  return '';
}

function serializeItemsForPrompt(items: WardrobeItem[]) {
  return items.map((item) => ({
    id: item.id,
    name: item.name,
    brand: item.brand || '',
    category: item.category,
    fit: item.fit,
    collar_cut: item.collar_cut || '',
    size: item.size || '',
    color: item.color,
    hex_color: item.hex_color,
    wear_count: item.wear_count,
    last_worn_at: item.last_worn_at,
    price: item.price,
  }));
}

export interface VisionGarmentTagging {
  name: string;
  brand: string;
  category: GarmentCategory;
  color: string;
  hex_color: string;
  fit: string;
  collar_cut: string;
  size: string;
}

/**
 * 1. Kıyafet Görselinden Silüet, Yaka/Kesim, Kalıp ve Gerçek Renk Etiketleme
 */
export async function analyzeGarmentImageWithGemini(
  base64Png: string,
  measuredHex: string,
  signal?: AbortSignal
): Promise<VisionGarmentTagging> {
  const prompt = `Bu kıyafet/ürün görselini incele. Kıyafetin merkez bölgesinden ölçülen HEX rengi: ${measuredHex}.
ÖNEMLİ RENK KURALI: Asla ezbere "Mat Siyah" veya "#1F1F1F" yazma! Kıyafet ekru, kırık beyaz, beyaz, melanj gri, taş rengi, çizgili veya açık mavi ise gerçek rengini ve gerçek HEX kodunu döndür (ör. Ekru #EAE5D9, Melanj Gri #A3A5A8, Kırık Beyaz #F2EFE6).
Kesinlikle emoji kullanmadan aşağıdaki JSON yapısında Türkçe döndür:
{
  "name": "Kısa ve net parça adı (ör. Ekru Polo Yaka Triko Tişört, Melanj Gri Yarım Fermuarlı Sweatshirt)",
  "brand": "Görselde veya iç etikette okunabiliyorsa marka adı, okunmuyorsa boş string",
  "category": "Üst Giyim | Alt Giyim | Dış Giyim | Ayakkabı | Aksesuar",
  "fit": "Regular | Oversize | Relaxed | Baggy | Tailored | Boxy | Slim | Cropped",
  "collar_cut": "Yaka veya paça/kesim detayı (ör. Polo Yaka, Fermuarlı Yaka, Bisiklet Yaka, Kapüşonlu, Gömlek Yaka, Düz Paça, Geniş Paça, Pileli)",
  "size": "Görselde beden etiketi görünüyorsa beden (ör. L, M), görünmüyorsa boş string",
  "color": "Gerçek Türkçe renk adı (ör. Ekru, Melanj Gri, Kırık Beyaz, Lacivert, Antrasit)",
  "hex_color": "#RRGGBB"
}`;

  const rawJson = await requestGeminiJson({
    parts: [
      { text: prompt },
      {
        inlineData: {
          mimeType: 'image/png',
          data: base64Png,
        },
      },
    ],
    temperature: 0.2,
    systemInstruction: USER_STYLE_SYSTEM_PROFILE,
    signal,
    timeoutMs: 16000,
  });

  const parsed = parseJsonResponse<Partial<VisionGarmentTagging>>(rawJson);
  const resolvedColor = resolveColorAndHex({
    colorName: parsed.color,
    hexCandidate: parsed.hex_color,
    measuredHex,
  });

  return {
    name: stripEmojis(parsed.name || 'Yeni Gardırop Parçası'),
    brand: stripEmojis(parsed.brand || ''),
    category: normalizeCategory(parsed.category),
    color: stripEmojis(resolvedColor.colorName),
    hex_color: resolvedColor.hex,
    fit: stripEmojis(parsed.fit || 'Regular'),
    collar_cut: stripEmojis(parsed.collar_cut || ''),
    size: stripEmojis(parsed.size || ''),
  };
}

export interface LabelOcrReadout {
  eanBarcode: string;
  modelCode: string;
  colorCode: string;
  printedColorName: string;
  size: string;
  brand: string;
  printedTitleOrCut: string;
  combinedBarcodeLabel: string;
}

export interface BarcodeLabelLookupResult {
  ocr: LabelOcrReadout;
  foundOnline: boolean;
  sourceUrl: string;
  name: string;
  brand: string;
  category: GarmentCategory;
  fit: string;
  collar_cut: string;
  size: string;
  color: string;
  hex_color: string;
  price: number;
  searchWarning: string | null;
}

/**
 * 2. BARKOD / ETİKET İLE BİLGİ, LİNK VE GERÇEK HEX ÇIKARMA
 * - Etiketten EAN barkod, model kodu (örn. G7699AX), renk kodu (örn. ER103, GR360),
 *   renk adı (Ecru, Grey) ve beden (SIZE: L, M) okur (15 sn timeout).
 * - Google Search grounding ile ürün linkini (sourceUrl) ve künyeyi arar (16 sn timeout).
 * - Dış sitelerden görsel kazımaz; bulunamazsa açıkça kullanıcı fotoğrafı yüklemeye yönlendirir.
 */
export async function scanBarcodeLabelAndLookupProduct(
  labelBase64: string,
  mimeType = 'image/png',
  onStage?: (stage: string) => void,
  signal?: AbortSignal
): Promise<BarcodeLabelLookupResult> {
  onStage?.('ETİKET ÜZERİNDEKİ BARKOD, MODEL KODU VE BEDEN OKUNUYOR...');

  const ocrPrompt = `Bu kıyafet karton etiketi / barkod / iç etiket fotoğrafındaki tüm kodları ve metinleri dikkatle oku.
Örnek etiket formatları:
- EAN/UPC barkod numarası: "8684582707704" gibi 8-14 haneli rakam dizisi
- Model / Ürün kodu: "G7699AX", "V5306AZ", "1234/567" vb.
- Renk kodu: "ER103", "GR360", "BK81", "NV24" vb.
- Renk adı: "Ecru", "Grey", "Black", "Navy", "Ekru", "Gri" vb.
- Beden (Size): "XS", "S", "M", "L", "XL", "XXL", "32/34", "42" vb.
- Marka adı: Etikette yazan marka (veya logo)
- Ürün tipi / kesim ipucu: Etikette yazıyorsa "Polo", "Regular Fit", "Oversize", "Sweatshirt", "Knitwear" vb.

Bulunamayan alanlar için boş string "" döndür. Kesinlikle uydurma kod yazma ve emoji kullanma.
JSON Şeması:
{
  "eanBarcode": "",
  "modelCode": "",
  "colorCode": "",
  "printedColorName": "",
  "size": "",
  "brand": "",
  "printedTitleOrCut": ""
}`;

  const ocrRaw = await requestGeminiJson({
    parts: [
      { text: ocrPrompt },
      {
        inlineData: {
          mimeType,
          data: labelBase64,
        },
      },
    ],
    temperature: 0.1,
    signal,
    timeoutMs: 15000,
  });

  const parsedOcr = parseJsonResponse<Partial<LabelOcrReadout>>(ocrRaw);
  const eanBarcode = stripEmojis(parsedOcr.eanBarcode || '');
  const modelCode = stripEmojis(parsedOcr.modelCode || '').toUpperCase();
  const colorCode = stripEmojis(parsedOcr.colorCode || '').toUpperCase();
  const printedColorName = stripEmojis(parsedOcr.printedColorName || '');
  const size = stripEmojis(parsedOcr.size || '').toUpperCase();
  const inferredBrand =
    stripEmojis(parsedOcr.brand || '') ||
    inferBrandHintFromCodes(eanBarcode, modelCode);
  const printedTitleOrCut = stripEmojis(parsedOcr.printedTitleOrCut || '');

  const codeParts = [
    eanBarcode,
    [modelCode, colorCode].filter(Boolean).join(' / '),
  ].filter(Boolean);
  const combinedBarcodeLabel = codeParts.join(' · ');

  const ocr: LabelOcrReadout = {
    eanBarcode,
    modelCode,
    colorCode,
    printedColorName,
    size,
    brand: inferredBrand,
    printedTitleOrCut,
    combinedBarcodeLabel,
  };

  const initialColor = resolveColorAndHex({
    colorName: printedColorName,
    colorCode,
  });

  if (!eanBarcode && !modelCode) {
    return {
      ocr,
      foundOnline: false,
      sourceUrl: '',
      name: printedTitleOrCut || '',
      brand: inferredBrand,
      category: normalizeCategory(printedTitleOrCut),
      fit: 'Regular',
      collar_cut: '',
      size,
      color: initialColor.colorName,
      hex_color: initialColor.hex,
      price: 0,
      searchWarning:
        'Etiket üzerinde okunabilir barkod/model kodu bulunamadı; okunan diğer bilgiler aktarıldı.',
    };
  }

  onStage?.(
    `GOOGLE SEARCH İLE ÜRÜN LİNKİ ARANIYOR (${[
      inferredBrand,
      modelCode,
      colorCode,
      eanBarcode,
    ]
      .filter(Boolean)
      .join(' ')})...`
  );

  let foundSourceUrl = '';
  let foundName = '';
  let foundBrand = inferredBrand;
  let foundCategory: GarmentCategory = normalizeCategory(printedTitleOrCut);
  let foundFit = 'Regular';
  let foundCollarCut = '';
  let foundColorName = printedColorName;
  let foundHexCandidate = '';
  let foundPrice = 0;
  let searchWarning: string | null = null;

  try {
    const searchQueryTerms = [
      inferredBrand,
      modelCode,
      colorCode,
      eanBarcode,
      printedColorName,
    ]
      .filter(Boolean)
      .join(' ');

    const searchPrompt = `Google Search kullanarak şu barkod / model koduna sahip giyim ürününün web sayfası linkini (sourceUrl) ve ürün bilgilerini bul:
Arama Sorgusu: ${searchQueryTerms}
Barkod (EAN): ${eanBarcode || 'Yok'}
Model Kodu: ${modelCode || 'Yok'}
Renk Kodu: ${colorCode || 'Yok'}
Etiketteki Renk: ${printedColorName || 'Yok'}
Tahmini Marka: ${inferredBrand || 'Bilinmiyor'}

Ürünü web sonuçlarında bulursan gerçek ürün sayfasının tam URL'sini (sourceUrl), ürün adını, markasını, kategorisini, kalıbını (Regular, Oversize, Relaxed, Baggy, Tailored, Boxy, Slim, Cropped), yaka/kesim detayını (Polo Yaka, Fermuarlı Yaka, Bisiklet Yaka, Kapüşonlu, Gömlek Yaka, Düz Paça vb.) ve gerçek renk/HEX kodunu (ör. Ecru -> Ekru #EAE5D9, Grey -> Melanj Gri #A3A5A8; asla ezbere Mat Siyah/#1F1F1F yazma) çıkar.
Bulamazsan uydurma link yazma; found: false ve sourceUrl: "" döndür.
SADECE geçerli bir JSON nesnesi olarak yanıt ver (emoji kullanma):
{
  "found": true,
  "sourceUrl": "https://...",
  "name": "Ürün adı",
  "brand": "Marka",
  "category": "Üst Giyim | Alt Giyim | Dış Giyim | Ayakkabı | Aksesuar",
  "fit": "Regular",
  "collar_cut": "Polo Yaka",
  "color": "Ekru",
  "hex_color": "#EAE5D9",
  "price": 0
}`;

    const groundedRes = await requestGeminiContent({
      parts: [{ text: searchPrompt }],
      temperature: 0.1,
      useGoogleSearch: true,
      signal,
      timeoutMs: 16000,
    });

    interface GroundedProductPayload {
      found?: boolean;
      sourceUrl?: string;
      name?: string;
      brand?: string;
      category?: string;
      fit?: string;
      collar_cut?: string;
      color?: string;
      hex_color?: string;
      price?: number;
    }

    const parsedSearch = parseJsonResponse<GroundedProductPayload>(
      groundedRes.text
    );

    const candidateUrl = (parsedSearch.sourceUrl || '').trim();
    const firstGroundedUrl = groundedRes.groundingUrls[0] || '';

    if (
      candidateUrl.startsWith('http://') ||
      candidateUrl.startsWith('https://')
    ) {
      foundSourceUrl = candidateUrl;
    } else if (parsedSearch.found && firstGroundedUrl) {
      foundSourceUrl = firstGroundedUrl;
    }

    if (parsedSearch.name) foundName = stripEmojis(parsedSearch.name);
    if (parsedSearch.brand) foundBrand = stripEmojis(parsedSearch.brand);
    if (parsedSearch.category) {
      foundCategory = normalizeCategory(parsedSearch.category);
    }
    if (parsedSearch.fit) foundFit = stripEmojis(parsedSearch.fit);
    if (parsedSearch.collar_cut) {
      foundCollarCut = stripEmojis(parsedSearch.collar_cut);
    }
    if (parsedSearch.color) foundColorName = stripEmojis(parsedSearch.color);
    if (parsedSearch.hex_color) foundHexCandidate = parsedSearch.hex_color;
    if (Number(parsedSearch.price) > 0) {
      foundPrice = Number(parsedSearch.price);
    }
  } catch (searchErr) {
    if (signal?.aborted) throw searchErr;
    searchWarning =
      searchErr instanceof Error
        ? `Web araması tamamlanamadı: ${searchErr.message}`
        : 'Google Search ürün araması zaman aşımına uğradı.';
  }

  const finalColor = resolveColorAndHex({
    colorName: foundColorName || printedColorName,
    colorCode,
    hexCandidate: foundHexCandidate,
  });

  const fallbackConstructedName = [
    foundBrand,
    finalColor.colorName !== 'Belirsiz Ton' ? finalColor.colorName : '',
    foundCollarCut || printedTitleOrCut || modelCode,
  ]
    .filter(Boolean)
    .join(' ')
    .trim();

  return {
    ocr,
    foundOnline: Boolean(foundSourceUrl),
    sourceUrl: foundSourceUrl,
    name:
      foundName ||
      fallbackConstructedName ||
      `Model ${modelCode || eanBarcode}`,
    brand: foundBrand,
    category: foundCategory,
    fit: foundFit || 'Regular',
    collar_cut: foundCollarCut,
    size,
    color: finalColor.colorName,
    hex_color: finalColor.hex,
    price: foundPrice,
    searchWarning,
  };
}

export interface ParsedWishlistProduct {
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
}

/**
 * 3. Jina Reader üzerinden çekilen e-ticaret sayfasından sadeleştirilmiş ürün künyesi çıkarma
 */
export async function extractProductFromUrlMarkdown(
  sourceUrl: string,
  pageMarkdown: string,
  signal?: AbortSignal
): Promise<ParsedWishlistProduct> {
  const prompt = `Kaynak URL: ${sourceUrl}
Aşağıdaki e-ticaret ürün sayfası metninden ürün künyesini çıkar.
- Görsel URL olarak sayfadaki ana ürün fotoğrafının tam https bağlantısını seç (bulunamazsa "").
- Renk ve HEX kodunda ürünün gerçek rengini kullan (ör. Ekru -> #EAE5D9, Melanj Gri -> #A3A5A8, Kırık Beyaz -> #F2EFE6); asla ezbere siyah/#1F1F1F yazma.
- Kesinlikle emoji kullanma.

JSON Şeması:
{
  "name": "Ürün adı",
  "brand": "Marka adı",
  "category": "Üst Giyim | Alt Giyim | Dış Giyim | Ayakkabı | Aksesuar",
  "fit": "Regular | Oversize | Relaxed | Baggy | Tailored | Boxy | Slim | Cropped",
  "collar_cut": "Polo Yaka | Fermuarlı Yaka | Bisiklet Yaka | Kapüşonlu | Gömlek Yaka | Düz Paça | Geniş Paça vb.",
  "size": "Sayfada seçili/varsayılan beden varsa, yoksa boş string",
  "barcode": "Sayfada ürün/model/renk kodu varsa (ör. G7699AX / ER103), yoksa boş string",
  "color": "Gerçek Türkçe renk adı",
  "hex_color": "#RRGGBB",
  "price": 0,
  "image_url": "https://..."
}

Sayfa İçeriği:
${pageMarkdown}`;

  const rawJson = await requestGeminiJson({
    parts: [{ text: prompt }],
    temperature: 0.2,
    systemInstruction: USER_STYLE_SYSTEM_PROFILE,
    signal,
    timeoutMs: 16000,
  });

  const parsed = parseJsonResponse<Partial<ParsedWishlistProduct>>(rawJson);
  const resolvedColor = resolveColorAndHex({
    colorName: parsed.color,
    colorCode: parsed.barcode,
    hexCandidate: parsed.hex_color,
  });

  return {
    name: stripEmojis(parsed.name || 'Ürün Kaydı'),
    brand: stripEmojis(parsed.brand || ''),
    category: normalizeCategory(parsed.category),
    color: stripEmojis(resolvedColor.colorName),
    hex_color: resolvedColor.hex,
    fit: stripEmojis(parsed.fit || 'Regular'),
    collar_cut: stripEmojis(parsed.collar_cut || ''),
    size: stripEmojis(parsed.size || ''),
    barcode: stripEmojis(parsed.barcode || ''),
    price: Number.isFinite(Number(parsed.price))
      ? Math.max(0, Number(parsed.price))
      : 0,
    image_url: (parsed.image_url || '').trim(),
  };
}

export const extractWishlistItemFromPage = extractProductFromUrlMarkdown;

interface RawLayeredPiece {
  item_id?: string;
  id?: string;
  layer_role?: string;
}

interface RawGeneratedOutfit {
  title?: string;
  selected_item_ids?: string[];
  layered_items?: RawLayeredPiece[];
  rationale_note?: string;
  harmony_note?: string;
  layering_note?: string;
  proportion_note?: string;
}

function resolveAndSortLayeredItems(
  rawOutfit: RawGeneratedOutfit,
  eligibleItems: WardrobeItem[]
): LayeredOutfitAssignment[] {
  const byId = new Map(eligibleItems.map((i) => [i.id, i]));
  const byName = new Map(
    eligibleItems.map((i) => [i.name.trim().toLowerCase(), i])
  );

  const rawEntries: { ref: string; role?: string }[] = [];

  if (
    Array.isArray(rawOutfit.layered_items) &&
    rawOutfit.layered_items.length > 0
  ) {
    for (const entry of rawOutfit.layered_items) {
      const ref = String(entry.item_id || entry.id || '').trim();
      if (ref) {
        rawEntries.push({ ref, role: entry.layer_role });
      }
    }
  }

  if (Array.isArray(rawOutfit.selected_item_ids)) {
    for (const idRef of rawOutfit.selected_item_ids) {
      const ref = String(idRef || '').trim();
      if (ref && !rawEntries.some((e) => e.ref === ref)) {
        rawEntries.push({ ref });
      }
    }
  }

  const assignments: LayeredOutfitAssignment[] = [];
  const seenIds = new Set<string>();
  let upperCounter = 0;

  for (const entry of rawEntries) {
    const item = byId.get(entry.ref) || byName.get(entry.ref.toLowerCase());
    if (!item || seenIds.has(item.id)) continue;
    seenIds.add(item.id);

    const role = normalizeLayerRole(
      entry.role,
      item.category,
      item.category === 'Üst Giyim' ? upperCounter++ : 0
    );

    assignments.push({
      item_id: item.id,
      layer_role: role,
      order: LAYER_ROLE_ORDER[role] * 10 + assignments.length,
    });
  }

  assignments.sort((a, b) => a.order - b.order);
  return assignments.map((a, idx) => ({ ...a, order: idx + 1 }));
}

function formatWeatherContextForPrompt(
  weather: WeatherCurrent | null,
  locationLabel: string
): string {
  if (!weather) {
    return `Konum: ${locationLabel} (Anlık hava verisi alınamadı, mevsimsel dengeli katmanlama kur)`;
  }
  const hourlyLine =
    weather.hourlySlots && weather.hourlySlots.length > 0
      ? `\nSaatlik Geçiş: ${weather.hourlySlots
          .map((s) => `${s.label} (${s.hour}): ${s.temperature}°C`)
          .join(' | ')}`
      : '';

  return `Konum: ${locationLabel}
Güncel Sıcaklık: ${weather.temperature}°C (Hissedilen: ${weather.apparentTemperature}°C)
Durum: ${weather.conditionLabel}, Yağış: ${weather.precipitation} mm, Rüzgar: ${weather.windSpeed} km/s
Gündüz Maks / Gece Min: ${weather.maxTemp}°C / ${weather.minTemp}°C (Gece-Gündüz Farkı: ${weather.dayNightDiff}°C)${hourlyLine}`;
}

/**
 * 4. Esnek Katmanlı Kombin Üretimi (Sabit 3 parça sınırı olmadan 2, 3, 4, 5+ parça)
 */
export async function generateLayeredEditorialOutfits(params: {
  cleanOwnedItems: WardrobeItem[];
  weather: WeatherCurrent | null;
  locationLabel: string;
  semtStilNotu?: string;
  selectedTags: string[];
  scenarioNote: string;
  count?: number;
}): Promise<GeneratedOutfitResult[]> {
  const strictlyEligible = params.cleanOwnedItems.filter(
    (i) => i.status === 'owned' && i.is_clean === true
  );

  if (strictlyEligible.length === 0) {
    throw new Error(
      "Dolabınızda temiz durumda (status='owned' ve is_clean=true) hiç kıyafet bulunmuyor. Lütfen önce dolabınıza parça ekleyin veya Kirli Sepetindeki parçaları temizleyin."
    );
  }

  if (strictlyEligible.length < 2) {
    throw new Error(
      "Kombin oluşturmak için dolabınızda en az 2 adet temiz (status='owned' ve is_clean=true) parça bulunmalıdır. Şu anda yalnızca 1 temiz parçanız mevcut."
    );
  }

  const desiredCount = Math.min(3, Math.max(1, params.count ?? 1));
  const todayIso = new Date().toISOString();
  const weatherContext = formatWeatherContextForPrompt(
    params.weather,
    params.locationLabel
  );

  const prompt = `Bugünün Tarihi: ${todayIso}
${weatherContext}
${params.semtStilNotu ? `Semt Giyim Kültürü Notu: ${params.semtStilNotu}` : ''}
Seçilen Estetik Etiketler: ${
    params.selectedTags.length
      ? params.selectedTags.join(', ')
      : 'Minimalist, Editoryal'
  }
Kullanıcının Serbest Mod / Senaryo Notu: ${
    params.scenarioNote || 'Günlük şehir akışı'
  }
İstenen Farklı Kombin Sayısı: ${desiredCount}

KULLANILABİLİR TEMİZ DOLAP PARÇALARI (SADECE bu listedeki birebir "id" UUID değerlerini kullanabilirsin):
${JSON.stringify(serializeItemsForPrompt(strictlyEligible), null, 2)}

KESİN KURALLAR:
1. Kombinleri sabit 3 parçayla SINIRLAMA. Hava sıcaklığına, gece-gündüz farkına ve tarza göre 2, 3, 4, 5 veya daha fazla parçalı katmanlı kombinler kur (örneğin: kot pantolon + beyaz tişört + mavi sweatshirt + siyah ceket + sneaker).
2. Katmanları içten dışa mantıklı sırada ata: "TEMEL KATMAN" -> "ARA KATMAN" -> "DIŞ KATMAN" -> "ALT GİYİM" -> "AYAKKABI" -> "AKSESUAR".
3. STİL, KALIP VE YAKA UYUMSUZLUĞUNU ENGELLE: Terzi kesim / pileli pantolonlar ile sportif/teknik parçaları zorla eşleştirme. Yaka yapısı çakışan üstleri (ör. kapüşonlu üstüne dar polo yaka) üst üste bindirme. Dolapta stile uygun dış katman yoksa SIRF KATMAN TAMAMLAMAK İÇİN UYUMSUZ DIŞ GİYİM EKLEME.
4. Son 10 günde giyilen (last_worn_at) parçaları alternatif varsa tekrar etme.
5. Her kombinin altında "rationale_note" alanında neden bu parçaların ve katmanların seçildiğini kısa ve net açıkla.
6. Emoji kullanma.

Aşağıdaki JSON formatında yanıt ver:
{
  "outfits": [
    {
      "title": "Editoryal kombin başlığı",
      "layered_items": [
        { "item_id": "uuid-1", "layer_role": "TEMEL KATMAN" },
        { "item_id": "uuid-2", "layer_role": "ARA KATMAN" },
        { "item_id": "uuid-3", "layer_role": "DIŞ KATMAN" },
        { "item_id": "uuid-4", "layer_role": "ALT GİYİM" },
        { "item_id": "uuid-5", "layer_role": "AYAKKABI" }
      ],
      "rationale_note": "Seçilen parça ve katmanların kısa, net gerekçesi",
      "harmony_note": "Silüet, yaka/kalıp ve renk teorisi uyum analizi",
      "layering_note": "İçten dışa termal katmanlama açıklaması",
      "proportion_note": "1.97m / 76kg uzun gövde-bacak ve geniş omuz proporsiyon notu"
    }
  ]
}`;

  const rawJson = await requestGeminiJson({
    parts: [{ text: prompt }],
    temperature: 0.4,
    systemInstruction: USER_STYLE_SYSTEM_PROFILE,
    timeoutMs: 20000,
  });

  const parsed = parseJsonResponse<
    { outfits?: RawGeneratedOutfit[] } & RawGeneratedOutfit
  >(rawJson);

  const rawList: RawGeneratedOutfit[] = Array.isArray(parsed.outfits)
    ? parsed.outfits
    : [parsed];

  const validOutfits: GeneratedOutfitResult[] = [];

  for (const rawOutfit of rawList) {
    const layered = resolveAndSortLayeredItems(rawOutfit, strictlyEligible);
    if (layered.length === 0) continue;

    validOutfits.push({
      title: stripEmojis(rawOutfit.title || 'Editoryal Katmanlı Kurgu'),
      selected_item_ids: layered.map((l) => l.item_id),
      layered_items: layered,
      rationale_note: stripEmojis(
        rawOutfit.rationale_note || rawOutfit.harmony_note || ''
      ),
      harmony_note: stripEmojis(rawOutfit.harmony_note || ''),
      layering_note: stripEmojis(rawOutfit.layering_note || ''),
      proportion_note: stripEmojis(rawOutfit.proportion_note || ''),
    });
  }

  if (validOutfits.length === 0) {
    throw new Error(
      'Yapay zeka mevcut temiz parçalarınızla stil ve kalıp çakışması yaratmayan geçerli bir kombin eşleştirmesi üretemedi. Lütfen farklı estetik etiketler seçin veya dolabınıza tamamlayıcı temiz parçalar ekleyin.'
    );
  }

  return validOutfits;
}

export async function generateDailyEditorialOutfit(params: {
  cleanOwnedItems: WardrobeItem[];
  weather: WeatherCurrent | null;
  locationLabel: string;
  semtStilNotu?: string;
  selectedTags: string[];
  scenarioNote: string;
}): Promise<GeneratedOutfitResult> {
  const results = await generateLayeredEditorialOutfits({
    ...params,
    count: 1,
  });
  return results[0];
}

/**
 * 5. Seçili Merkez Parça (Owned veya Wishlist) Odaklı Esnek Katmanlı Kombinleme
 */
export async function evaluateWishlistWithOwnedWardrobe(
  anchorItem: WardrobeItem,
  ownedItems: WardrobeItem[],
  options?: {
    onlyCleanOwned?: boolean;
    weather?: WeatherCurrent | null;
    locationLabel?: string;
    selectedTags?: string[];
  }
): Promise<WishlistMatchResult> {
  const pool = ownedItems.filter((i) => {
    if (i.status !== 'owned') return false;
    if (i.id === anchorItem.id) return false;
    if (options?.onlyCleanOwned && !i.is_clean) return false;
    return true;
  });

  if (pool.length === 0) {
    throw new Error(
      options?.onlyCleanOwned
        ? 'Seçili parçayla eşleştirmek için dolabınızda başka temiz (status=owned ve is_clean=true) parça bulunmuyor.'
        : 'Karşılaştırma yapılabilmesi için dolabınızda en az bir sahip olunan (owned) parça bulunmalıdır.'
    );
  }

  const isWishlist = anchorItem.status === 'wishlist';
  const weatherLine = options?.weather
    ? `\n${formatWeatherContextForPrompt(
        options.weather,
        options.locationLabel || 'İstanbul'
      )}`
    : '';
  const tagsLine =
    options?.selectedTags && options.selectedTags.length > 0
      ? `\nHedef Estetik: ${options.selectedTags.join(', ')}`
      : '';

  const prompt = `MERKEZ (ANCHOR) PARÇA (${
    isWishlist ? 'İSTEK LİSTESİ ADAYI' : 'DOLAPTAKİ SEÇİLİ PARÇA'
  }):
${JSON.stringify(serializeItemsForPrompt([anchorItem])[0], null, 2)}${weatherLine}${tagsLine}

EŞLEŞTİRİLEBİLECEK DOLAP PARÇALARI:
${JSON.stringify(serializeItemsForPrompt(pool), null, 2)}

Görev:
Merkez parçayı yukarıdaki dolap parçalarıyla eşleştirerek en fazla 3 farklı, kalıp/yaka/stil açısından %100 tutarlı kombin oluştur.
- Kombinleri sabit 3 parçayla sınırlama; 2, 3, 4 veya 5 parçalı içten dışa katmanlı (TEMEL KATMAN -> ARA KATMAN -> DIŞ KATMAN -> ALT GİYİM -> AYAKKABI) kurgular kur.
- ASLA terzi kesim pantolonlarla uyumsuz sportif/teknik parçaları zorla eşleştirme; uyumsuz dış giyimi sırf katman olsun diye ekleme.
- Her kombin altında neden bu parçaların ve katmanların seçildiğini açıkla.
- 10 üzerinden Dolap Uyum Puanı ver. Emoji kullanma.

JSON Formatı:
{
  "compatibility_score": 8.5,
  "purchase_verdict": "${
    isWishlist
      ? 'Net satın alma tavsiyesi'
      : 'Bu parçanın mevcut dolaptaki çapraz kombin gücü değerlendirmesi'
  }",
  "fabric_color_analysis": "Silüet, kalıp, yaka ve renk paleti uyum değerlendirmesi",
  "outfits": [
    {
      "title": "1. Kombin Başlığı",
      "layered_items": [
        { "item_id": "owned-uuid-1", "layer_role": "TEMEL KATMAN" },
        { "item_id": "owned-uuid-2", "layer_role": "ALT GİYİM" }
      ],
      "owned_item_ids": ["owned-uuid-1", "owned-uuid-2"],
      "rationale": "Neden bu parçaların ve katman sırasının seçildiğinin net gerekçesi"
    }
  ]
}`;

  const rawJson = await requestGeminiJson({
    parts: [{ text: prompt }],
    temperature: 0.35,
    systemInstruction: USER_STYLE_SYSTEM_PROFILE,
    timeoutMs: 20000,
  });

  const parsed = parseJsonResponse<{
    compatibility_score?: number;
    purchase_verdict?: string;
    fabric_color_analysis?: string;
    outfits?: {
      title?: string;
      owned_item_ids?: string[];
      layered_items?: RawLayeredPiece[];
      rationale?: string;
    }[];
  }>(rawJson);

  const mappedOutfits: AnchorMatchOutfit[] = [];

  for (let idx = 0; idx < (parsed.outfits || []).slice(0, 3).length; idx++) {
    const rawO = parsed.outfits![idx];
    const resolvedLayers = resolveAndSortLayeredItems(
      {
        selected_item_ids: rawO.owned_item_ids,
        layered_items: rawO.layered_items,
      },
      pool
    );

    if (resolvedLayers.length === 0) continue;

    mappedOutfits.push({
      title: stripEmojis(rawO.title || `Katmanlı Kurgu 0${idx + 1}`),
      owned_item_ids: resolvedLayers.map((l) => l.item_id),
      layered_items: resolvedLayers,
      rationale: stripEmojis(rawO.rationale || ''),
    });
  }

  if (mappedOutfits.length === 0) {
    throw new Error(
      'Bu parçayla stil ve kalıp çakışması yaratmadan eşleşebilecek yeterli tamamlayıcı parça bulunamadı.'
    );
  }

  return {
    compatibility_score: Math.min(
      10,
      Math.max(0, Number(parsed.compatibility_score ?? 7.5))
    ),
    purchase_verdict: stripEmojis(parsed.purchase_verdict || ''),
    fabric_color_analysis: stripEmojis(parsed.fabric_color_analysis || ''),
    outfits: mappedOutfits,
  };
}

/**
 * 6. Stüdyo Flatlay Kombin Puanlama
 */
export async function scoreStudioFlatlay(
  selectedItems: WardrobeItem[]
): Promise<OutfitEvaluationResult> {
  if (selectedItems.length < 2) {
    throw new Error('Puanlama için tuvalde en az 2 parça seçmelisiniz.');
  }

  const prompt = `Kullanıcının Flatlay Tuvalinde bir araya getirdiği kombin parçaları:
${JSON.stringify(serializeItemsForPrompt(selectedItems), null, 2)}

Bu kombini renk teorisi, kalıp/yaka/silüet uyumu, içten dışa katmanlama mantığı ve 1.97m boy / 76kg geniş omuzlu erkek proporsiyonu açısından eleştir ve 10 üzerinden puanla. Emoji kullanma.

JSON Formatı:
{
  "score": 8.8,
  "color_critique": "Renk kontrastı ve ton geçişi yorumu",
  "fabric_critique": "Kalıp, yaka yapısı ve katmanlama uyumu yorumu",
  "proportion_critique": "1.97m / 76kg silüet ve omuz-bacak dengesi yorumu",
  "summary": "Tek cümlelik editoryal özet"
}`;

  const rawJson = await requestGeminiJson({
    parts: [{ text: prompt }],
    temperature: 0.3,
    systemInstruction: USER_STYLE_SYSTEM_PROFILE,
    timeoutMs: 18000,
  });

  const parsed = parseJsonResponse<OutfitEvaluationResult>(rawJson);

  return {
    score: Math.min(10, Math.max(0, Number(parsed.score ?? 7.5))),
    color_critique: stripEmojis(parsed.color_critique || ''),
    fabric_critique: stripEmojis(parsed.fabric_critique || ''),
    proportion_critique: stripEmojis(parsed.proportion_critique || ''),
    summary: stripEmojis(parsed.summary || ''),
  };
}

/**
 * 7. Akıllı Valiz / Seyahat Modu Kapsül Seçici
 */
export async function generateSmartSuitcasePlan(params: {
  destinationName: string;
  daysCount: number;
  forecasts: DailyForecast[];
  cleanOwnedItems: WardrobeItem[];
  tripNote?: string;
}): Promise<SmartSuitcaseResult> {
  const strictlyCleanOwned = params.cleanOwnedItems.filter(
    (i) => i.status === 'owned' && i.is_clean === true
  );

  if (strictlyCleanOwned.length < 2) {
    throw new Error(
      'Valiz planlamak için dolabınızda en az 2 adet temiz (status=owned ve is_clean=true) kıyafet bulunmalıdır.'
    );
  }

  const prompt = `Varış Şehri: ${params.destinationName}
Konaklama Süresi: ${params.daysCount} Gün
Seyahat Notu: ${params.tripNote || 'Şehir içi seyahat'}
Hava Tahmini (${params.daysCount} Günlük Open-Meteo Verisi):
${JSON.stringify(params.forecasts, null, 2)}

KULLANILABİLİR TEMİZ DOLAP PARÇALARI (status='owned' & is_clean=true):
${JSON.stringify(serializeItemsForPrompt(strictlyCleanOwned), null, 2)}

Görev:
Bu hava koşullarına uygun, stil çakışması yaratmadan birbiriyle maksimum çapraz ve katmanlı kombinlenebilen EN AZ sayıda kapsül parçayı seç ve her gün için kombin planı çıkar. Sadece yukarıdaki id'leri kullan. Emoji kullanma.

JSON Formatı:
{
  "capsule_summary": "Valiz kapsül felsefesi ve toplam çapraz kombin kapasitesi özeti",
  "weather_strategy": "Gidilecek şehrin sıcaklık ve yağış geçişlerine göre katmanlama stratejisi",
  "packed_item_ids": ["uuid-1", "uuid-2"],
  "daily_combinations": [
    {
      "day_label": "1. Gün",
      "item_ids": ["uuid-1", "uuid-2"],
      "note": "Günün hava durumuna göre kısa katmanlama ve stil gerekçesi"
    }
  ]
}`;

  const rawJson = await requestGeminiJson({
    parts: [{ text: prompt }],
    temperature: 0.35,
    systemInstruction: USER_STYLE_SYSTEM_PROFILE,
    timeoutMs: 20000,
  });

  const parsed = parseJsonResponse<SmartSuitcaseResult>(rawJson);
  const allowedIds = new Set(strictlyCleanOwned.map((i) => i.id));

  return {
    capsule_summary: stripEmojis(parsed.capsule_summary || ''),
    weather_strategy: stripEmojis(parsed.weather_strategy || ''),
    packed_item_ids: Array.from(
      new Set((parsed.packed_item_ids || []).filter((id) => allowedIds.has(id)))
    ),
    daily_combinations: (parsed.daily_combinations || []).map((d, idx) => ({
      day_label: stripEmojis(d.day_label || `${idx + 1}. Gün`),
      item_ids: (d.item_ids || []).filter((id) => allowedIds.has(id)),
      note: stripEmojis(d.note || ''),
    })),
  };
}

/**
 * 8. Gardırop Analizi: Stil DNA'sı ve Eksik Parça Analizi
 */
export async function analyzeWardrobeDnaAndGaps(
  ownedItems: WardrobeItem[]
): Promise<WardrobeGapAnalysisResult> {
  const strictlyOwned = ownedItems.filter((i) => i.status === 'owned');
  if (strictlyOwned.length === 0) {
    throw new Error('Analiz için dolabınızda en az bir kayıtlı parça olmalıdır.');
  }

  const prompt = `Kullanıcının mevcut tüm gardırop envanteri:
${JSON.stringify(serializeItemsForPrompt(strictlyOwned), null, 2)}

Görev:
1. Kullanıcının mevcut kıyafet dağılımını, renklerini, markalarını, yaka/kesim ve kalıp tercihlerini tarayarak "Stil DNA'sını" editoryal bir dille özetle.
2. 1.97m boy, 76kg geniş omuzlu profili ve mevcut parçaların içten dışa katmanlı çapraz kombin potansiyelini katlayacak eksik tamamlayıcı parçaları (Gap Analysis - 3 ila 5 kritik parça) listele. Emoji kullanma.

JSON Formatı:
{
  "style_dna_title": "Kısa mimari stil kimliği başlığı (ör. Monokrom Terzi Minimalizmi)",
  "style_dna_summary": "3-4 cümlelik derinlikli stil DNA analizi",
  "strengths": ["Güçlü yön 1", "Güçlü yön 2", "Güçlü yön 3"],
  "missing_pieces": [
    {
      "name": "Önerilen eksik parça adı",
      "category": "Üst Giyim | Alt Giyim | Dış Giyim | Ayakkabı | Aksesuar",
      "recommended_fabric": "Önerilen kalıp ve yaka/kesim detayı (ör. Relaxed Fit · Polo Yaka)",
      "recommended_color": "Önerilen renk",
      "reason": "Dolaptaki hangi parçaları birbirine bağlayacağının net açıklaması"
    }
  ]
}`;

  const rawJson = await requestGeminiJson({
    parts: [{ text: prompt }],
    temperature: 0.35,
    systemInstruction: USER_STYLE_SYSTEM_PROFILE,
    timeoutMs: 20000,
  });

  const parsed = parseJsonResponse<WardrobeGapAnalysisResult>(rawJson);

  return {
    style_dna_title: stripEmojis(
      parsed.style_dna_title || 'Editoryal Gardırop Profili'
    ),
    style_dna_summary: stripEmojis(parsed.style_dna_summary || ''),
    strengths: (parsed.strengths || []).map((s) => stripEmojis(s)),
    missing_pieces: (parsed.missing_pieces || []).map((m) => ({
      name: stripEmojis(m.name || ''),
      category: normalizeCategory(m.category),
      recommended_fabric: stripEmojis(m.recommended_fabric || ''),
      recommended_color: stripEmojis(m.recommended_color || ''),
      reason: stripEmojis(m.reason || ''),
    })),
  };
}
