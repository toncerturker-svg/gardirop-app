import React, { useMemo, useState } from 'react';
import {
  Sparkles,
  Download,
  Printer,
  AlertCircle,
} from 'lucide-react';
import { analyzeWardrobeDnaAndGaps } from '../lib/gemini';
import { describeSilhouette, NEUTRAL_UNKNOWN_HEX } from '../lib/garmentMeta';
import { GarmentCard } from '../components/GarmentCard';
import type {
  CustomStyle,
  SavedOutfit,
  WardrobeGapAnalysisResult,
  WardrobeItem,
  WeeklyPlan,
} from '../types';

interface AnalizViewProps {
  items: WardrobeItem[];
  customStyles: CustomStyle[];
  savedOutfits: SavedOutfit[];
  weeklyPlans: WeeklyPlan[];
}

export const AnalizView: React.FC<AnalizViewProps> = ({
  items,
  customStyles,
  savedOutfits,
  weeklyPlans,
}) => {
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [gapResult, setGapResult] = useState<WardrobeGapAnalysisResult | null>(
    null
  );

  const ownedItems = useMemo(
    () => items.filter((i) => i.status === 'owned'),
    [items]
  );

  // 1. Dolap Renk Kartelası (Pantone / Swatches görünümünde yüzdelik dağılım)
  const colorPaletteSwatches = useMemo(() => {
    if (!ownedItems.length) return [];
    const map = new Map<
      string,
      { hex: string; colorName: string; count: number }
    >();

    for (const item of ownedItems) {
      const hex = (item.hex_color || NEUTRAL_UNKNOWN_HEX).toUpperCase();
      const existing = map.get(hex);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(hex, {
          hex,
          colorName: item.color || 'Nötr',
          count: 1,
        });
      }
    }

    return Array.from(map.values())
      .sort((a, b) => b.count - a.count)
      .map((entry) => ({
        ...entry,
        percentage: Math.round((entry.count / ownedItems.length) * 1000) / 10,
      }));
  }, [ownedItems]);

  // 2. En Düşük Giyim Başına Maliyet (Cost-Per-Wear) Liderleri
  const cpwLeaders = useMemo(() => {
    return ownedItems
      .filter((i) => Number(i.price) > 0 && i.wear_count > 0)
      .map((i) => ({
        item: i,
        cpw: Number(i.price) / i.wear_count,
      }))
      .sort((a, b) => a.cpw - b.cpw)
      .slice(0, 6);
  }, [ownedItems]);

  // 3. Hayalet Parçalar (wear_count === 0)
  const ghostItems = useMemo(
    () => ownedItems.filter((i) => i.wear_count === 0),
    [ownedItems]
  );

  const totalWardrobeValue = useMemo(
    () => ownedItems.reduce((acc, cur) => acc + Number(cur.price || 0), 0),
    [ownedItems]
  );

  const handleRunGapAnalysis = async () => {
    setErrorMsg(null);
    if (!ownedItems.length) {
      setErrorMsg('Analiz için dolabınızda en az bir kayıtlı parça olmalıdır.');
      return;
    }

    setAnalyzing(true);
    try {
      const res = await analyzeWardrobeDnaAndGaps(ownedItems);
      setGapResult(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gardırop analizi tamamlanamadı.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleExportJson = () => {
    const backupPayload = {
      exported_at: new Date().toISOString(),
      application: 'ATELIER Dijital Gardırop',
      wardrobe_items: items.map(({ resolved_image_url: _r, ...rest }) => rest),
      custom_styles: customStyles,
      saved_outfits: savedOutfits,
      weekly_plans: weeklyPlans,
    };

    const blob = new Blob([JSON.stringify(backupPayload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `atelier-gardirop-yedek-${new Date()
      .toISOString()
      .slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintLookbook = () => {
    window.print();
  };

  return (
    <div className="space-y-10">
      {/* Özet Metrik Şeridi */}
      <section className="no-print grid grid-cols-3 border border-[#262626] divide-x divide-[#262626]">
        <div className="p-4">
          <span className="block tech-label text-[#737373]">TOPLAM PARÇA</span>
          <span className="font-display text-2xl tracking-tight num-tabular mt-1 block">
            {ownedItems.length}
          </span>
        </div>
        <div className="p-4">
          <span className="block tech-label text-[#737373]">HAYALET PARÇA</span>
          <span className="font-display text-2xl tracking-tight num-tabular mt-1 block">
            {ghostItems.length}
          </span>
        </div>
        <div className="p-4">
          <span className="block tech-label text-[#737373]">PORTFÖY DEĞERİ</span>
          <span className="font-display text-xl sm:text-2xl tracking-tight num-tabular mt-1 block">
            {totalWardrobeValue.toLocaleString('tr-TR')} TL
          </span>
        </div>
      </section>

      {/* Yapay Zeka Stil DNA & Eksik Parça Analizi (Gap Analysis) */}
      <section className="no-print border-b border-[#262626] pb-10">
        <div className="flex items-baseline justify-between mb-3">
          <span className="tech-label text-[#737373]">
            STİL DNA &amp; EKSİK PARÇA ANALİZİ (GAP ANALYSIS)
          </span>
        </div>

        <button
          type="button"
          onClick={handleRunGapAnalysis}
          disabled={analyzing}
          className="w-full bg-[#EDEDED] text-[#0D0D0D] py-4 px-5 tech-label font-medium flex items-center justify-between rounded-none disabled:opacity-50"
        >
          <span>
            {analyzing
              ? 'TÜM ENVANTER TARANIYOR...'
              : 'GARDIROBUNU ANALİZ ET'}
          </span>
          <Sparkles size={15} strokeWidth={1.25} />
        </button>

        {errorMsg && (
          <div className="mt-4 border border-[#262626] bg-[#151515] p-3.5 flex items-start gap-2.5 text-xs text-[#EDEDED]">
            <AlertCircle size={15} strokeWidth={1.25} className="shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {gapResult && (
          <div className="mt-6 space-y-6">
            <div className="border border-[#262626] bg-[#151515] p-5 space-y-3">
              <span className="tech-label text-[#737373]">MEVCUT STİL DNA&apos;SI</span>
              <h3 className="font-display text-xl tracking-tight">
                {gapResult.style_dna_title}
              </h3>
              <p className="text-xs text-[#EDEDED] leading-relaxed">
                {gapResult.style_dna_summary}
              </p>

              {gapResult.strengths.length > 0 && (
                <div className="pt-3 border-t border-[#262626] flex flex-wrap gap-1.5">
                  {gapResult.strengths.map((str, idx) => (
                    <span
                      key={idx}
                      className="border border-[#262626] bg-[#0D0D0D] px-2.5 py-1 text-[11px] text-[#EDEDED]"
                    >
                      {str}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div>
              <span className="block tech-label text-[#737373] mb-3">
                EKSİK TAMAMLAYICI PARÇALAR ({gapResult.missing_pieces.length})
              </span>
              <div className="border border-[#262626] divide-y divide-[#262626]">
                {gapResult.missing_pieces.map((mp, idx) => (
                  <div key={idx} className="p-4 space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <h4 className="font-display text-sm tracking-tight">
                        0{idx + 1} — {mp.name}
                      </h4>
                      <span className="tech-label text-[#737373]">
                        {mp.category}
                      </span>
                    </div>
                    <p className="tech-label text-[#EDEDED]">
                      ÖNERİLEN: {mp.recommended_fabric} · {mp.recommended_color}
                    </p>
                    <p className="text-xs text-[#737373] leading-relaxed">
                      {mp.reason}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Dolap Renk Kartelası (Pantone / Swatches Görünümü) */}
      <section className="no-print border-b border-[#262626] pb-10">
        <div className="flex items-baseline justify-between mb-4">
          <span className="tech-label text-[#737373]">
            DOLAP RENK KARTELASI (HEX DAĞILIMI)
          </span>
          <span className="tech-label text-[#737373] num-tabular">
            {colorPaletteSwatches.length} TON
          </span>
        </div>

        {colorPaletteSwatches.length === 0 ? (
          <p className="text-xs text-[#737373]">
            Renk kartelası oluşturmak için dolabınıza parça ekleyin.
          </p>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
            {colorPaletteSwatches.map((swatch) => (
              <div
                key={swatch.hex}
                className="border border-[#262626] bg-[#151515] flex flex-col"
              >
                <div
                  className="h-20 w-full border-b border-[#262626]"
                  style={{ backgroundColor: swatch.hex }}
                />
                <div className="p-2.5 space-y-0.5">
                  <div className="flex items-baseline justify-between">
                    <span className="tech-label text-[#EDEDED] num-tabular font-medium">
                      %{swatch.percentage}
                    </span>
                    <span className="text-[10px] text-[#737373] num-tabular">
                      {swatch.count}x
                    </span>
                  </div>
                  <span className="block text-[11px] text-[#EDEDED] truncate">
                    {swatch.colorName}
                  </span>
                  <span className="block tech-label text-[#737373] num-tabular">
                    {swatch.hex}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* En Düşük Giyim Başına Maliyet (Cost-Per-Wear) Liderleri */}
      <section className="no-print border-b border-[#262626] pb-10">
        <span className="block tech-label text-[#737373] mb-4">
          EN DÜŞÜK GİYİM BAŞINA MALİYET (COST-PER-WEAR) LİDERLERİ
        </span>

        {cpwLeaders.length === 0 ? (
          <p className="text-xs text-[#737373]">
            Maliyet liderlerini görmek için parçalarınıza fiyat girin ve en az bir kez
            giyildi olarak işaretleyin.
          </p>
        ) : (
          <div className="border border-[#262626] divide-y divide-[#262626]">
            {cpwLeaders.map((entry, idx) => (
              <div
                key={entry.item.id}
                className="p-3.5 flex items-center gap-4 bg-[#0D0D0D]"
              >
                <span className="tech-label text-[#737373] num-tabular w-6">
                  0{idx + 1}
                </span>
                <div className="w-11 h-14 bg-[#161616] border border-[#262626] p-1.5 shrink-0 flex items-center justify-center">
                  <img
                    src={entry.item.resolved_image_url || entry.item.image_url}
                    alt={entry.item.name}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-[#EDEDED] truncate">
                    {entry.item.name}
                  </p>
                  <p className="tech-label text-[#737373] num-tabular">
                    {entry.item.wear_count} GİYİM · ETİKET:{' '}
                    {Number(entry.item.price).toLocaleString('tr-TR')} TL
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span className="font-display text-sm text-[#EDEDED] num-tabular block">
                    {Math.round(entry.cpw).toLocaleString('tr-TR')} TL
                  </span>
                  <span className="tech-label text-[#737373]">/ GİYİM</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Hayalet Parçalar (wear_count = 0) */}
      <section className="no-print border-b border-[#262626] pb-10">
        <div className="flex items-baseline justify-between mb-4">
          <span className="tech-label text-[#737373]">
            HAYALET PARÇALAR (HİÇ GİYİLMEMİŞ · WEAR_COUNT = 0)
          </span>
          <span className="tech-label text-[#737373] num-tabular">
            {ghostItems.length} PARÇA
          </span>
        </div>

        {ghostItems.length === 0 ? (
          <p className="text-xs text-[#737373]">
            Dolabınızdaki tüm parçalar en az bir kez giyilmiş durumda.
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {ghostItems.map((gItem) => (
              <GarmentCard key={gItem.id} item={gItem} compact />
            ))}
          </div>
        )}
      </section>

      {/* Dışa Aktarma Aksiyonları (JSON İndir & Lookbook PDF Yazdır) */}
      <section className="no-print grid grid-cols-1 sm:grid-cols-2 gap-3 pb-4">
        <button
          type="button"
          onClick={handleExportJson}
          className="border border-[#262626] bg-[#151515] hover:border-[#EDEDED] text-[#EDEDED] py-4 px-4 tech-label flex items-center justify-center gap-2 rounded-none transition-colors"
        >
          <Download size={14} strokeWidth={1.25} />
          <span>VERİTABANINI YEDEKLE (JSON İNDİR)</span>
        </button>

        <button
          type="button"
          onClick={handlePrintLookbook}
          className="bg-[#EDEDED] text-[#0D0D0D] py-4 px-4 tech-label font-medium flex items-center justify-center gap-2 rounded-none"
        >
          <Printer size={14} strokeWidth={1.25} />
          <span>LOOKBOOK KATALOĞU YAZDIR / PDF</span>
        </button>
      </section>

      {/* Sadece Yazdırma / PDF Sırasında Aktifleşen Editoryal Lookbook Kataloğu */}
      <section className="hidden print-only">
        <div className="border-b border-black pb-4 mb-6 flex justify-between items-end">
          <div>
            <p className="tech-label">ATELIER — KİŞİSEL GARDIROP ENVANTERİ</p>
            <h1 className="font-display text-2xl">LOOKBOOK KATALOĞU</h1>
          </div>
          <span className="tech-label num-tabular">
            {new Date().toLocaleDateString('tr-TR')} · {ownedItems.length} PARÇA
          </span>
        </div>

        <div className="grid grid-cols-3 gap-4">
          {ownedItems.map((item) => (
            <div key={item.id} className="print-card p-3">
              <div className="aspect-[4/5] w-full flex items-center justify-center p-4 border-b border-neutral-300">
                <img
                  src={item.resolved_image_url || item.image_url}
                  alt={item.name}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <div className="pt-2 space-y-0.5">
                <p className="text-xs font-semibold">{item.name}</p>
                <p className="tech-label text-neutral-600">
                  {item.category}
                  {describeSilhouette(item)
                    ? ` · ${describeSilhouette(item)}`
                    : ''}
                </p>
                <p className="tech-label text-neutral-600 num-tabular">
                  {item.color} ({item.hex_color}) · {item.wear_count} GİYİM
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
