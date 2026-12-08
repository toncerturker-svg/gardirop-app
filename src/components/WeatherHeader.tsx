import React from 'react';
import { Wind, Droplets, Thermometer, RefreshCw } from 'lucide-react';
import {
  ISTANBUL_DISTRICTS,
  TURKIYE_PROVINCES,
  type IstanbulDistrict,
  type ProvinceLocation,
} from '../data/turkiyeData';
import type { WeatherCurrent } from '../types';

interface WeatherHeaderProps {
  selectedProvince: ProvinceLocation;
  selectedDistrict: IstanbulDistrict;
  onProvinceChange: (province: ProvinceLocation) => void;
  onDistrictChange: (district: IstanbulDistrict) => void;
  weather: WeatherCurrent | null;
  loading: boolean;
  onRefresh: () => void;
}

export const WeatherHeader: React.FC<WeatherHeaderProps> = ({
  selectedProvince,
  selectedDistrict,
  onProvinceChange,
  onDistrictChange,
  weather,
  loading,
  onRefresh,
}) => {
  const isIstanbul = selectedProvince.name === 'İstanbul';

  return (
    <section className="border-b border-[#262626] pb-6 mb-8">
      {/* İl ve İstanbul Semt Seçici */}
      <div
        className={`grid gap-3 ${
          isIstanbul ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
        }`}
      >
        <div>
          <label
            htmlFor="province-select"
            className="block tech-label text-[#737373] mb-1.5"
          >
            KONUM / 81 İL
          </label>
          <select
            id="province-select"
            value={selectedProvince.name}
            onChange={(e) => {
              const found = TURKIYE_PROVINCES.find((p) => p.name === e.target.value);
              if (found) onProvinceChange(found);
            }}
            className="w-full bg-[#151515] border border-[#262626] px-3 py-2.5 text-xs text-[#EDEDED] rounded-none"
          >
            {TURKIYE_PROVINCES.map((prov) => (
              <option key={prov.plate} value={prov.name}>
                {prov.name} ({String(prov.plate).padStart(2, '0')})
              </option>
            ))}
          </select>
        </div>

        {isIstanbul && (
          <div>
            <label
              htmlFor="district-select"
              className="block tech-label text-[#737373] mb-1.5"
            >
              İSTANBUL SEMT MİKRO-İKLİM &amp; KÜLTÜR
            </label>
            <select
              id="district-select"
              value={selectedDistrict.id}
              onChange={(e) => {
                const found = ISTANBUL_DISTRICTS.find((d) => d.id === e.target.value);
                if (found) onDistrictChange(found);
              }}
              className="w-full bg-[#151515] border border-[#262626] px-3 py-2.5 text-xs text-[#EDEDED] rounded-none"
            >
              {ISTANBUL_DISTRICTS.map((dist) => (
                <option key={dist.id} value={dist.id}>
                  {dist.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Üst Hava Durumu Editoryal Şeridi */}
      <div className="mt-5 pt-5 border-t border-[#262626]">
        <div className="flex items-end justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2">
              <span className="tech-label text-[#737373]">
                {isIstanbul
                  ? `İSTANBUL · ${selectedDistrict.name.toUpperCase()}`
                  : selectedProvince.name.toUpperCase()}
              </span>
              <button
                type="button"
                onClick={onRefresh}
                title="Hava Durumunu Yenile"
                className="text-[#737373] hover:text-[#EDEDED] transition-colors p-0.5"
              >
                <RefreshCw
                  size={12}
                  strokeWidth={1.25}
                  className={loading ? 'animate-spin' : ''}
                />
              </button>
            </div>

            {weather ? (
              <div className="flex items-baseline gap-3 mt-1">
                <span className="font-display text-4xl tracking-tight num-tabular">
                  {weather.temperature}°C
                </span>
                <span className="text-xs text-[#EDEDED]">
                  {weather.conditionLabel}
                </span>
              </div>
            ) : (
              <p className="text-xs text-[#737373] mt-2">
                {loading ? 'Open-Meteo verisi alınıyor...' : 'Hava verisi bekleniyor.'}
              </p>
            )}
          </div>

          {weather && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-2 border-l border-[#262626] pl-4">
              <div>
                <span className="block tech-label text-[#737373]">HİSSEDİLEN</span>
                <span className="text-xs text-[#EDEDED] num-tabular flex items-center gap-1 mt-0.5">
                  <Thermometer size={12} strokeWidth={1.25} className="text-[#737373]" />
                  {weather.apparentTemperature}°C
                </span>
              </div>

              <div>
                <span className="block tech-label text-[#737373]">GÜNDÜZ / GECE</span>
                <span className="text-xs text-[#EDEDED] num-tabular mt-0.5 block">
                  {weather.maxTemp}° / {weather.minTemp}° (Δ{weather.dayNightDiff}°)
                </span>
              </div>

              <div>
                <span className="block tech-label text-[#737373]">RÜZGAR</span>
                <span className="text-xs text-[#EDEDED] num-tabular flex items-center gap-1 mt-0.5">
                  <Wind size={12} strokeWidth={1.25} className="text-[#737373]" />
                  {weather.windSpeed} km/s
                </span>
              </div>

              <div>
                <span className="block tech-label text-[#737373]">YAĞIŞ</span>
                <span className="text-xs text-[#EDEDED] num-tabular flex items-center gap-1 mt-0.5">
                  <Droplets size={12} strokeWidth={1.25} className="text-[#737373]" />
                  {weather.precipitation} mm
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Saatlik Gündüz-Gece Geçiş Şeridi */}
        {weather && weather.hourlySlots && weather.hourlySlots.length > 0 && (
          <div className="mt-4 grid grid-cols-4 border border-[#262626] divide-x divide-[#262626] bg-[#151515]">
            {weather.hourlySlots.map((slot) => (
              <div key={slot.hour} className="px-3 py-2">
                <span className="block tech-label text-[#737373] num-tabular">
                  {slot.label} · {slot.hour}
                </span>
                <div className="flex items-baseline justify-between mt-0.5">
                  <span className="text-xs text-[#EDEDED] font-medium num-tabular">
                    {slot.temperature}°C
                  </span>
                  <span className="text-[10px] text-[#737373] num-tabular">
                    %{slot.precipitationProb}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Katmanlama Uyarısı (Gece-Gündüz Farkı > 5°C) */}
        {weather && weather.dayNightDiff > 5 && (
          <div className="mt-4 border-l-2 border-[#EDEDED] pl-3 py-0.5">
            <span className="tech-label text-[#EDEDED] num-tabular">
              TERMAL GEÇİŞ PROTOKOLÜ · Δ {weather.dayNightDiff}°C FARK
            </span>
            <p className="text-xs text-[#737373] mt-0.5">
              Gece-gündüz sıcaklık farkı 5°C üzerinde. Kombin motoru çıkarılabilir ara katmanlı kurgu uygulayacak.
            </p>
          </div>
        )}

        {/* İstanbul Semt Stil Notu */}
        {isIstanbul && (
          <div className="mt-4 bg-[#151515] border border-[#262626] p-3.5">
            <span className="block tech-label text-[#737373] mb-1">
              SEMT STİL ANALİZİ — {selectedDistrict.name.toUpperCase()}
            </span>
            <p className="text-xs text-[#EDEDED] leading-relaxed">
              {selectedDistrict.semtStilNotu}
            </p>
          </div>
        )}
      </div>
    </section>
  );
};
