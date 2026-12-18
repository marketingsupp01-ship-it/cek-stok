import { ArrowRight, Columns3, FileSpreadsheet, Search } from 'lucide-react';

interface SignedOutLandingProps {
  onSignIn: (forceAccountPicker?: boolean) => void;
  isSigningIn: boolean;
  notice: string | null;
  knownEmail?: string | null;
}

export function SignedOutLanding({
  onSignIn,
  isSigningIn,
  notice,
  knownEmail,
}: SignedOutLandingProps) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Minimal single-row top bar */}
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            CekStok Gudang
          </span>
          <span className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
            Integrasi Google Sheets
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-12">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left column: Clear value & Google Sign-In action */}
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-10 flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold tracking-wide text-blue-700 mb-3">
                Sistem Pemeriksaan Stok 3 Gudang
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 leading-tight [text-wrap:balance]">
                Cek Stok Akhir Gudang dan Rusak Langsung dari Google Spreadsheet
              </h1>
              <p className="mt-4 text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
                Hubungkan akun Google Anda untuk membaca data stok langsung dari
                tiga link Google Spreadsheet. Aplikasi ini otomatis menyesuaikan
                tab harian dan melacak posisi kolom{' '}
                <strong className="font-semibold text-slate-800">
                  STOK AKHIR GUDANG
                </strong>{' '}
                serta{' '}
                <strong className="font-semibold text-slate-800">RUSAK</strong>{' '}
                meski posisi kolomnya bergeser setiap hari.
              </p>

              <div className="mt-8 space-y-4">
                <div className="flex items-start gap-3">
                  <FileSpreadsheet
                    className="w-5 h-5 text-blue-700 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      3 Database Spreadsheet Sekaligus
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                      Mendukung 3 format header sekaligus (NAMA/TEBAL/PANJANG,
                      UKURAN/TEBAL, dan UKURAN/Ø/MARK) dalam satu pencarian.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Columns3
                    className="w-5 h-5 text-blue-700 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Deteksi Kolom Bergeser Otomatis
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                      Kolom isi atau keep baru tidak akan memutus pembacaan
                      data—kolom stok akhir dan rusak dicari otomatis oleh
                      header.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Search
                    className="w-5 h-5 text-blue-700 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Pencarian Cepat Multi-Kata
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                      Ketik seperti &ldquo;kanal C75 kencana&rdquo; untuk
                      melihat sisa stok baik dan jumlah rusak per gudang.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-8 pt-6 border-t border-slate-200">
              {notice && (
                <div
                  role="alert"
                  className="mb-4 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-xs sm:text-sm text-red-800"
                >
                  {notice}
                </div>
              )}

              {knownEmail && (
                <div className="mb-4 px-4 py-3 rounded-lg bg-blue-50 border border-blue-200 text-xs sm:text-sm text-blue-950 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Akun tersimpan:{' '}
                    <strong className="font-semibold">{knownEmail}</strong>. Klik
                    tombol di bawah untuk langsung menyambung ulang akses baca
                    Google Sheets tanpa pilih akun ulang.
                  </span>
                  <button
                    type="button"
                    onClick={() => onSignIn(true)}
                    disabled={isSigningIn}
                    className="text-xs font-semibold text-blue-800 hover:underline whitespace-nowrap shrink-0"
                  >
                    Ganti Akun
                  </button>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <button
                  type="button"
                  onClick={() => onSignIn(false)}
                  disabled={isSigningIn}
                  className="gsi-material-button w-full sm:w-auto"
                >
                  <div className="gsi-material-button-state" />
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        style={{ display: 'block' }}
                        aria-hidden="true"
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
                      {isSigningIn
                        ? 'Menghubungkan...'
                        : knownEmail
                        ? 'Lanjutkan dengan Google'
                        : 'Sign in with Google'}
                    </span>
                  </div>
                </button>

                <p className="text-xs text-slate-500 leading-snug">
                  Masuk dengan Google terlebih dahulu untuk membuka{' '}
                  <strong className="font-semibold text-slate-700">
                    Kolom Pencarian Stok
                  </strong>{' '}
                  dan menghubungkan 3 link spreadsheet Anda (akses baca-saja).
                </p>
              </div>
            </div>
          </section>

          {/* Right column: Structural reference of the dynamic column-shift mechanism */}
          <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Pola Struktur Sheet yang Didukung
                </h2>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Sistem memindai baris header setiap tab aktif dan mengikuti
                  perpindahan posisi kolom secara otomatis.
                </p>
              </div>

              {/* Visual structural column diagram */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="bg-slate-100 px-3 py-2 border-b border-slate-200 flex items-center justify-between text-xs font-medium text-slate-700">
                  <span>Tab Harian Aktif</span>
                  <span className="font-mono-tabular text-slate-500">
                    Header Dinamis
                  </span>
                </div>
                <div className="grid grid-cols-6 text-center text-[10px] font-semibold tracking-tight border-b border-slate-200">
                  <div className="py-3 px-1 bg-white text-slate-800 border-r border-slate-200 flex items-center justify-center">
                    NAMA
                  </div>
                  <div className="py-3 px-1 bg-white text-slate-800 border-r border-slate-200 flex items-center justify-center">
                    TEBAL
                  </div>
                  <div className="py-3 px-0.5 bg-white text-slate-800 border-r border-slate-200 flex items-center justify-center">
                    PJG
                  </div>
                  <div className="py-3 px-1 bg-slate-50 text-slate-500 border-r border-slate-200 flex items-center justify-center leading-tight">
                    ISI / KEEP
                  </div>
                  <div className="py-3 px-1 bg-amber-100 text-amber-950 border-r border-slate-200 flex items-center justify-center leading-tight">
                    STOK AKHIR
                  </div>
                  <div className="py-3 px-1 bg-rose-100 text-rose-950 flex items-center justify-center">
                    RUSAK
                  </div>
                </div>
                <div className="px-3 py-2.5 bg-slate-50 text-xs text-slate-600 flex items-center justify-between">
                  <span>Kolom bergeser ke kanan saat ada isi/keep</span>
                  <ArrowRight
                    className="w-4 h-4 text-slate-500 shrink-0"
                    aria-hidden="true"
                  />
                </div>
              </div>

              {/* 3-Step automatic matching explanation */}
              <div className="space-y-3 pt-1">
                <h3 className="text-xs font-semibold text-slate-900">
                  Alur Penyesuaian Harian
                </h3>
                <ol className="space-y-2.5 text-xs text-slate-600">
                  <li className="flex items-start gap-2.5">
                    <span className="font-mono-tabular font-semibold text-slate-900 shrink-0">
                      01.
                    </span>
                    <span>
                      Pilih tab harian terbaru atau sesuai hari/tanggal secara
                      otomatis di setiap link spreadsheet.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="font-mono-tabular font-semibold text-slate-900 shrink-0">
                      02.
                    </span>
                    <span>
                      Temukan letak kolom NAMA, TEBAL, PANJANG, STOK AKHIR
                      GUDANG, dan RUSAK di posisi mana pun.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="font-mono-tabular font-semibold text-slate-900 shrink-0">
                      03.
                    </span>
                    <span>
                      Gabungkan hasil dari ke-3 database dalam satu pencarian
                      cepat dengan pembaruan berkala.
                    </span>
                  </li>
                </ol>
              </div>
            </div>

            <div className="pt-5 border-t border-slate-200 space-y-2 text-xs text-slate-600">
              <div className="flex items-center justify-between">
                <span>Maksimal Database</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  3 Link Spreadsheet
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Pembaruan Tab Harian</span>
                <span className="font-semibold text-slate-900">
                  Otomatis per Hari / Tab Terbaru
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Izin yang Diminta</span>
                <span className="font-semibold text-slate-900">
                  Google Sheets (Baca Saja)
                </span>
              </div>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
