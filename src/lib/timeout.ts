/**
 * Herhangi bir asenkron işlemin "OKUNUYOR..." veya "İŞLENİYOR..." aşamasında
 * takılı kalmasını engelleyen zaman aşımı ve iptal (AbortSignal) yardımcıları.
 */
export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMessage = 'İşlem zaman aşımına uğradı (20 sn). Lütfen tekrar deneyin.',
  externalSignal?: AbortSignal
): Promise<T> {
  if (externalSignal?.aborted) {
    throw new Error('İşlem kullanıcı tarafından iptal edildi.');
  }

  let timerId: number | undefined;
  let onAbort: (() => void) | undefined;

  const guardPromise = new Promise<never>((_resolve, reject) => {
    timerId = window.setTimeout(() => {
      reject(new Error(timeoutMessage));
    }, timeoutMs);

    if (externalSignal) {
      onAbort = () => {
        reject(new Error('İşlem kullanıcı tarafından iptal edildi.'));
      };
      externalSignal.addEventListener('abort', onAbort, { once: true });
    }
  });

  try {
    return await Promise.race([promise, guardPromise]);
  } finally {
    if (timerId !== undefined) {
      window.clearTimeout(timerId);
    }
    if (externalSignal && onAbort) {
      externalSignal.removeEventListener('abort', onAbort);
    }
  }
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  timeoutMessage = 'Sunucu yanıt süresi (20 sn) aşıldı.',
  externalSignal?: AbortSignal
): Promise<Response> {
  if (externalSignal?.aborted) {
    throw new Error('İşlem kullanıcı tarafından iptal edildi.');
  }

  const controller = new AbortController();
  let timedOut = false;

  const timerId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const forwardAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', forwardAbort, { once: true });

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (externalSignal?.aborted) {
      throw new Error('İşlem kullanıcı tarafından iptal edildi.');
    }
    if (timedOut || (err instanceof DOMException && err.name === 'AbortError')) {
      throw new Error(timeoutMessage);
    }
    throw err;
  } finally {
    window.clearTimeout(timerId);
    externalSignal?.removeEventListener('abort', forwardAbort);
  }
}
