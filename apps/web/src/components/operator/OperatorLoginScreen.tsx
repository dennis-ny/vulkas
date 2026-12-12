import { ArrowRight, Eye, EyeOff, Loader2, Lock, Mountain } from "lucide-react";
import { type SyntheticEvent, useState } from "react";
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
import { loginOperator, type OperatorUserDto } from "@/lib/operator-radar";

export interface OperatorLoginScreenProps {
  updatedAt?: string | Date | null;
  dataMode?: DataSourceMode;
  onSuccess: (operator: OperatorUserDto) => void;
}

/**
 * Layar S-01: Masuk Dasbor Operator Pusdalops.
 * Tanpa link daftar akun atau lupa sandi (akun dibuat oleh Admin / CLI).
 */
export function OperatorLoginScreen({
  updatedAt,
  dataMode = "snapshot",
  onSuccess,
}: OperatorLoginScreenProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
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
        return;
      }
      onSuccess(res.operator);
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
                  placeholder="Contoh: admin"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={submitting}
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
                    className="pr-20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 inline-flex -translate-y-1/2 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold text-muted-foreground hover:bg-muted hover:text-foreground"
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
                className="w-full"
                disabled={submitting}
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
            href="/"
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
