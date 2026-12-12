import {
  AlertCircle,
  ArrowLeft,
  Clock,
  Loader2,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Unlink,
  UserPlus,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Input,
} from "@/components/ui";
import {
  buildWaitingWhatsappUrl,
  CIRCLE_CONSENT_TEXT,
  type CircleMeResponse,
  type CirclePendingRequestDto,
  clearCircleSession,
  composeNickname,
  fetchCircleMe,
  joinCircle,
  type JoinErrorPresentation,
  mapJoinError,
  type NicknamePreset,
} from "@/lib/circle-api";
import { cn } from "@/lib/utils";
import { NicknamePresetPicker } from "./NicknamePresetPicker";

// ============================================================================
// S-04: Gabung Lingkar (Anggota Baru vs Ganti HP)
// ============================================================================

export function CircleJoinScreen({
  initialCode = "",
  onBack,
  onJoined,
}: {
  initialCode?: string;
  onBack?: () => void;
  onJoined: (data: {
    circle: { id: string; name: string };
    member: { id: string; nickname: string; role: "admin" | "member" };
  }) => void;
}) {
  const [code, setCode] = useState(initialCode);
  const [preset, setPreset] = useState<NicknamePreset>("Ibu");
  const [extraName, setExtraName] = useState("");
  const [joinType, setJoinType] = useState<"new" | "device_change">("new");
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorInfo, setErrorInfo] = useState<JoinErrorPresentation | null>(null);

  useEffect(() => {
    if (initialCode) setCode(initialCode);
  }, [initialCode]);

  const composedNickname = composeNickname(preset, extraName);
  const canSubmit =
    code.trim().length >= 6 &&
    composedNickname !== null &&
    consent &&
    !submitting;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit || !composedNickname) return;

    setSubmitting(true);
    setErrorInfo(null);
    try {
      const res = await joinCircle({
        code: code.trim(),
        nickname: composedNickname,
        type: joinType,
        consent: true,
      });
      if (!res.ok) {
        setErrorInfo(mapJoinError(res.error, res.message, composedNickname));
        return;
      }
      onJoined({ circle: res.circle, member: res.member });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      data-screen="S-04"
      onSubmit={handleSubmit}
      className="mx-auto max-w-lg space-y-4"
    >
      <div className="flex items-center gap-2">
        {onBack && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Kembali ke beranda lingkar"
            onClick={onBack}
          >
            <ArrowLeft className="size-5" />
          </Button>
        )}
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-foreground">
            Gabung Lingkar Keluarga
          </h2>
          <p className="text-xs text-muted-foreground">
            Masukkan kode keluarga 6 karakter untuk langsung bergabung ke
            lingkar.
          </p>
        </div>
      </div>

      <Card>
        <CardContent className="space-y-5 p-5">
          {/* 1. Kode Keluarga */}
          <div className="space-y-1.5">
            <label
              htmlFor="circle-join-code"
              className="block text-sm font-bold text-foreground"
            >
              Kode Keluarga
            </label>
            <Input
              id="circle-join-code"
              value={code}
              maxLength={12}
              disabled={submitting}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase());
                setErrorInfo(null);
              }}
              placeholder="Contoh: K7Q-2XM"
              className="font-mono text-lg font-extrabold tracking-widest uppercase"
            />
            <p className="text-[11px] text-muted-foreground">
              Huruf kecil, spasi, dan tanda hubung otomatis disesuaikan.
            </p>
          </div>

          {/* 2. Nama Panggilan */}
          <div className="space-y-2">
            <span className="block text-sm font-bold text-foreground">
              Nama Panggilan Anda
            </span>
            <NicknamePresetPicker
              preset={preset}
              extraText={extraName}
              onPresetChange={(p) => {
                setPreset(p);
                setErrorInfo(null);
              }}
              onExtraTextChange={(t) => {
                setExtraName(t);
                setErrorInfo(null);
              }}
              disabled={submitting}
            />
          </div>

          {/* 3. Pilihan Jenis: Anggota Baru vs Ganti HP */}
          <div className="space-y-2">
            <span className="block text-sm font-bold text-foreground">
              Status Keanggotaan
            </span>
            <div role="radiogroup" className="grid gap-2.5">
              <button
                type="button"
                role="radio"
                aria-checked={joinType === "new"}
                disabled={submitting}
                onClick={() => {
                  setJoinType("new");
                  setErrorInfo(null);
                }}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-2xl border-[1.5px] px-4 py-3 text-left transition-colors",
                  joinType === "new"
                    ? "border-ink bg-ink text-white"
                    : "border-border bg-card text-foreground hover:bg-muted/60",
                )}
              >
                <UserPlus className="size-4 shrink-0" aria-hidden="true" />
                <div>
                  <span className="block text-sm font-bold">
                    Saya anggota baru
                  </span>
                  <span
                    className={cn(
                      "block text-xs",
                      joinType === "new" ? "text-white/80" : "text-muted-foreground",
                    )}
                  >
                    Baru pertama kali bergabung ke lingkar ini
                  </span>
                </div>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={joinType === "device_change"}
                disabled={submitting}
                onClick={() => {
                  setJoinType("device_change");
                  setErrorInfo(null);
                }}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-2xl border-[1.5px] px-4 py-3 text-left transition-colors",
                  joinType === "device_change"
                    ? "border-ink bg-ink text-white"
                    : "border-border bg-card text-foreground hover:bg-muted/60",
                )}
              >
                <Smartphone className="size-4 shrink-0" aria-hidden="true" />
                <div>
                  <span className="block text-sm font-bold">
                    Saya sudah pernah bergabung, ganti HP
                  </span>
                  <span
                    className={cn(
                      "block text-xs",
                      joinType === "device_change"
                        ? "text-white/80"
                        : "text-muted-foreground",
                    )}
                  >
                    Pindahkan data Anda ke HP ini dan putuskan HP lama
                  </span>
                </div>
              </button>
            </div>
          </div>

          {/* 4. Persetujuan */}
          <label
            htmlFor="circle-join-consent"
            className="flex cursor-pointer items-start gap-3 rounded-2xl border border-border bg-background p-3.5"
          >
            <Checkbox
              id="circle-join-consent"
              checked={consent}
              disabled={submitting}
              onCheckedChange={(v) => setConsent(v === true)}
              className="mt-0.5"
            />
            <span className="text-xs leading-relaxed text-muted-foreground">
              <strong className="mb-1 flex items-center gap-1 text-foreground">
                <ShieldCheck className="size-3.5 text-primary" aria-hidden="true" />
                Persetujuan Berbagi Lokasi Privat
              </strong>
              {CIRCLE_CONSENT_TEXT}
            </span>
          </label>

          {/* Pesan Error Inline Ramah + Pintasan Ganti Jenis */}
          {errorInfo && (
            <div
              role="alert"
              className="space-y-2 rounded-2xl bg-destructive/10 px-3.5 py-3 text-xs font-semibold text-destructive"
            >
              <p className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{errorInfo.message}</span>
              </p>
              {errorInfo.suggestType === "device_change" && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-full border-destructive/40 bg-card text-foreground"
                  onClick={() => {
                    setJoinType("device_change");
                    setErrorInfo(null);
                  }}
                >
                  Pilih &ldquo;Saya sudah pernah bergabung, ganti HP&rdquo;
                </Button>
              )}
              {errorInfo.suggestType === "new" && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-full border-destructive/40 bg-card text-foreground"
                  onClick={() => {
                    setJoinType("new");
                    setErrorInfo(null);
                  }}
                >
                  Pilih &ldquo;Saya anggota baru&rdquo;
                </Button>
              )}
            </div>
          )}

          <Button type="submit" className="w-full" disabled={!canSubmit}>
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>Bergabung...</span>
              </>
            ) : (
              <span>Gabung Lingkar</span>
            )}
          </Button>
        </CardContent>
      </Card>
    </form>
  );
}

// ============================================================================
// S-05: Menunggu Persetujuan Pengelola (Polling 10 dtk + Kode 2 Digit + WA)
// ============================================================================

export function CircleWaitingScreen({
  request,
  status,
  onApproved,
  onCancelToHome,
  onRetryJoin,
}: {
  request: CirclePendingRequestDto;
  status: "pending" | "rejected" | "expired";
  onApproved: (
    me: Extract<CircleMeResponse, { state: "active" }>,
  ) => void;
  onCancelToHome: () => void;
  onRetryJoin: () => void;
}) {
  const [currentStatus, setCurrentStatus] = useState(status);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    setCurrentStatus(status);
  }, [status]);

  // Polling GET /api/circles/me setiap 10 detik selama tab terlihat
  useEffect(() => {
    if (currentStatus !== "pending") return;
    let active = true;

    const poll = async () => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return;
      }
      const me = await fetchCircleMe();
      if (!active || !me) return;
      if (me.state === "active") {
        onApproved(me);
      } else if (me.state === "rejected") {
        setCurrentStatus("rejected");
      } else if (me.state === "expired") {
        setCurrentStatus("expired");
      }
    };

    const timer = setInterval(() => {
      void poll();
    }, 10_000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [currentStatus, onApproved]);

  async function handleClear(next: () => void) {
    setClearing(true);
    try {
      await clearCircleSession();
      next();
    } finally {
      setClearing(false);
    }
  }

  if (currentStatus === "rejected") {
    return (
      <div data-screen="S-05" className="mx-auto max-w-lg">
        <Card>
          <CardHeader className="text-center">
            <Badge variant="danger-soft" className="mx-auto w-fit">
              Permintaan Ditolak
            </Badge>
            <CardTitle className="mt-2 text-2xl">
              Permintaan Anda ditolak pengelola.
            </CardTitle>
            <CardDescription>
              Hubungi pengelola {request.circle_name} bila Anda perlu mengajukan
              bergabung kembali.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              type="button"
              className="w-full"
              disabled={clearing}
              onClick={() => handleClear(onCancelToHome)}
            >
              Kembali ke Beranda Lingkar
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (currentStatus === "expired") {
    return (
      <div data-screen="S-05" className="mx-auto max-w-lg">
        <Card>
          <CardHeader className="text-center">
            <Badge variant="warning-soft" className="mx-auto w-fit">
              Kedaluwarsa
            </Badge>
            <CardTitle className="mt-2 text-2xl">
              Permintaan sudah kedaluwarsa.
            </CardTitle>
            <CardDescription>
              Silakan ajukan bergabung kembali ke {request.circle_name}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              type="button"
              className="w-full"
              disabled={clearing}
              onClick={() => handleClear(onRetryJoin)}
            >
              Ajukan Bergabung Lagi
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const waUrl = buildWaitingWhatsappUrl(request.verification_code);

  return (
    <div data-screen="S-05" className="mx-auto max-w-lg space-y-4">
      <Card>
        <CardHeader className="text-center">
          <Badge variant="warning-soft" className="mx-auto w-fit">
            <Clock className="size-3" aria-hidden="true" />
            <span>Menunggu persetujuan pengelola…</span>
          </Badge>
          <CardTitle className="mt-2 text-2xl">{request.circle_name}</CardTitle>
          <CardDescription>
            Sebagai <strong className="text-foreground">{request.nickname}</strong>{" "}
            ({request.type === "device_change" ? "Pindah HP" : "Anggota Baru"})
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="rounded-[24px] bg-ink px-6 py-7 text-center text-white">
            <p className="text-xs font-semibold uppercase tracking-widest text-white/75">
              Angka Verifikasi Anda
            </p>
            <p className="mt-2 font-mono text-6xl font-extrabold tracking-[0.2em] text-accent">
              {request.verification_code}
            </p>
            <p className="mt-3 text-sm font-semibold text-white">
              Sebutkan angka{" "}
              <span className="text-accent">{request.verification_code}</span>{" "}
              ke pengelola lingkar.
            </p>
          </div>

          <p className="flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
            <RefreshCw className="size-3.5 animate-spin" aria-hidden="true" />
            <span>
              Diperbarui otomatis setiap 10 detik · Permintaan berlaku 24 jam.
            </span>
          </p>

          <Button type="button" variant="safe" className="w-full" asChild>
            <a href={waUrl} target="_blank" rel="noreferrer">
              <MessageCircle className="size-4" aria-hidden="true" />
              <span>Kabari Pengelola lewat WhatsApp</span>
            </a>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-full text-muted-foreground hover:text-destructive"
            disabled={clearing}
            onClick={() => handleClear(onCancelToHome)}
          >
            Batalkan Permintaan
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

// ============================================================================
// S-20: Perangkat Tidak Terhubung (Sesi Dicabut)
// ============================================================================

export function CircleRevokedScreen({
  message,
  onRejoin,
  onGoHome,
}: {
  message?: string;
  onRejoin: () => void;
  onGoHome: () => void;
}) {
  const [clearing, setClearing] = useState(false);

  async function handleAction(next: () => void) {
    setClearing(true);
    try {
      await clearCircleSession();
      next();
    } finally {
      setClearing(false);
    }
  }

  return (
    <div data-screen="S-20" className="mx-auto max-w-lg">
      <Card>
        <CardHeader className="text-center">
          <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <Unlink className="size-7" aria-hidden="true" />
          </div>
          <CardTitle className="mt-2 text-2xl">
            Perangkat Tidak Terhubung
          </CardTitle>
          <CardDescription className="text-sm leading-relaxed">
            {message ??
              "Perangkat ini sudah tidak terhubung ke lingkar keluarga. Mungkin Anda berpindah ke HP lain, dikeluarkan pengelola, atau lingkar telah dibubarkan."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          <Button
            type="button"
            className="w-full"
            disabled={clearing}
            onClick={() => handleAction(onRejoin)}
          >
            Gabung Lagi
          </Button>
          <Button
            type="button"
            variant="outline"
            className="w-full"
            disabled={clearing}
            onClick={() => handleAction(onGoHome)}
          >
            Ke Beranda Lingkar
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
