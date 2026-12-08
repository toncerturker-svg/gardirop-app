import React, { useState } from 'react';
import { Bookmark, Trash2, Check } from 'lucide-react';
import { AESTHETIC_TAGS } from '../data/turkiyeData';
import type { CustomStyle } from '../types';

interface StyleSelectorProps {
  selectedTags: string[];
  onToggleTag: (tag: string) => void;
  scenarioNote: string;
  onScenarioChange: (val: string) => void;
  customStyles: CustomStyle[];
  onSaveCustomStyle: (title: string) => Promise<void>;
  onApplyCustomStyle: (style: CustomStyle) => void;
  onDeleteCustomStyle: (id: string) => Promise<void>;
}

export const StyleSelector: React.FC<StyleSelectorProps> = ({
  selectedTags,
  onToggleTag,
  scenarioNote,
  onScenarioChange,
  customStyles,
  onSaveCustomStyle,
  onApplyCustomStyle,
  onDeleteCustomStyle,
}) => {
  const [presetTitle, setPresetTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [showSaveBar, setShowSaveBar] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!presetTitle.trim()) return;
    setSaving(true);
    try {
      await onSaveCustomStyle(presetTitle.trim());
      setPresetTitle('');
      setShowSaveBar(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="border-b border-[#262626] pb-8 mb-8">
      <div className="flex items-baseline justify-between mb-3">
        <span className="tech-label text-[#737373]">
          ESTETİK KODLAR ({selectedTags.length} SEÇİLİ)
        </span>
        <button
          type="button"
          onClick={() => setShowSaveBar((v) => !v)}
          className="tech-label text-[#EDEDED] hover:underline flex items-center gap-1"
        >
          <Bookmark size={11} strokeWidth={1.25} />
          <span>ÖZEL TARZ KAYDET</span>
        </button>
      </div>

      {/* Kaydedilmiş Özel Tarzlar */}
      {customStyles.length > 0 && (
        <div className="mb-4 pb-3 border-b border-[#262626]">
          <span className="block tech-label text-[#737373] mb-2">
            KAYITLI ÖZEL TARZLARIM
          </span>
          <div className="flex flex-wrap gap-1.5">
            {customStyles.map((cs) => (
              <div
                key={cs.id}
                className="inline-flex items-center border border-[#262626] bg-[#151515]"
              >
                <button
                  type="button"
                  onClick={() => onApplyCustomStyle(cs)}
                  className="px-2.5 py-1.5 text-[11px] text-[#EDEDED] hover:bg-[#EDEDED] hover:text-[#0D0D0D] transition-colors"
                >
                  {cs.title}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteCustomStyle(cs.id)}
                  title="Sil"
                  className="px-1.5 py-1.5 text-[#737373] hover:text-[#EDEDED] border-l border-[#262626]"
                >
                  <Trash2 size={11} strokeWidth={1.25} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 22 Moda Estetiği Etiketi - Çoklu Seçim */}
      <div className="flex flex-wrap gap-1.5">
        {AESTHETIC_TAGS.map((tag) => {
          const active = selectedTags.includes(tag);
          return (
            <button
              key={tag}
              type="button"
              onClick={() => onToggleTag(tag)}
              className={`px-2.5 py-1.5 border text-[10px] uppercase tracking-[0.14em] transition-colors rounded-none ${
                active
                  ? 'bg-[#EDEDED] text-[#0D0D0D] border-[#EDEDED] font-medium'
                  : 'bg-[#0D0D0D] text-[#737373] border-[#262626] hover:text-[#EDEDED] hover:border-[#737373]'
              }`}
            >
              {tag}
            </button>
          );
        })}
      </div>

      {/* Serbest Mod / Senaryo Kutusu */}
      <div className="mt-5">
        <label
          htmlFor="scenario-input"
          className="block tech-label text-[#737373] mb-2"
        >
          SERBEST MOD &amp; SENARYO
        </label>
        <textarea
          id="scenario-input"
          rows={2}
          value={scenarioNote}
          onChange={(e) => onScenarioChange(e.target.value)}
          placeholder="Bugünkü modunu, gideceğin yeri veya özel isteğini yaz..."
          className="w-full bg-[#0D0D0D] border border-[#262626] px-3.5 py-2.5 text-xs text-[#EDEDED] placeholder-[#737373] rounded-none resize-none focus:border-[#EDEDED]"
        />
      </div>

      {/* Özel Tarz Kaydetme Satırı */}
      {showSaveBar && (
        <form
          onSubmit={handleSave}
          className="mt-3 pt-3 border-t border-[#262626] flex items-center gap-2"
        >
          <input
            type="text"
            required
            value={presetTitle}
            onChange={(e) => setPresetTitle(e.target.value)}
            placeholder="Özel tarz adı (ör. Karaköy Galeri Akşamı)"
            className="flex-1 bg-[#151515] border border-[#262626] px-3 py-2 text-xs text-[#EDEDED] rounded-none"
          />
          <button
            type="submit"
            disabled={saving}
            className="bg-[#EDEDED] text-[#0D0D0D] px-3.5 py-2 tech-label font-medium flex items-center gap-1.5 rounded-none disabled:opacity-50"
          >
            <Check size={12} strokeWidth={1.25} />
            <span>{saving ? 'KAYDEDİLİYOR' : 'KAYDET'}</span>
          </button>
        </form>
      )}
    </section>
  );
};
