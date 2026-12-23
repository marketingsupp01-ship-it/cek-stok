export function isIosDevice(userAgent?: string, maxTouchPoints?: number): boolean {
  const ua =
    userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const touchPoints =
    maxTouchPoints ??
    (typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0);

  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  // iPadOS 13+ reports Macintosh in UA with multi-touch support
  if (/Macintosh/i.test(ua) && touchPoints > 1) return true;
  return false;
}

export function isInAppBrowser(userAgent?: string): boolean {
  const ua =
    userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  return /\b(FBAN|FBAV|Instagram|Line|WhatsApp|Snapchat|Twitter|TikTok|LinkedInApp|GSA)\b/i.test(
    ua
  );
}

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getAuthErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    if (typeof code === 'string' && code.trim()) return code.trim();
  }
  return '';
}

export function isPopupRelatedError(err: unknown): boolean {
  const code = getAuthErrorCode(err);
  return (
    code === 'auth/popup-blocked' ||
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    code === 'auth/operation-not-supported-in-this-environment' ||
    code === 'auth/web-storage-unsupported' ||
    code === 'auth/internal-error'
  );
}

export function formatAuthErrorMessage(err: unknown): string {
  const code = getAuthErrorCode(err);
  const rawMessage =
    err instanceof Error && err.message.trim() ? err.message.trim() : '';

  if (code === 'auth/popup-closed-by-user') {
    return 'Jendela login ditutup sebelum selesai. Coba lagi atau pilih tombol "Masuk Tanpa Pop-up" di bawah.';
  }
  if (code === 'auth/cancelled-popup-request') {
    return 'Permintaan login sebelumnya dibatalkan. Silakan tekan sekali lagi atau gunakan "Masuk Tanpa Pop-up".';
  }
  if (code === 'auth/popup-blocked') {
    return 'Pop-up login masih diblokir oleh browser. Gunakan tombol "Masuk Tanpa Pop-up" di bawah agar langsung pindah ke halaman login Google.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Domain ini belum diizinkan pada pengaturan login Google. Buka melalui URL resmi aplikasi atau tambahkan domain ini di Firebase Console.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Koneksi internet terganggu saat menghubungi Google. Periksa jaringan lalu coba lagi.';
  }
  if (code === 'auth/web-storage-unsupported') {
    return 'Penyimpanan browser diblokir (sering terjadi di mode Privat/Incognito). Nonaktifkan mode Privat di Safari atau gunakan Chrome.';
  }
  if (code === 'auth/operation-not-supported-in-this-environment') {
    return 'Browser ini tidak mendukung pop-up login Google. Buka halaman ini langsung di Safari atau gunakan "Masuk Tanpa Pop-up".';
  }
  if (code === 'auth/internal-error') {
    return 'Browser gagal membuka sesi pop-up Google. Silakan gunakan tombol "Masuk Tanpa Pop-up" di bawah.';
  }
  if (code === 'auth/redirect-cancelled-by-user') {
    return 'Proses masuk melalui redirect dibatalkan. Silakan coba lagi.';
  }
  if (code) {
    return `Gagal masuk ke Google Sheets (${code}). Coba gunakan tombol "Masuk Tanpa Pop-up" atau buka di Safari.`;
  }
  if (rawMessage) {
    return `Gagal masuk ke Google Sheets: ${rawMessage}`;
  }
  return 'Gagal masuk ke Google Sheets. Coba gunakan tombol "Masuk Tanpa Pop-up" atau buka langsung di Safari/Chrome.';
}
