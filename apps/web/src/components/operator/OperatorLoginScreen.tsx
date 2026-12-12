import { ArrowRight, Eye, EyeOff, Loader2, Lock, Mountain } from "lucide-react";
import { type SyntheticEvent, useEffect, useState } from "react";
import { AttributionFooter, type DataSourceMode } from "@/components/shared";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from "@/components/ui";
import {
  fetchOperatorMe,
  loginOperator,
  type OperatorUserDto,
  sanitizeNextPath,
} from "@/lib/operator-radar";

export interface OperatorLoginScreenProps {
  updatedAt?: string | Date | null;
  dataMode?: DataSourceMode;
  onSuccess?: (operator: OperatorUserDto) => void;
  /** Tujuan redirect setelah login (divalidasi anti open-redirect). */
  nextPath?: string | null;
}

/**
 * Layar S-01: Masuk Dasbor Operator Pusdalops (`/operator/masuk`).
 * Tanpa link daftar akun atau lupa sandi (akun dibuat oleh Admin / CLI).
 */
export function OperatorLoginScreen({
  updatedAt,
  dataMode = "snapshot",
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

  const isRateLimited =
    rateLimitedUntilMs !== null && Date.now() < rateLimitedUntilMs;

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

    if (!username.trim() || !password) {
      setErrorMessage("Nama pengguna dan kata sandi wajib diisi.");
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

  return (
    <div
      data-screen="S-01"
      className="flex min-h-dvh flex-col bg-background text-foreground"
    >
      <main className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center gap-5 px-4 py-10">
        {/* Identitas Aplikasi di Atas */}
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="inline-flex size-12 items-center justify-center rounded-full bg-ink text-accent shadow-card">
            <Mountain className="size-6" aria-hidden="true" />
          </span>
          <div>
            <p className="text-lg font-extrabold tracking-tight text-foreground">
              VULKAS
            </p>
            <p className="text-xs font-semibold text-muted-foreground">
              Pusdalops Terpadu
            </p>
          </div>
        </div>

        <Card className="border-border/80 shadow-floating">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-2xl">
              <Lock className="size-5 text-primary" aria-hidden="true" />
              <span>Masuk Dasbor Operator</span>
            </CardTitle>
            <CardDescription>
              Khusus petugas Pusdalops yang sudah punya akun.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-2xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs font-bold text-destructive"
                >
                  {errorMessage}
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="operator-username"
                  className="text-xs font-bold text-foreground"
                >
                  Nama pengguna
                </label>
                <Input
                  id="operator-username"
                  name="username"
                  autoComplete="username"
                  placeholder="Contoh: budi"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={submitting}
                  className="h-12 md:h-11"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="operator-password"
                  className="text-xs font-bold text-foreground"
                >
                  Kata sandi
                </label>
                <div className="relative">
                  <Input
                    id="operator-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Masukkan kata sandi"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={submitting}
                    className="h-12 pr-20 md:h-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2 top-1/2 inline-flex min-h-10 -translate-y-1/2 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    {showPassword ? (
                      <>
                        <EyeOff className="size-3.5" aria-hidden="true" />
                        <span>Tutup</span>
                      </>
                    ) : (
                      <>
                        <Eye className="size-3.5" aria-hidden="true" />
                        <span>Lihat</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                size="default"
                className="min-h-12 w-full md:min-h-11"
                disabled={submitting || isRateLimited}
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
                  <span>Masuk</span>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="text-center">
          <a
            href="/?tab=rekomendasi"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
          >
            <span>Lihat halaman publik</span>
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </a>
        </div>
      </main>

      <AttributionFooter
        updatedAt={updatedAt}
        dataMode={dataMode}
        showPicDisclaimer
      />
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
