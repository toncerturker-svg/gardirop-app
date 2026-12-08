import React, { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  Check,
  BookmarkPlus,
  AlertCircle,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  ShoppingBag,
} from 'lucide-react';
import { GarmentCard } from '../components/GarmentCard';
import { AESTHETIC_TAGS } from '../data/turkiyeData';
import {
  evaluateWishlistWithOwnedWardrobe,
  generateLayeredEditorialOutfits,
} from '../lib/gemini';
import type {
  CustomStyle,
  GeneratedOutfitResult,
  WardrobeItem,
  WeatherCurrent,
  WishlistMatchResult,
} from '../types';

type KombinMode = 'layered' | 'anchor';

interface KombinViewProps {
  items: WardrobeItem[];
  customStyles: CustomStyle[];
  weather: WeatherCurrent | null;
  locationLabel: string;
  semtStilNotu?: string;
  initialAnchorItem?: WardrobeItem | null;
  onClearInitialAnchor?: () => void;
  onWearOutfitToday: (outfitItems: WardrobeItem[]) => Promise<void>;
  onSaveGeneratedOutfit: (
    title: string,
    itemIds: string[],
    feedback: string
  ) => Promise<void>;
  onMarkPurchased: (item: WardrobeItem) => Promise<void>;
  onNavigateAdd: () => void;
}

export const KombinView: React.FC<KombinViewProps> = ({
  items,
  customStyles,
  weather,
  locationLabel,
  semtStilNotu,
  initialAnchorItem,
  onClearInitialAnchor,
  onWearOutfitToday,
  onSaveGeneratedOutfit,
  onMarkPurchased,
  onNavigateAdd,
}) => {
  const [mode, setMode] = useState<KombinMode>(
    initialAnchorItem ? 'anchor' : 'layered'
  );

  // Esnek Katmanlı Kombin Üretici State
  const [selectedTags, setSelectedTags] = useState<string[]>([
    'Minimalist',
    'Quiet Luxury',
  ]);
  const [scenarioNote, setScenarioNote] = useState('');
  const [outfitCount, setOutfitCount] = useState<1 | 3>(1);
  const [showStyleDrawer, setShowStyleDrawer] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [generatedList, setGeneratedList] = useState<GeneratedOutfitResult[]>(
    []
  );
  const [wornMap, setWornMap] = useState<Record<number, boolean>>({});
  const [savedMap, setSavedMap] = useState<Record<number, boolean>>({});

  // Parça Merkezli ("Dolabımdakilerle Kombinle") State
  const [anchorFilter, setAnchorFilter] = useState<'clean_owned' | 'wishlist'>(
    initialAnchorItem?.status === 'wishlist' ? 'wishlist' : 'clean_owned'
  );
  const [selectedAnchorId, setSelectedAnchorId] = useState<string>(
    initialAnchorItem?.id || ''
  );
  const [anchorLoading, setAnchorLoading] = useState(false);
  const [anchorError, setAnchorError] = useState<string | null>(null);
  const [anchorResult, setAnchorResult] = useState<WishlistMatchResult | null>(
    null
  );

  const cleanOwnedItems = useMemo(
    () => items.filter((i) => i.status === 'owned' && i.is_clean === true),
    [items]
  );
  const ownedItems = useMemo(
    () => items.filter((i) => i.status === 'owned'),
    [items]
  );
  const dirtyCount = useMemo(
    () => items.filter((i) => i.status === 'owned' && !i.is_clean).length,
    [items]
  );
  const wishlistItems = useMemo(
    () => items.filter((i) => i.status === 'wishlist'),
    [items]
  );

  const itemMap = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  const anchorCandidates =
    anchorFilter === 'wishlist' ? wishlistItems : cleanOwnedItems;

  const activeAnchorItem = useMemo(
    () => (selectedAnchorId ? itemMap.get(selectedAnchorId) || null : null),
    [selectedAnchorId, itemMap]
  );

  // Dolabım'dan bir parçanın "Kombinle" butonuna basılarak gelindiyse doğrudan seç ve üret
  useEffect(() => {
    if (!initialAnchorItem) return;
    setMode('anchor');
    setAnchorFilter(
      initialAnchorItem.status === 'wishlist' ? 'wishlist' : 'clean_owned'
    );
    setSelectedAnchorId(initialAnchorItem.id);
    setAnchorResult(null);
    setAnchorError(null);
    onClearInitialAnchor?.();
  }, [initialAnchorItem, onClearInitialAnchor]);

  const handleToggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleRunLayeredGenerator = async () => {
    setErrorMsg(null);
    setWornMap({});
    setSavedMap({});

    if (cleanOwnedItems.length === 0) {
      setGeneratedList([]);
      setErrorMsg(
        dirtyCount > 0
          ? `Dolabınızda temiz kıyafet bulunmuyor (${dirtyCount} parça Kirli Sepetinde). Kombin motoru yalnızca status='owned' ve is_clean=true olan parçaları kullanır.`
          : "Dolabınızda henüz temiz durumda (status='owned' ve is_clean=true) kıyafet bulunmuyor. Lütfen + EKLE sekmesinden parça ekleyin."
      );
      return;
    }

    if (cleanOwnedItems.length < 2) {
      setGeneratedList([]);
      setErrorMsg(
        `Katmanlı kombin oluşturmak için en az 2 adet temiz (status='owned' ve is_clean=true) parça gereklidir. Şu anda yalnızca 1 temiz parçanız var ("${cleanOwnedItems[0].name}").`
      );
      return;
    }

    setGenerating(true);
    try {
      const results = await generateLayeredEditorialOutfits({
        cleanOwnedItems,
        weather,
        locationLabel,
        semtStilNotu,
        selectedTags,
        scenarioNote,
        count: outfitCount,
      });
      setGeneratedList(results);
    } catch (err) {
      setGeneratedList([]);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Kombin üretimi sırasında beklenmeyen bir hata oluştu.'
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleRunAnchorGenerator = async () => {
    setAnchorError(null);
    setAnchorResult(null);

    if (!activeAnchorItem) {
      setAnchorError('Lütfen kombinlemek istediğiniz merkez parçayı seçin.');
      return;
    }

    const isWishlist = activeAnchorItem.status === 'wishlist';
    const poolForCheck = isWishlist
      ? ownedItems
      : cleanOwnedItems.filter((i) => i.id !== activeAnchorItem.id);

    if (poolForCheck.length === 0) {
      setAnchorError(
        isWishlist
          ? 'İstek listesi parçasını kombinlemek için dolabınızda en az 1 sahip olunan (owned) parça bulunmalıdır.'
          : 'Bu parçayla kombin oluşturmak için dolabınızda en az 1 tamamlayıcı temiz parça daha bulunmalıdır.'
      );
      return;
    }

    setAnchorLoading(true);
    try {
      const res = await evaluateWishlistWithOwnedWardrobe(
        activeAnchorItem,
        ownedItems,
        {
          onlyCleanOwned: !isWishlist,
          weather,
          locationLabel,
          selectedTags,
        }
      );
      setAnchorResult(res);
    } catch (err) {
      setAnchorError(
        err instanceof Error
          ? err.message
          : 'Parça eşleştirme sırasında API hatası oluştu.'
      );
    } finally {
      setAnchorLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Üst Mod Seçici: Kaydırma Yapmadan Doğrudan Kombin Üretim Alanı */}
      <div className="grid grid-cols-2 border border-[#262626] divide-x divide-[#262626]">
        <button
          type="button"
          onClick={() => setMode('layered')}
          className={`py-3.5 px-3 tech-label transition-colors rounded-none ${
            mode === 'layered'
              ? 'bg-[#EDEDED] text-[#0D0D0D] font-medium'
              : 'bg-[#0D0D0D] text-[#737373] hover:text-[#EDEDED]'
          }`}
        >
          ESNEK KATMANLI KOMBİN ÜRET
        </button>

        <button
          type="button"
          onClick={() => setMode('anchor')}
          className={`py-3.5 px-3 tech-label transition-colors rounded-none ${
            mode === 'anchor'
              ? 'bg-[#EDEDED] text-[#0D0D0D] font-medium'
              : 'bg-[#0D0D0D] text-[#737373] hover:text-[#EDEDED]'
          }`}
        >
          SEÇİLİ PARÇAYLA KOMBİNLE
        </button>
      </div>

      {/* Kompakt Canlı Bağlam Şeridi (Hava Durumu + Temiz Envanter) */}
      <div className="border border-[#262626] bg-[#151515] px-4 py-3 flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="tech-label text-[#EDEDED] num-tabular">
            {locationLabel.toUpperCase()}
            {weather
              ? ` · ${weather.temperature}°C (${weather.conditionLabel} · Δ${weather.dayNightDiff}°C)`
              : ''}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="tech-label text-[#737373] num-tabular">
            TEMİZ ENVANTER: {cleanOwnedItems.length} PARÇA
          </span>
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

      {/* ====================================================================
          MOD 1: ESNEK KATMANLI KOMBİN ÜRETİCİ (DOĞRUDAN ÜSTTE)
         ==================================================================== */}
      {mode === 'layered' && (
        <div className="space-y-6">
          {/* Doğrudan Erişilebilir Üretim Kontrol Kutusu */}
          <div className="border border-[#262626] bg-[#0D0D0D] p-4 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="tech-label text-[#737373]">ALTERNATİF:</span>
                <button
                  type="button"
                  onClick={() => setOutfitCount(1)}
                  className={`px-2.5 py-1 border tech-label num-tabular ${
                    outfitCount === 1
                      ? 'bg-[#EDEDED] text-[#0D0D0D] border-[#EDEDED]'
                      : 'border-[#262626] text-[#737373]'
                  }`}
                >
                  1 KOMBİN
                </button>
                <button
                  type="button"
                  onClick={() => setOutfitCount(3)}
                  className={`px-2.5 py-1 border tech-label num-tabular ${
                    outfitCount === 3
                      ? 'bg-[#EDEDED] text-[#0D0D0D] border-[#EDEDED]'
                      : 'border-[#262626] text-[#737373]'
                  }`}
                >
                  3 FARKLI KOMBİN
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowStyleDrawer((v) => !v)}
                className="border border-[#262626] hover:border-[#EDEDED] px-3 py-1.5 tech-label text-[#EDEDED] flex items-center gap-1.5"
              >
                <SlidersHorizontal size={12} strokeWidth={1.25} />
                <span>
                  TARZ &amp; SENARYO ({selectedTags.length})
                </span>
                {showStyleDrawer ? (
                  <ChevronUp size={12} strokeWidth={1.25} />
                ) : (
                  <ChevronDown size={12} strokeWidth={1.25} />
                )}
              </button>
            </div>

            {/* Seçili Etiket Özeti */}
            <div className="flex items-center gap-2 flex-wrap">
              {selectedTags.map((t) => (
                <span
                  key={t}
                  className="tech-label px-2 py-0.5 border border-[#262626] bg-[#151515] text-[#EDEDED]"
                >
                  {t}
                </span>
              ))}
              {scenarioNote && (
                <span className="text-xs text-[#737373] truncate">
                  · &quot;{scenarioNote}&quot;
                </span>
              )}
            </div>

            {/* Açılır/Kapanır Tarz & Senaryo Çekmecesi */}
            {showStyleDrawer && (
              <div className="pt-3 border-t border-[#262626] space-y-4">
                {customStyles.length > 0 && (
                  <div>
                    <span className="block tech-label text-[#737373] mb-1.5">
                      KAYITLI ÖZEL TARZLARIM
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {customStyles.map((cs) => (
                        <button
                          key={cs.id}
                          type="button"
                          onClick={() => {
                            setSelectedTags(cs.tags || []);
                            setScenarioNote(cs.custom_note || '');
                          }}
                          className="border border-[#262626] bg-[#151515] hover:border-[#EDEDED] px-2.5 py-1 text-xs text-[#EDEDED]"
                        >
                          {cs.title}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {AESTHETIC_TAGS.map((tag) => {
                    const active = selectedTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => handleToggleTag(tag)}
                        className={`px-2.5 py-1 border tech-label rounded-none ${
                          active
                            ? 'bg-[#EDEDED] text-[#0D0D0D] border-[#EDEDED]'
                            : 'bg-[#0D0D0D] text-[#737373] border-[#262626]'
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>

                <textarea
                  rows={2}
                  value={scenarioNote}
                  onChange={(e) => setScenarioNote(e.target.value)}
                  placeholder="Bugünkü modunu, gideceğin yeri veya özel katman isteğini yaz..."
                  className="w-full bg-[#151515] border border-[#262626] px-3 py-2 text-xs text-[#EDEDED] rounded-none resize-none"
                />
              </div>
            )}

            {/* Ana Üretim Butonu - Kaydırma Gerektirmeden Hemen Görünür */}
            <button
              type="button"
              onClick={handleRunLayeredGenerator}
              disabled={generating}
              className="w-full bg-[#EDEDED] text-[#0D0D0D] py-4 px-5 flex items-center justify-between tech-label font-medium rounded-none disabled:opacity-50"
            >
              <span>
                {generating
                  ? 'İÇTEN DIŞA KATMANLI KOMBİN HESAPLANIYOR...'
                  : 'KATMANLI KOMBİN ÜRET'}
              </span>
              <Sparkles size={15} strokeWidth={1.25} />
            </button>
          </div>

          {errorMsg && (
            <div className="border border-[#EDEDED] bg-[#151515] p-4 flex items-start gap-2.5 text-xs text-[#EDEDED]">
              <AlertCircle
                size={15}
                strokeWidth={1.25}
                className="shrink-0 mt-0.5"
              />
              <div>
                <span className="block tech-label text-[#EDEDED] mb-1">
                  KOMBİN MOTORU BİLDİRİMİ
                </span>
                <span className="leading-relaxed">{errorMsg}</span>
              </div>
            </div>
          )}

          {/* Üretilen Esnek Katmanlı Kombinler */}
          {generatedList.map((outfit, idx) => {
            const orderedEntries = outfit.layered_items
              .map((layer) => {
                const item = itemMap.get(layer.item_id);
                return item ? { item, layer } : null;
              })
              .filter(
                (
                  x
                ): x is {
                  item: WardrobeItem;
                  layer: (typeof outfit.layered_items)[number];
                } => Boolean(x)
              );

            if (orderedEntries.length === 0) return null;

            const isWorn = Boolean(wornMap[idx]);
            const isSaved = Boolean(savedMap[idx]);

            return (
              <section
                key={idx}
                className="border border-[#262626] bg-[#0D0D0D] p-5 space-y-6"
              >
                <div className="flex items-baseline justify-between gap-4 border-b border-[#262626] pb-4">
                  <div>
                    <span className="tech-label text-[#737373] num-tabular">
                      KURGU 0{idx + 1} · İÇTEN DIŞA KATMAN DİZİLİMİ
                    </span>
                    <h2 className="font-display text-2xl tracking-tight mt-1">
                      {outfit.title}
                    </h2>
                  </div>
                  <span className="tech-label text-[#EDEDED] border border-[#262626] px-2.5 py-1 num-tabular shrink-0">
                    {orderedEntries.length} PARÇA
                  </span>
                </div>

                {/* Katman Sıra Şeması */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {orderedEntries.map(({ item, layer }, lIdx) => (
                    <React.Fragment key={item.id}>
                      <span className="tech-label px-2 py-1 bg-[#151515] border border-[#262626] text-[#EDEDED] num-tabular">
                        0{lIdx + 1} {layer.layer_role}: {item.name}
                      </span>
                      {lIdx < orderedEntries.length - 1 && (
                        <span className="text-xs text-[#737373]">→</span>
                      )}
                    </React.Fragment>
                  ))}
                </div>

                {/* 4:5 Kıyafet Kartları (Katman Rozetli) */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {orderedEntries.map(({ item, layer }, lIdx) => (
                    <GarmentCard
                      key={item.id}
                      item={item}
                      layerBadge={`0${lIdx + 1} · ${layer.layer_role}`}
                    />
                  ))}
                </div>

                {/* Seçim Gerekçesi, Doku/Stil Uyumu ve Proporsiyon Notları */}
                <div className="border-t border-b border-[#262626] divide-y divide-[#262626]">
                  {outfit.rationale_note && (
                    <div className="py-3.5">
                      <span className="block tech-label text-[#EDEDED] mb-1">
                        PARÇA VE KATMAN SEÇİM GEREKÇESİ
                      </span>
                      <p className="text-xs text-[#EDEDED] leading-relaxed">
                        {outfit.rationale_note}
                      </p>
                    </div>
                  )}

                  {outfit.harmony_note && (
                    <div className="py-3.5">
                      <span className="block tech-label text-[#737373] mb-1">
                        SİLÜET, KALIP &amp; RENK UYUMU
                      </span>
                      <p className="text-xs text-[#EDEDED] leading-relaxed">
                        {outfit.harmony_note}
                      </p>
                    </div>
                  )}

                  {outfit.layering_note && (
                    <div className="py-3.5">
                      <span className="block tech-label text-[#737373] mb-1">
                        İÇTEN DIŞA KATMANLAMA MANTIĞI
                      </span>
                      <p className="text-xs text-[#EDEDED] leading-relaxed">
                        {outfit.layering_note}
                      </p>
                    </div>
                  )}

                  {outfit.proportion_note && (
                    <div className="py-3.5">
                      <span className="block tech-label text-[#737373] mb-1">
                        1.97M / 76KG PROPORSİYON DENGESİ
                      </span>
                      <p className="text-xs text-[#EDEDED] leading-relaxed">
                        {outfit.proportion_note}
                      </p>
                    </div>
                  )}
                </div>

                {/* Aksiyonlar */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={isWorn}
                    onClick={async () => {
                      await onWearOutfitToday(
                        orderedEntries.map((e) => e.item)
                      );
                      setWornMap((prev) => ({ ...prev, [idx]: true }));
                    }}
                    className={`py-3.5 px-4 border flex items-center justify-center gap-2 tech-label font-medium rounded-none ${
                      isWorn
                        ? 'bg-[#151515] text-[#EDEDED] border-[#EDEDED]'
                        : 'bg-[#EDEDED] text-[#0D0D0D] border-[#EDEDED]'
                    }`}
                  >
                    <Check size={14} strokeWidth={1.25} />
                    <span>
                      {isWorn
                        ? 'GİYİM & KİRLİ SAYACI İŞLENDİ'
                        : 'BUGÜN BUNU GİYDİM'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isSaved}
                    onClick={async () => {
                      const feedback = [
                        outfit.rationale_note,
                        outfit.harmony_note,
                        outfit.layering_note,
                      ]
                        .filter(Boolean)
                        .join(' | ');
                      await onSaveGeneratedOutfit(
                        outfit.title,
                        orderedEntries.map((e) => e.item.id),
                        feedback
                      );
                      setSavedMap((prev) => ({ ...prev, [idx]: true }));
                    }}
                    className="py-3.5 px-4 border border-[#262626] hover:border-[#EDEDED] bg-[#0D0D0D] text-[#EDEDED] flex items-center justify-center gap-2 tech-label rounded-none"
                  >
                    <BookmarkPlus size={14} strokeWidth={1.25} />
                    <span>
                      {isSaved ? 'ARŞİVE KAYDEDİLDİ' : 'KOMBİNİ ARŞİVE KAYDET'}
                    </span>
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* ====================================================================
          MOD 2: SEÇİLİ PARÇAYLA KOMBİNLE ("DOLABIMDAKİLERLE KOMBİNLE")
         ==================================================================== */}
      {mode === 'anchor' && (
        <div className="space-y-6">
          <div className="border border-[#262626] bg-[#0D0D0D] p-4 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="tech-label text-[#737373]">
                MERKEZ PARÇA KAYNAĞI
              </span>
              <div className="flex border border-[#262626] divide-x divide-[#262626]">
                <button
                  type="button"
                  onClick={() => {
                    setAnchorFilter('clean_owned');
                    setSelectedAnchorId('');
                    setAnchorResult(null);
                  }}
                  className={`px-3 py-1.5 tech-label num-tabular ${
                    anchorFilter === 'clean_owned'
                      ? 'bg-[#EDEDED] text-[#0D0D0D]'
                      : 'bg-[#0D0D0D] text-[#737373]'
                  }`}
                >
                  TEMİZ DOLABIM ({cleanOwnedItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAnchorFilter('wishlist');
                    setSelectedAnchorId('');
                    setAnchorResult(null);
                  }}
                  className={`px-3 py-1.5 tech-label num-tabular ${
                    anchorFilter === 'wishlist'
                      ? 'bg-[#EDEDED] text-[#0D0D0D]'
                      : 'bg-[#0D0D0D] text-[#737373]'
                  }`}
                >
                  İSTEK LİSTESİ ({wishlistItems.length})
                </button>
              </div>
            </div>

            {/* Yatay Kaydırılabilir Kompakt Parça Seçici */}
            {anchorCandidates.length === 0 ? (
              <div className="border border-[#262626] bg-[#151515] p-6 text-center text-xs text-[#737373]">
                Bu grupta seçilebilecek parça bulunmuyor.
              </div>
            ) : (
              <div className="flex gap-2.5 overflow-x-auto pb-2">
                {anchorCandidates.map((cand) => {
                  const selected = cand.id === selectedAnchorId;
                  return (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => {
                        setSelectedAnchorId(cand.id);
                        setAnchorResult(null);
                        setAnchorError(null);
                      }}
                      className={`shrink-0 w-28 border p-2 text-left transition-colors ${
                        selected
                          ? 'border-[#EDEDED] bg-[#151515]'
                          : 'border-[#262626] bg-[#0D0D0D] hover:border-[#737373]'
                      }`}
                    >
                      <div className="aspect-[4/5] w-full bg-[#161616] p-2 flex items-center justify-center mb-1.5">
                        <img
                          src={cand.resolved_image_url || cand.image_url}
                          alt={cand.name}
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                      <p className="text-[11px] text-[#EDEDED] truncate">
                        {cand.name}
                      </p>
                      <p className="tech-label text-[#737373] truncate">
                        {cand.category}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={handleRunAnchorGenerator}
              disabled={anchorLoading || !activeAnchorItem}
              className="w-full bg-[#EDEDED] text-[#0D0D0D] py-4 px-5 flex items-center justify-between tech-label font-medium rounded-none disabled:opacity-50"
            >
              <span>
                {anchorLoading
                  ? 'DOLAP ENVANTERİYLE KATMANLI EŞLEŞTİRME YAPILIYOR...'
                  : activeAnchorItem
                  ? `"${activeAnchorItem.name.toUpperCase()}" İLE KOMBİNLERİ ÜRET`
                  : 'ÖNCE MERKEZ PARÇA SEÇİN'}
              </span>
              <Sparkles size={15} strokeWidth={1.25} />
            </button>
          </div>

          {anchorError && (
            <div className="border border-[#EDEDED] bg-[#151515] p-4 flex items-start gap-2.5 text-xs text-[#EDEDED]">
              <AlertCircle
                size={15}
                strokeWidth={1.25}
                className="shrink-0 mt-0.5"
              />
              <span>{anchorError}</span>
            </div>
          )}

          {anchorResult && activeAnchorItem && (
            <div className="space-y-6">
              {/* Uyum Skoru & Genel Değerlendirme */}
              <div className="grid grid-cols-1 sm:grid-cols-3 border border-[#262626] divide-y sm:divide-y-0 sm:divide-x divide-[#262626]">
                <div className="p-4 bg-[#151515] flex flex-col justify-center">
                  <span className="tech-label text-[#737373]">
                    DOLAP UYUM PUANI
                  </span>
                  <span className="font-display text-4xl tracking-tight num-tabular mt-1">
                    {anchorResult.compatibility_score.toFixed(1)}
                    <span className="text-base text-[#737373]"> / 10</span>
                  </span>
                </div>

                <div className="p-4 sm:col-span-2 space-y-2">
                  <span className="block tech-label text-[#737373]">
                    {activeAnchorItem.status === 'wishlist'
                      ? 'SATIN ALMA TAVSİYESİ'
                      : 'ÇAPRAZ KOMBİN POTANSİYELİ'}
                  </span>
                  <p className="text-xs font-medium text-[#EDEDED] leading-relaxed">
                    {anchorResult.purchase_verdict}
                  </p>
                  <p className="text-xs text-[#737373] leading-relaxed">
                    {anchorResult.fabric_color_analysis}
                  </p>
                </div>
              </div>

              {/* Üretilen Katmanlı Kombinler */}
              {anchorResult.outfits.map((outfit, idx) => {
                const layeredMatches = outfit.layered_items
                  .map((l) => {
                    const it = itemMap.get(l.item_id);
                    return it ? { item: it, role: l.layer_role } : null;
                  })
                  .filter(
                    (
                      x
                    ): x is {
                      item: WardrobeItem;
                      role: (typeof outfit.layered_items)[number]['layer_role'];
                    } => Boolean(x)
                  );

                return (
                  <div
                    key={idx}
                    className="border border-[#262626] p-5 space-y-4 bg-[#0D0D0D]"
                  >
                    <div className="flex items-baseline justify-between">
                      <h4 className="font-display text-lg tracking-tight">
                        0{idx + 1} — {outfit.title}
                      </h4>
                      <span className="tech-label text-[#EDEDED] num-tabular">
                        {layeredMatches.length + 1} PARÇA
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <GarmentCard
                        item={activeAnchorItem}
                        selected
                        compact
                        layerBadge="MERKEZ PARÇA"
                      />
                      {layeredMatches.map(({ item, role }, mIdx) => (
                        <GarmentCard
                          key={item.id}
                          item={item}
                          compact
                          layerBadge={`0${mIdx + 1} · ${role}`}
                        />
                      ))}
                    </div>

                    <div className="border-t border-[#262626] pt-3">
                      <span className="block tech-label text-[#737373] mb-1">
                        SEÇİM VE KATMANLAMA GEREKÇESİ
                      </span>
                      <p className="text-xs text-[#EDEDED] leading-relaxed">
                        {outfit.rationale}
                      </p>
                    </div>
                  </div>
                );
              })}

              {activeAnchorItem.status === 'wishlist' && (
                <button
                  type="button"
                  onClick={() => onMarkPurchased(activeAnchorItem)}
                  className="w-full bg-[#EDEDED] text-[#0D0D0D] py-3.5 px-4 tech-label font-medium flex items-center justify-center gap-2 rounded-none"
                >
                  <ShoppingBag size={14} strokeWidth={1.25} />
                  <span>SATIN ALDIM — DOLABIMA TAŞI</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
