import React from 'react';
import {
  Sun,
  Sparkles,
  Shirt,
  Plus,
  Layers,
  BarChart2,
} from 'lucide-react';
import type { NavTab } from '../types';

interface BottomNavProps {
  activeTab: NavTab;
  onChange: (tab: NavTab) => void;
  dirtyCount: number;
}

const NAV_ITEMS: {
  id: NavTab;
  label: string;
  icon: React.ComponentType<{
    size?: number;
    strokeWidth?: number;
    className?: string;
  }>;
}[] = [
  { id: 'bugun', label: 'BUGÜN', icon: Sun },
  { id: 'kombin', label: 'KOMBİN', icon: Sparkles },
  { id: 'dolabim', label: 'DOLABIM', icon: Shirt },
  { id: 'ekle', label: '+ EKLE', icon: Plus },
  { id: 'studyo', label: 'STÜDYO', icon: Layers },
  { id: 'analiz', label: 'ANALİZ', icon: BarChart2 },
];

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onChange,
  dirtyCount,
}) => {
  return (
    <nav
      aria-label="Ana Navigasyon"
      className="no-print fixed bottom-0 inset-x-0 z-40 bg-[#0D0D0D] border-t border-[#262626]"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="max-w-3xl mx-auto grid grid-cols-6 divide-x divide-[#262626]">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChange(item.id)}
              className={`relative py-3 px-0.5 flex flex-col items-center justify-center gap-1.5 transition-colors rounded-none ${
                isActive
                  ? 'bg-[#EDEDED] text-[#0D0D0D]'
                  : 'bg-[#0D0D0D] text-[#737373] hover:text-[#EDEDED]'
              }`}
            >
              <Icon size={17} strokeWidth={1.25} />
              <span className="text-[8.5px] leading-none uppercase tracking-[0.11em] font-medium truncate max-w-full px-0.5">
                {item.label}
              </span>
              {item.id === 'dolabim' && dirtyCount > 0 && (
                <span
                  className={`absolute top-1 right-1 text-[8px] num-tabular px-1 border ${
                    isActive
                      ? 'border-[#0D0D0D] text-[#0D0D0D]'
                      : 'border-[#262626] text-[#EDEDED]'
                  }`}
                >
                  {dirtyCount}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
