export interface JinaReadResponse {
  ok: boolean;
  content: string;
  blockedReason?: string;
}

/**
 * CORS engeline takılmadan ürün sayfasını https://r.jina.ai/{url} üzerinden okur.
 * Site bot koruması veya erişim engeli döndürürse ekran görüntüsü fallback akışını tetikler.
 */
export async function readProductUrlViaJina(
  rawUrl: string
): Promise<JinaReadResponse> {
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
    return {
      ok: false,
      content: '',
      blockedReason: 'Geçerli bir http/https ürün bağlantısı giriniz.',
    };
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 22000);

  try {
    const jinaEndpoint = `https://r.jina.ai/${trimmed}`;
    const response = await fetch(jinaEndpoint, {
      method: 'GET',
      headers: {
        Accept: 'text/plain, text/markdown;q=0.9, */*;q=0.8',
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        ok: false,
        content: '',
        blockedReason: `Site erişimi kısıtladı (HTTP ${response.status}). Ekran görüntüsü yükleyerek devam edebilirsiniz.`,
      };
    }

    const text = (await response.text()).trim();
    const lower = text.toLowerCase();

    const isChallengeOrEmpty =
      text.length < 120 ||
      lower.includes('access denied') ||
      lower.includes('verify you are human') ||
      lower.includes('just a moment...') ||
      lower.includes('enable javascript and cookies to continue');

    if (isChallengeOrEmpty) {
      return {
        ok: false,
        content: '',
        blockedReason:
          'Mağaza sayfası otomatik okuma koruması döndürdü. Lütfen ürün ekran görüntüsünü yükleyin.',
      };
    }

    return {
      ok: true,
      content: text.slice(0, 18000),
    };
  } catch {
    return {
      ok: false,
      content: '',
      blockedReason:
        'Bağlantı zaman aşımına uğradı veya mağaza erişimi engelledi. Ekran görüntüsü yükleyerek devam edebilirsiniz.',
    };
  } finally {
    window.clearTimeout(timeout);
  }
}
