import React, { useCallback, useEffect, useState } from 'react';
import { LogOut, Sparkles } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { AuthGate } from './components/AuthGate';
import { BottomNav } from './components/BottomNav';
import { ViewErrorBoundary } from './components/ViewErrorBoundary';
import { BugunView } from './views/BugunView';
import { KombinView } from './views/KombinView';
import {
  DolabimView,
  type GarmentUpdatePayload,
  type WardrobeSubTab,
} from './views/DolabimView';
import { EkleView, type NewGarmentPayload } from './views/EkleView';
import { StudyoView } from './views/StudyoView';
import { AnalizView } from './views/AnalizView';
import {
  ISTANBUL_DISTRICTS,
  TURKIYE_PROVINCES,
  type IstanbulDistrict,
  type ProvinceLocation,
} from './data/turkiyeData';
import {
  fetchAllWardrobeData,
  insertWardrobeItemSafe,
  isSupabaseConfigured,
  supabase,
  updateWardrobeItemSafe,
  uploadGarmentPng,
  WARDROBE_BUCKET,
} from './lib/supabase';
import { fetchOpenMeteoWeather } from './lib/weather';
import type {
  CustomStyle,
  DailyForecast,
  NavTab,
  SavedOutfit,
  WardrobeItem,
  WeatherCurrent,
  WeeklyPlan,
} from './types';

const DEFAULT_PROVINCE =
  TURKIYE_PROVINCES.find((p) => p.name === 'İstanbul') || TURKIYE_PROVINCES[0];
const DEFAULT_DISTRICT = ISTANBUL_DISTRICTS[0];

export const App: React.FC = () => {
  const [session, setSession] = useState<Session | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [activeTab, setActiveTab] = useState<NavTab>('bugun');
  const [dolabimSubTab, setDolabimSubTab] = useState<WardrobeSubTab>('owned');
  const [kombinAnchorItem, setKombinAnchorItem] =
    useState<WardrobeItem | null>(null);

  // Veri durumları
  const [items, setItems] = useState<WardrobeItem[]>([]);
  const [customStyles, setCustomStyles] = useState<CustomStyle[]>([]);
  const [savedOutfits, setSavedOutfits] = useState<SavedOutfit[]>([]);
  const [weeklyPlans, setWeeklyPlans] = useState<WeeklyPlan[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Konum & Hava Durumu durumları
  const [selectedProvince, setSelectedProvince] = useState<ProvinceLocation>(
    () => {
      const savedName = localStorage.getItem('atelier_province');
      return (
        TURKIYE_PROVINCES.find((p) => p.name === savedName) || DEFAULT_PROVINCE
      );
    }
  );
  const [selectedDistrict, setSelectedDistrict] = useState<IstanbulDistrict>(
    () => {
      const savedDist = localStorage.getItem('atelier_district');
      return (
        ISTANBUL_DISTRICTS.find((d) => d.id === savedDist) || DEFAULT_DISTRICT
      );
    }
  );
  const [weather, setWeather] = useState<WeatherCurrent | null>(null);
  const [dailyForecasts, setDailyForecasts] = useState<DailyForecast[]>([]);
  const [weatherLoading, setWeatherLoading] = useState(false);

  // 1. Oturum kontrolü (Giriş yapmamış kullanıcı hiçbir sayfaya erişemez)
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setAuthChecking(false);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthChecking(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // 2. Veritabanı senkronizasyonu
  const reloadWardrobeData = useCallback(async () => {
    if (!session?.user) return;
    setDataLoading(true);
    setSyncError(null);
    try {
      const bundle = await fetchAllWardrobeData();
      setItems(bundle.items);
      setCustomStyles(bundle.customStyles);
      setSavedOutfits(bundle.savedOutfits);
      setWeeklyPlans(bundle.weeklyPlans);
    } catch (err) {
      setSyncError(
        err instanceof Error
          ? err.message
          : 'Veritabanı verileri yüklenirken bağlantı hatası oluştu.'
      );
    } finally {
      setDataLoading(false);
    }
  }, [session?.user]);

  useEffect(() => {
    if (session?.user) {
      reloadWardrobeData();
    } else {
      setItems([]);
      setCustomStyles([]);
      setSavedOutfits([]);
      setWeeklyPlans([]);
    }
  }, [session?.user, reloadWardrobeData]);

  // 3. Open-Meteo hava durumu senkronizasyonu
  const loadWeather = useCallback(async () => {
    if (!session?.user) return;
    const isIstanbul = selectedProvince.name === 'İstanbul';
    const lat = isIstanbul ? selectedDistrict.lat : selectedProvince.lat;
    const lon = isIstanbul ? selectedDistrict.lon : selectedProvince.lon;

    setWeatherLoading(true);
    try {
      const res = await fetchOpenMeteoWeather(lat, lon, 14);
      setWeather(res.current);
      setDailyForecasts(res.daily);
    } catch {
      // Çevrimdışı veya ağ kesintisinde sessiz kal
    } finally {
      setWeatherLoading(false);
    }
  }, [session?.user, selectedProvince, selectedDistrict]);

  useEffect(() => {
    loadWeather();
  }, [loadWeather]);

  // --------------------------------------------------------------------------
  // CRUD AKSİYONLARI
  // --------------------------------------------------------------------------

  const handleProvinceChange = (prov: ProvinceLocation) => {
    setSelectedProvince(prov);
    localStorage.setItem('atelier_province', prov.name);
  };

  const handleDistrictChange = (dist: IstanbulDistrict) => {
    setSelectedDistrict(dist);
    localStorage.setItem('atelier_district', dist.id);
  };

  const handleCreateGarment = async (payload: NewGarmentPayload) => {
    let activeUserId = session?.user?.id;
    if (!activeUserId) {
      const { data: userRes, error: userErr } = await supabase.auth.getUser();
      if (userErr || !userRes.user) {
        throw new Error(
          'Aktif kullanıcı oturumu doğrulanamadı. Lütfen çıkış yapıp tekrar giriş yapın.'
        );
      }
      activeUserId = userRes.user.id;
    }

    let storedImageRef = payload.externalImageUrl;
    let resolvedUrl = payload.externalImageUrl;
    let uploadedStoragePath: string | null = null;

    if (payload.processedBlob) {
      const uploaded = await uploadGarmentPng(
        activeUserId,
        payload.processedBlob
      );
      uploadedStoragePath = uploaded.storagePath;
      storedImageRef = uploaded.storagePath;
      resolvedUrl = uploaded.signedUrl;
    }

    if (!storedImageRef) {
      throw new Error(
        'Kaydedilecek görsel bulunamadı. Lütfen fotoğraf seçin veya geçerli bir görsel bağlantısı girin.'
      );
    }

    const targetStatus = payload.status === 'wishlist' ? 'wishlist' : 'owned';

    try {
      const inserted = await insertWardrobeItemSafe({
        user_id: activeUserId,
        name: payload.name,
        brand: payload.brand,
        category: payload.category,
        color: payload.color,
        hex_color: payload.hex_color,
        fit: payload.fit,
        collar_cut: payload.collar_cut,
        size: payload.size,
        barcode: payload.barcode,
        price: payload.price,
        image_url: storedImageRef,
        status: targetStatus,
        product_url: payload.product_url,
        needs_details: payload.needs_details,
        is_clean: true,
        wear_count: 0,
      });

      const createdItem: WardrobeItem = {
        ...inserted,
        price: Number(inserted.price ?? 0),
        resolved_image_url: resolvedUrl,
      };

      setItems((prev) => [createdItem, ...prev]);
    } catch (dbErr) {
      if (uploadedStoragePath) {
        await supabase.storage
          .from(WARDROBE_BUCKET)
          .remove([uploadedStoragePath])
          .catch(() => {});
      }
      throw dbErr;
    }
  };

  /**
   * "Bugün Bunu Giydim" kuralı:
   * - Tüm parçaların wear_count değeri +1 artar, last_worn_at güncellenir.
   * - Üst Giyim parçaları otomatik olarak is_clean = false (kirli) olur.
   * - Alt Giyim ve Dış Giyim parçaları wear_count değeri 4'ün katına ulaştığında kirliye düşer.
   */
  const handleWearOutfitToday = async (outfitItems: WardrobeItem[]) => {
    const nowIso = new Date().toISOString();

    const updates = outfitItems.map((item) => {
      const nextWearCount = (item.wear_count || 0) + 1;
      let nextIsClean = item.is_clean;

      if (item.category === 'Üst Giyim') {
        nextIsClean = false;
      } else if (
        item.category === 'Alt Giyim' ||
        item.category === 'Dış Giyim'
      ) {
        if (nextWearCount % 4 === 0) {
          nextIsClean = false;
        }
      }

      return {
        id: item.id,
        wear_count: nextWearCount,
        last_worn_at: nowIso,
        is_clean: nextIsClean,
      };
    });

    await Promise.all(
      updates.map((u) =>
        supabase
          .from('wardrobe_items')
          .update({
            wear_count: u.wear_count,
            last_worn_at: u.last_worn_at,
            is_clean: u.is_clean,
          })
          .eq('id', u.id)
      )
    );

    const updateMap = new Map(updates.map((u) => [u.id, u]));
    setItems((prev) =>
      prev.map((item) => {
        const hit = updateMap.get(item.id);
        return hit ? { ...item, ...hit } : item;
      })
    );
  };

  const handleToggleClean = async (item: WardrobeItem) => {
    const nextClean = !item.is_clean;
    const { error } = await supabase
      .from('wardrobe_items')
      .update({ is_clean: nextClean })
      .eq('id', item.id);

    if (error) throw new Error(error.message);

    setItems((prev) =>
      prev.map((it) =>
        it.id === item.id ? { ...it, is_clean: nextClean } : it
      )
    );
  };

  const handleUpdateGarment = async (payload: GarmentUpdatePayload) => {
    const targetProductUrl = payload.product_url;
    const nextNeedsDetails = payload.clearPendingMarker ? false : false;

    await updateWardrobeItemSafe(payload.id, {
      name: payload.name,
      brand: payload.brand,
      category: payload.category,
      color: payload.color,
      hex_color: payload.hex_color,
      fit: payload.fit,
      collar_cut: payload.collar_cut,
      size: payload.size,
      barcode: payload.barcode,
      price: payload.price,
      product_url: targetProductUrl,
      is_clean: payload.is_clean,
      needs_details: nextNeedsDetails,
    });

    setItems((prev) =>
      prev.map((it) =>
        it.id === payload.id
          ? {
              ...it,
              name: payload.name,
              brand: payload.brand,
              category: payload.category,
              color: payload.color,
              hex_color: payload.hex_color,
              fit: payload.fit,
              collar_cut: payload.collar_cut,
              size: payload.size,
              barcode: payload.barcode,
              price: payload.price,
              is_clean: payload.is_clean,
              needs_details: nextNeedsDetails,
              product_url: targetProductUrl,
            }
          : it
      )
    );
  };

  const handleWashAllDirty = async () => {
    if (!session?.user) return;
    const { error } = await supabase
      .from('wardrobe_items')
      .update({ is_clean: true })
      .eq('user_id', session.user.id)
      .eq('status', 'owned')
      .eq('is_clean', false);

    if (error) throw new Error(error.message);

    setItems((prev) =>
      prev.map((it) =>
        it.status === 'owned' ? { ...it, is_clean: true } : it
      )
    );
  };

  const handleMarkPurchased = async (item: WardrobeItem) => {
    const { error } = await supabase
      .from('wardrobe_items')
      .update({ status: 'owned', is_clean: true })
      .eq('id', item.id);

    if (error) throw new Error(error.message);

    setItems((prev) =>
      prev.map((it) =>
        it.id === item.id ? { ...it, status: 'owned', is_clean: true } : it
      )
    );
  };

  const handleDeleteItem = async (item: WardrobeItem) => {
    const { error } = await supabase
      .from('wardrobe_items')
      .delete()
      .eq('id', item.id);

    if (error) throw new Error(error.message);

    if (
      item.image_url &&
      !item.image_url.startsWith('http://') &&
      !item.image_url.startsWith('https://')
    ) {
      await supabase.storage.from(WARDROBE_BUCKET).remove([item.image_url]);
    }

    setItems((prev) => prev.filter((it) => it.id !== item.id));
  };

  const handleSaveCustomStyle = async (
    title: string,
    tags: string[],
    customNote: string
  ) => {
    if (!session?.user) return;
    const { data, error } = await supabase
      .from('custom_styles')
      .insert({
        user_id: session.user.id,
        title,
        tags,
        custom_note: customNote,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    setCustomStyles((prev) => [data as CustomStyle, ...prev]);
  };

  const handleDeleteCustomStyle = async (id: string) => {
    const { error } = await supabase
      .from('custom_styles')
      .delete()
      .eq('id', id);
    if (error) throw new Error(error.message);
    setCustomStyles((prev) => prev.filter((cs) => cs.id !== id));
  };

  const handleSaveOutfit = async (
    title: string,
    itemIds: string[],
    aiScore: number | null,
    aiFeedback: string | null
  ) => {
    if (!session?.user) return;
    const { data, error } = await supabase
      .from('saved_outfits')
      .insert({
        user_id: session.user.id,
        title,
        item_ids: itemIds,
        ai_score: aiScore,
        ai_feedback: aiFeedback,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    setSavedOutfits((prev) => [data as SavedOutfit, ...prev]);
  };

  const handleDeleteOutfit = async (id: string) => {
    const { error } = await supabase
      .from('saved_outfits')
      .delete()
      .eq('id', id);
    if (error) throw new Error(error.message);
    setSavedOutfits((prev) => prev.filter((so) => so.id !== id));
  };

  const handleUpsertWeeklyPlan = async (
    planDate: string,
    note: string,
    itemIds: string[]
  ) => {
    if (!session?.user) return;
    const { data, error } = await supabase
      .from('weekly_plans')
      .upsert(
        {
          user_id: session.user.id,
          plan_date: planDate,
          note,
          item_ids: itemIds,
        },
        { onConflict: 'user_id,plan_date' }
      )
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    const saved = data as WeeklyPlan;

    setWeeklyPlans((prev) => {
      const exists = prev.some((p) => p.plan_date === planDate);
      if (exists) {
        return prev.map((p) => (p.plan_date === planDate ? saved : p));
      }
      return [...prev, saved].sort((a, b) =>
        a.plan_date.localeCompare(b.plan_date)
      );
    });
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#0D0D0D] text-[#EDEDED] flex items-center justify-center">
        <span className="tech-label text-[#737373]">OTURUM DOĞRULANIYOR...</span>
      </div>
    );
  }

  if (!session) {
    return <AuthGate />;
  }

  const dirtyCount = items.filter(
    (i) => i.status === 'owned' && !i.is_clean
  ).length;

  const isIstanbul = selectedProvince.name === 'İstanbul';
  const activeLocationLabel = isIstanbul
    ? `İstanbul / ${selectedDistrict.name}`
    : selectedProvince.name;

  const TAB_TITLES: Record<NavTab, { code: string; title: string }> = {
    bugun: { code: '01 / GÜNLÜK STİL', title: 'BUGÜN' },
    kombin: { code: '02 / KATMANLI STİL MOTORU', title: 'KOMBİN ÜRETİCİ' },
    dolabim: { code: '03 / ARŞİV & BAKIM', title: 'DOLABIM' },
    ekle: { code: '04 / STÜDYO FLAT-LAY & TOPLU EKLE', title: 'PARÇA EKLE' },
    studyo: { code: '05 / KÜRATÖRYEL ALAN', title: 'STÜDYO' },
    analiz: { code: '06 / ENVANTER ZEKA', title: 'ANALİZ' },
  };

  return (
    <div className="min-h-screen bg-[#0D0D0D] text-[#EDEDED] pb-28">
      {/* Üst Editoryal Bar */}
      <header className="no-print sticky top-0 z-30 bg-[#0D0D0D] border-b border-[#262626]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-2">
          <div>
            <span className="block tech-label text-[#737373]">
              ATELIER · {TAB_TITLES[activeTab].code}
            </span>
            <h1 className="font-display text-xl tracking-tight mt-0.5">
              {TAB_TITLES[activeTab].title}
            </h1>
          </div>

          <div className="flex items-center gap-2.5">
            {dataLoading && (
              <span className="tech-label text-[#737373]">SENKRON...</span>
            )}
            {activeTab !== 'kombin' && (
              <button
                type="button"
                onClick={() => setActiveTab('kombin')}
                className="border border-[#EDEDED] bg-[#0D0D0D] hover:bg-[#EDEDED] hover:text-[#0D0D0D] px-2.5 py-1.5 tech-label text-[#EDEDED] flex items-center gap-1.5 transition-colors rounded-none"
              >
                <Sparkles size={12} strokeWidth={1.25} />
                <span>KOMBİN ÜRET</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => supabase.auth.signOut()}
              title="Çıkış Yap"
              className="border border-[#262626] hover:border-[#EDEDED] p-2 text-[#737373] hover:text-[#EDEDED] transition-colors"
            >
              <LogOut size={14} strokeWidth={1.25} />
            </button>
          </div>
        </div>
      </header>

      {/* Ana İçerik */}
      <main className="max-w-3xl mx-auto px-4 sm:px-6 pt-6">
        {syncError && (
          <div className="mb-6 border border-[#EDEDED] bg-[#151515] p-3.5 flex items-center justify-between gap-3 text-xs text-[#EDEDED]">
            <span>{syncError}</span>
            <button
              type="button"
              onClick={reloadWardrobeData}
              className="shrink-0 tech-label underline"
            >
              TEKRAR DENE
            </button>
          </div>
        )}

        {activeTab === 'bugun' && (
          <ViewErrorBoundary viewName="BUGÜN">
            <BugunView
              items={items}
              customStyles={customStyles}
              selectedProvince={selectedProvince}
              selectedDistrict={selectedDistrict}
              onProvinceChange={handleProvinceChange}
              onDistrictChange={handleDistrictChange}
              weather={weather}
              weatherLoading={weatherLoading}
              onRefreshWeather={loadWeather}
              onSaveCustomStyle={handleSaveCustomStyle}
              onDeleteCustomStyle={handleDeleteCustomStyle}
              onWearOutfitToday={handleWearOutfitToday}
              onSaveGeneratedOutfit={(title, itemIds, feedback) =>
                handleSaveOutfit(title, itemIds, null, feedback)
              }
              onNavigateAdd={() => setActiveTab('ekle')}
              onNavigateKombinStudio={() => setActiveTab('kombin')}
            />
          </ViewErrorBoundary>
        )}

        {activeTab === 'kombin' && (
          <ViewErrorBoundary
            viewName="KOMBİN ÜRETİCİ"
            onReturnHome={() => setActiveTab('bugun')}
          >
            <KombinView
              items={items}
              customStyles={customStyles}
              weather={weather}
              locationLabel={activeLocationLabel}
              semtStilNotu={
                isIstanbul ? selectedDistrict.semtStilNotu : undefined
              }
              initialAnchorItem={kombinAnchorItem}
              onClearInitialAnchor={() => setKombinAnchorItem(null)}
              onWearOutfitToday={handleWearOutfitToday}
              onSaveGeneratedOutfit={(title, itemIds, feedback) =>
                handleSaveOutfit(title, itemIds, null, feedback)
              }
              onMarkPurchased={handleMarkPurchased}
              onNavigateAdd={() => setActiveTab('ekle')}
            />
          </ViewErrorBoundary>
        )}

        {activeTab === 'dolabim' && (
          <ViewErrorBoundary
            viewName="DOLABIM"
            onReturnHome={() => setActiveTab('bugun')}
          >
            <DolabimView
              items={items}
              initialSubTab={dolabimSubTab}
              onUpdateItem={handleUpdateGarment}
              onToggleClean={handleToggleClean}
              onWashAllDirty={handleWashAllDirty}
              onMarkPurchased={handleMarkPurchased}
              onDeleteItem={handleDeleteItem}
              onOpenInKombinStudio={(anchor) => {
                setKombinAnchorItem(anchor);
                setActiveTab('kombin');
              }}
            />
          </ViewErrorBoundary>
        )}

        {activeTab === 'ekle' && (
          <ViewErrorBoundary
            viewName="PARÇA EKLE (+ EKLE)"
            onReturnHome={() => setActiveTab('bugun')}
          >
            <EkleView
              onCreateItem={handleCreateGarment}
              onCompleteNavigate={(openFilter) => {
                setDolabimSubTab(openFilter || 'owned');
                setActiveTab('dolabim');
              }}
            />
          </ViewErrorBoundary>
        )}

        {activeTab === 'studyo' && (
          <ViewErrorBoundary
            viewName="STÜDYO"
            onReturnHome={() => setActiveTab('bugun')}
          >
            <StudyoView
              items={items}
              savedOutfits={savedOutfits}
              weeklyPlans={weeklyPlans}
              dailyForecasts={dailyForecasts}
              onSaveOutfit={handleSaveOutfit}
              onDeleteOutfit={handleDeleteOutfit}
              onUpsertWeeklyPlan={handleUpsertWeeklyPlan}
            />
          </ViewErrorBoundary>
        )}

        {activeTab === 'analiz' && (
          <ViewErrorBoundary
            viewName="ANALİZ"
            onReturnHome={() => setActiveTab('bugun')}
          >
            <AnalizView
              items={items}
              customStyles={customStyles}
              savedOutfits={savedOutfits}
              weeklyPlans={weeklyPlans}
            />
          </ViewErrorBoundary>
        )}
      </main>

      {/* Sabit Alt Navigasyon Çubuğu */}
      <BottomNav
        activeTab={activeTab}
        onChange={setActiveTab}
        dirtyCount={dirtyCount}
      />
    </div>
  );
};

export default App;
