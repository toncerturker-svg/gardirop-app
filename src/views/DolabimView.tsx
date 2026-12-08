import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  RotateCcw,
  Sparkles,
  ShoppingBag,
  Trash2,
  ExternalLink,
  Check,
  AlertCircle,
  ScanBarcode,
} from 'lucide-react';
import { GarmentCard } from '../components/GarmentCard';
import { downscaleImageBlob } from '../lib/imageProcessor';
import { scanBarcodeLabelAndLookupProduct } from '../lib/gemini';
import {
  COLLAR_CUT_PRESETS,
  estimateTurkishColorFromHex,
  FIT_PRESETS,
  getReferenceUrl,
  isItemPendingDetails,
  isValidHex,
  NEUTRAL_UNKNOWN_HEX,
  resolveColorAndHex,
  SIZE_PRESETS,
} from '../lib/garmentMeta';
import { withTimeout } from '../lib/timeout';
import type { GarmentCategory, WardrobeItem } from '../types';

export type WardrobeSubTab = 'owned' | 'laundry' | 'wishlist' | 'pending';

const ALL_CATEGORIES: GarmentCategory[] = [
  'Üst Giyim',
  'Alt Giyim',
  'Dış Giyim',
  'Ayakkabı',
  'Aksesuar',
];

const CATEGORY_FILTERS: ('Tümü' | GarmentCategory)[] = [
  'Tümü',
  ...ALL_CATEGORIES,
];

export interface GarmentUpdatePayload {
  id: string;
  name: string;
  brand: string;
  category: GarmentCategory;
  color: string;
  hex_color: string;
  fit: string;
  collar_cut: string;
  size: string;
  barcode: string;
  product_url: string | null;
  price: number;
  is_clean: boolean;
  clearPendingMarker: boolean;
}

interface DolabimViewProps {
  items: WardrobeItem[];
  initialSubTab?: WardrobeSubTab;
  onUpdateItem: (payload: GarmentUpdatePayload) => Promise<void>;
  onToggleClean: (item: WardrobeItem) => Promise<void>;
  onWashAllDirty: () => Promise<void>;
  onMarkPurchased: (item: WardrobeItem) => Promise<void>;
  onDeleteItem: (item: WardrobeItem) => Promise<void>;
  onOpenInKombinStudio?: (item: WardrobeItem) => void;
}

export const DolabimView: React.FC<DolabimViewProps> = ({
  items,
  initialSubTab = 'owned',
  onUpdateItem,
  onToggleClean,
  onWashAllDirty,
  onMarkPurchased,
  onDeleteItem,
  onOpenInKombinStudio,
}) => {
  const [subTab, setSubTab] = useState<WardrobeSubTab>(initialSubTab);
  const [categoryFilter, setCategoryFilter] = useState<'Tümü' | GarmentCategory>(
    'Tümü'
  );
  const [washingAll, setWashingAll] = useState(false);

  // Detay & Düzenleme Modalı State (Sadeleştirilmiş Silüet & Barkod Künyesi)
  const modalLabelInputRef = useRef<HTMLInputElement>(null);
  const [detailItem, setDetailItem] = useState<WardrobeItem | null>(null);
  const [editReferenceUrl, setEditReferenceUrl] = useState('');
  const [editName, setEditName] = useState('');
  const [editBrand, setEditBrand] = useState('');
  const [editCategory, setEditCategory] = useState<GarmentCategory>('Üst Giyim');
  const [editFit, setEditFit] = useState('Regular');
  const [editCollarCut, setEditCollarCut] = useState('');
  const [editSize, setEditSize] = useState('');
  const [editColor, setEditColor] = useState('');
  const [editHexColor, setEditHexColor] = useState(NEUTRAL_UNKNOWN_HEX);
  const [editBarcode, setEditBarcode] = useState('');
  const [editPriceInput, setEditPriceInput] = useState('');
  const [editIsClean, setEditIsClean] = useState(true);
  const [scanningModalLabel, setScanningModalLabel] = useState<string | null>(
    null
  );
  const [savingEdit, setSavingEdit] = useState(false);
  const [editErrorMsg, setEditErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const ownedItems = useMemo(
    () => items.filter((i) => i.status === 'owned'),
    [items]
  );
  const dirtyItems = useMemo(
    () => items.filter((i) => i.status === 'owned' && !i.is_clean),
    [items]
  );
  const wishlistItems = useMemo(
    () => items.filter((i) => i.status === 'wishlist'),
    [items]
  );
  const pendingDetailItems = useMemo(
    () => ownedItems.filter((i) => isItemPendingDetails(i)),
    [ownedItems]
  );

  const visibleItems = useMemo(() => {
    const base =
      subTab === 'owned'
        ? ownedItems
        : subTab === 'laundry'
        ? dirtyItems
        : subTab === 'pending'
        ? pendingDetailItems
        : wishlistItems;

    if (categoryFilter === 'Tümü') return base;
    return base.filter((i) => i.category === categoryFilter);
  }, [
    subTab,
    categoryFilter,
    ownedItems,
    dirtyItems,
    pendingDetailItems,
    wishlistItems,
  ]);

  const openDetailEditor = (item: WardrobeItem) => {
    setDetailItem(item);
    setEditReferenceUrl(getReferenceUrl(item));
    setEditName(item.name);
    setEditBrand(item.brand || '');
    setEditCategory(item.category);
    setEditFit(item.fit === 'Detay Bekliyor' ? 'Regular' : item.fit || 'Regular');
    setEditCollarCut(item.collar_cut || '');
    setEditSize(item.size || '');
    setEditColor(item.color || '');
    setEditHexColor(
      isValidHex(item.hex_color) ? item.hex_color : NEUTRAL_UNKNOWN_HEX
    );
    setEditBarcode(item.barcode || '');
    setEditPriceInput(Number(item.price) > 0 ? String(Number(item.price)) : '');
    setEditIsClean(item.is_clean);
    setScanningModalLabel(null);
    setEditErrorMsg(null);
  };

  const handleModalBarcodeScan = async (file: File) => {
    setEditErrorMsg(null);
    setScanningModalLabel('ETİKET OKUNUYOR...');
    try {
      const downscaled = await downscaleImageBlob(file, 1280);
      const lookup = await withTimeout(
        scanBarcodeLabelAndLookupProduct(
          downscaled.base64,
          'image/png',
          (stage) => setScanningModalLabel(stage)
        ),
        45000,
        'Etiket okuma işlemi zaman aşımına uğradı (45 sn).'
      );
      downscaled.base64 = '';

      if (lookup.sourceUrl) setEditReferenceUrl(lookup.sourceUrl);
      if (lookup.name) setEditName(lookup.name);
      if (lookup.brand) setEditBrand(lookup.brand);
      setEditCategory(lookup.category);
      if (lookup.fit) setEditFit(lookup.fit);
      if (lookup.collar_cut) setEditCollarCut(lookup.collar_cut);
      if (lookup.size) setEditSize(lookup.size);
      if (lookup.color && lookup.color !== 'Belirsiz Ton') {
        setEditColor(lookup.color);
        setEditHexColor(lookup.hex_color);
      }
      if (lookup.ocr.combinedBarcodeLabel) {
        setEditBarcode(lookup.ocr.combinedBarcodeLabel);
      }
      if (lookup.price > 0 && !editPriceInput) {
        setEditPriceInput(String(lookup.price));
      }
      if (!lookup.foundOnline) {
        setEditErrorMsg(
          'Etiket kodları okundu ancak web ürün sayfası bulunamadı; okunan beden, renk ve model kodu alanlara aktarıldı.'
        );
      }
    } catch (err) {
      setEditErrorMsg(
        err instanceof Error
          ? `Etiket okuma hatası: ${err.message}`
          : 'Etiket okunamadı.'
      );
    } finally {
      setScanningModalLabel(null);
    }
  };

  const handleSaveDetailEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailItem) return;
    setEditErrorMsg(null);

    const finalHex = isValidHex(editHexColor)
      ? editHexColor.trim().toUpperCase()
      : detailItem.hex_color || NEUTRAL_UNKNOWN_HEX;
    const finalColor =
      editColor.trim() || estimateTurkishColorFromHex(finalHex);
    const finalName = editName.trim() || detailItem.name || 'Gardırop Parçası';

    const cleanUrl =
      editReferenceUrl.trim().startsWith('http://') ||
      editReferenceUrl.trim().startsWith('https://')
        ? editReferenceUrl.trim()
        : null;

    setSavingEdit(true);
    try {
      await onUpdateItem({
        id: detailItem.id,
        name: finalName,
        brand: editBrand.trim(),
        category: editCategory,
        color: finalColor,
        hex_color: finalHex,
        fit: editFit.trim() || 'Regular',
        collar_cut: editCollarCut.trim(),
        size: editSize.trim(),
        barcode: editBarcode.trim(),
        product_url: cleanUrl,
        price: Number(editPriceInput) > 0 ? Number(editPriceInput) : 0,
        is_clean: editIsClean,
        clearPendingMarker: detailItem.status === 'owned',
      });
      setDetailItem(null);
    } catch (err) {
      setEditErrorMsg(
        err instanceof Error
          ? err.message
          : 'Değişiklikler kaydedilirken hata oluştu.'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleWashAll = async () => {
    if (!dirtyItems.length) return;
    setWashingAll(true);
    try {
      await onWashAllDirty();
    } finally {
      setWashingAll(false);
    }
  };

  return (
    <div>
      {/* Üst Sekmeler: Dolabımdakiler | Kirli Sepeti | İstek Listesi */}
      <div className="grid grid-cols-3 border border-[#262626] divide-x divide-[#262626] mb-3">
        <button
          type="button"
          onClick={() => setSubTab('owned')}
          className={`py-3 px-2 tech-label num-tabular transition-colors rounded-none ${
            subTab === 'owned'
              ? 'bg-[#EDEDED] text-[#0D0D0D] font-medium'
              : 'bg-[#0D0D0D] text-[#737373] hover:text-[#EDEDED]'
          }`}
        >
          DOLABIMDAKİLER ({ownedItems.length})
        </button>

        <button
          type="button"
          onClick={() => setSubTab('laundry')}
          className={`py-3 px-2 tech-label num-tabular transition-colors rounded-none ${
            subTab === 'laundry'
              ? 'bg-[#EDEDED] text-[#0D0D0D] font-medium'
              : 'bg-[#0D0D0D] text-[#737373] hover:text-[#EDEDED]'
          }`}
        >
          KİRLİ SEPETİ ({dirtyItems.length})
        </button>

        <button
          type="button"
          onClick={() => setSubTab('wishlist')}
          className={`py-3 px-2 tech-label num-tabular transition-colors rounded-none ${
            subTab === 'wishlist'
              ? 'bg-[#EDEDED] text-[#0D0D0D] font-medium'
              : 'bg-[#0D0D0D] text-[#737373] hover:text-[#EDEDED]'
          }`}
        >
          İSTEK LİSTESİ ({wishlistItems.length})
        </button>
      </div>

      {/* Detay Bekleyenler Hızlı Filtresi */}
      {(pendingDetailItems.length > 0 || subTab === 'pending') && (
        <div className="mb-4">
          <button
            type="button"
            onClick={() =>
              setSubTab((prev) => (prev === 'pending' ? 'owned' : 'pending'))
            }
            className={`w-full py-2.5 px-3.5 border flex items-center justify-between tech-label num-tabular transition-colors rounded-none ${
              subTab === 'pending'
                ? 'bg-[#EDEDED] text-[#0D0D0D] border-[#EDEDED] font-medium'
                : 'bg-[#151515] text-[#EDEDED] border-[#262626] hover:border-[#EDEDED]'
            }`}
          >
            <span>DETAY BEKLEYEN PARÇALAR (SİLÜET &amp; ETİKET ONAYI)</span>
            <span
              className={`px-2 py-0.5 border num-tabular ${
                subTab === 'pending'
                  ? 'border-[#0D0D0D] text-[#0D0D0D]'
                  : 'border-[#EDEDED] text-[#EDEDED]'
              }`}
            >
              {pendingDetailItems.length} PARÇA
            </span>
          </button>
        </div>
      )}

      {/* Kategori Filtre Şeridi */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-4 mb-6 border-b border-[#262626]">
        {CATEGORY_FILTERS.map((cat) => {
          const active = categoryFilter === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`shrink-0 px-2.5 py-1.5 border tech-label rounded-none transition-colors ${
                active
                  ? 'bg-[#EDEDED] text-[#0D0D0D] border-[#EDEDED]'
                  : 'bg-[#0D0D0D] text-[#737373] border-[#262626] hover:text-[#EDEDED]'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Kirli Sepeti Tek Tuş Yıkama Bitti Şeridi */}
      {subTab === 'laundry' && dirtyItems.length > 0 && (
        <div className="mb-6 bg-[#151515] border border-[#262626] p-4 flex items-center justify-between gap-4">
          <div>
            <span className="block tech-label text-[#EDEDED] num-tabular">
              {dirtyItems.length} PARÇA YIKAMA BEKLİYOR
            </span>
            <p className="text-xs text-[#737373] mt-0.5">
              Yıkama tamamlandığında tüm parçaları tek dokunuşla aktif dolaba döndürün.
            </p>
          </div>
          <button
            type="button"
            onClick={handleWashAll}
            disabled={washingAll}
            className="shrink-0 bg-[#EDEDED] text-[#0D0D0D] px-4 py-2.5 tech-label font-medium flex items-center gap-1.5 rounded-none disabled:opacity-50"
          >
            <RotateCcw size={13} strokeWidth={1.25} />
            <span>{washingAll ? 'GÜNCELLENİYOR...' : 'YIKAMA BİTTİ'}</span>
          </button>
        </div>
      )}

      {/* Kıyafet Grid Listesi */}
      {visibleItems.length === 0 ? (
        <div className="border border-[#262626] bg-[#151515] py-16 px-6 text-center">
          <p className="tech-label text-[#737373]">KAYIT BULUNAMADI</p>
          <p className="text-xs text-[#737373] mt-2">
            Bu filtrede gösterilecek kıyafet parçası bulunmuyor.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-8">
          {visibleItems.map((item) => (
            <GarmentCard
              key={item.id}
              item={item}
              onClick={(it) => openDetailEditor(it)}
              actionSlot={
                item.status === 'wishlist' ? (
                  <div className="flex flex-col gap-1.5 pt-1">
                    {onOpenInKombinStudio && (
                      <button
                        type="button"
                        onClick={() => onOpenInKombinStudio(item)}
                        className="w-full border border-[#EDEDED] bg-[#0D0D0D] text-[#EDEDED] hover:bg-[#EDEDED] hover:text-[#0D0D0D] py-2 px-2 tech-label flex items-center justify-center gap-1.5 transition-colors rounded-none"
                      >
                        <Sparkles size={11} strokeWidth={1.25} />
                        <span>DOLABIMLA KOMBİNLE</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onMarkPurchased(item)}
                      className="w-full bg-[#EDEDED] text-[#0D0D0D] py-2 px-2 tech-label font-medium flex items-center justify-center gap-1.5 rounded-none"
                    >
                      <ShoppingBag size={11} strokeWidth={1.25} />
                      <span>SATIN ALDIM</span>
                    </button>
                  </div>
                ) : undefined
              }
            />
          ))}
        </div>
      )}

      {/* Sadeleştirilmiş Detay & Künye Düzenleme Modalı */}
      {detailItem && (
        <div
          className="fixed inset-0 z-50 bg-[#0D0D0D]/95 overflow-y-auto px-4 py-6"
          onClick={() => setDetailItem(null)}
        >
          <div
            className="max-w-xl mx-auto bg-[#0D0D0D] border border-[#262626]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#262626]">
              <div className="flex items-center gap-2">
                <span className="tech-label text-[#737373]">
                  SİLÜET &amp; ETİKET DÜZENLEME
                </span>
                {isItemPendingDetails(detailItem) && (
                  <span className="tech-label px-1.5 py-0.5 bg-[#EDEDED] text-[#0D0D0D] font-medium">
                    DETAY BEKLİYOR
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="text-[#737373] hover:text-[#EDEDED] p-1"
              >
                <X size={18} strokeWidth={1.25} />
              </button>
            </div>

            {/* 4:5 Lookbook Görsel Alanı */}
            <div className="aspect-[4/5] max-h-80 w-full bg-[#161616] border-b border-[#262626] p-8 flex items-center justify-center">
              <img
                src={detailItem.resolved_image_url || detailItem.image_url}
                alt={detailItem.name}
                className="w-full h-full object-contain"
              />
            </div>

            {/* Giyim ve Maliyet İstatistik Şeridi */}
            <div className="grid grid-cols-3 border-b border-[#262626] divide-x divide-[#262626] bg-[#151515]">
              <div className="p-3">
                <span className="block tech-label text-[#737373]">GİYİLME</span>
                <span className="text-xs text-[#EDEDED] num-tabular mt-0.5 block">
                  {detailItem.wear_count} Kez
                </span>
              </div>
              <div className="p-3">
                <span className="block tech-label text-[#737373]">
                  GİYİM BAŞI MALİYET
                </span>
                <span className="text-xs text-[#EDEDED] num-tabular mt-0.5 block">
                  {Number(editPriceInput) > 0
                    ? detailItem.wear_count > 0
                      ? `${Math.round(
                          Number(editPriceInput) / detailItem.wear_count
                        ).toLocaleString('tr-TR')} TL`
                      : `${Number(editPriceInput).toLocaleString('tr-TR')} TL (0x)`
                    : 'Fiyat Girilmedi'}
                </span>
              </div>
              <div className="p-3">
                <span className="block tech-label text-[#737373]">SON GİYİM</span>
                <span className="text-xs text-[#EDEDED] num-tabular mt-0.5 block">
                  {detailItem.last_worn_at
                    ? new Date(detailItem.last_worn_at).toLocaleDateString('tr-TR')
                    : 'Henüz Yok'}
                </span>
              </div>
            </div>

            {/* Modal İçi Hızlı Barkod / Etiket Tara Butonu */}
            <div className="px-5 pt-4">
              <input
                ref={modalLabelInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) handleModalBarcodeScan(f);
                }}
              />
              <button
                type="button"
                disabled={Boolean(scanningModalLabel)}
                onClick={() => modalLabelInputRef.current?.click()}
                className="w-full border border-[#EDEDED] bg-[#151515] hover:bg-[#EDEDED] hover:text-[#0D0D0D] text-[#EDEDED] py-2.5 px-3 tech-label flex items-center justify-center gap-2 transition-colors rounded-none"
              >
                <ScanBarcode size={14} strokeWidth={1.25} />
                <span>
                  {scanningModalLabel ||
                    'BARKOD / ETİKET TARA İLE KÜNYEYİ OTOMATİK DOLDUR'}
                </span>
              </button>
            </div>

            {/* Düzenleme Formu (Kumaş Yüzdesi & Bakım Rehberi Yok) */}
            <form onSubmit={handleSaveDetailEdit} className="p-5 space-y-4">
              {/* Ürün Linki */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="tech-label text-[#737373]">
                    ÜRÜN LİNKİ (REFERANS URL)
                  </label>
                  {editReferenceUrl.startsWith('http') && (
                    <a
                      href={editReferenceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 tech-label text-[#EDEDED] underline"
                    >
                      <span>MAĞAZADA AÇ</span>
                      <ExternalLink size={11} strokeWidth={1.25} />
                    </a>
                  )}
                </div>
                <input
                  type="url"
                  value={editReferenceUrl}
                  onChange={(e) => setEditReferenceUrl(e.target.value)}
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
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full bg-[#0D0D0D] border border-[#262626] px-3 py-2.5 text-xs text-[#EDEDED] rounded-none"
                  />
                </div>
                <div>
                  <label className="block tech-label text-[#737373] mb-1.5">
                    MARKA
                  </label>
                  <input
                    type="text"
                    value={editBrand}
                    onChange={(e) => setEditBrand(e.target.value)}
                    placeholder="COS / DeFacto"
                    className="w-full bg-[#0D0D0D] border border-[#262626] px-3 py-2.5 text-xs text-[#EDEDED] rounded-none"
                  />
                </div>
              </div>

              {/* Kategori, Beden & Fiyat */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block tech-label text-[#737373] mb-1.5">
                    KATEGORİ
                  </label>
                  <select
                    value={editCategory}
                    onChange={(e) =>
                      setEditCategory(e.target.value as GarmentCategory)
                    }
                    className="w-full bg-[#0D0D0D] border border-[#262626] px-2.5 py-2.5 text-xs text-[#EDEDED] rounded-none"
                  >
                    {ALL_CATEGORIES.map((c) => (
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
                    list="atelier-modal-sizes"
                    value={editSize}
                    onChange={(e) => setEditSize(e.target.value.toUpperCase())}
                    placeholder="L / M"
                    className="w-full bg-[#0D0D0D] border border-[#262626] px-3 py-2.5 text-xs text-[#EDEDED] num-tabular rounded-none"
                  />
                  <datalist id="atelier-modal-sizes">
                    {SIZE_PRESETS.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block tech-label text-[#737373] mb-1.5">
                    FİYAT (TL)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={editPriceInput}
                    onChange={(e) => setEditPriceInput(e.target.value)}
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
                    const active =
                      editFit.trim().toLowerCase() === preset.toLowerCase();
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setEditFit(preset)}
                        className={`px-2.5 py-1 border tech-label rounded-none transition-colors ${
                          active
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
                  value={editFit}
                  onChange={(e) => setEditFit(e.target.value)}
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
                    const active =
                      editCollarCut.trim().toLowerCase() ===
                      preset.toLowerCase();
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() =>
                          setEditCollarCut((prev) =>
                            prev.toLowerCase() === preset.toLowerCase()
                              ? ''
                              : preset
                          )
                        }
                        className={`px-2 py-1 border tech-label rounded-none transition-colors ${
                          active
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
                  value={editCollarCut}
                  onChange={(e) => setEditCollarCut(e.target.value)}
                  placeholder="Polo Yaka / Fermuarlı Yaka / Bisiklet Yaka / Düz Paça"
                  className="w-full bg-[#0D0D0D] border border-[#262626] px-3 py-2 text-xs text-[#EDEDED] rounded-none"
                />
              </div>

              {/* Renk Adı & HEX Örneği */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block tech-label text-[#737373] mb-1.5">
                    RENK ADI
                  </label>
                  <input
                    type="text"
                    value={editColor}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditColor(val);
                      const matched = resolveColorAndHex({ colorName: val });
                      if (matched.source === 'dictionary') {
                        setEditHexColor(matched.hex);
                      }
                    }}
                    className="w-full bg-[#0D0D0D] border border-[#262626] px-3 py-2.5 text-xs text-[#EDEDED] rounded-none"
                  />
                </div>

                <div>
                  <label className="block tech-label text-[#737373] mb-1.5">
                    HEX KODU
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={
                        isValidHex(editHexColor)
                          ? editHexColor
                          : NEUTRAL_UNKNOWN_HEX
                      }
                      onChange={(e) => {
                        const nextHex = e.target.value.toUpperCase();
                        setEditHexColor(nextHex);
                      }}
                      className="w-10 h-9 p-0 border border-[#262626] bg-[#0D0D0D] cursor-pointer"
                    />
                    <input
                      type="text"
                      value={editHexColor}
                      onChange={(e) =>
                        setEditHexColor(e.target.value.toUpperCase())
                      }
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
                  value={editBarcode}
                  onChange={(e) => setEditBarcode(e.target.value)}
                  placeholder="Ör. 8684582707704 · G7699AX / ER103"
                  className="w-full bg-[#0D0D0D] border border-[#262626] px-3 py-2.5 text-xs text-[#EDEDED] num-tabular rounded-none"
                />
              </div>

              {/* Temiz / Kirli Durumu */}
              {detailItem.status === 'owned' && (
                <div>
                  <span className="block tech-label text-[#737373] mb-1.5">
                    TEMİZLİK DURUMU
                  </span>
                  <div className="grid grid-cols-2 border border-[#262626] divide-x divide-[#262626]">
                    <button
                      type="button"
                      onClick={() => setEditIsClean(true)}
                      className={`py-2.5 tech-label transition-colors rounded-none ${
                        editIsClean
                          ? 'bg-[#EDEDED] text-[#0D0D0D] font-medium'
                          : 'bg-[#0D0D0D] text-[#737373]'
                      }`}
                    >
                      TEMİZ (GİYİME HAZIR)
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditIsClean(false)}
                      className={`py-2.5 tech-label transition-colors rounded-none ${
                        !editIsClean
                          ? 'bg-[#EDEDED] text-[#0D0D0D] font-medium'
                          : 'bg-[#0D0D0D] text-[#737373]'
                      }`}
                    >
                      KİRLİ SEPETİNDE
                    </button>
                  </div>
                </div>
              )}

              {editErrorMsg && (
                <div className="border border-[#EDEDED] bg-[#151515] p-3 flex items-start gap-2 text-xs text-[#EDEDED]">
                  <AlertCircle
                    size={14}
                    strokeWidth={1.25}
                    className="shrink-0 mt-0.5"
                  />
                  <span>{editErrorMsg}</span>
                </div>
              )}

              {/* Alt Aksiyonlar */}
              <div className="pt-3 border-t border-[#262626] space-y-2">
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="w-full bg-[#EDEDED] text-[#0D0D0D] py-3.5 px-4 tech-label font-medium flex items-center justify-center gap-2 rounded-none disabled:opacity-50"
                >
                  <Check size={14} strokeWidth={1.25} />
                  <span>
                    {savingEdit
                      ? 'GÜNCELLENİYOR...'
                      : 'KÜNYEYİ GÜNCELLE VE KAYDET'}
                  </span>
                </button>

                {onOpenInKombinStudio &&
                  (detailItem.status === 'wishlist' || detailItem.is_clean) && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = detailItem;
                        setDetailItem(null);
                        onOpenInKombinStudio(target);
                      }}
                      className="w-full border border-[#EDEDED] bg-[#0D0D0D] hover:bg-[#EDEDED] hover:text-[#0D0D0D] text-[#EDEDED] py-3 px-4 tech-label flex items-center justify-center gap-2 rounded-none transition-colors"
                    >
                      <Sparkles size={13} strokeWidth={1.25} />
                      <span>KOMBİN STÜDYOSUNDA BU PARÇAYLA KOMBİN ÜRET</span>
                    </button>
                  )}

                <div className="flex gap-2">
                  {detailItem.status === 'owned' ? (
                    <button
                      type="button"
                      onClick={async () => {
                        await onToggleClean(detailItem);
                        const nextClean = !detailItem.is_clean;
                        setDetailItem((prev) =>
                          prev ? { ...prev, is_clean: nextClean } : null
                        );
                        setEditIsClean(nextClean);
                      }}
                      className="flex-1 border border-[#262626] bg-[#151515] hover:border-[#EDEDED] text-[#EDEDED] py-2.5 px-3 tech-label rounded-none transition-colors"
                    >
                      {detailItem.is_clean
                        ? 'HIZLI: KİRLİYE AT'
                        : 'HIZLI: TEMİZ İŞARETLE'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        await onMarkPurchased(detailItem);
                        setDetailItem(null);
                      }}
                      className="flex-1 border border-[#EDEDED] bg-[#151515] text-[#EDEDED] py-2.5 px-3 tech-label flex items-center justify-center gap-1.5 rounded-none"
                    >
                      <ShoppingBag size={12} strokeWidth={1.25} />
                      <span>SATIN ALDIM (DOLABA TAŞI)</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={async () => {
                      await onDeleteItem(detailItem);
                      setDetailItem(null);
                    }}
                    className="border border-[#262626] bg-[#0D0D0D] text-[#737373] hover:text-[#EDEDED] hover:border-[#EDEDED] py-2.5 px-4 tech-label flex items-center justify-center gap-1.5 rounded-none transition-colors"
                  >
                    <Trash2 size={13} strokeWidth={1.25} />
                    <span>PARÇAYI SİL</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
