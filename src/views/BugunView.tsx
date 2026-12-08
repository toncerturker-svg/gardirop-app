import React, { useMemo, useState } from 'react';
import { Sparkles, Check, BookmarkPlus, AlertCircle } from 'lucide-react';
import { WeatherHeader } from '../components/WeatherHeader';
import { StyleSelector } from '../components/StyleSelector';
import { GarmentCard } from '../components/GarmentCard';
import { generateDailyEditorialOutfit } from '../lib/gemini';
import type {
  IstanbulDistrict,
  ProvinceLocation,
} from '../data/turkiyeData';
import type {
  CustomStyle,
  GeneratedOutfitResult,
  WardrobeItem,
  WeatherCurrent,
} from '../types';

interface BugunViewProps {
  items: WardrobeItem[];
  customStyles: CustomStyle[];
  selectedProvince: ProvinceLocation;
  selectedDistrict: IstanbulDistrict;
  onProvinceChange: (p: ProvinceLocation) => void;
  onDistrictChange: (d: IstanbulDistrict) => void;
  weather: WeatherCurrent | null;
  weatherLoading: boolean;
  onRefreshWeather: () => void;
  onSaveCustomStyle: (title: string, tags: string[], note: string) => Promise<void>;
  onDeleteCustomStyle: (id: string) => Promise<void>;
  onWearOutfitToday: (outfitItems: WardrobeItem[]) => Promise<void>;
  onSaveGeneratedOutfit: (
    title: string,
    itemIds: string[],
    feedback: string
  ) => Promise<void>;
  onNavigateAdd: () => void;
  onNavigateKombinStudio?: () => void;
}

export const BugunView: React.FC<BugunViewProps> = ({
  items,
  customStyles,
  selectedProvince,
  selectedDistrict,
  onProvinceChange,
  onDistrictChange,
  weather,
  weatherLoading,
  onRefreshWeather,
  onSaveCustomStyle,
  onDeleteCustomStyle,
  onWearOutfitToday,
  onSaveGeneratedOutfit,
  onNavigateAdd,
  onNavigateKombinStudio,
}) => {
  const [selectedTags, setSelectedTags] = useState<string[]>([
    'Minimalist',
    'Quiet Luxury',
  ]);
  const [scenarioNote, setScenarioNote] = useState('');
  const [generating, setGenerating] = useState(false);
  const [wearing, setWearing] = useState(false);
  const [wornConfirmed, setWornConfirmed] = useState(false);
  const [savedConfirmed, setSavedConfirmed] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [generated, setGenerated] = useState<GeneratedOutfitResult | null>(null);

  // Yalnızca status === 'owned' VE is_clean === true olan parçalar kombin üretiminde kullanılabilir
  const cleanOwnedItems = useMemo(
    () => items.filter((i) => i.status === 'owned' && i.is_clean === true),
    [items]
  );

  const dirtyOwnedCount = useMemo(
    () => items.filter((i) => i.status === 'owned' && i.is_clean === false).length,
    [items]
  );

  const wishlistCount = useMemo(
    () => items.filter((i) => i.status === 'wishlist').length,
    [items]
  );

  const cleanOwnedMap = useMemo(
    () => new Map(cleanOwnedItems.map((i) => [i.id, i])),
    [cleanOwnedItems]
  );

  // Seçilen kombin parçalarını içten dışa katman sırasıyla çözümle
  const orderedOutfitEntries = useMemo(() => {
    if (!generated) return [];
    const allOwnedMap = new Map(
      items.filter((i) => i.status === 'owned').map((i) => [i.id, i])
    );

    const out: { item: WardrobeItem; layerRole: string }[] = [];

    if (
      Array.isArray(generated.layered_items) &&
      generated.layered_items.length > 0
    ) {
      for (const layer of generated.layered_items) {
        const it =
          cleanOwnedMap.get(layer.item_id) || allOwnedMap.get(layer.item_id);
        if (it) {
          out.push({ item: it, layerRole: String(layer.layer_role) });
        }
      }
      return out;
    }

    for (const id of generated.selected_item_ids) {
      const it = cleanOwnedMap.get(id) || allOwnedMap.get(id);
      if (it) {
        out.push({ item: it, layerRole: String(it.category) });
      }
    }
    return out;
  }, [generated, cleanOwnedMap, items]);

  const selectedOutfitItems = useMemo(
    () => orderedOutfitEntries.map((e) => e.item),
    [orderedOutfitEntries]
  );

  const handleToggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleGenerateOutfit = async () => {
    setErrorMsg(null);
    setWornConfirmed(false);
    setSavedConfirmed(false);

    if (cleanOwnedItems.length === 0) {
      setGenerated(null);
      if (dirtyOwnedCount > 0) {
        setErrorMsg(
          `Dolabınızda temiz kıyafet bulunmuyor (${dirtyOwnedCount} parçanız Kirli Sepetinde). Kombin motoru yalnızca status='owned' ve is_clean=true olan parçaları kullanır. Lütfen DOLABIM > Kirli Sepeti sekmesinden parçaları temizleyin veya yeni parça ekleyin.`
        );
      } else if (wishlistCount > 0) {
        setErrorMsg(
          `Dolabınızda sahip olunan (status='owned') temiz parça bulunmuyor; mevcut ${wishlistCount} ürün yalnızca İstek Listesinde kayıtlı. Kombin üretmek için + EKLE sekmesinden dolabınıza en az 2 parça ekleyin.`
        );
      } else {
        setErrorMsg(
          "Dolabınızda henüz kayıtlı temiz kıyafet (status='owned' ve is_clean=true) bulunmuyor. Kombin üretmek için + EKLE sekmesinden en az 2 parça ekleyin."
        );
      }
      return;
    }

    if (cleanOwnedItems.length < 2) {
      setGenerated(null);
      setErrorMsg(
        `Kombin üretmek için dolabınızda en az 2 adet temiz (status='owned' ve is_clean=true) parça bulunmalıdır. Şu anda yalnızca 1 temiz parçanız var ("${cleanOwnedItems[0].name}"). Lütfen tamamlayıcı bir parça daha ekleyin${
          dirtyOwnedCount > 0
            ? ` veya Kirli Sepetindeki ${dirtyOwnedCount} parçayı temizleyin.`
            : '.'
        }`
      );
      return;
    }

    const isIstanbul = selectedProvince.name === 'İstanbul';
    const locationLabel = isIstanbul
      ? `İstanbul / ${selectedDistrict.name}`
      : selectedProvince.name;

    setGenerating(true);
    try {
      const result = await generateDailyEditorialOutfit({
        cleanOwnedItems,
        weather,
        locationLabel,
        semtStilNotu: isIstanbul ? selectedDistrict.semtStilNotu : undefined,
        selectedTags,
        scenarioNote,
      });

      const verifiedMatches = result.selected_item_ids.filter((id) =>
        cleanOwnedMap.has(id)
      );

      if (verifiedMatches.length === 0) {
        setGenerated(null);
        setErrorMsg(
          'Yapay zeka yanıt döndürdü ancak seçilen parçalar mevcut temiz dolap envanterinizle eşleşmedi. Lütfen tekrar deneyin.'
        );
        return;
      }

      setGenerated({
        ...result,
        selected_item_ids: verifiedMatches,
      });
    } catch (err) {
      setGenerated(null);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Kombin üretilirken beklenmeyen bir API hatası oluştu.'
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleWearToday = async () => {
    if (!selectedOutfitItems.length || wornConfirmed) return;
    setWearing(true);
    setErrorMsg(null);
    try {
      await onWearOutfitToday(selectedOutfitItems);
      setWornConfirmed(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Giyim sayacı güncellenemedi.'
      );
    } finally {
      setWearing(false);
    }
  };

  const handleSaveLook = async () => {
    if (!generated || !selectedOutfitItems.length || savedConfirmed) return;
    setErrorMsg(null);
    try {
      const feedback = [
        generated.harmony_note,
        generated.layering_note,
        generated.proportion_note,
      ]
        .filter(Boolean)
        .join(' ');
      await onSaveGeneratedOutfit(
        generated.title,
        selectedOutfitItems.map((i) => i.id),
        feedback
      );
      setSavedConfirmed(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Kombin arşive kaydedilemedi.'
      );
    }
  };

  return (
    <div>
      {/* Hava Durumu ve Konum Şeridi */}
      <WeatherHeader
        selectedProvince={selectedProvince}
        selectedDistrict={selectedDistrict}
        onProvinceChange={onProvinceChange}
        onDistrictChange={onDistrictChange}
        weather={weather}
        loading={weatherLoading}
        onRefresh={onRefreshWeather}
      />

      {/* Doğrudan Üstte Kombin Üretim Tetikleyici (Kaydırma Gerektirmez) */}
      <section className="mb-8 border-b border-[#262626] pb-8">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
          <span className="tech-label text-[#737373] num-tabular">
            TEMİZ DOLAP: {cleanOwnedItems.length} PARÇA
            {dirtyOwnedCount > 0 ? ` · KİRLİ: ${dirtyOwnedCount}` : ''}
            {wishlistCount > 0 ? ` · İSTEK: ${wishlistCount}` : ''}
          </span>
          <div className="flex items-center gap-3">
            {onNavigateKombinStudio && (
              <button
                type="button"
                onClick={onNavigateKombinStudio}
                className="tech-label text-[#EDEDED] underline"
              >
                KOMBİN STÜDYOSUNU AÇ →
              </button>
            )}
            {cleanOwnedItems.length < 2 && (
              <button
                type="button"
                onClick={onNavigateAdd}
                className="tech-label text-[#EDEDED] underline"
              >
                + PARÇA EKLE
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleGenerateOutfit}
          disabled={generating}
          className="w-full bg-[#EDEDED] text-[#0D0D0D] py-4 px-5 flex items-center justify-between tech-label font-medium rounded-none disabled:opacity-50 transition-opacity"
        >
          <span>
            {generating
              ? 'ESNEK KATMANLI KOMBİN KURGULANIYOR...'
              : 'GÜNÜN KATMANLI KOMBİNİNİ ÜRET'}
          </span>
          <Sparkles size={15} strokeWidth={1.25} />
        </button>

        {errorMsg && (
          <div className="mt-4 border border-[#EDEDED] bg-[#151515] p-4 flex items-start gap-2.5 text-xs text-[#EDEDED]">
            <AlertCircle size={15} strokeWidth={1.25} className="shrink-0 mt-0.5" />
            <div>
              <span className="block tech-label text-[#EDEDED] mb-1">
                KOMBİN MOTORU BİLDİRİMİ
              </span>
              <span className="leading-relaxed">{errorMsg}</span>
            </div>
          </div>
        )}
      </section>

      {/* Üretilen Günün Kombini Lookbook Alanı (Hemen Üstte Görünür) */}
      {generated && orderedOutfitEntries.length > 0 && (
        <section className="mb-10 border border-[#262626] p-5 bg-[#0D0D0D]">
          <div className="flex items-baseline justify-between gap-4 mb-5 border-b border-[#262626] pb-4">
            <div>
              <span className="tech-label text-[#737373]">
                DAILY LOOKBOOK · İÇTEN DIŞA KATMAN SIRASI
              </span>
              <h2 className="font-display text-2xl tracking-tight mt-1">
                {generated.title}
              </h2>
            </div>
            <span className="tech-label text-[#EDEDED] border border-[#262626] px-2.5 py-1 num-tabular shrink-0">
              {orderedOutfitEntries.length} PARÇA
            </span>
          </div>

          {/* 4:5 Kıyafet Kartları (Katman Rozetli) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-6">
            {orderedOutfitEntries.map(({ item, layerRole }, idx) => (
              <GarmentCard
                key={item.id}
                item={item}
                layerBadge={`0${idx + 1} · ${layerRole}`}
              />
            ))}
          </div>

          {/* Gerekçe, Kumaş, Katmanlama ve Proporsiyon Analizi */}
          <div className="border-t border-b border-[#262626] divide-y divide-[#262626] mb-6">
            {generated.rationale_note && (
              <div className="py-3.5">
                <span className="block tech-label text-[#EDEDED] mb-1">
                  PARÇA VE KATMAN SEÇİM GEREKÇESİ
                </span>
                <p className="text-xs text-[#EDEDED] leading-relaxed">
                  {generated.rationale_note}
                </p>
              </div>
            )}

            {generated.harmony_note && (
              <div className="py-3.5">
                <span className="block tech-label text-[#737373] mb-1">
                  SİLÜET, KALIP &amp; RENK UYUMU
                </span>
                <p className="text-xs text-[#EDEDED] leading-relaxed">
                  {generated.harmony_note}
                </p>
              </div>
            )}

            {generated.layering_note && (
              <div className="py-3.5">
                <span className="block tech-label text-[#737373] mb-1">
                  TERMAL KATMANLAMA STRATEJİSİ
                </span>
                <p className="text-xs text-[#EDEDED] leading-relaxed">
                  {generated.layering_note}
                </p>
              </div>
            )}

            {generated.proportion_note && (
              <div className="py-3.5">
                <span className="block tech-label text-[#737373] mb-1">
                  1.97M / 76KG PROPORSİYON DENGESİ
                </span>
                <p className="text-xs text-[#EDEDED] leading-relaxed">
                  {generated.proportion_note}
                </p>
              </div>
            )}
          </div>

          {/* Aksiyon Butonları */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleWearToday}
              disabled={wearing || wornConfirmed}
              className={`py-3.5 px-4 border flex items-center justify-center gap-2 tech-label font-medium rounded-none transition-colors ${
                wornConfirmed
                  ? 'bg-[#151515] text-[#EDEDED] border-[#EDEDED]'
                  : 'bg-[#EDEDED] text-[#0D0D0D] border-[#EDEDED]'
              }`}
            >
              <Check size={14} strokeWidth={1.25} />
              <span>
                {wornConfirmed
                  ? 'GİYİM SAYACI & KİRLİ DURUMU İŞLENDİ'
                  : wearing
                  ? 'KAYDEDİLİYOR...'
                  : 'BUGÜN BUNU GİYDİM'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleSaveLook}
              disabled={savedConfirmed}
              className="py-3.5 px-4 border border-[#262626] bg-[#0D0D0D] text-[#EDEDED] hover:border-[#EDEDED] flex items-center justify-center gap-2 tech-label rounded-none transition-colors"
            >
              <BookmarkPlus size={14} strokeWidth={1.25} />
              <span>
                {savedConfirmed ? 'ARŞİVE KAYDEDİLDİ' : 'KOMBİNİ ARŞİVE KAYDET'}
              </span>
            </button>
          </div>
        </section>
      )}

      {/* Sınırsız Dinamik Tarz Seçici */}
      <StyleSelector
        selectedTags={selectedTags}
        onToggleTag={handleToggleTag}
        scenarioNote={scenarioNote}
        onScenarioChange={setScenarioNote}
        customStyles={customStyles}
        onSaveCustomStyle={(title) =>
          onSaveCustomStyle(title, selectedTags, scenarioNote)
        }
        onApplyCustomStyle={(cs) => {
          setSelectedTags(cs.tags || []);
          setScenarioNote(cs.custom_note || '');
        }}
        onDeleteCustomStyle={onDeleteCustomStyle}
      />
    </div>
  );
};
