import React, { useMemo, useState } from 'react';
import {
  Sparkles,
  Bookmark,
  Trash2,
  Calendar,
  Briefcase,
  CheckSquare,
  Square,
  Plus,
  X,
} from 'lucide-react';
import { TURKIYE_PROVINCES } from '../data/turkiyeData';
import { describeSilhouette } from '../lib/garmentMeta';
import {
  fetchOpenMeteoWeather,
  geocodeCityName,
} from '../lib/weather';
import {
  generateSmartSuitcasePlan,
  scoreStudioFlatlay,
} from '../lib/gemini';
import type {
  DailyForecast,
  GarmentCategory,
  OutfitEvaluationResult,
  SavedOutfit,
  SmartSuitcaseResult,
  WardrobeItem,
  WeeklyPlan,
} from '../types';

type StudioSubView = 'flatlay' | 'planner' | 'suitcase';

type FlatlaySlotKey =
  | 'base_top'
  | 'mid_layer'
  | 'outerwear'
  | 'bottom'
  | 'footwear'
  | 'accessory';

const FLATLAY_SLOTS: {
  key: FlatlaySlotKey;
  label: string;
  categories: GarmentCategory[];
}[] = [
  {
    key: 'base_top',
    label: '01 · TEMEL KATMAN (ÜST)',
    categories: ['Üst Giyim'],
  },
  {
    key: 'mid_layer',
    label: '02 · ARA KATMAN (TRİKO / SWEAT)',
    categories: ['Üst Giyim', 'Dış Giyim'],
  },
  {
    key: 'outerwear',
    label: '03 · DIŞ KATMAN (CEKET / KABAN)',
    categories: ['Dış Giyim'],
  },
  {
    key: 'bottom',
    label: '04 · ALT GİYİM',
    categories: ['Alt Giyim'],
  },
  {
    key: 'footwear',
    label: '05 · AYAKKABI',
    categories: ['Ayakkabı'],
  },
  {
    key: 'accessory',
    label: '06 · AKSESUAR (OPSİYONEL)',
    categories: ['Aksesuar'],
  },
];

interface StudyoViewProps {
  items: WardrobeItem[];
  savedOutfits: SavedOutfit[];
  weeklyPlans: WeeklyPlan[];
  dailyForecasts: DailyForecast[];
  onSaveOutfit: (
    title: string,
    itemIds: string[],
    aiScore: number | null,
    aiFeedback: string | null
  ) => Promise<void>;
  onDeleteOutfit: (id: string) => Promise<void>;
  onUpsertWeeklyPlan: (
    planDate: string,
    note: string,
    itemIds: string[]
  ) => Promise<void>;
}

export const StudyoView: React.FC<StudyoViewProps> = ({
  items,
  savedOutfits,
  weeklyPlans,
  dailyForecasts,
  onSaveOutfit,
  onDeleteOutfit,
  onUpsertWeeklyPlan,
}) => {
  const [subView, setSubView] = useState<StudioSubView>('flatlay');

  const cleanOwnedItems = useMemo(
    () => items.filter((i) => i.status === 'owned' && i.is_clean),
    [items]
  );

  const itemMap = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  // --------------------------------------------------------------------------
  // GÖRÜNÜM A: FLATLAY TUVALİ STATE
  // --------------------------------------------------------------------------
  const [slotSelections, setSlotSelections] = useState<
    Partial<Record<FlatlaySlotKey, string>>
  >({});
  const [activePickerSlot, setActivePickerSlot] =
    useState<FlatlaySlotKey | null>(null);
  const [outfitTitle, setOutfitTitle] = useState('');
  const [scoring, setScoring] = useState(false);
  const [savingOutfit, setSavingOutfit] = useState(false);
  const [evaluation, setEvaluation] = useState<OutfitEvaluationResult | null>(
    null
  );
  const [flatlayError, setFlatlayError] = useState<string | null>(null);

  const selectedFlatlayItems = useMemo(() => {
    const orderedIds = FLATLAY_SLOTS.map((s) => slotSelections[s.key]).filter(
      (x): x is string => Boolean(x)
    );
    const uniqueIds = Array.from(new Set(orderedIds));

    return uniqueIds
      .map((id) => itemMap.get(id))
      .filter((x): x is WardrobeItem => Boolean(x));
  }, [slotSelections, itemMap]);

  const handleScoreFlatlay = async () => {
    setFlatlayError(null);
    if (selectedFlatlayItems.length < 2) {
      setFlatlayError('AI puanlaması için tuvalde en az 2 parça seçin.');
      return;
    }
    setScoring(true);
    try {
      const res = await scoreStudioFlatlay(selectedFlatlayItems);
      setEvaluation(res);
    } catch (err) {
      setFlatlayError(
        err instanceof Error ? err.message : 'Puanlama yapılamadı.'
      );
    } finally {
      setScoring(false);
    }
  };

  const handleSaveFlatlay = async () => {
    setFlatlayError(null);
    if (selectedFlatlayItems.length < 2) {
      setFlatlayError('Kaydetmek için tuvalde en az 2 parça seçin.');
      return;
    }
    const title =
      outfitTitle.trim() ||
      `Stüdyo Kurgusu #${String(savedOutfits.length + 1).padStart(2, '0')}`;

    const feedbackText = evaluation
      ? `${evaluation.summary} | Renk: ${evaluation.color_critique} | Kumaş: ${evaluation.fabric_critique} | Proporsiyon: ${evaluation.proportion_critique}`
      : null;

    setSavingOutfit(true);
    try {
      await onSaveOutfit(
        title,
        selectedFlatlayItems.map((i) => i.id),
        evaluation ? evaluation.score : null,
        feedbackText
      );
      setOutfitTitle('');
    } catch (err) {
      setFlatlayError(
        err instanceof Error ? err.message : 'Kombin kaydedilemedi.'
      );
    } finally {
      setSavingOutfit(false);
    }
  };

  // --------------------------------------------------------------------------
  // GÖRÜNÜM B: HAFTALIK PLANLAYICI STATE
  // --------------------------------------------------------------------------
  const next7Days = useMemo(() => {
    if (dailyForecasts.length >= 7) {
      return dailyForecasts.slice(0, 7);
    }
    const fallback: DailyForecast[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date();
      d.setDate(d.getDate() + i);
      const iso = d.toISOString().slice(0, 10);
      fallback.push({
        date: iso,
        minTemp: 10,
        maxTemp: 17,
        dayNightDiff: 7,
        precipitationSum: 0,
        precipitationProb: 0,
        weatherCode: 1,
        conditionLabel: 'Tahmin Bekleniyor',
      });
    }
    return fallback;
  }, [dailyForecasts]);

  const planByDate = useMemo(() => {
    const map = new Map<string, WeeklyPlan>();
    for (const p of weeklyPlans) {
      map.set(p.plan_date, p);
    }
    return map;
  }, [weeklyPlans]);

  const [editingDate, setEditingDate] = useState<string | null>(null);
  const [planNoteDraft, setPlanNoteDraft] = useState('');
  const [planItemIdsDraft, setPlanItemIdsDraft] = useState<string[]>([]);
  const [savingPlan, setSavingPlan] = useState(false);

  const openDayEditor = (dateStr: string) => {
    const existing = planByDate.get(dateStr);
    setEditingDate(dateStr);
    setPlanNoteDraft(existing?.note || '');
    setPlanItemIdsDraft(existing?.item_ids || []);
  };

  const handleSaveDayPlan = async () => {
    if (!editingDate) return;
    setSavingPlan(true);
    try {
      await onUpsertWeeklyPlan(
        editingDate,
        planNoteDraft.trim(),
        planItemIdsDraft
      );
      setEditingDate(null);
    } finally {
      setSavingPlan(false);
    }
  };

  // --------------------------------------------------------------------------
  // GÖRÜNÜM C: AKILLI VALİZ / SEYAHAT MODU STATE
  // --------------------------------------------------------------------------
  const [destMode, setDestMode] = useState<'tr' | 'custom'>('tr');
  const [destProvinceName, setDestProvinceName] = useState('İzmir');
  const [customCityQuery, setCustomCityQuery] = useState('');
  const [customLat, setCustomLat] = useState('');
  const [customLon, setCustomLon] = useState('');
  const [stayDays, setStayDays] = useState(4);
  const [tripNote, setTripNote] = useState('');
  const [packingLoading, setPackingLoading] = useState(false);
  const [packingError, setPackingError] = useState<string | null>(null);
  const [suitcaseResult, setSuitcaseResult] =
    useState<SmartSuitcaseResult | null>(null);
  const [suitcaseForecasts, setSuitcaseForecasts] = useState<DailyForecast[]>(
    []
  );
  const [checkedPackIds, setCheckedPackIds] = useState<Record<string, boolean>>(
    {}
  );

  const handleGenerateSuitcase = async (e: React.FormEvent) => {
    e.preventDefault();
    setPackingError(null);
    setSuitcaseResult(null);

    if (cleanOwnedItems.length === 0) {
      setPackingError('Valiz oluşturmak için dolabınızda temiz kıyafet olmalıdır.');
      return;
    }

    setPackingLoading(true);
    try {
      let targetLat = 38.4237;
      let targetLon = 27.1428;
      let targetLabel = destProvinceName;

      if (destMode === 'tr') {
        const prov = TURKIYE_PROVINCES.find((p) => p.name === destProvinceName);
        if (prov) {
          targetLat = prov.lat;
          targetLon = prov.lon;
          targetLabel = prov.name;
        }
      } else {
        if (customLat.trim() && customLon.trim()) {
          targetLat = Number(customLat);
          targetLon = Number(customLon);
          targetLabel = customCityQuery.trim() || `${targetLat}, ${targetLon}`;
        } else if (customCityQuery.trim()) {
          const geo = await geocodeCityName(customCityQuery);
          if (!geo) {
            throw new Error(
              'Şehir koordinatı bulunamadı. Lütfen şehir adını kontrol edin veya enlem/boylam girin.'
            );
          }
          targetLat = geo.lat;
          targetLon = geo.lon;
          targetLabel = `${geo.name}${geo.country ? `, ${geo.country}` : ''}`;
        } else {
          throw new Error('Lütfen gidilecek şehir adını veya koordinatları girin.');
        }
      }

      const clampedDays = Math.min(14, Math.max(1, Number(stayDays) || 3));
      const weatherBundle = await fetchOpenMeteoWeather(
        targetLat,
        targetLon,
        clampedDays
      );
      const tripForecasts = weatherBundle.daily.slice(0, clampedDays);
      setSuitcaseForecasts(tripForecasts);

      const plan = await generateSmartSuitcasePlan({
        destinationName: targetLabel,
        daysCount: clampedDays,
        forecasts: tripForecasts,
        cleanOwnedItems,
        tripNote,
      });

      setSuitcaseResult(plan);
      setCheckedPackIds({});
    } catch (err) {
      setPackingError(
        err instanceof Error ? err.message : 'Valiz planı oluşturulamadı.'
      );
    } finally {
      setPackingLoading(false);
    }
  };

  return (
    <div>
      {/* Üst 3 Alt Görünüm Sekmesi */}
      <div className="grid grid-cols-3 border border-[#262626] divide-x divide-[#262626] mb-8">
        <button
          type="button"
          onClick={() => setSubView('flatlay')}
          className={`py-3 px-2 tech-label transition-colors rounded-none ${
            subView === 'flatlay'
              ? 'bg-[#EDEDED] text-[#0D0D0D] font-medium'
              : 'bg-[#0D0D0D] text-[#737373] hover:text-[#EDEDED]'
          }`}
        >
          FLATLAY TUVALİ
        </button>

        <button
          type="button"
          onClick={() => setSubView('planner')}
          className={`py-3 px-2 tech-label transition-colors rounded-none ${
            subView === 'planner'
              ? 'bg-[#EDEDED] text-[#0D0D0D] font-medium'
              : 'bg-[#0D0D0D] text-[#737373] hover:text-[#EDEDED]'
          }`}
        >
          HAFTALIK PLAN
        </button>

        <button
          type="button"
          onClick={() => setSubView('suitcase')}
          className={`py-3 px-2 tech-label transition-colors rounded-none ${
            subView === 'suitcase'
              ? 'bg-[#EDEDED] text-[#0D0D0D] font-medium'
              : 'bg-[#0D0D0D] text-[#737373] hover:text-[#EDEDED]'
          }`}
        >
          AKILLI VALİZ
        </button>
      </div>

      {/* ====================================================================
          GÖRÜNÜM A: KOMBİN TUVALİ / FLATLAY
         ==================================================================== */}
      {subView === 'flatlay' && (
        <div className="space-y-8">
          <div>
            <div className="flex items-baseline justify-between mb-3">
              <span className="tech-label text-[#737373]">
                İÇTEN DIŞA KATMANLI KOMBİN TUVALİ (2-6 PARÇA SERBEST SEÇİM)
              </span>
              <button
                type="button"
                onClick={() => {
                  setSlotSelections({});
                  setEvaluation(null);
                }}
                className="tech-label text-[#737373] hover:text-[#EDEDED]"
              >
                TUVALİ TEMİZLE
              </button>
            </div>

            {/* 6 Hücreli İçten Dışa Katmanlı Flatlay Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-px bg-[#262626] border border-[#262626]">
              {FLATLAY_SLOTS.map((slot) => {
                const selectedId = slotSelections[slot.key];
                const selectedItem = selectedId
                  ? itemMap.get(selectedId)
                  : undefined;

                return (
                  <div
                    key={slot.key}
                    onClick={() => setActivePickerSlot(slot.key)}
                    className="aspect-[4/5] bg-[#161616] p-4 flex flex-col justify-between cursor-pointer hover:bg-[#1A1A1A] transition-colors relative"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="tech-label text-[#737373] truncate">
                        {slot.label}
                      </span>
                      {selectedItem && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSlotSelections((prev) => ({
                              ...prev,
                              [slot.key]: undefined,
                            }));
                            setEvaluation(null);
                          }}
                          className="text-[#737373] hover:text-[#EDEDED] shrink-0"
                        >
                          <X size={13} strokeWidth={1.25} />
                        </button>
                      )}
                    </div>

                    {selectedItem ? (
                      <>
                        <div className="flex-1 flex items-center justify-center p-2.5 overflow-hidden">
                          <img
                            src={
                              selectedItem.resolved_image_url ||
                              selectedItem.image_url
                            }
                            alt={selectedItem.name}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                        <div>
                          <p className="text-xs text-[#EDEDED] truncate">
                            {selectedItem.name}
                          </p>
                          <p className="tech-label text-[#737373] truncate">
                            {describeSilhouette(selectedItem) || selectedItem.fit}
                          </p>
                        </div>
                      </>
                    ) : (
                      <div className="my-auto flex flex-col items-center justify-center gap-2 text-[#737373]">
                        <Plus size={18} strokeWidth={1.25} />
                        <span className="tech-label">PARÇA SEÇ</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Kombin Başlığı, AI Puanla ve Kombini Kaydet */}
          <div className="space-y-3">
            <input
              type="text"
              value={outfitTitle}
              onChange={(e) => setOutfitTitle(e.target.value)}
              placeholder="Kombin başlığı (ör. Nişantaşı Kış Monokromu)"
              className="w-full bg-[#0D0D0D] border border-[#262626] px-3.5 py-2.5 text-xs text-[#EDEDED] rounded-none"
            />

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleScoreFlatlay}
                disabled={scoring}
                className="border border-[#EDEDED] bg-[#0D0D0D] text-[#EDEDED] hover:bg-[#EDEDED] hover:text-[#0D0D0D] py-3.5 px-4 tech-label font-medium flex items-center justify-center gap-2 transition-colors rounded-none disabled:opacity-50"
              >
                <Sparkles size={14} strokeWidth={1.25} />
                <span>{scoring ? 'PUANLANIYOR...' : 'AI PUANLA'}</span>
              </button>

              <button
                type="button"
                onClick={handleSaveFlatlay}
                disabled={savingOutfit}
                className="bg-[#EDEDED] text-[#0D0D0D] py-3.5 px-4 tech-label font-medium flex items-center justify-center gap-2 rounded-none disabled:opacity-50"
              >
                <Bookmark size={14} strokeWidth={1.25} />
                <span>{savingOutfit ? 'KAYDEDİLİYOR...' : 'KOMBİNİ KAYDET'}</span>
              </button>
            </div>

            {flatlayError && (
              <div className="border border-[#262626] bg-[#151515] p-3 text-xs text-[#EDEDED]">
                {flatlayError}
              </div>
            )}
          </div>

          {/* AI Puanlama Sonucu */}
          {evaluation && (
            <div className="border border-[#262626] bg-[#151515] divide-y divide-[#262626]">
              <div className="p-4 flex items-baseline justify-between">
                <div>
                  <span className="tech-label text-[#737373]">
                    GEMINI EDİTORYAL DEĞERLENDİRME
                  </span>
                  <p className="text-xs text-[#EDEDED] mt-1">
                    {evaluation.summary}
                  </p>
                </div>
                <span className="font-display text-3xl tracking-tight num-tabular shrink-0 ml-4">
                  {evaluation.score.toFixed(1)}
                  <span className="text-sm text-[#737373]">/10</span>
                </span>
              </div>
              <div className="p-4 space-y-2.5 text-xs">
                <div>
                  <span className="tech-label text-[#737373] block">RENK UYUMU</span>
                  <p className="text-[#EDEDED] mt-0.5">{evaluation.color_critique}</p>
                </div>
                <div>
                  <span className="tech-label text-[#737373] block">KUMAŞ &amp; DOKU</span>
                  <p className="text-[#EDEDED] mt-0.5">{evaluation.fabric_critique}</p>
                </div>
                <div>
                  <span className="tech-label text-[#737373] block">
                    1.97M PROPORSİYON ANALİZİ
                  </span>
                  <p className="text-[#EDEDED] mt-0.5">
                    {evaluation.proportion_critique}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Kayıtlı Kombinler Arşivi */}
          {savedOutfits.length > 0 && (
            <div className="border-t border-[#262626] pt-6">
              <span className="block tech-label text-[#737373] mb-4">
                KAYITLI KOMBİNLER ({savedOutfits.length})
              </span>
              <div className="space-y-3">
                {savedOutfits.map((outfit) => {
                  const outfitPieces = outfit.item_ids
                    .map((id) => itemMap.get(id))
                    .filter((x): x is WardrobeItem => Boolean(x));

                  return (
                    <div
                      key={outfit.id}
                      className="border border-[#262626] bg-[#151515] p-4"
                    >
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div>
                          <h4 className="font-display text-sm tracking-tight">
                            {outfit.title}
                          </h4>
                          {outfit.ai_score !== null && (
                            <span className="tech-label text-[#EDEDED] num-tabular">
                              AI SKOR: {Number(outfit.ai_score).toFixed(1)} / 10
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteOutfit(outfit.id)}
                          className="text-[#737373] hover:text-[#EDEDED] p-1"
                        >
                          <Trash2 size={14} strokeWidth={1.25} />
                        </button>
                      </div>

                      <div className="grid grid-cols-4 gap-2 mb-2">
                        {outfitPieces.map((p) => (
                          <div
                            key={p.id}
                            className="aspect-[4/5] bg-[#161616] border border-[#262626] p-2 flex items-center justify-center"
                          >
                            <img
                              src={p.resolved_image_url || p.image_url}
                              alt={p.name}
                              className="max-h-full max-w-full object-contain"
                            />
                          </div>
                        ))}
                      </div>

                      {outfit.ai_feedback && (
                        <p className="text-[11px] text-[#737373] leading-relaxed mt-2">
                          {outfit.ai_feedback}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Katman Yuvasına Göre Temiz Kıyafet Seçici Modal */}
          {activePickerSlot && (() => {
            const slotMeta = FLATLAY_SLOTS.find((s) => s.key === activePickerSlot);
            const eligibleForSlot = slotMeta
              ? cleanOwnedItems.filter((i) =>
                  slotMeta.categories.includes(i.category)
                )
              : [];

            return (
              <div
                className="fixed inset-0 z-50 bg-[#0D0D0D]/95 overflow-y-auto px-4 py-8"
                onClick={() => setActivePickerSlot(null)}
              >
                <div
                  className="max-w-xl mx-auto bg-[#0D0D0D] border border-[#262626]"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between px-5 py-4 border-b border-[#262626]">
                    <span className="tech-label text-[#EDEDED]">
                      TEMİZ PARÇA SEÇ — {slotMeta?.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActivePickerSlot(null)}
                      className="text-[#737373] hover:text-[#EDEDED]"
                    >
                      <X size={18} strokeWidth={1.25} />
                    </button>
                  </div>

                  <div className="p-5">
                    {eligibleForSlot.length === 0 ? (
                      <p className="text-xs text-[#737373] py-10 text-center">
                        Bu katman için uygun temiz durumda kıyafet bulunmuyor.
                      </p>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {eligibleForSlot.map((candidate) => (
                          <button
                            key={candidate.id}
                            type="button"
                            onClick={() => {
                              setSlotSelections((prev) => ({
                                ...prev,
                                [activePickerSlot]: candidate.id,
                              }));
                              setEvaluation(null);
                              setActivePickerSlot(null);
                            }}
                            className="text-left border border-[#262626] hover:border-[#EDEDED] bg-[#161616] p-3 flex flex-col gap-2"
                          >
                            <div className="aspect-[4/5] w-full flex items-center justify-center p-2">
                              <img
                                src={
                                  candidate.resolved_image_url ||
                                  candidate.image_url
                                }
                                alt={candidate.name}
                                className="max-h-full max-w-full object-contain"
                              />
                            </div>
                            <div>
                              <p className="text-xs text-[#EDEDED] truncate">
                                {candidate.name}
                              </p>
                              <p className="tech-label text-[#737373] truncate">
                                {describeSilhouette(candidate) || candidate.fit}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* ====================================================================
          GÖRÜNÜM B: HAFTALIK PLANLAYICI (7 GÜNLÜK OPEN-METEO TAKVİMİ)
         ==================================================================== */}
      {subView === 'planner' && (
        <div>
          <div className="flex items-center gap-2 mb-4">
            <Calendar size={14} strokeWidth={1.25} className="text-[#737373]" />
            <span className="tech-label text-[#737373]">
              7 GÜNLÜK HAVA DESTEKLİ ÇİZGİSEL KOMBİN TAKVİMİ
            </span>
          </div>

          <div className="border-t border-[#262626] divide-y divide-[#262626]">
            {next7Days.map((day) => {
              const plan = planByDate.get(day.date);
              const plannedItems = (plan?.item_ids || [])
                .map((id) => itemMap.get(id))
                .filter((x): x is WardrobeItem => Boolean(x));

              const formattedDate = new Date(
                `${day.date}T12:00:00`
              ).toLocaleDateString('tr-TR', {
                weekday: 'long',
                day: '2-digit',
                month: 'short',
              });

              return (
                <div key={day.date} className="py-5">
                  <div className="flex items-baseline justify-between gap-4 flex-wrap">
                    <div>
                      <span className="tech-label text-[#737373] num-tabular">
                        {day.date}
                      </span>
                      <h3 className="font-display text-base tracking-tight capitalize">
                        {formattedDate}
                      </h3>
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <span className="block text-xs text-[#EDEDED] num-tabular">
                          {day.maxTemp}° / {day.minTemp}°C
                        </span>
                        <span className="block tech-label text-[#737373] num-tabular">
                          {day.conditionLabel} · YAĞIŞ %{day.precipitationProb}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => openDayEditor(day.date)}
                        className="border border-[#262626] hover:border-[#EDEDED] px-3 py-2 tech-label text-[#EDEDED] rounded-none"
                      >
                        {plan ? 'DÜZENLE' : '+ ATAMA YAP'}
                      </button>
                    </div>
                  </div>

                  {plan?.note && (
                    <p className="text-xs text-[#737373] mt-2 border-l border-[#262626] pl-3">
                      {plan.note}
                    </p>
                  )}

                  {plannedItems.length > 0 && (
                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 mt-3">
                      {plannedItems.map((pItem) => (
                        <div
                          key={pItem.id}
                          className="border border-[#262626] bg-[#161616] aspect-[4/5] p-2 flex flex-col justify-between"
                        >
                          <img
                            src={pItem.resolved_image_url || pItem.image_url}
                            alt={pItem.name}
                            className="w-full h-3/4 object-contain"
                          />
                          <span className="text-[9px] text-[#737373] truncate">
                            {pItem.name}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Günlük Plan Düzenleme Modalı */}
          {editingDate && (
            <div
              className="fixed inset-0 z-50 bg-[#0D0D0D]/95 overflow-y-auto px-4 py-8"
              onClick={() => setEditingDate(null)}
            >
              <div
                className="max-w-xl mx-auto bg-[#0D0D0D] border border-[#262626]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between px-5 py-4 border-b border-[#262626]">
                  <span className="tech-label text-[#EDEDED] num-tabular">
                    GÜN PLANI — {editingDate}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingDate(null)}
                    className="text-[#737373] hover:text-[#EDEDED]"
                  >
                    <X size={18} strokeWidth={1.25} />
                  </button>
                </div>

                <div className="p-5 space-y-5">
                  <div>
                    <label className="block tech-label text-[#737373] mb-1.5">
                      GÜN NOTU / ETKİNLİK
                    </label>
                    <input
                      type="text"
                      value={planNoteDraft}
                      onChange={(e) => setPlanNoteDraft(e.target.value)}
                      placeholder="Ör. Sabah Levent toplantı, akşam Karaköy yemek"
                      className="w-full bg-[#0D0D0D] border border-[#262626] px-3 py-2.5 text-xs text-[#EDEDED] rounded-none"
                    />
                  </div>

                  {/* Kayıtlı Kombinlerden Hızlı Ata */}
                  {savedOutfits.length > 0 && (
                    <div>
                      <span className="block tech-label text-[#737373] mb-2">
                        KAYITLI KOMBİNLERDEN HIZLI ATA
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {savedOutfits.map((so) => (
                          <button
                            key={so.id}
                            type="button"
                            onClick={() => setPlanItemIdsDraft(so.item_ids)}
                            className="border border-[#262626] bg-[#151515] hover:border-[#EDEDED] px-2.5 py-1.5 text-xs text-[#EDEDED]"
                          >
                            {so.title}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Tekil Parça Seçimi */}
                  <div>
                    <span className="block tech-label text-[#737373] mb-2 num-tabular">
                      PARÇALARI SEÇ ({planItemIdsDraft.length} SEÇİLİ)
                    </span>
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-72 overflow-y-auto pr-1">
                      {cleanOwnedItems.map((ci) => {
                        const checked = planItemIdsDraft.includes(ci.id);
                        return (
                          <button
                            key={ci.id}
                            type="button"
                            onClick={() =>
                              setPlanItemIdsDraft((prev) =>
                                prev.includes(ci.id)
                                  ? prev.filter((x) => x !== ci.id)
                                  : [...prev, ci.id]
                              )
                            }
                            className={`p-2 border aspect-[4/5] flex flex-col justify-between text-left ${
                              checked
                                ? 'border-[#EDEDED] bg-[#151515]'
                                : 'border-[#262626] bg-[#161616]'
                            }`}
                          >
                            <img
                              src={ci.resolved_image_url || ci.image_url}
                              alt={ci.name}
                              className="w-full h-3/4 object-contain"
                            />
                            <span className="text-[10px] text-[#EDEDED] truncate">
                              {ci.name}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveDayPlan}
                    disabled={savingPlan}
                    className="w-full bg-[#EDEDED] text-[#0D0D0D] py-3 px-4 tech-label font-medium rounded-none disabled:opacity-50"
                  >
                    {savingPlan ? 'KAYDEDİLİYOR...' : 'GÜN PLANINI KAYDET'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          GÖRÜNÜM C: AKILLI VALİZ / SEYAHAT MODU
         ==================================================================== */}
      {subView === 'suitcase' && (
        <div className="space-y-8">
          <form onSubmit={handleGenerateSuitcase} className="space-y-4">
            <div className="flex items-center gap-2">
              <Briefcase size={14} strokeWidth={1.25} className="text-[#737373]" />
              <span className="tech-label text-[#737373]">
                KAPSÜL VALİZ OPTİMİZASYONU (OPEN-METEO + GEMINI)
              </span>
            </div>

            <div className="grid grid-cols-2 border border-[#262626] divide-x divide-[#262626]">
              <button
                type="button"
                onClick={() => setDestMode('tr')}
                className={`py-2.5 tech-label ${
                  destMode === 'tr'
                    ? 'bg-[#EDEDED] text-[#0D0D0D]'
                    : 'bg-[#0D0D0D] text-[#737373]'
                }`}
              >
                TÜRKİYE (81 İL)
              </button>
              <button
                type="button"
                onClick={() => setDestMode('custom')}
                className={`py-2.5 tech-label ${
                  destMode === 'custom'
                    ? 'bg-[#EDEDED] text-[#0D0D0D]'
                    : 'bg-[#0D0D0D] text-[#737373]'
                }`}
              >
                DÜNYA ŞEHRİ / KOORDİNAT
              </button>
            </div>

            {destMode === 'tr' ? (
              <div>
                <label className="block tech-label text-[#737373] mb-1.5">
                  VARIŞ ŞEHRİ
                </label>
                <select
                  value={destProvinceName}
                  onChange={(e) => setDestProvinceName(e.target.value)}
                  className="w-full bg-[#151515] border border-[#262626] px-3 py-2.5 text-xs text-[#EDEDED] rounded-none"
                >
                  {TURKIYE_PROVINCES.map((p) => (
                    <option key={p.plate} value={p.name}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block tech-label text-[#737373] mb-1.5">
                    ŞEHİR ADI
                  </label>
                  <input
                    type="text"
                    value={customCityQuery}
                    onChange={(e) => setCustomCityQuery(e.target.value)}
                    placeholder="Ör. Milano, Paris, Londra, Berlin"
                    className="w-full bg-[#0D0D0D] border border-[#262626] px-3 py-2.5 text-xs text-[#EDEDED] rounded-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block tech-label text-[#737373] mb-1">
                      ENLEM (OPSİYONEL)
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={customLat}
                      onChange={(e) => setCustomLat(e.target.value)}
                      placeholder="45.4642"
                      className="w-full bg-[#0D0D0D] border border-[#262626] px-3 py-2 text-xs text-[#EDEDED] num-tabular rounded-none"
                    />
                  </div>
                  <div>
                    <label className="block tech-label text-[#737373] mb-1">
                      BOYLAM (OPSİYONEL)
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={customLon}
                      onChange={(e) => setCustomLon(e.target.value)}
                      placeholder="9.1900"
                      className="w-full bg-[#0D0D0D] border border-[#262626] px-3 py-2 text-xs text-[#EDEDED] num-tabular rounded-none"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block tech-label text-[#737373] mb-1.5">
                  GÜN SAYISI (1-14)
                </label>
                <input
                  type="number"
                  min={1}
                  max={14}
                  value={stayDays}
                  onChange={(e) => setStayDays(Number(e.target.value))}
                  className="w-full bg-[#0D0D0D] border border-[#262626] px-3 py-2.5 text-xs text-[#EDEDED] num-tabular rounded-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block tech-label text-[#737373] mb-1.5">
                  SEYAHAT KONSEPTİ
                </label>
                <input
                  type="text"
                  value={tripNote}
                  onChange={(e) => setTripNote(e.target.value)}
                  placeholder="Ör. İş toplantısı + akşam yürüyüşleri, kabin boy valiz"
                  className="w-full bg-[#0D0D0D] border border-[#262626] px-3 py-2.5 text-xs text-[#EDEDED] rounded-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={packingLoading}
              className="w-full bg-[#EDEDED] text-[#0D0D0D] py-3.5 px-4 tech-label font-medium rounded-none disabled:opacity-50"
            >
              {packingLoading
                ? 'HAVA TAHMİNİ VE ÇAPRAZ KOMBİN HESAPLANIYOR...'
                : 'MİNİMALİST AKILLI VALİZ OLUŞTUR'}
            </button>

            {packingError && (
              <div className="border border-[#262626] bg-[#151515] p-3.5 text-xs text-[#EDEDED]">
                {packingError}
              </div>
            )}
          </form>

          {suitcaseResult && (
            <div className="border-t border-[#262626] pt-6 space-y-6">
              {/* Hava Özeti Şeridi */}
              {suitcaseForecasts.length > 0 && (
                <div className="flex gap-2 overflow-x-auto pb-2">
                  {suitcaseForecasts.map((f) => (
                    <div
                      key={f.date}
                      className="shrink-0 border border-[#262626] bg-[#151515] px-3 py-2 min-w-[110px]"
                    >
                      <span className="block tech-label text-[#737373] num-tabular">
                        {f.date.slice(5)}
                      </span>
                      <span className="block text-xs text-[#EDEDED] num-tabular mt-0.5">
                        {f.maxTemp}° / {f.minTemp}°C
                      </span>
                      <span className="block text-[10px] text-[#737373] truncate">
                        {f.conditionLabel}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="bg-[#151515] border border-[#262626] p-4 space-y-2">
                <span className="block tech-label text-[#737373]">
                  KAPSÜL VALİZ STRATEJİSİ
                </span>
                <p className="text-xs text-[#EDEDED] leading-relaxed">
                  {suitcaseResult.capsule_summary}
                </p>
                <p className="text-xs text-[#737373] leading-relaxed">
                  {suitcaseResult.weather_strategy}
                </p>
              </div>

              {/* Tik Atılabilir Valiz Kontrol Listesi */}
              <div>
                <div className="flex items-baseline justify-between mb-3">
                  <span className="tech-label text-[#EDEDED] num-tabular">
                    VALİZ KONTROL LİSTESİ ({suitcaseResult.packed_item_ids.length}{' '}
                    PARÇA)
                  </span>
                  <span className="tech-label text-[#737373] num-tabular">
                    {
                      Object.values(checkedPackIds).filter(Boolean).length
                    }{' '}
                    / {suitcaseResult.packed_item_ids.length} HAZIR
                  </span>
                </div>

                <div className="border border-[#262626] divide-y divide-[#262626]">
                  {suitcaseResult.packed_item_ids.map((id) => {
                    const pItem = itemMap.get(id);
                    if (!pItem) return null;
                    const checked = Boolean(checkedPackIds[id]);

                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() =>
                          setCheckedPackIds((prev) => ({
                            ...prev,
                            [id]: !prev[id],
                          }))
                        }
                        className="w-full p-3 flex items-center gap-3.5 text-left hover:bg-[#151515] transition-colors"
                      >
                        {checked ? (
                          <CheckSquare
                            size={16}
                            strokeWidth={1.25}
                            className="text-[#EDEDED] shrink-0"
                          />
                        ) : (
                          <Square
                            size={16}
                            strokeWidth={1.25}
                            className="text-[#737373] shrink-0"
                          />
                        )}

                        <div className="w-11 h-14 bg-[#161616] border border-[#262626] p-1.5 shrink-0 flex items-center justify-center">
                          <img
                            src={pItem.resolved_image_url || pItem.image_url}
                            alt={pItem.name}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>

                        <div className="flex-1 min-w-0">
                          <p
                            className={`text-xs truncate ${
                              checked
                                ? 'line-through text-[#737373]'
                                : 'text-[#EDEDED]'
                            }`}
                          >
                            {pItem.name}
                          </p>
                          <p className="tech-label text-[#737373] truncate">
                            {pItem.category}
                            {describeSilhouette(pItem)
                              ? ` · ${describeSilhouette(pItem)}`
                              : ''}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Günlük Çapraz Kombin Planı */}
              {suitcaseResult.daily_combinations.length > 0 && (
                <div className="space-y-3">
                  <span className="block tech-label text-[#737373]">
                    GÜNLÜK ÇAPRAZ KOMBİN REHBERİ
                  </span>
                  {suitcaseResult.daily_combinations.map((dc, idx) => (
                    <div
                      key={idx}
                      className="border border-[#262626] bg-[#151515] p-3.5"
                    >
                      <span className="tech-label text-[#EDEDED]">
                        {dc.day_label}
                      </span>
                      <p className="text-xs text-[#EDEDED] mt-1">
                        {dc.item_ids
                          .map((id) => itemMap.get(id)?.name)
                          .filter(Boolean)
                          .join(' + ')}
                      </p>
                      <p className="text-[11px] text-[#737373] mt-1">{dc.note}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
