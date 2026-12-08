import type { DailyForecast, HourlyTempSlot, WeatherCurrent } from '../types';

const WMO_LABELS: Record<number, string> = {
  0: 'Açık',
  1: 'Çoğunlukla Açık',
  2: 'Parçalı Bulutlu',
  3: 'Kapalı',
  45: 'Sisli',
  48: 'Kırağılı Sis',
  51: 'Hafif Çisenti',
  53: 'Çisenti',
  55: 'Yoğun Çisenti',
  61: 'Hafif Yağmurlu',
  63: 'Yağmurlu',
  65: 'Kuvvetli Yağmur',
  66: 'Dondurucu Yağmur',
  67: 'Yoğun Dondurucu Yağmur',
  71: 'Hafif Kar',
  73: 'Kar Yağışlı',
  75: 'Yoğun Kar',
  77: 'Kar Taneleri',
  80: 'Hafif Sağanak',
  81: 'Sağanak Yağışlı',
  82: 'Şiddetli Sağanak',
  85: 'Hafif Kar Sağanağı',
  86: 'Yoğun Kar Sağanağı',
  95: 'Gök Gürültülü Sağanak',
  96: 'Dolu ve Fırtına',
  99: 'Şiddetli Dolu Fırtınası',
};

export function describeWeatherCode(code: number): string {
  return WMO_LABELS[code] ?? 'Değişken Bulutlu';
}

export function isRainyCode(code: number, precipitation = 0): boolean {
  return precipitation > 0.2 || code >= 51;
}

export interface WeatherBundle {
  current: WeatherCurrent;
  daily: DailyForecast[];
}

export async function fetchOpenMeteoWeather(
  lat: number,
  lon: number,
  forecastDays = 14
): Promise<WeatherBundle> {
  const days = Math.min(Math.max(forecastDays, 1), 16);
  const params = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    current:
      'temperature_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m',
    hourly: 'temperature_2m,precipitation_probability,weather_code',
    daily:
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max',
    timezone: 'auto',
    forecast_days: String(days),
  });

  const response = await fetch(
    `https://api.open-meteo.com/v1/forecast?${params.toString()}`
  );

  if (!response.ok) {
    throw new Error('Hava durumu servisine ulaşılamadı.');
  }

  const json = await response.json();

  const dailyDates: string[] = json.daily?.time ?? [];
  const maxTemps: number[] = json.daily?.temperature_2m_max ?? [];
  const minTemps: number[] = json.daily?.temperature_2m_min ?? [];
  const precipSums: number[] = json.daily?.precipitation_sum ?? [];
  const precipProbs: number[] = json.daily?.precipitation_probability_max ?? [];
  const dailyCodes: number[] = json.daily?.weather_code ?? [];

  const daily: DailyForecast[] = dailyDates.map((date, idx) => {
    const minT = Math.round((minTemps[idx] ?? 0) * 10) / 10;
    const maxT = Math.round((maxTemps[idx] ?? 0) * 10) / 10;
    const code = dailyCodes[idx] ?? 0;
    return {
      date,
      minTemp: minT,
      maxTemp: maxT,
      dayNightDiff: Math.round(Math.abs(maxT - minT) * 10) / 10,
      precipitationSum: Math.round((precipSums[idx] ?? 0) * 10) / 10,
      precipitationProb: Math.round(precipProbs[idx] ?? 0),
      weatherCode: code,
      conditionLabel: describeWeatherCode(code),
    };
  });

  // Saatlik gece-gündüz geçiş dilimleri (bugünün 09:00, 14:00, 18:00, 22:00 saatleri)
  const hourlyTimes: string[] = json.hourly?.time ?? [];
  const hourlyTemps: number[] = json.hourly?.temperature_2m ?? [];
  const hourlyPrecipProbs: number[] =
    json.hourly?.precipitation_probability ?? [];
  const todayPrefix = dailyDates[0] || '';

  const targetHours: { suffix: string; label: string; hour: string }[] = [
    { suffix: 'T09:00', label: 'SABAH', hour: '09:00' },
    { suffix: 'T14:00', label: 'GÜNDÜZ', hour: '14:00' },
    { suffix: 'T18:00', label: 'AKŞAM', hour: '18:00' },
    { suffix: 'T22:00', label: 'GECE', hour: '22:00' },
  ];

  const hourlySlots: HourlyTempSlot[] = [];
  if (todayPrefix && hourlyTimes.length > 0) {
    for (const th of targetHours) {
      const idx = hourlyTimes.findIndex((t) => t === `${todayPrefix}${th.suffix}`);
      if (idx >= 0) {
        hourlySlots.push({
          label: th.label,
          hour: th.hour,
          temperature: Math.round((hourlyTemps[idx] ?? 0) * 10) / 10,
          precipitationProb: Math.round(hourlyPrecipProbs[idx] ?? 0),
        });
      }
    }
  }

  const todayMin = daily[0]?.minTemp ?? json.current?.temperature_2m ?? 0;
  const todayMax = daily[0]?.maxTemp ?? json.current?.temperature_2m ?? 0;
  const currentCode = json.current?.weather_code ?? 0;
  const currentPrecip = Number(json.current?.precipitation ?? 0);

  const current: WeatherCurrent = {
    temperature: Math.round((json.current?.temperature_2m ?? 0) * 10) / 10,
    apparentTemperature:
      Math.round((json.current?.apparent_temperature ?? 0) * 10) / 10,
    windSpeed: Math.round(json.current?.wind_speed_10m ?? 0),
    precipitation: Math.round(currentPrecip * 10) / 10,
    weatherCode: currentCode,
    conditionLabel: describeWeatherCode(currentCode),
    minTemp: todayMin,
    maxTemp: todayMax,
    dayNightDiff: Math.round(Math.abs(todayMax - todayMin) * 10) / 10,
    isRainy: isRainyCode(currentCode, currentPrecip),
    hourlySlots,
  };

  return { current, daily };
}

export interface GeocodedCity {
  name: string;
  country: string;
  lat: number;
  lon: number;
}

export async function geocodeCityName(query: string): Promise<GeocodedCity | null> {
  const trimmed = query.trim();
  if (!trimmed) return null;

  const params = new URLSearchParams({
    name: trimmed,
    count: '1',
    language: 'tr',
    format: 'json',
  });

  const response = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?${params.toString()}`
  );

  if (!response.ok) return null;
  const data = await response.json();
  const hit = data?.results?.[0];
  if (!hit) return null;

  return {
    name: hit.name,
    country: hit.country || '',
    lat: Number(hit.latitude),
    lon: Number(hit.longitude),
  };
}
