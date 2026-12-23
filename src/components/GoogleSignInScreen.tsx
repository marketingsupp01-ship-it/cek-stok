import { AlertCircle, ArrowRight, FileSpreadsheet, ShieldCheck } from 'lucide-react';
import {
  isInAppBrowser,
  isIosDevice,
  isRunningInIframe,
} from '../utils/authHelpers';

interface GoogleSignInScreenProps {
  onSignIn: () => void;
  onRedirectSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
  showRedirectOption: boolean;
  todayWibLabel: string;
}

export function GoogleSignInScreen({
  onSignIn,
  onRedirectSignIn,
  isSigningIn,
  notice,
  showRedirectOption,
  todayWibLabel,
}: GoogleSignInScreenProps) {
  const isIos = isIosDevice();
  const inApp = isInAppBrowser();
  const inIframe = isRunningInIframe();
  const canUseRedirect = !inIframe && (showRedirectOption || isIos);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <span className="text-lg font-bold tracking-tight text-slate-900">
            CekStok Gudang
          </span>
          <span className="text-xs font-medium text-slate-500 font-mono-tabular">
            {todayWibLabel} (WIB)
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-7 sm:p-8 shadow-xs">
          <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-700 mb-5">
            <FileSpreadsheet className="w-5 h-5" aria-hidden="true" />
          </div>

          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Hubungkan Google Sheets
          </h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Masuk dengan akun Google untuk membaca langsung ketiga spreadsheet
            stok gudang Anda (termasuk file privat), menyesuaikan tab tanggal
            terbaru ({todayWibLabel}), dan menghitung stok layak pakai real.
          </p>

          <ul className="mt-5 space-y-2 text-xs text-slate-600 border-t border-slate-100 pt-4">
            <li className="flex items-start gap-2">
              <ShieldCheck
                className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                Akses <strong>baca-saja</strong> ke Google Sheets — aplikasi
                tidak mengubah atau menghapus data Anda.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <ShieldCheck
                className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                Ketiga link spreadsheet sudah tersimpan otomatis di dalam
                aplikasi setelah Anda masuk.
              </span>
            </li>
          </ul>

          {inApp && (
            <div
              role="note"
              className="mt-5 px-3.5 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2"
            >
              <AlertCircle
                className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                Halaman ini dibuka di dalam browser aplikasi (mis. WhatsApp /
                Instagram). Ketuk menu <strong>⋯ / Bagikan</strong> lalu pilih{' '}
                <strong>Buka di Safari</strong> agar login Google berjalan normal.
              </span>
            </div>
          )}

          {notice && (
            <div
              role="alert"
              className="mt-5 px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs sm:text-sm text-red-800"
            >
              {notice}
            </div>
          )}

          <div className="mt-6 space-y-3">
            <button
              type="button"
              onClick={onSignIn}
              disabled={isSigningIn}
              className="gsi-material-button w-full!"
            >
              <div className="gsi-material-button-state" />
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    xmlnsXlink="http://www.w3.org/1999/xlink"
                    style={{ display: 'block' }}
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {isSigningIn ? 'Menghubungkan...' : 'Sign in with Google'}
                </span>
                <span style={{ display: 'none' }}>Sign in with Google</span>
              </div>
            </button>

            {canUseRedirect && (
              <button
                type="button"
                onClick={onRedirectSignIn}
                disabled={isSigningIn}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-60 transition-colors"
              >
                <span>Masuk Tanpa Pop-up (Redirect)</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
