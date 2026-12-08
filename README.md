# ATELIER — Dijital Gardırop & Stil Stüdyosu

SSENSE, COS ve İsviçre Tipografisi (Swiss Grid) disipliniyle tasarlanmış kişisel, tek kullanıcılı, mobil öncelikli Yapay Zeka Destekli Dijital Gardırop PWA uygulaması.

## Kurulum Adımları

1. **Veritabanı ve Storage Kurulumu**
   - Supabase projenizin SQL Editor ekranında `supabase_setup.sql` dosyasının tamamını çalıştırın.
   - Supabase Authentication panelinden kendi kişisel kullanıcı hesabınızı (Email / Password) oluşturun.

2. **Ortam Değişkenleri**
   - `.env.example` dosyasını `.env` adıyla kopyalayın ve kendi anahtarlarınızı girin:
     ```env
     VITE_SUPABASE_URL=https://PROJE_KODUNUZ.supabase.co
     VITE_SUPABASE_ANON_KEY=SUPABASE_ANON_ANAHTARINIZ
     VITE_GEMINI_API_KEY=GOOGLE_GEMINI_API_ANAHTARINIZ
     ```

3. **Çalıştırma ve Üretim Derlemesi**
   ```bash
   npm install
   npm run dev
   npm run build
   ```
