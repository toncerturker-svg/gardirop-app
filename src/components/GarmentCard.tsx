import React from 'react';
import {
  describeSilhouette,
  isItemPendingDetails,
} from '../lib/garmentMeta';
import type { WardrobeItem } from '../types';

interface GarmentCardProps {
  item: WardrobeItem;
  onClick?: (item: WardrobeItem) => void;
  selected?: boolean;
  compact?: boolean;
  layerBadge?: string;
  actionSlot?: React.ReactNode;
}

export const GarmentCard: React.FC<GarmentCardProps> = ({
  item,
  onClick,
  selected = false,
  compact = false,
  layerBadge,
  actionSlot,
}) => {
  const imgSrc = item.resolved_image_url || item.image_url;
  const hasPrice = Number(item.price) > 0;
  const costPerWear =
    hasPrice && item.wear_count > 0
      ? Math.round(Number(item.price) / item.wear_count)
      : null;
  const pendingDetails = isItemPendingDetails(item);
  const silhouetteText = describeSilhouette(item);

  return (
    <article
      onClick={() => onClick?.(item)}
      className={`group flex flex-col bg-[#0D0D0D] transition-colors ${
        onClick ? 'cursor-pointer' : ''
      } ${selected ? 'ring-1 ring-[#EDEDED]' : ''}`}
    >
      {/* 4:5 #161616 Lookbook Alanı */}
      <div
        className={`relative aspect-[4/5] w-full bg-[#161616] border border-[#262626] flex items-center justify-center overflow-hidden ${
          compact ? 'p-4' : 'p-6 sm:p-8'
        }`}
      >
        {imgSrc ? (
          <img
            src={imgSrc}
            alt={item.name}
            loading="lazy"
            className="w-full h-full object-contain select-none"
          />
        ) : (
          <span className="tech-label text-[#737373]">GÖRSEL YOK</span>
        )}

        {/* Üst Sol: Katman Sırası veya Kategori */}
        <span
          className={`absolute top-2.5 left-2.5 tech-label ${
            layerBadge
              ? 'bg-[#0D0D0D] text-[#EDEDED] border border-[#262626] px-1.5 py-0.5 num-tabular'
              : 'text-[#737373]'
          }`}
        >
          {layerBadge || item.category}
        </span>

        {/* Üst Sağ: Temiz / Kirli veya İstek Etiketi */}
        {item.status === 'owned' ? (
          <span
            className={`absolute top-2.5 right-2.5 tech-label px-1.5 py-0.5 border ${
              item.is_clean
                ? 'border-[#262626] text-[#737373]'
                : 'bg-[#EDEDED] text-[#0D0D0D] border-[#EDEDED]'
            }`}
          >
            {item.is_clean ? 'TEMİZ' : 'KİRLİ'}
          </span>
        ) : (
          <span className="absolute top-2.5 right-2.5 tech-label px-1.5 py-0.5 border border-[#262626] text-[#EDEDED]">
            WISHLIST
          </span>
        )}

        {/* Alt Sol: Detay Bekliyor Rozeti */}
        {pendingDetails && (
          <span className="absolute bottom-2.5 left-2.5 tech-label px-1.5 py-0.5 bg-[#EDEDED] text-[#0D0D0D] border border-[#EDEDED] font-medium">
            DETAY BEKLİYOR
          </span>
        )}
      </div>

      {/* Alt Galeri Künyesi (Kumaş/Bakım Yok — Marka, Kalıp, Yaka, Beden, Renk & HEX) */}
      <div className="pt-3 pb-2 flex flex-col gap-1">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-xs font-medium text-[#EDEDED] leading-snug line-clamp-1">
            {item.name}
          </h3>
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className="inline-block w-2.5 h-2.5 border border-[#262626] rounded-none"
              style={{ backgroundColor: item.hex_color || '#B5B5B5' }}
            />
            <span className="tech-label text-[#737373] num-tabular">
              {item.hex_color}
            </span>
          </div>
        </div>

        <p className="tech-label text-[#737373] line-clamp-1">
          {silhouetteText || `${item.color} · ${item.fit || 'Regular'}`}
        </p>

        {item.barcode && !compact && (
          <p className="tech-label text-[#737373]/80 num-tabular line-clamp-1">
            {item.barcode}
          </p>
        )}

        {item.status === 'owned' ? (
          <div className="flex items-center justify-between pt-1 border-t border-[#262626]/60 mt-1">
            <span className="tech-label text-[#737373] num-tabular">
              {item.wear_count} GİYİM
            </span>
            {hasPrice && (
              <span className="tech-label text-[#EDEDED] num-tabular">
                {costPerWear !== null
                  ? `${costPerWear.toLocaleString('tr-TR')} TL / GİYİM`
                  : `${Number(item.price).toLocaleString('tr-TR')} TL`}
              </span>
            )}
          </div>
        ) : (
          hasPrice && (
            <div className="flex items-center justify-between pt-1 border-t border-[#262626]/60 mt-1">
              <span className="tech-label text-[#737373]">ETİKET</span>
              <span className="tech-label text-[#EDEDED] num-tabular">
                {Number(item.price).toLocaleString('tr-TR')} TL
              </span>
            </div>
          )
        )}

        {actionSlot && (
          <div
            className="pt-2"
            onClick={(e) => {
              e.stopPropagation();
            }}
          >
            {actionSlot}
          </div>
        )}
      </div>
    </article>
  );
};
