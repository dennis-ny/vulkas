import type { DataSourceMode } from "@/components/shared";
import { Button, Input } from "@/components/ui";
import {
  fetchOperatorMe,
  loginOperator,
  type OperatorUserDto,
  sanitizeNextPath,
} from "@/lib/operator-radar";
import { cn } from "@/lib/utils";
import { OFFICIAL_ATTRIBUTION } from "@vulkas/shared";
import {
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogIn,
  User,
} from "lucide-react";
import { type SyntheticEvent, useEffect, useState } from "react";

export interface OperatorLoginScreenProps {
  updatedAt?: string | Date | null;
  dataMode?: DataSourceMode;
  onSuccess?: (operator: OperatorUserDto) => void;
  /** Tujuan redirect setelah login (divalidasi anti open-redirect). */
  nextPath?: string | null;
}

interface LoginSlide {
  image: string;
  alt: string;
  title: string;
  description: string;
}

const INITIAL_SLIDE: LoginSlide = {
  image: "/login/slide-1.jpeg",
  alt: "Gunung api aktif Indonesia saat matahari terbit dengan kepulan asap kawah",
  title: "Pantauan Gunung Api Real-Time",
  description:
    "Data aktivitas 69 gunung api aktif Indonesia dari MAGMA Indonesia terintegrasi dalam satu dasbor operasional.",
};

const LOGIN_SLIDES: readonly LoginSlide[] = [
  INITIAL_SLIDE,
  {
    image: "/login/slide-2.jpeg",
    alt: "Lanskap pegunungan vulkanik dan lembah permukiman Indonesia saat senja",
    title: "Radar Evakuasi & Disposisi PIC",
    description:
      "Koordinasi cepat radius larangan, prioritas kelompok rentan, dan pembagian tugas lintas instansi.",
  },
  {
    image: "/login/slide-3.jpeg",
    alt: "Punggungan kawah vulkanik berkabut dengan cahaya matahari menembus lereng",
    title: "Kesiapsiagaan Berbasis Fakta",
    description:
      "Visualisasi topografi 3D dan dukungan keputusan transparan untuk petugas Pusdalops di seluruh Indonesia.",
  },
] as const;

export function OperatorLoginScreen({
  onSuccess,
  nextPath,
}: OperatorLoginScreenProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [rateLimitedUntilMs, setRateLimitedUntilMs] = useState<number | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [desktopSlideIdx, setDesktopSlideIdx] = useState(0);

  const isRateLimited =
    rateLimitedUntilMs !== null && Date.now() < rateLimitedUntilMs;

  // Slideshow desktop: berganti tiap 3 detik
  useEffect(() => {
    const id = window.setInterval(() => {
      setDesktopSlideIdx((prev) => (prev + 1) % LOGIN_SLIDES.length);
    }, 3000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (rateLimitedUntilMs === null) return;
    const remaining = rateLimitedUntilMs - Date.now();
    if (remaining <= 0) {
      setRateLimitedUntilMs(null);
      return;
    }
    const timer = setTimeout(() => {
      setRateLimitedUntilMs(null);
    }, remaining);
    return () => clearTimeout(timer);
  }, [rateLimitedUntilMs]);

  async function handleSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isRateLimited) return;

    const nextUsernameErr = !username.trim()
      ? "Nama pengguna wajib diisi."
      : null;
    const nextPasswordErr = !password ? "Kata sandi wajib diisi." : null;
    setUsernameError(nextUsernameErr);
    setPasswordError(nextPasswordErr);

    if (nextUsernameErr || nextPasswordErr) {
      setErrorMessage(null);
      return;
    }

    setErrorMessage(null);
    setSubmitting(true);
    try {
      const res = await loginOperator({
        username: username.trim(),
        password,
      });
      if (!res.ok) {
        setErrorMessage(res.message);
        if (res.rateLimited) {
          const waitSec = res.retryAfterSec ?? 900;
          setRateLimitedUntilMs(Date.now() + waitSec * 1000);
        }
        return;
      }

      if (onSuccess) {
        onSuccess(res.operator);
        return;
      }

      if (typeof window !== "undefined") {
        const rawNext =
          nextPath ?? new URLSearchParams(window.location.search).get("next");
        const target = sanitizeNextPath(rawNext, "/operator");
        window.location.replace(target);
      }
    } finally {
      setSubmitting(false);
    }
  }

  const activeDesktopSlide = LOGIN_SLIDES[desktopSlideIdx] ?? INITIAL_SLIDE;

  return (
    <div
      data-screen="S-01"
      className="relative min-h-dvh w-full bg-card text-foreground lg:grid lg:grid-cols-2"
    >
      {/* Panel Kiri: Form Login (putih, vertikal: logo atas, form tengah, footer bawah) */}
      <div className="flex min-h-dvh flex-col justify-between bg-card p-6 md:p-12">
        {/* Header / Logo di atas */}
        <header className="flex items-center justify-between gap-3">
          <a
            href="/"
            aria-label="Beranda VULKAS"
            className="inline-flex items-center gap-2.5 select-none no-underline"
          >
            <img
              src="/Vulkas-logo.png"
              alt="VULKAS"
              draggable={false}
              className="h-8 w-auto select-none object-contain"
            />
          </a>

          <a
            href="/?tab=rekomendasi"
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-bold text-foreground transition-colors hover:bg-muted"
          >
            <span>Portal Publik</span>
            <ArrowRight className="size-3.5 text-primary" aria-hidden="true" />
          </a>
        </header>

        {/* Area Tengah: Form terpusat w-full max-w-md (448px), menyatu langsung di panel putih */}
        <main className="flex flex-1 items-center justify-center py-8">
          <div className="w-full max-w-md">
            <div className="mb-8 text-left">
              <h1 className="text-[30px] font-extrabold leading-[1.2] tracking-tight text-foreground">
                Masuk Dasbor
                <br />
                Operator Pusdalops
              </h1>
            </div>

            <form onSubmit={handleSubmit} noValidate className="space-y-7">
              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-2xl border border-destructive/30 bg-destructive-soft px-4 py-3 text-sm font-semibold text-destructive"
                >
                  {errorMessage}
                </div>
              )}

              {/* Blok Username */}
              <div className="space-y-3">
                <label
                  htmlFor="operator-username"
                  className={cn(
                    "block text-left text-[14px] font-medium leading-none",
                    usernameError ? "text-destructive" : "text-foreground",
                  )}
                >
                  Username
                </label>
                <div className="relative">
                  <User
                    className={cn(
                      "pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2",
                      usernameError
                        ? "text-destructive"
                        : "text-muted-foreground",
                    )}
                    aria-hidden="true"
                  />
                  <Input
                    id="operator-username"
                    name="username"
                    autoComplete="username"
                    placeholder="Masukkan nama pengguna"
                    value={username}
                    aria-invalid={Boolean(usernameError)}
                    aria-describedby={
                      usernameError ? "operator-username-error" : undefined
                    }
                    onChange={(e) => {
                      setUsername(e.target.value);
                      if (usernameError) setUsernameError(null);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    disabled={submitting}
                    className={cn(
                      "pl-10",
                      usernameError &&
                        "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/25",
                    )}
                  />
                </div>
                {usernameError && (
                  <p
                    id="operator-username-error"
                    role="alert"
                    className="text-left text-[14px] font-medium text-destructive"
                  >
                    {usernameError}
                  </p>
                )}
              </div>

              {/* Blok Password */}
              <div className="space-y-3">
                <label
                  htmlFor="operator-password"
                  className={cn(
                    "block text-left text-[14px] font-medium leading-none",
                    passwordError ? "text-destructive" : "text-foreground",
                  )}
                >
                  Password
                </label>
                <div className="relative">
                  <Lock
                    className={cn(
                      "pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2",
                      passwordError
                        ? "text-destructive"
                        : "text-muted-foreground",
                    )}
                    aria-hidden="true"
                  />
                  <Input
                    id="operator-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Masukkan kata sandi"
                    value={password}
                    aria-invalid={Boolean(passwordError)}
                    aria-describedby={
                      passwordError ? "operator-password-error" : undefined
                    }
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (passwordError) setPasswordError(null);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    disabled={submitting}
                    className={cn(
                      "pl-10 pr-11",
                      passwordError &&
                        "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/25",
                    )}
                  />
                  <button
                    type="button"
                    aria-label={
                      showPassword
                        ? "Sembunyikan kata sandi"
                        : "Tampilkan kata sandi"
                    }
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 inline-flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25"
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {passwordError && (
                  <p
                    id="operator-password-error"
                    role="alert"
                    className="text-left text-[14px] font-medium text-destructive"
                  >
                    {passwordError}
                  </p>
                )}
              </div>

              {/* Tombol Masuk: komponen Button Design System (rounded-full, h-[52px], variant primary) */}
              <Button
                type="submit"
                variant="primary"
                disabled={submitting || isRateLimited}
                className="w-full"
              >
                {submitting ? (
                  <>
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Memeriksa Akses...</span>
                  </>
                ) : (
                  <>
                    <LogIn className="size-4" aria-hidden="true" />
                    <span>Masuk</span>
                  </>
                )}
              </Button>
            </form>
          </div>
        </main>

        {/* Footer: garis pemisah tipis + pt-6 (24px), bebas logo instansi pemerintah (patuh aturan Hackathon) */}
        <footer className="border-t border-border pt-6">
          <div className="flex flex-col items-center gap-2 text-center md:items-start md:text-left">
            {/* Logo VULKAS di footer tanpa kotak background (bebas logo instansi pemerintah) */}
            <img
              src="/Vulkas-logo.png"
              alt="VULKAS"
              draggable={false}
              className="h-9 w-auto shrink-0 select-none object-contain"
            />

            {/* Atribusi ringkas sumber data pada footer halaman autentikasi */}
            <p className="text-xs font-semibold text-muted-foreground">
              Sumber: {OFFICIAL_ATTRIBUTION.provider}
            </p>
          </div>
        </footer>
      </div>

      {/* Panel Kanan (Desktop >= lg / 1024px): Slideshow Foto dengan padding 12px & radius 32px */}
      <aside
        aria-label="Galeri Pemantauan Gunung Api VULKAS"
        className="hidden lg:sticky lg:top-0 lg:block lg:h-dvh lg:p-3"
      >
        <div className="relative h-full w-full overflow-hidden rounded-[32px] bg-ink">
          {LOGIN_SLIDES.map((slide, idx) => (
            <img
              key={slide.image}
              src={slide.image}
              alt={slide.alt}
              className={cn(
                "absolute inset-0 h-full w-full object-cover transition-opacity duration-1000",
                idx === desktopSlideIdx ? "opacity-100" : "opacity-0",
              )}
            />
          ))}

          {/* Gradasi dari gelap 60% di bawah ke transparan */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-transparent"
          />

          {/* Judul putih 36px & deskripsi 18px di kiri bawah */}
          <div className="absolute inset-x-0 bottom-0 z-10 p-10 pb-16 text-left text-white">
            <h2 className="max-w-lg text-[36px] font-extrabold leading-[1.15] tracking-tight text-white">
              {activeDesktopSlide.title}
            </h2>
            <p className="mt-3 max-w-lg text-[18px] font-medium leading-relaxed text-white/90">
              {activeDesktopSlide.description}
            </p>
          </div>

          {/* Indikator slide di tengah bawah: kapsul 32x8px aktif, titik 8x8px lain */}
          <div className="absolute bottom-6 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2">
            {LOGIN_SLIDES.map((slide, idx) => (
              <button
                key={slide.image}
                type="button"
                aria-label={`Tampilkan slide ${idx + 1}`}
                onClick={() => setDesktopSlideIdx(idx)}
                className={cn(
                  "h-2 cursor-pointer rounded-full transition-all duration-300",
                  idx === desktopSlideIdx
                    ? "w-8 bg-white"
                    : "w-2 bg-white/45 hover:bg-white/75",
                )}
              />
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}

export interface OperatorLoginPageProps {
  initialUpdatedAt?: string | null;
  initialDataMode?: DataSourceMode;
}

/**
 * Halaman mandiri `/operator/masuk`:
 * Jika sesi operator masih aktif, langsung melewati layar masuk dan diarahkan ke `?next=` yang valid.
 */
export function OperatorLoginPage({
  initialUpdatedAt = null,
  initialDataMode = "snapshot",
}: OperatorLoginPageProps) {
  const [checking, setChecking] = useState(true);
  const [nextPath, setNextPath] = useState<string>("/operator");

  useEffect(() => {
    let active = true;
    const rawNext =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("next")
        : null;
    const safeNext = sanitizeNextPath(rawNext, "/operator");
    setNextPath(safeNext);

    fetchOperatorMe().then((res) => {
      if (!active) return;
      if (res.authenticated) {
        if (typeof window !== "undefined") {
          window.location.replace(safeNext);
          return;
        }
      }
      setChecking(false);
    });

    return () => {
      active = false;
    };
  }, []);

  if (checking) {
    return (
      <div
        data-screen="S-01"
        className="flex min-h-dvh items-center justify-center bg-background px-4 text-sm font-semibold text-muted-foreground"
      >
        Memeriksa sesi Pusdalops...
      </div>
    );
  }

  return (
    <OperatorLoginScreen
      updatedAt={initialUpdatedAt}
      dataMode={initialDataMode}
      nextPath={nextPath}
    />
  );
}
