import React, { useState } from 'react';
import { Lock, ArrowRight } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export const AuthGate: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!isSupabaseConfigured) {
      setErrorMsg(
        'VITE_SUPABASE_URL ve VITE_SUPABASE_ANON_KEY ortam değişkenleri yapılandırılmamış.'
      );
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        setErrorMsg('Kimlik doğrulama başarısız. Bilgilerinizi kontrol edin.');
      }
    } catch {
      setErrorMsg('Bağlantı hatası oluştu.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0D0D0D] text-[#EDEDED] flex flex-col justify-between px-6 py-10">
      {/* Üst Başlık */}
      <header className="border-b border-[#262626] pb-6 flex items-baseline justify-between">
        <div>
          <p className="tech-label text-[#737373]">PRIVATE ARCHIVE / TEK KULLANICI</p>
          <h1 className="font-display text-2xl tracking-tight mt-1">ATELIER</h1>
        </div>
        <span className="tech-label text-[#737373] num-tabular">ED. 01</span>
      </header>

      {/* Giriş Formu - Kayıt Ol veya Şifremi Unuttum KESİNLİKLE YOK */}
      <main className="w-full max-w-sm mx-auto my-auto py-12">
        <div className="flex items-center gap-2 mb-8">
          <Lock size={15} strokeWidth={1.25} className="text-[#737373]" />
          <span className="tech-label text-[#737373]">YETKİLİ ERİŞİM KAPISI</span>
        </div>

        <h2 className="font-display text-3xl tracking-tight mb-2">
          Dijital Gardırop &amp; Stil Stüdyosu
        </h2>
        <p className="text-xs text-[#737373] leading-relaxed mb-10">
          Kişisel koleksiyon, kumaş arşivi ve yapay zeka destekli stil motoruna erişmek için
          oturum açın.
        </p>

        <form onSubmit={handleSignIn} className="space-y-6">
          <div>
            <label htmlFor="atelier-email" className="block tech-label text-[#737373] mb-2">
              E-POSTA ADRESİ
            </label>
            <input
              id="atelier-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="isim@alanadi.com"
              className="w-full bg-[#0D0D0D] border border-[#262626] px-3.5 py-3 text-sm text-[#EDEDED] placeholder-[#737373]/50 rounded-none focus:border-[#EDEDED] transition-colors"
            />
          </div>

          <div>
            <label htmlFor="atelier-password" className="block tech-label text-[#737373] mb-2">
              PAROLA
            </label>
            <input
              id="atelier-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full bg-[#0D0D0D] border border-[#262626] px-3.5 py-3 text-sm text-[#EDEDED] placeholder-[#737373]/50 rounded-none focus:border-[#EDEDED] transition-colors"
            />
          </div>

          {errorMsg && (
            <div className="border border-[#EDEDED]/40 bg-[#151515] px-3.5 py-3 text-xs text-[#EDEDED]">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#EDEDED] text-[#0D0D0D] py-3.5 px-4 flex items-center justify-between tech-label font-medium rounded-none disabled:opacity-50 transition-opacity"
          >
            <span>{loading ? 'DOĞRULANIYOR...' : 'STÜDYOYA GİRİŞ YAP'}</span>
            <ArrowRight size={15} strokeWidth={1.25} />
          </button>
        </form>
      </main>

      {/* Alt Bilgi */}
      <footer className="border-t border-[#262626] pt-4 flex items-center justify-between">
        <span className="tech-label text-[#737373]">NOINDEX / NOFOLLOW</span>
        <span className="tech-label text-[#737373]">RLS PROTECTED</span>
      </footer>
    </div>
  );
};
