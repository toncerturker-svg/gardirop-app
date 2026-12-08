import { NEUTRAL_UNKNOWN_HEX } from './garmentMeta';
import { transformToStudioFlatLayWithGemini } from './gemini';
import { withTimeout } from './timeout';

export interface ProcessedGarmentImage {
  blob: Blob;
  previewUrl: string;
  base64Data: string;
  hexColor: string;
  backgroundRemoved: boolean;
  studioFlatLayApplied: boolean;
  studioFallbackNotice: string | null;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return withTimeout(
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (!img.naturalWidth || !img.naturalHeight) {
          reject(new Error('Görsel boyutları okunamadı.'));
          return;
        }
        resolve(img);
      };
      img.onerror = () =>
        reject(
          new Error(
            'Görsel formatı tarayıcı tarafından çözümlenemedi (JPEG, PNG veya WebP kullanın).'
          )
        );
      img.src = src;
    }),
    12000,
    'Görsel belleğe yüklenirken zaman aşımı oluştu (12 sn).'
  );
}

export function blobToBase64(blob: Blob): Promise<string> {
  return withTimeout(
    new Promise<string>((resolve, reject) => {
      try {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = String(reader.result || '');
          const commaIndex = result.indexOf(',');
          resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
        };
        reader.onerror = () =>
          reject(new Error('Görsel base64 olarak kodlanamadı.'));
        reader.readAsDataURL(blob);
      } catch (err) {
        reject(
          err instanceof Error ? err : new Error('Dosya okuma hatası oluştu.')
        );
      }
    }),
    12000,
    'Dosya kodlama süresi aşıldı.'
  );
}

function releaseCanvas(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // Sessiz geç
  }
}

/**
 * Stüdyo flat-lay görüntüsünün dört köşesinden arka plan rengini örnekler.
 * Düz açık/nötr zeminli görsellerde kıyafet sınırlarını (auto-trim) ve arka plan
 * piksellerini doğru ayırmak için kullanılır.
 */
function sampleCornerBackground(
  data: Uint8ClampedArray,
  width: number,
  height: number
): { r: number; g: number; b: number; isUniformSolid: boolean } {
  const coords = [
    [2, 2],
    [Math.max(0, width - 3), 2],
    [2, Math.max(0, height - 3)],
    [Math.max(0, width - 3), Math.max(0, height - 3)],
  ];

  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let opaqueCorners = 0;
  const samples: [number, number, number][] = [];

  for (const [cx, cy] of coords) {
    const idx = (cy * width + cx) * 4;
    if (data[idx + 3] > 200) {
      opaqueCorners += 1;
      rSum += data[idx];
      gSum += data[idx + 1];
      bSum += data[idx + 2];
      samples.push([data[idx], data[idx + 1], data[idx + 2]]);
    }
  }

  if (opaqueCorners < 3) {
    return { r: 245, g: 245, b: 243, isUniformSolid: false };
  }

  const avgR = rSum / opaqueCorners;
  const avgG = gSum / opaqueCorners;
  const avgB = bSum / opaqueCorners;

  const maxDiff = samples.reduce((acc, [sr, sg, sb]) => {
    const d = Math.abs(sr - avgR) + Math.abs(sg - avgG) + Math.abs(sb - avgB);
    return Math.max(acc, d);
  }, 0);

  return {
    r: Math.round(avgR),
    g: Math.round(avgG),
    b: Math.round(avgB),
    isUniformSolid: maxDiff < 38,
  };
}

function isBackgroundPixel(
  r: number,
  g: number,
  b: number,
  alpha: number,
  bg: { r: number; g: number; b: number; isUniformSolid: boolean }
): boolean {
  if (alpha <= 22) return true;
  if (!bg.isUniformSolid) return false;
  const dist =
    Math.abs(r - bg.r) + Math.abs(g - bg.g) + Math.abs(b - bg.b);
  return dist < 24;
}

/**
 * Kıyafetin kırpılmış merkez gövde bölgesini (%24..%76) ağırlıklandırarak gerçek kumaş
 * rengini (ekru, kırık beyaz, melanj gri, çizgili, taş rengi dahil) hesaplar.
 * Arka plan piksellerini hariç tutar ve asla varsayılan siyah (#1F1F1F) döndürmez.
 */
function extractTrueGarmentHex(
  data: Uint8ClampedArray,
  width: number,
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  bg: { r: number; g: number; b: number; isUniformSolid: boolean }
): string {
  try {
    const bw = Math.max(1, bounds.maxX - bounds.minX + 1);
    const bh = Math.max(1, bounds.maxY - bounds.minY + 1);

    const coreMinX = Math.round(bounds.minX + bw * 0.24);
    const coreMaxX = Math.round(bounds.minX + bw * 0.76);
    const coreMinY = Math.round(bounds.minY + bh * 0.22);
    const coreMaxY = Math.round(bounds.minY + bh * 0.78);

    const buckets = new Map<
      string,
      { weight: number; rSum: number; gSum: number; bSum: number }
    >();

    let coreWeightTotal = 0;
    let coreRSum = 0;
    let coreGSum = 0;
    let coreBSum = 0;

    const stepX = Math.max(1, Math.floor(bw / 90));
    const stepY = Math.max(1, Math.floor(bh / 90));

    for (let y = bounds.minY; y <= bounds.maxY; y += stepY) {
      for (let x = bounds.minX; x <= bounds.maxX; x += stepX) {
        const idx = (y * width + x) * 4;
        const alpha = data[idx + 3];
        if (alpha < 215) continue;

        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];

        // Düz stüdyo zemin piksellerini kıyafet rengi hesabına katma
        if (bg.isUniformSolid) {
          const distToBg =
            Math.abs(r - bg.r) + Math.abs(g - bg.g) + Math.abs(b - bg.b);
          if (distToBg < 18) continue;
        }

        const inCore =
          x >= coreMinX && x <= coreMaxX && y >= coreMinY && y <= coreMaxY;
        const weight = inCore ? 3 : 1;

        if (inCore) {
          coreWeightTotal += 1;
          coreRSum += r;
          coreGSum += g;
          coreBSum += b;
        }

        const qr = Math.floor(r / 20);
        const qg = Math.floor(g / 20);
        const qb = Math.floor(b / 20);
        const key = `${qr}-${qg}-${qb}`;

        const existing = buckets.get(key);
        if (existing) {
          existing.weight += weight;
          existing.rSum += r * weight;
          existing.gSum += g * weight;
          existing.bSum += b * weight;
        } else {
          buckets.set(key, {
            weight,
            rSum: r * weight,
            gSum: g * weight,
            bSum: b * weight,
          });
        }
      }
    }

    let bestBucket: {
      weight: number;
      rSum: number;
      gSum: number;
      bSum: number;
    } | null = null;
    let totalWeight = 0;

    for (const bucket of buckets.values()) {
      totalWeight += bucket.weight;
      if (!bestBucket || bucket.weight > bestBucket.weight) {
        bestBucket = bucket;
      }
    }

    if (bestBucket && bestBucket.weight > 0) {
      const domR = bestBucket.rSum / bestBucket.weight;
      const domG = bestBucket.gSum / bestBucket.weight;
      const domB = bestBucket.bSum / bestBucket.weight;

      const dominanceRatio = totalWeight > 0 ? bestBucket.weight / totalWeight : 1;
      if (dominanceRatio < 0.32 && coreWeightTotal > 10) {
        const avgR = coreRSum / coreWeightTotal;
        const avgG = coreGSum / coreWeightTotal;
        const avgB = coreBSum / coreWeightTotal;
        return rgbToHex(
          domR * 0.5 + avgR * 0.5,
          domG * 0.5 + avgG * 0.5,
          domB * 0.5 + avgB * 0.5
        );
      }

      return rgbToHex(domR, domG, domB);
    }

    // Beyaz bir tişört beyaz stüdyo zeminiyle çok yakın tonda kaldıysa merkez ortalamayı doğrudan al
    const cx = Math.round((bounds.minX + bounds.maxX) / 2);
    const cy = Math.round((bounds.minY + bounds.maxY) / 2);
    const cIdx = (cy * width + cx) * 4;
    if (data[cIdx + 3] > 200) {
      return rgbToHex(data[cIdx], data[cIdx + 1], data[cIdx + 2]);
    }

    return NEUTRAL_UNKNOWN_HEX;
  } catch {
    return NEUTRAL_UNKNOWN_HEX;
  }
}

function balanceDarkToneContrast(data: Uint8ClampedArray): void {
  try {
    let lumSum = 0;
    let opaqueCount = 0;

    for (let i = 0; i < data.length; i += 16) {
      if (data[i + 3] > 180) {
        const lum =
          0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        lumSum += lum;
        opaqueCount += 1;
      }
    }

    if (opaqueCount === 0) return;
    const avgLum = lumSum / opaqueCount;

    if (avgLum < 58) {
      const lift = avgLum < 30 ? 11 : 6;
      const gain = avgLum < 30 ? 1.13 : 1.07;

      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] <= 15) continue;
        data[i] = Math.min(255, Math.round(data[i] * gain + lift));
        data[i + 1] = Math.min(255, Math.round(data[i + 1] * gain + lift));
        data[i + 2] = Math.min(255, Math.round(data[i + 2] * gain + lift));
      }
    }
  } catch {
    // Sessiz geç
  }
}

/**
 * İşleme öncesi büyük fotoğrafları geçici Canvas ile en fazla 1280px uzun kenara küçültür
 * ve geçici Canvas belleğini hemen serbest bırakır.
 */
export async function downscaleImageBlob(
  inputBlob: Blob,
  maxSide = 1280
): Promise<{ blob: Blob; base64: string }> {
  const objectUrl = URL.createObjectURL(inputBlob);
  let canvas: HTMLCanvasElement | null = null;
  try {
    const img = await loadImageElement(objectUrl);
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));

    canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      const fallbackB64 = await blobToBase64(inputBlob).catch(() => '');
      return { blob: inputBlob, base64: fallbackB64 };
    }

    ctx.drawImage(img, 0, 0, w, h);
    const resizedBlob = await withTimeout(
      new Promise<Blob | null>((res) => {
        try {
          canvas?.toBlob((b) => res(b), 'image/png', 0.9);
        } catch {
          res(null);
        }
      }),
      10000,
      'Görsel küçültme zaman aşımına uğradı.'
    ).catch(() => null);

    const outBlob = resizedBlob || inputBlob;
    const base64 = await blobToBase64(outBlob).catch(() => '');
    return { blob: outBlob, base64 };
  } finally {
    releaseCanvas(canvas);
    URL.revokeObjectURL(objectUrl);
  }
}

async function tryRemoveBackgroundSafe(
  inputBlob: Blob,
  onStageChange?: (stage: string) => void,
  signal?: AbortSignal
): Promise<Blob | null> {
  if (signal?.aborted) {
    throw new Error('İşlem kullanıcı tarafından iptal edildi.');
  }
  let timeoutId: number | undefined;
  try {
    onStageChange?.('SON ÇARE YEDEK ARKA PLAN TEMİZLİĞİ UYGULANIYOR...');
    const imglyModule = await withTimeout(
      import('@imgly/background-removal'),
      12000,
      'Arka plan silme modülü yüklenemedi.',
      signal
    );
    const removeBgFn = imglyModule.removeBackground || imglyModule.default;

    if (typeof removeBgFn !== 'function') {
      return null;
    }

    const isSecure =
      typeof window !== 'undefined' && Boolean(window.isSecureContext);

    const removalPromise = removeBgFn(inputBlob, {
      model: 'isnet_fp16',
      device: 'cpu',
      proxyToWorker: isSecure,
      output: {
        format: 'image/png',
        quality: 0.92,
      },
      progress: (_key: string, current: number, total: number) => {
        if (total > 0) {
          const pct = Math.min(99, Math.round((current / total) * 100));
          onStageChange?.(`YEDEK ARKA PLAN TEMİZLİĞİ (%${pct})...`);
        }
      },
    });

    const timeoutPromise = new Promise<null>((resolve) => {
      timeoutId = window.setTimeout(() => resolve(null), 20000);
    });

    return await Promise.race([removalPromise, timeoutPromise]);
  } catch (err) {
    if (signal?.aborted) throw err;
    console.warn(
      '[ATELIER] Yedek arka plan silme atlandı, Canvas ile devam ediliyor:',
      err
    );
    return null;
  } finally {
    if (timeoutId !== undefined) {
      window.clearTimeout(timeoutId);
    }
  }
}

export interface ProcessGarmentImageOptions {
  /** 'quality': gemini-3-pro-image -> gemini-3.1-flash-image | 'fast': gemini-3.1-flash-image -> gemini-3-pro-image */
  mode?: 'quality' | 'fast';
  signal?: AbortSignal;
}

/**
 * Koşulsuz Top-Down Flat-Lay Stüdyo Kadrajlama (Re-staging) & Auto-Trim İşleme Hattı:
 * 1) Görseli geçici Canvas ile en fazla 1280px uzun kenara küçültür.
 * 2) Koşulsuz birincil adım olarak Gemini görsel modelleriyle (gemini-3-pro-image <-> gemini-3.1-flash-image)
 *    90 derece tepeden (top-down), manken/askı/arayüz yazıları temizlenmiş, kolları simetrik açılmış,
 *    kırışıklıkları giderilmiş #F4F3EF stüdyo zeminli flat-lay ürün fotoğrafına dönüştürür.
 * 3) Yalnızca her iki Gemini görsel modeli de başarısız olursa hata nedenini açıkça döndürür ve
 *    son çare olarak @imgly/background-removal fallback'ine düşer.
 * 4) Canvas ile 4:5 stüdyo kadrajında kenar boşluklarını dengeli ortalar (auto-trim) ve gerçek HEX'i çıkarır.
 */
export async function processGarmentImage(
  fileOrBlob: Blob,
  onStageChange?: (stage: string) => void,
  options?: ProcessGarmentImageOptions
): Promise<ProcessedGarmentImage> {
  return withTimeout(
    processGarmentImageInternal(fileOrBlob, onStageChange, options),
    50000,
    'Görsel işleme toplam süresi aşıldı. İşlemi sıfırlayıp tekrar deneyebilirsiniz.',
    options?.signal
  );
}

async function processGarmentImageInternal(
  fileOrBlob: Blob,
  onStageChange?: (stage: string) => void,
  options?: ProcessGarmentImageOptions
): Promise<ProcessedGarmentImage> {
  onStageChange?.('GÖRSEL 1280PX STÜDYO BOYUTUNA HAZIRLANIYOR...');
  const downscaled = await downscaleImageBlob(fileOrBlob, 1280);

  let workingBlob: Blob = downscaled.blob;
  let studioFlatLayApplied = false;
  let studioFallbackNotice: string | null = null;
  let backgroundRemoved = false;

  // Koşulsuz Birincil İşlem: Gemini Top-Down Flat-Lay Yeniden Stüdyo Kadrajlama
  if (downscaled.base64) {
    const flatLayAttempt = await transformToStudioFlatLayWithGemini(
      downscaled.base64,
      'image/png',
      {
        mode: options?.mode ?? 'quality',
        signal: options?.signal,
        onModelTry: (modelName) =>
          onStageChange?.(
            `TOP-DOWN FLAT-LAY STÜDYO ÜRETİLİYOR (${modelName.toUpperCase()})...`
          ),
      }
    );

    if (flatLayAttempt.blob) {
      workingBlob = flatLayAttempt.blob;
      studioFlatLayApplied = true;
    } else if (flatLayAttempt.errorReason) {
      studioFallbackNotice = flatLayAttempt.errorReason;
    }
  }

  downscaled.base64 = '';

  // Yalnızca her iki Gemini görsel modeli de başarısız olduysa son çare @imgly fallback
  if (!studioFlatLayApplied) {
    const removedBlob = await tryRemoveBackgroundSafe(
      workingBlob,
      onStageChange,
      options?.signal
    );
    if (removedBlob) {
      workingBlob = removedBlob;
      backgroundRemoved = true;
    }
  }

  onStageChange?.('KENAR BOŞLUKLARI ORTALANIYOR (AUTO-TRIM) VE HEX HESAPLANIYOR...');
  const cutoutUrl = URL.createObjectURL(workingBlob);
  let srcCanvas: HTMLCanvasElement | null = null;
  let outCanvas: HTMLCanvasElement | null = null;

  try {
    const img = await loadImageElement(cutoutUrl);
    srcCanvas = document.createElement('canvas');
    srcCanvas.width = img.width;
    srcCanvas.height = img.height;
    const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
    if (!srcCtx) {
      throw new Error('Tarayıcı Canvas 2D bağlamı oluşturamadı.');
    }

    srcCtx.drawImage(img, 0, 0);
    const imgData = srcCtx.getImageData(0, 0, img.width, img.height);
    const pixels = imgData.data;

    const cornerBg = sampleCornerBackground(pixels, img.width, img.height);

    let minX = img.width;
    let minY = img.height;
    let maxX = 0;
    let maxY = 0;
    let foundForeground = false;

    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < img.width; x++) {
        const pIdx = (y * img.width + x) * 4;
        const r = pixels[pIdx];
        const g = pixels[pIdx + 1];
        const b = pixels[pIdx + 2];
        const alpha = pixels[pIdx + 3];

        if (!isBackgroundPixel(r, g, b, alpha, cornerBg)) {
          foundForeground = true;
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (!foundForeground || maxX <= minX || maxY <= minY) {
      minX = 0;
      minY = 0;
      maxX = img.width - 1;
      maxY = img.height - 1;
    }

    const hexColor = extractTrueGarmentHex(
      pixels,
      img.width,
      { minX, minY, maxX, maxY },
      cornerBg
    );

    if (!studioFlatLayApplied) {
      balanceDarkToneContrast(pixels);
      srcCtx.putImageData(imgData, 0, 0);
    }

    const trimW = Math.max(1, maxX - minX + 1);
    const trimH = Math.max(1, maxY - minY + 1);

    const targetW = 960;
    const targetH = 1200;
    const innerMarginRatio = 0.84;

    outCanvas = document.createElement('canvas');
    outCanvas.width = targetW;
    outCanvas.height = targetH;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) {
      throw new Error('Çıktı tuvali oluşturulamadı.');
    }

    if (studioFlatLayApplied && cornerBg.isUniformSolid) {
      // Sade açık/nötr stüdyo zeminini tüm 4:5 vitrin tuvalinde pürüzsüz devam ettir
      outCtx.fillStyle = `rgb(${cornerBg.r}, ${cornerBg.g}, ${cornerBg.b})`;
      outCtx.fillRect(0, 0, targetW, targetH);
    } else {
      outCtx.clearRect(0, 0, targetW, targetH);
    }

    const scale = Math.min(
      (targetW * innerMarginRatio) / trimW,
      (targetH * innerMarginRatio) / trimH
    );
    const drawW = Math.round(trimW * scale);
    const drawH = Math.round(trimH * scale);
    const offsetX = Math.round((targetW - drawW) / 2);
    const offsetY = Math.round((targetH - drawH) / 2);

    outCtx.imageSmoothingEnabled = true;
    outCtx.imageSmoothingQuality = 'high';
    outCtx.drawImage(
      srcCanvas,
      minX,
      minY,
      trimW,
      trimH,
      offsetX,
      offsetY,
      drawW,
      drawH
    );

    const canvasRef = outCanvas;
    const finalBlob = await withTimeout(
      new Promise<Blob>((resolve, reject) => {
        try {
          canvasRef.toBlob(
            (b) =>
              b ? resolve(b) : reject(new Error('PNG çıktısı üretilemedi.')),
            'image/png',
            0.92
          );
        } catch (blobErr) {
          reject(
            blobErr instanceof Error
              ? blobErr
              : new Error('Canvas PNG dışa aktarma hatası.')
          );
        }
      }),
      10000,
      'PNG çıktısı oluşturulurken zaman aşımı oluştu.'
    );

    const base64Data = await blobToBase64(finalBlob).catch(() => '');
    const previewUrl = URL.createObjectURL(finalBlob);

    return {
      blob: finalBlob,
      previewUrl,
      base64Data,
      hexColor,
      backgroundRemoved,
      studioFlatLayApplied,
      studioFallbackNotice,
    };
  } finally {
    releaseCanvas(srcCanvas);
    releaseCanvas(outCanvas);
    URL.revokeObjectURL(cutoutUrl);
  }
}
