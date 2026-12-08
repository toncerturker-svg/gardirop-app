import React, { useRef, useState } from 'react';
import {
  Camera,
  Upload,
  Link2,
  Check,
  AlertCircle,
  ImagePlus,
  ArrowRight,
  Layers,
  ScanBarcode,
  ExternalLink,
  X,
} from 'lucide-react';
import {
  blobToBase64,
  downscaleImageBlob,
  processGarmentImage,
} from '../lib/imageProcessor';
import {
  analyzeGarmentImageWithGemini,
  extractProductFromUrlMarkdown,
  scanBarcodeLabelAndLookupProduct,
  type LabelOcrReadout,
} from '../lib/gemini';
import { readProductUrlViaJina } from '../lib/jinaReader';
import {
  COLLAR_CUT_PRESETS,
  estimateTurkishColorFromHex,
  FIT_PRESETS,
  isValidHex,
  NEUTRAL_UNKNOWN_HEX,
  PENDING_DETAILS_MARKER,
  resolveColorAndHex,
  SIZE_PRESETS,
} from '../lib/garmentMeta';
import { generateSafeId } from '../lib/safeId';
import { withTimeout } from '../lib/timeout';
import type { GarmentCategory, GarmentStatus } from '../types';

const CATEGORIES: GarmentCategory[] = [
  'Üst Giyim',
  'Alt Giyim',
  'Dış Giyim',
  'Ayakkabı',
  'Aksesuar',
];

export interface NewGarmentPayload {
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
  status: GarmentStatus;
  product_url: string | null;
  needs_details: boolean;
  processedBlob: Blob | null;
  externalImageUrl: string;
}

type QueueItemStatus = 'pending' | 'processing' | 'done' | 'error';

interface BulkQueueItem {
  id: string;
  index: number;
  fileName: string;
  status: QueueItemStatus;
  stageText: string;
  savedName?: string;
  hexColor?: string;
  thumbUrl?: string;
  errorText?: string;
}

interface EkleViewProps {
  onCreateItem: (payload: NewGarmentPayload) => Promise<void>;
  onCompleteNavigate: (openFilter?: 'owned' | 'pending' | 'wishlist') => void;
}

function deriveFallbackGarmentName(fileName: string, fallbackIdx?: number): string {
  const withoutExt = (fileName || '').replace(/\.[^/.]+$/, '').trim();
  const cleaned = withoutExt.replace(/[_-]+/g, ' ').trim();
  if (
    !cleaned ||
    /^(img|dsc|image|photo|whatsapp|screenshot|pxl)/i.test(cleaned)
  ) {
    return fallbackIdx
      ? `Yeni Parça #${String(fallbackIdx).padStart(2, '0')}`
      : 'Yeni Gardırop Parçası';
  }
  return cleaned.slice(0, 60);
}

export const EkleView: React.FC<EkleViewProps> = ({
  onCreateItem,
  onCompleteNavigate,
}) => {
  const [activeMode, setActiveMode] = useState<'owned' | 'wishlist'>('owned');

  // Dosya seçici referansları
  const labelCameraRef = useRef<HTMLInputElement>(null);
  const labelFileRef = useRef<HTMLInputElement>(null);
  const garmentCameraRef = useRef<HTMLInputElement>(null);
  const garmentGalleryRef = useRef<HTMLInputElement>(null);
  const fallbackPhotoCameraRef = useRef<HTMLInputElement>(null);
  const fallbackPhotoGalleryRef = useRef<HTMLInputElement>(null);
  const cancelBulkRef = useRef<boolean>(false);

  const [processingStage, setProcessingStage] = useState<string | null>(null);
  const [infoNoticeMsg, setInfoNoticeMsg] = useState<string | null>(null);
  const [missingProductPhotoPrompt, setMissingProductPhotoPrompt] =
    useState<boolean>(false);
  const [saveErrorMsg, setSaveErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Okunan Etiket Özeti
  const [scannedOcr, setScannedOcr] = useState<LabelOcrReadout | null>(null);
  const [hasLabelPrefill, setHasLabelPrefill] = useState<boolean>(false);

  // Toplu Galeri Sıralı Kuyruk State
  const [bulkQueue, setBulkQueue] = useState<BulkQueueItem[]>([]);
  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkCurrentIndex, setBulkCurrentIndex] = useState(0);

  // Sadeleştirilmiş Parça Künyesi State
  const [processedBlob, setProcessedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [externalImageUrl, setExternalImageUrl] = useState<string>('');
  const [referenceUrl, setReferenceUrl] = useState<string>('');
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [category, setCategory] = useState<GarmentCategory>('Üst Giyim');
  const [fit, setFit] = useState('Regular');
  const [collarCut, setCollarCut] = useState('');
  const [size, setSize] = useState('');
  const [color, setColor] = useState('');
  const [hexColor, setHexColor] = useState(NEUTRAL_UNKNOWN_HEX);
  const [barcode, setBarcode] = useState('');
  const [priceInput, setPriceInput] = useState('');
  const [formReady, setFormReady] = useState(false);

  const resetForm = () => {
    setProcessedBlob(null);
    setPreviewUrl('');
    setExternalImageUrl('');
    setReferenceUrl('');
    setName('');
    setBrand('');
    setCategory('Üst Giyim');
    setFit('Regular');
    setCollarCut('');
    setSize('');
    setColor('');
    setHexColor(NEUTRAL_UNKNOWN_HEX);
    setBarcode('');
    setPriceInput('');
    setFormReady(false);
    setScannedOcr(null);
    setHasLabelPrefill(false);
    setMissingProductPhotoPrompt(false);
    setInfoNoticeMsg(null);
    setSaveErrorMsg(null);
  };

  /**
   * 1. BARKOD / ETİKET FOTOĞRAFI TARA (Dış Siteden Görsel Kazıma Yok + Kesin Timeout Korumalı)
   * - Barkod (EAN/UPC) + model/renk/beden kodlarını okur.
   * - Google Search grounding ile yalnızca ürün sayfası linkini (sourceUrl) ve künye
   *   bilgilerini (marka, ad, kategori, kalıp, yaka/kesim, beden, gerçek renk ve HEX) doldurur.
   * - Harici ürün görseli scrape etmez; görsel kullanıcı tarafından çekilir/yüklenir.
   */
  const handleBarcodeLabelScan = async (file: File) => {
    try {
      setBulkQueue([]);
      setSaveErrorMsg(null);
      setInfoNoticeMsg(null);

      if (!file || file.size === 0) {
        setSaveErrorMsg('Seçilen etiket fotoğrafı boş veya okunamadı.');
        return;
      }

      setProcessingStage('ETİKET GÖRSELİ HAZIRLANIYOR...');
      const downscaledLabel = await downscaleImageBlob(file, 1280);
      if (!downscaledLabel.base64) {
        throw new Error('Etiket fotoğrafı işlenemedi.');
      }

      const lookup = await withTimeout(
        scanBarcodeLabelAndLookupProduct(
          downscaledLabel.base64,
          'image/png',
          (stage) => setProcessingStage(stage)
        ),
        45000,
        'Etiket okuma ve web arama işlemi zaman aşımına uğradı (45 sn). Alanları manuel düzenleyebilir veya ürün fotoğrafını yükleyebilirsiniz.'
      );
      downscaledLabel.base64 = '';

      setScannedOcr(lookup.ocr);
      setHasLabelPrefill(true);
      if (lookup.sourceUrl) setReferenceUrl(lookup.sourceUrl);
      if (lookup.name) setName(lookup.name);
      if (lookup.brand) setBrand(lookup.brand);
      setCategory(lookup.category);
      if (lookup.fit) setFit(lookup.fit);
      if (lookup.collar_cut) setCollarCut(lookup.collar_cut);
      if (lookup.size) setSize(lookup.size);
      if (lookup.color && lookup.color !== 'Belirsiz Ton') {
        setColor(lookup.color);
        setHexColor(lookup.hex_color);
      }
      if (lookup.ocr.combinedBarcodeLabel) {
        setBarcode(lookup.ocr.combinedBarcodeLabel);
      }
      if (lookup.price > 0) {
        setPriceInput(String(lookup.price));
      }
      setFormReady(true);

      if (!processedBlob) {
        setMissingProductPhotoPrompt(true);
      }

      if (lookup.searchWarning) {
        setInfoNoticeMsg(lookup.searchWarning);
      } else if (!lookup.foundOnline) {
        setInfoNoticeMsg(
          'Etiket üzerindeki kodlar, beden ve renk bilgileri dolduruldu (web ürün linki bulunamadı). Şimdi ürünün kendi fotoğrafını çekip yükleyebilirsiniz.'
        );
      } else {
        setInfoNoticeMsg(
          'Etiket bilgileri, ürün linki ve gerçek renk/HEX kodu dolduruldu. Şimdi ürünün fotoğrafını çekin veya galeriden yükleyin.'
        );
      }
    } catch (err) {
      setFormReady(true);
      if (!processedBlob) {
        setMissingProductPhotoPrompt(true);
      }
      setSaveErrorMsg(
        err instanceof Error
          ? `Etiket okuma hatası: ${err.message}`
          : 'Barkod / etiket analizi sırasında beklenmeyen hata oluştu.'
      );
    } finally {
      setProcessingStage(null);
    }
  };

  /**
   * 2. KULLANICININ ÇEKTİĞİ / SEÇTİĞİ TEKİL KIYAFET FOTOĞRAFI
   * - gemini-2.5-flash-image insansız flat-lay stüdyo hattından geçirilir
   *   (API/kota hatasında @imgly + Canvas fallback uygulanır ve açıkça bildirilir).
   * - Önceden etiket taranmışsa etiketteki barkod/model/beden/link bilgilerini korur;
   *   taranmamışsa Gemini Vision ile silüet, yaka, kalıp ve gerçek rengi doldurur.
   */
  const handleSingleGarmentPhoto = async (
    file: File,
    keepScannedMetadata = false
  ) => {
    try {
      setBulkQueue([]);
      setSaveErrorMsg(null);
      if (!keepScannedMetadata) {
        setInfoNoticeMsg(null);
      }

      if (!file || file.size === 0) {
        setSaveErrorMsg('Seçilen ürün fotoğrafı boş veya geçersiz.');
        return;
      }

      const fallbackTitle = deriveFallbackGarmentName(file.name);
      let activeBase64 = '';
      let measuredHex = NEUTRAL_UNKNOWN_HEX;

      try {
        const processed = await processGarmentImage(
          file,
          (stage) => setProcessingStage(stage),
          { enableStudioFlatLay: true }
        );

        setProcessedBlob(processed.blob);
        setPreviewUrl(processed.previewUrl);
        activeBase64 = processed.base64Data;
        measuredHex = processed.hexColor;
        setMissingProductPhotoPrompt(false);

        if (!keepScannedMetadata || !color || hexColor === NEUTRAL_UNKNOWN_HEX) {
          const measuredColor = resolveColorAndHex({
            measuredHex,
            preferMeasured: true,
          });
          setColor(measuredColor.colorName);
          setHexColor(measuredColor.hex);
        }

        if (processed.studioFallbackNotice) {
          setInfoNoticeMsg(processed.studioFallbackNotice);
        }
      } catch (imgErr) {
        let rawPreview = '';
        try {
          rawPreview = URL.createObjectURL(file);
        } catch {
          rawPreview = '';
        }
        setProcessedBlob(file);
        setPreviewUrl(rawPreview);
        setMissingProductPhotoPrompt(false);
        if (!keepScannedMetadata) {
          setName((prev) => prev.trim() || fallbackTitle);
          setColor((prev) => prev.trim() || 'Belirsiz Ton');
          setHexColor(NEUTRAL_UNKNOWN_HEX);
        }
        setFormReady(true);
        setProcessingStage(null);
        setInfoNoticeMsg(
          `${
            imgErr instanceof Error
              ? imgErr.message
              : 'Stüdyo kırpma uygulanamadı.'
          } Orijinal fotoğraf korundu; alanları kontrol edip doğrudan kaydedebilirsiniz.`
        );
        return;
      }

      setFormReady(true);

      // Etiketten bilgi gelmediyse veya eksik alanları tamamlamak için Gemini Vision çalıştır
      if (activeBase64) {
        setProcessingStage('GEMINI SİLÜET, YAKA & RENK ANALİZİ YAPIYOR...');
        try {
          const vision = await withTimeout(
            analyzeGarmentImageWithGemini(activeBase64, measuredHex),
            22000,
            'Gemini silüet analizi zaman aşımına uğradı (22 sn).'
          );

          if (!keepScannedMetadata || !name.trim()) {
            setName(vision.name);
          }
          if (!keepScannedMetadata || !brand.trim()) {
            if (vision.brand) setBrand(vision.brand);
          }
          if (!keepScannedMetadata) {
            setCategory(vision.category);
            setFit(vision.fit);
          }
          if (!collarCut.trim() && vision.collar_cut) {
            setCollarCut(vision.collar_cut);
          }
          if (!size.trim() && vision.size) {
            setSize(vision.size);
          }
          if (!keepScannedMetadata || hexColor === NEUTRAL_UNKNOWN_HEX) {
            setColor(vision.color);
            setHexColor(vision.hex_color);
          }
        } catch (aiErr) {
          if (!name.trim()) setName(fallbackTitle);
          const detail =
            aiErr instanceof Error
              ? aiErr.message
              : 'Gemini görsel analizi yanıt vermedi.';
          setInfoNoticeMsg((prev) =>
            [
              prev,
              `${detail} Görseliniz kayda hazır; künyeyi manuel tamamlayıp kaydedebilirsiniz.`,
            ]
              .filter(Boolean)
              .join(' ')
          );
        }
      }
    } catch (unexpectedErr) {
      setSaveErrorMsg(
        unexpectedErr instanceof Error
          ? `Fotoğraf işleme hatası: ${unexpectedErr.message}`
          : 'Fotoğraf işlenirken beklenmeyen bir hata oluştu.'
      );
    } finally {
      setProcessingStage(null);
    }
  };

  /**
   * 3. TOPLU GALERİ YÜKLEME (15-20+ Fotoğraf Sequential Queue)
   * - Her fotoğraf önce 1280px'e küçültülür, öğeler arasında ~200ms nefes payı bırakılır
   *   ve geçici bellek referansları temizlenir.
   * - Toplu eklenen parçalar "DETAY BEKLİYOR" (needs_details=true) olarak kaydedilir.
   */
  const runSequentialBulkUpload = async (files: File[]) => {
    resetForm();
    cancelBulkRef.current = false;

    const initialQueue: BulkQueueItem[] = files.map((file, idx) => ({
      id: generateSafeId(),
      index: idx + 1,
      fileName: file?.name || `Fotograf-${idx + 1}`,
      status: 'pending',
      stageText: 'SIRADA BEKLİYOR',
    }));

    setBulkQueue(initialQueue);
    setBulkRunning(true);
    setBulkCurrentIndex(0);

    let lastStudioNotice: string | null = null;

    try {
      for (let i = 0; i < files.length; i++) {
        if (cancelBulkRef.current) {
          setBulkQueue((prev) =>
            prev.map((q, idx) =>
              idx >= i && q.status === 'pending'
                ? {
                    ...q,
                    status: 'error',
                    stageText: 'İPTAL EDİLDİ',
                    errorText: 'Kuyruk kullanıcı tarafından durduruldu.',
                  }
                : q
            )
          );
          break;
        }

        const file = files[i];
        const qId = initialQueue[i].id;
        setBulkCurrentIndex(i + 1);

        const updateQueueRow = (patch: Partial<BulkQueueItem>) => {
          setBulkQueue((prev) =>
            prev.map((item) =>
              item.id === qId ? { ...item, ...patch } : item
            )
          );
        };

        try {
          if (!file || file.size === 0) {
            throw new Error('Dosya boş veya okunamadı.');
          }

          updateQueueRow({
            status: 'processing',
            stageText: '1280PX KÜÇÜLTME & STÜDYO FLAT-LAY...',
          });

          // 20+ fotoğrafta bellek ve arayüz akıcılığı için ~200ms nefes payı
          await new Promise((resolve) => window.setTimeout(resolve, 210));

          let targetBlob: Blob | null = file;
          let targetHex = NEUTRAL_UNKNOWN_HEX;
          let targetBase64 = '';
          let localThumbUrl = '';
          let flatLayUsed = false;

          try {
            const processed = await processGarmentImage(
              file,
              (stage) => updateQueueRow({ stageText: stage }),
              { enableStudioFlatLay: true }
            );
            targetBlob = processed.blob;
            targetHex = processed.hexColor;
            targetBase64 = processed.base64Data;
            localThumbUrl = processed.previewUrl;
            flatLayUsed = processed.studioFlatLayApplied;
            if (processed.studioFallbackNotice) {
              lastStudioNotice = processed.studioFallbackNotice;
            }
          } catch {
            targetBlob = file;
            targetHex = NEUTRAL_UNKNOWN_HEX;
            try {
              localThumbUrl = URL.createObjectURL(file);
              targetBase64 = await blobToBase64(file).catch(() => '');
            } catch {
              localThumbUrl = '';
            }
          }

          const resolvedMeasured = resolveColorAndHex({
            measuredHex: targetHex,
            preferMeasured: true,
          });

          let itemName = deriveFallbackGarmentName(file.name, i + 1);
          let itemBrand = '';
          let itemCategory: GarmentCategory = 'Üst Giyim';
          let itemColor = resolvedMeasured.colorName;
          let itemHex = resolvedMeasured.hex;
          let itemFit = 'Regular';
          let itemCollarCut = '';
          let itemSize = '';

          if (targetBase64) {
            updateQueueRow({
              stageText: 'GEMINI SİLÜET ÖN ETİKETLEME...',
              hexColor: itemHex,
              thumbUrl: localThumbUrl,
            });
            try {
              const vision = await withTimeout(
                analyzeGarmentImageWithGemini(targetBase64, itemHex),
                20000,
                'Silüet analizi zaman aşımı'
              );
              itemName = vision.name || itemName;
              itemBrand = vision.brand || '';
              itemCategory = vision.category;
              itemColor = vision.color || itemColor;
              itemHex = vision.hex_color || itemHex;
              itemFit = vision.fit || 'Regular';
              itemCollarCut = vision.collar_cut || '';
              itemSize = vision.size || '';
            } catch {
              // Vision kota/hata durumunda bile parça Detay Bekliyor olarak kaydedilir
            }
          }

          // Geçici base64 referansını hemen temizle
          targetBase64 = '';

          updateQueueRow({
            stageText: 'SUPABASE STORAGE & VERİTABANINA YAZILIYOR...',
            hexColor: itemHex,
            thumbUrl: localThumbUrl,
          });

          await withTimeout(
            onCreateItem({
              name: itemName,
              brand: itemBrand,
              category: itemCategory,
              color: itemColor,
              hex_color: itemHex,
              fit: itemFit,
              collar_cut: itemCollarCut,
              size: itemSize,
              barcode: '',
              price: 0,
              status: 'owned',
              product_url: PENDING_DETAILS_MARKER,
              needs_details: true,
              processedBlob: targetBlob,
              externalImageUrl: '',
            }),
            35000,
            'Supabase yükleme ve kayıt işlemi zaman aşımına uğradı (35 sn).'
          );

          targetBlob = null;

          updateQueueRow({
            status: 'done',
            stageText: flatLayUsed
              ? 'TAMAMLANDI · AI FLAT-LAY · DETAY BEKLİYOR'
              : 'TAMAMLANDI · DETAY BEKLİYOR',
            savedName: itemName,
            hexColor: itemHex,
            thumbUrl: localThumbUrl,
          });
        } catch (itemErr) {
          const errMessage =
            itemErr instanceof Error
              ? itemErr.message
              : 'Storage veya veritabanı yazma hatası.';

          updateQueueRow({
            status: 'error',
            stageText: 'HATA OLUŞTU',
            errorText: errMessage,
          });
        }
      }

      if (lastStudioNotice) {
        setInfoNoticeMsg(lastStudioNotice);
      }
    } catch (queueFatalErr) {
      setSaveErrorMsg(
        queueFatalErr instanceof Error
          ? `Toplu yükleme kuyruğu hatası: ${queueFatalErr.message}`
          : 'Toplu yükleme sırasında beklenmeyen hata oluştu.'
      );
    } finally {
      setBulkRunning(false);
    }
  };

  /**
   * 4. ÜRÜN LİNKİNDEN EKLE (İstek Listesi veya Dolap) + İnsansız Flat-Lay Dönüşümü
   */
  const handleAnalyzeUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!referenceUrl.trim()) return;
    setInfoNoticeMsg(null);
    setSaveErrorMsg(null);
    setMissingProductPhotoPrompt(false);
    setProcessingStage('JINA READER İLE ÜRÜN SAYFASI OKUNUYOR...');

    try {
      const jinaRes = await readProductUrlViaJina(referenceUrl);
      if (!jinaRes.ok) {
        setFormReady(true);
        setMissingProductPhotoPrompt(true);
        setName((prev) => prev.trim() || 'Yeni Ürün Kaydı');
        setInfoNoticeMsg(
          jinaRes.blockedReason ||
            'Ürün linki veya görseli bulunamadı. Ürünün fotoğrafını kendin çekip yükleyebilirsin.'
        );
        return;
      }

      setProcessingStage('GEMINI ÜRÜN KÜNYESİNİ ÇIKARIYOR...');
      const parsed = await withTimeout(
        extractProductFromUrlMarkdown(referenceUrl, jinaRes.content),
        25000,
        'Ürün sayfası analizi zaman aşımına uğradı (25 sn).'
      );

      setName(parsed.name);
      setBrand(parsed.brand);
      setCategory(parsed.category);
      setColor(parsed.color);
      setHexColor(parsed.hex_color);
      setFit(parsed.fit);
      setCollarCut(parsed.collar_cut);
      setSize(parsed.size);
      if (parsed.barcode) setBarcode(parsed.barcode);
      setPriceInput(parsed.price > 0 ? String(parsed.price) : '');
      setFormReady(true);

      if (parsed.image_url) {
        setExternalImageUrl(parsed.image_url);
        setPreviewUrl(parsed.image_url);
      } else {
        setMissingProductPhotoPrompt(true);
      }
    } catch (err) {
      setFormReady(true);
      setMissingProductPhotoPrompt(true);
      setInfoNoticeMsg(
        err instanceof Error
          ? err.message
          : 'Ürün bağlantısı analiz edilemedi.'
      );
    } finally {
      setProcessingStage(null);
    }
  };

  const handleSubmitGarment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveErrorMsg(null);

    try {
      if (!processedBlob && !externalImageUrl.trim()) {
        setMissingProductPhotoPrompt(true);
        setSaveErrorMsg(
          'Kaydetmek için ürün görseli gereklidir. Lütfen ürünün fotoğrafını çekip yükleyin veya görsel URL girin.'
        );
        return;
      }

      const finalHex = isValidHex(hexColor)
        ? hexColor.trim().toUpperCase()
        : NEUTRAL_UNKNOWN_HEX;

      const finalColor =
        color.trim() || estimateTurkishColorFromHex(finalHex);

      const finalName =
        name.trim() ||
        [brand.trim(), finalColor, collarCut.trim() || category]
          .filter(Boolean)
          .join(' ') ||
        'Gardırop Parçası';

      const cleanRefUrl =
        referenceUrl.trim().startsWith('http://') ||
        referenceUrl.trim().startsWith('https://')
          ? referenceUrl.trim()
          : null;

      setSaving(true);
      await onCreateItem({
        name: finalName,
        brand: brand.trim(),
        category,
        color: finalColor,
        hex_color: finalHex,
        fit: fit.trim() || 'Regular',
        collar_cut: collarCut.trim(),
        size: size.trim(),
        barcode: barcode.trim(),
        price: Number(priceInput) > 0 ? Number(priceInput) : 0,
        status: activeMode === 'owned' ? 'owned' : 'wishlist',
        product_url: cleanRefUrl,
        needs_details: false,
        processedBlob,
        externalImageUrl: externalImageUrl.trim(),
      });

      resetForm();
      onCompleteNavigate(activeMode === 'owned' ? 'owned' : 'wishlist');
    } catch (err) {
      setSaveErrorMsg(
        err instanceof Error
          ? err.message
          : 'Supabase Storage veya veritabanı kayıt işlemi sırasında hata oluştu.'
      );
    } finally {
      setSaving(false);
    }
  };

  const bulkDoneCount = bulkQueue.filter((q) => q.status === 'done').length;
  const bulkErrorItems = bulkQueue.filter((q) => q.status === 'error');
  const bulkErrorCount = bulkErrorItems.length;

  return (
    <div>
      {/* Üst Sekme Seçici */}
      <div className="grid grid-cols-2 border border-[#262626] divide-x divide-[#262626] mb-8">
        <button
          type="button"
          disabled={bulkRunning}
          onClick={() => {
            setActiveMode('owned');
            resetForm();
            setBulkQueue([]);
          }}
          className={`py-3.5 px-3 tech-label transition-colors rounded-none disabled:opacity-50 ${
            activeMode === 'owned'
              ? 'bg-[#EDEDED] text-[#0D0D0D] font-medium'
              : 'bg-[#0D0D0D] text-[#737373] hover:text-[#EDEDED]'
          }`}
        >
          DOLABIMA EKLE (BARKOD / FOTOĞRAF)
        </button>

        <button
          type="button"
          disabled={bulkRunning}
          onClick={() => {
            setActiveMode('wishlist');
            resetForm();
            setBulkQueue([]);
          }}
          className={`py-3.5 px-3 tech-label transition-colors rounded-none disabled:opacity-50 ${
            activeMode === 'wishlist'
              ? 'bg-[#EDEDED] text-[#0D0D0D] font-medium'
              : 'bg-[#0D0D0D] text-[#737373] hover:text-[#EDEDED]'
          }`}
        >
          LİNKTEN İSTEK LİSTESİNE EKLE
        </button>
      </div>

      {/* Gizli Inputlar */}
      <input
        ref={labelCameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) handleBarcodeLabelScan(f);
        }}
      />
      <input
        ref={labelFileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) handleBarcodeLabelScan(f);
        }}
      />
      <input
        ref={garmentCameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) handleSingleGarmentPhoto(f, hasLabelPrefill);
        }}
      />
      <input
        ref={garmentGalleryRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const list = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = '';
          if (list.length === 0) return;
          if (activeMode === 'owned' && list.length > 1) {
            runSequentialBulkUpload(list);
          } else {
            handleSingleGarmentPhoto(list[0], hasLabelPrefill);
          }
        }}
      />
      <input
        ref={fallbackPhotoCameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) handleSingleGarmentPhoto(f, true);
        }}
      />
      <input
        ref={fallbackPhotoGalleryRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) handleSingleGarmentPhoto(f, true);
        }}
      />

      {/* SEKME A: ÖNE ÇIKAN BARKOD / ETİKET TARA + KAMERA & TOPLU GALERİ */}
      {activeMode === 'owned' && (
        <section className="mb-8 space-y-5">
          {/* 1. Birincil Öne Çıkan Akış: Barkod / Etiket Tara */}
          <div className="border border-[#EDEDED] bg-[#151515] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ScanBarcode
                  size={16}
                  strokeWidth={1.25}
                  className="text-[#EDEDED]"
                />
                <span className="tech-label text-[#EDEDED] font-medium">
                  HIZLI KAYIT — BARKOD / ETİKET TARA
                </span>
              </div>
              <span className="tech-label text-[#737373]">
                EAN · MODEL · RENK · BEDEN
              </span>
            </div>

            <p className="text-xs text-[#737373] leading-relaxed">
              Karton veya iç etiketin fotoğrafını çekin (ör. 8684582707704 · G7699AX /
              ER103 · SIZE: L). Sistem ürün linkini, markayı, kalıbı, bedeni ve gerçek
              renk/HEX kodunu otomatik doldurur; ardından kendi çektiğiniz ürün
              fotoğrafını stüdyo flat-lay vitrin görseline dönüştürür.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={saving || bulkRunning || Boolean(processingStage)}
                onClick={() => labelCameraRef.current?.click()}
                className="bg-[#EDEDED] text-[#0D0D0D] py-4 px-4 flex items-center justify-center gap-2 tech-label font-medium rounded-none disabled:opacity-50"
              >
                <ScanBarcode size={15} strokeWidth={1.25} />
                <span>BARKOD / ETİKET ÇEK</span>
              </button>

              <button
                type="button"
                disabled={saving || bulkRunning || Boolean(processingStage)}
                onClick={() => labelFileRef.current?.click()}
                className="border border-[#262626] bg-[#0D0D0D] hover:border-[#EDEDED] text-[#EDEDED] py-4 px-4 flex items-center justify-center gap-2 tech-label rounded-none disabled:opacity-50 transition-colors"
              >
                <Upload size={15} strokeWidth={1.25} />
                <span>ETİKET FOTOĞRAFI SEÇ</span>
              </button>
            </div>
          </div>

          {/* 2. Doğrudan Kıyafet Fotoğrafı veya Toplu Galeri (15-20+ Fotoğraf) */}
          <div className="border border-[#262626] bg-[#0D0D0D] p-4 space-y-3">
            <span className="block tech-label text-[#737373]">
              DOĞRUDAN ÜRÜN FOTOĞRAFI &amp; TOPLU GALERİ YÜKLEME
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={saving || bulkRunning || Boolean(processingStage)}
                onClick={() => garmentCameraRef.current?.click()}
                className="border border-[#262626] bg-[#151515] hover:border-[#EDEDED] text-[#EDEDED] py-4 px-4 flex items-center justify-center gap-2 tech-label rounded-none disabled:opacity-50 transition-colors"
              >
                <Camera size={15} strokeWidth={1.25} />
                <span>ÜRÜN FOTOĞRAFI ÇEK</span>
              </button>

              <button
                type="button"
                disabled={saving || bulkRunning || Boolean(processingStage)}
                onClick={() => garmentGalleryRef.current?.click()}
                className="border border-[#262626] bg-[#151515] hover:border-[#EDEDED] text-[#EDEDED] py-4 px-4 flex items-center justify-center gap-2 tech-label rounded-none disabled:opacity-50 transition-colors"
              >
                <Layers size={15} strokeWidth={1.25} />
                <span>GALERİDEN YÜKLE (TEKLİ / 20+ TOPLU)</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* SEKME B: LİNKTEN İSTEK LİSTESİNE EKLE */}
      {activeMode === 'wishlist' && (
        <section className="mb-8 space-y-4">
          <form onSubmit={handleAnalyzeUrl} className="space-y-3">
            <label
              htmlFor="wishlist-url"
              className="block tech-label text-[#737373]"
            >
              E-TİCARET ÜRÜN LİNKİ (OTOMATİK KÜNYE + İNSANSIZ FLAT-LAY)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="wishlist-url"
                type="url"
                required
                value={referenceUrl}
                onChange={(e) => setReferenceUrl(e.target.value)}
                placeholder="https://www.cos.com/... veya mağaza ürün linki"
                className="flex-1 bg-[#0D0D0D] border border-[#262626] px-3.5 py-3 text-xs text-[#EDEDED] rounded-none"
              />
              <button
                type="submit"
                disabled={Boolean(processingStage) || saving}
                className="bg-[#EDEDED] text-[#0D0D0D] px-5 py-3 tech-label font-medium flex items-center justify-center gap-2 rounded-none disabled:opacity-50"
              >
                <Link2 size={14} strokeWidth={1.25} />
                <span>LİNKİ ÇÖZÜMLE</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* TOPLU YÜKLEME SIRALI KUYRUK PANELİ */}
      {bulkQueue.length > 0 && (
        <section className="mb-8 border border-[#262626] bg-[#151515]">
          <div className="p-4 border-b border-[#262626] space-y-3">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-2">
                <Layers size={14} strokeWidth={1.25} className="text-[#EDEDED]" />
                <span className="tech-label text-[#EDEDED] num-tabular">
                  {bulkRunning
                    ? `TOPLU KUYRUK: ${bulkCurrentIndex} / ${bulkQueue.length} İŞLENİYOR`
                    : `TOPLU İŞLEM TAMAMLANDI (${bulkQueue.length} FOTOĞRAF)`}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="tech-label text-[#737373] num-tabular">
                  {bulkDoneCount} TAMAMLANDI · {bulkErrorCount} HATA
                </span>
                {bulkRunning && (
                  <button
                    type="button"
                    onClick={() => {
                      cancelBulkRef.current = true;
                    }}
                    className="border border-[#EDEDED] px-2 py-0.5 tech-label text-[#EDEDED] flex items-center gap-1"
                  >
                    <X size={11} strokeWidth={1.25} />
                    <span>DURDUR</span>
                  </button>
                )}
              </div>
            </div>

            <div className="w-full h-1.5 bg-[#0D0D0D] border border-[#262626]">
              <div
                className="h-full bg-[#EDEDED] transition-all duration-300"
                style={{
                  width: `${Math.round(
                    ((bulkDoneCount + bulkErrorCount) / bulkQueue.length) * 100
                  )}%`,
                }}
              />
            </div>

            {bulkErrorCount > 0 && (
              <div className="border border-[#EDEDED] bg-[#0D0D0D] p-3 text-xs text-[#EDEDED]">
                <span className="block tech-label text-[#EDEDED] mb-1 num-tabular">
                  {bulkErrorCount} FOTOĞRAFTA HATA OLUŞTU (KUYRUK DEVAM ETTİ)
                </span>
                <p className="text-[11px] text-[#737373]">
                  Son hata: {bulkErrorItems[bulkErrorItems.length - 1]?.errorText}
                </p>
              </div>
            )}

            {!bulkRunning && bulkDoneCount > 0 && (
              <button
                type="button"
                onClick={() => onCompleteNavigate('pending')}
                className="w-full bg-[#EDEDED] text-[#0D0D0D] py-3 px-4 tech-label font-medium flex items-center justify-between rounded-none"
              >
                <span>
                  DOLABIMDA DETAY BEKLEYEN PARÇALARI DÜZENLE ({bulkDoneCount})
                </span>
                <ArrowRight size={14} strokeWidth={1.25} />
              </button>
            )}
          </div>

          <div className="divide-y divide-[#262626] max-h-96 overflow-y-auto">
            {bulkQueue.map((qItem) => {
              const statusLabel =
                qItem.status === 'pending'
                  ? 'BEKLİYOR'
                  : qItem.status === 'processing'
                  ? 'İŞLENİYOR'
                  : qItem.status === 'done'
                  ? 'TAMAMLANDI'
                  : 'HATA';

              return (
                <div
                  key={qItem.id}
                  className="p-3 flex items-center gap-3 bg-[#0D0D0D]"
                >
                  <span className="tech-label text-[#737373] num-tabular w-6 shrink-0">
                    {String(qItem.index).padStart(2, '0')}
                  </span>

                  <div className="w-10 h-12 bg-[#161616] border border-[#262626] shrink-0 flex items-center justify-center p-1">
                    {qItem.thumbUrl ? (
                      <img
                        src={qItem.thumbUrl}
                        alt={qItem.fileName}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-[9px] text-[#737373] num-tabular">
                        4:5
                      </span>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-[#EDEDED] truncate">
                      {qItem.savedName || qItem.fileName}
                    </p>
                    <p className="tech-label text-[#737373] break-words">
                      {qItem.status === 'error'
                        ? qItem.errorText
                        : qItem.stageText}
                    </p>
                  </div>

                  <span
                    className={`tech-label px-2 py-0.5 border shrink-0 ${
                      qItem.status === 'done'
                        ? 'border-[#EDEDED] text-[#EDEDED]'
                        : qItem.status === 'processing'
                        ? 'bg-[#EDEDED] text-[#0D0D0D] border-[#EDEDED]'
                        : qItem.status === 'error'
                        ? 'border-[#EDEDED] bg-[#151515] text-[#EDEDED]'
                        : 'border-[#262626] text-[#737373]'
                    }`}
                  >
                    {statusLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Aktif İşlem Aşaması */}
      {processingStage && (
        <div className="mb-6 border border-[#EDEDED] bg-[#151515] p-4">
          <span className="tech-label text-[#EDEDED]">{processingStage}</span>
        </div>
      )}

      {/* Okunan Barkod / Etiket Özeti Şeridi */}
      {scannedOcr && (
        <div className="mb-6 border border-[#262626] bg-[#151515] p-4 space-y-2">
          <span className="block tech-label text-[#737373]">
            ETİKETTEN OKUNAN VERİLER
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="tech-label text-[#737373] block">BARKOD</span>
              <span className="num-tabular text-[#EDEDED]">
                {scannedOcr.eanBarcode || '—'}
              </span>
            </div>
            <div>
              <span className="tech-label text-[#737373] block">MODEL / RENK KODU</span>
              <span className="num-tabular text-[#EDEDED]">
                {[scannedOcr.modelCode, scannedOcr.colorCode]
                  .filter(Boolean)
                  .join(' / ') || '—'}
              </span>
            </div>
            <div>
              <span className="tech-label text-[#737373] block">RENK</span>
              <span className="text-[#EDEDED]">
                {scannedOcr.printedColorName || color || '—'}
              </span>
            </div>
            <div>
              <span className="tech-label text-[#737373] block">BEDEN</span>
              <span className="num-tabular text-[#EDEDED]">
                {scannedOcr.size || size || '—'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ÜRÜN FOTOĞRAFI ÇEKME / YÜKLEME YÖNLENDİRMESİ */}
      {missingProductPhotoPrompt && (
        <div className="mb-6 border border-[#EDEDED] bg-[#151515] p-5 space-y-4">
          <div className="flex items-start gap-2.5">
            <AlertCircle
              size={16}
              strokeWidth={1.25}
              className="text-[#EDEDED] shrink-0 mt-0.5"
            />
            <div>
              <span className="block tech-label text-[#EDEDED] mb-1">
                ÜRÜN FOTOĞRAFI EKLEYİN (STÜDYO FLAT-LAY)
              </span>
              <p className="text-xs text-[#EDEDED] leading-relaxed">
                Ürünün kendi fotoğrafını çekin veya galeriden yükleyin; görsel
                kırışıklıkları giderilmiş, kolları düzgün açılmış temiz stüdyo flat-lay
                vitrin görünümüne dönüştürülerek okunan künyeyle kaydedilecek.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={Boolean(processingStage)}
              onClick={() => fallbackPhotoCameraRef.current?.click()}
              className="bg-[#EDEDED] text-[#0D0D0D] py-3.5 px-4 tech-label font-medium flex items-center justify-center gap-2 rounded-none"
            >
              <Camera size={14} strokeWidth={1.25} />
              <span>ÜRÜNÜN FOTOĞRAFINI ÇEK</span>
            </button>

            <button
              type="button"
              disabled={Boolean(processingStage)}
              onClick={() => fallbackPhotoGalleryRef.current?.click()}
              className="border border-[#EDEDED] bg-[#0D0D0D] text-[#EDEDED] hover:bg-[#EDEDED] hover:text-[#0D0D0D] py-3.5 px-4 tech-label flex items-center justify-center gap-2 transition-colors rounded-none"
            >
              <ImagePlus size={14} strokeWidth={1.25} />
              <span>GALERİDEN FOTOĞRAF YÜKLE</span>
            </button>
          </div>
        </div>
      )}

      {/* Şeffaf AI / Stüdyo Fallback Bildirimi */}
      {infoNoticeMsg && (
        <div className="mb-6 border border-[#262626] bg-[#151515] p-4 flex items-start gap-2.5 text-xs text-[#EDEDED]">
          <AlertCircle size={15} strokeWidth={1.25} className="shrink-0 mt-0.5" />
          <div>
            <span className="block tech-label text-[#737373] mb-1">
              STÜDYO &amp; ARAMA BİLDİRİMİ
            </span>
            <span>{infoNoticeMsg}</span>
          </div>
        </div>
      )}

      {/* Kayıt Hatası */}
      {saveErrorMsg && (
        <div className="mb-6 border border-[#EDEDED] bg-[#151515] p-4 flex items-start gap-2.5 text-xs text-[#EDEDED]">
          <AlertCircle size={15} strokeWidth={1.25} className="shrink-0 mt-0.5" />
          <div>
            <span className="block tech-label text-[#EDEDED] mb-1">
              İŞLEM HATASI
            </span>
            <span>{saveErrorMsg}</span>
          </div>
        </div>
      )}

      {/* SADELEŞTİRİLMİŞ SİLÜET & KÜNYE ONAY FORMU */}
      {formReady && (
        <form
          onSubmit={handleSubmitGarment}
          noValidate
          className="border-t border-[#262626] pt-8 grid grid-cols-1 sm:grid-cols-12 gap-6"
        >
          {/* Sol: 4:5 #161616 Lookbook Önizlemesi */}
          <div className="sm:col-span-5 space-y-3">
            <span className="block tech-label text-[#737373]">
              4:5 STÜDYO FLAT-LAY KADRAJI
            </span>
            <div className="aspect-[4/5] w-full bg-[#161616] border border-[#262626] p-8 flex items-center justify-center">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Önizleme"
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="text-center space-y-2">
                  <span className="block tech-label text-[#737373]">
                    GÖRSEL HENÜZ EKLENMEDİ
                  </span>
                  <button
                    type="button"
                    onClick={() => fallbackPhotoCameraRef.current?.click()}
                    className="border border-[#EDEDED] px-3 py-1.5 tech-label text-[#EDEDED]"
                  >
                    + FOTOĞRAF EKLE
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => fallbackPhotoCameraRef.current?.click()}
                className="border border-[#262626] hover:border-[#EDEDED] py-2 px-2 tech-label text-[#EDEDED] text-center"
              >
                YENİDEN ÇEK
              </button>
              <button
                type="button"
                onClick={() => fallbackPhotoGalleryRef.current?.click()}
                className="border border-[#262626] hover:border-[#EDEDED] py-2 px-2 tech-label text-[#EDEDED] text-center"
              >
                DOSYADAN DEĞİŞTİR
              </button>
            </div>
          </div>

          {/* Sağ: Sadeleştirilmiş Parça Künyesi */}
          <div className="sm:col-span-7 space-y-4">
            {/* Ürün Linki (Referans URL) */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="tech-label text-[#737373]">
                  ÜRÜN LİNKİ (REFERANS URL)
                </label>
                {referenceUrl.startsWith('http') && (
                  <a
                    href={referenceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="tech-label text-[#EDEDED] inline-flex items-center gap-1 underline"
                  >
                    <span>SAYFAYI AÇ</span>
                    <ExternalLink size={11} strokeWidth={1.25} />
                  </a>
                )}
              </div>
              <input
                type="url"
                value={referenceUrl}
                onChange={(e) => setReferenceUrl(e.target.value)}
                placeholder="https://..."
                className="w-full bg-[#0D0D0D] border border-[#262626] px-3 py-2.5 text-xs text-[#EDEDED] rounded-none"
              />
            </div>

            {/* Parça Adı & Marka */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block tech-label text-[#737373] mb-1.5">
                  PARÇA ADI
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ör. Ekru Polo Yaka Triko"
                  className="w-full bg-[#0D0D0D] border border-[#262626] px-3 py-2.5 text-xs text-[#EDEDED] rounded-none"
                />
              </div>

              <div>
                <label className="block tech-label text-[#737373] mb-1.5">
                  MARKA
                </label>
                <input
                  type="text"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="COS / DeFacto / Zara"
                  className="w-full bg-[#0D0D0D] border border-[#262626] px-3 py-2.5 text-xs text-[#EDEDED] rounded-none"
                />
              </div>
            </div>

            {/* Kategori, Beden (Size) & Fiyat */}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block tech-label text-[#737373] mb-1.5">
                  KATEGORİ
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as GarmentCategory)}
                  className="w-full bg-[#0D0D0D] border border-[#262626] px-2.5 py-2.5 text-xs text-[#EDEDED] rounded-none"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block tech-label text-[#737373] mb-1.5">
                  BEDEN (SIZE)
                </label>
                <input
                  type="text"
                  list="atelier-size-presets"
                  value={size}
                  onChange={(e) => setSize(e.target.value.toUpperCase())}
                  placeholder="L / M / 32"
                  className="w-full bg-[#0D0D0D] border border-[#262626] px-3 py-2.5 text-xs text-[#EDEDED] num-tabular rounded-none"
                />
                <datalist id="atelier-size-presets">
                  {SIZE_PRESETS.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block tech-label text-[#737373] mb-1.5">
                  FİYAT (TL · OPSİYONEL)
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={priceInput}
                  onChange={(e) => setPriceInput(e.target.value)}
                  placeholder="0"
                  className="w-full bg-[#0D0D0D] border border-[#262626] px-3 py-2.5 text-xs text-[#EDEDED] num-tabular rounded-none"
                />
              </div>
            </div>

            {/* Kalıp / Fit */}
            <div>
              <label className="block tech-label text-[#737373] mb-1.5">
                KALIP / FIT
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {FIT_PRESETS.map((preset) => {
                  const isSelected = fit.toLowerCase() === preset.toLowerCase();
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setFit(preset)}
                      className={`px-2.5 py-1 border tech-label rounded-none transition-colors ${
                        isSelected
                          ? 'bg-[#EDEDED] text-[#0D0D0D] border-[#EDEDED] font-medium'
                          : 'bg-[#0D0D0D] text-[#737373] border-[#262626] hover:text-[#EDEDED]'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                value={fit}
                onChange={(e) => setFit(e.target.value)}
                placeholder="Regular / Oversize / Relaxed"
                className="w-full bg-[#0D0D0D] border border-[#262626] px-3 py-2 text-xs text-[#EDEDED] rounded-none"
              />
            </div>

            {/* Yaka / Kesim Detayı */}
            <div>
              <label className="block tech-label text-[#737373] mb-1.5">
                YAKA / KESİM DETAYI
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {COLLAR_CUT_PRESETS.map((preset) => {
                  const isSelected =
                    collarCut.toLowerCase() === preset.toLowerCase();
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        setCollarCut((prev) =>
                          prev.toLowerCase() === preset.toLowerCase() ? '' : preset
                        )
                      }
                      className={`px-2 py-1 border tech-label rounded-none transition-colors ${
                        isSelected
                          ? 'bg-[#EDEDED] text-[#0D0D0D] border-[#EDEDED] font-medium'
                          : 'bg-[#0D0D0D] text-[#737373] border-[#262626] hover:text-[#EDEDED]'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                value={collarCut}
                onChange={(e) => setCollarCut(e.target.value)}
                placeholder="Ör. Polo Yaka, Fermuarlı Yaka, Bisiklet Yaka, Düz Paça"
                className="w-full bg-[#0D0D0D] border border-[#262626] px-3 py-2 text-xs text-[#EDEDED] rounded-none"
              />
            </div>

            {/* Renk Adı & Otomatik Üretilen HEX Kodu */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block tech-label text-[#737373] mb-1.5">
                  RENK ADI
                </label>
                <input
                  type="text"
                  value={color}
                  onChange={(e) => {
                    const val = e.target.value;
                    setColor(val);
                    const matched = resolveColorAndHex({ colorName: val });
                    if (matched.source === 'dictionary') {
                      setHexColor(matched.hex);
                    }
                  }}
                  placeholder="Ekru / Melanj Gri / Lacivert"
                  className="w-full bg-[#0D0D0D] border border-[#262626] px-3 py-2.5 text-xs text-[#EDEDED] rounded-none"
                />
              </div>

              <div>
                <label className="block tech-label text-[#737373] mb-1.5">
                  OTOMATİK HEX KODU
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={isValidHex(hexColor) ? hexColor : NEUTRAL_UNKNOWN_HEX}
                    onChange={(e) => {
                      const nextHex = e.target.value.toUpperCase();
                      setHexColor(nextHex);
                      if (!color.trim() || color === 'Belirsiz Ton') {
                        setColor(estimateTurkishColorFromHex(nextHex));
                      }
                    }}
                    className="w-10 h-9 p-0 border border-[#262626] bg-[#0D0D0D] cursor-pointer"
                  />
                  <input
                    type="text"
                    value={hexColor}
                    onChange={(e) => setHexColor(e.target.value.toUpperCase())}
                    className="flex-1 bg-[#0D0D0D] border border-[#262626] px-3 py-2.5 text-xs text-[#EDEDED] num-tabular rounded-none"
                  />
                </div>
              </div>
            </div>

            {/* Barkod / Model Kodu */}
            <div>
              <label className="block tech-label text-[#737373] mb-1.5">
                BARKOD / MODEL KODU
              </label>
              <input
                type="text"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="Ör. 8684582707704 · G7699AX / ER103"
                className="w-full bg-[#0D0D0D] border border-[#262626] px-3 py-2.5 text-xs text-[#EDEDED] num-tabular rounded-none"
              />
            </div>

            {saveErrorMsg && (
              <div className="border border-[#EDEDED] bg-[#151515] p-3 text-xs text-[#EDEDED]">
                {saveErrorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full bg-[#EDEDED] text-[#0D0D0D] py-3.5 px-4 tech-label font-medium flex items-center justify-center gap-2 rounded-none disabled:opacity-50"
            >
              <Check size={14} strokeWidth={1.25} />
              <span>
                {saving
                  ? 'SUPABASE STORAGE & VERİTABANINA KAYDEDİLİYOR...'
                  : activeMode === 'owned'
                  ? 'ONAYLA VE DOLABIMA KAYDET'
                  : 'İSTEK LİSTESİNE KAYDET'}
              </span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
