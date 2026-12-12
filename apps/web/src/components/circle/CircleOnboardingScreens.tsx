import {
  ArrowLeft,
  Check,
  Compass,
  Copy,
  KeyRound,
  Loader2,
  MapPin,
  MessageCircle,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useState } from "react";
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
  CIRCLE_CONSENT_TEXT,
  type CircleInviteResponse,
  composeNickname,
  createCircle,
  type NicknamePreset,
  submitCircleLocation,
} from "@/lib/circle-api";
import { requestBrowserLocationOnce } from "@/lib/citizen-api";
import { NicknamePresetPicker } from "./NicknamePresetPicker";

// ============================================================================
// S-01: Beranda Awal Lingkar Keluarga
// ============================================================================

export function CircleHomeScreen({
  onStartCreate,
  onStartJoin,
  onOpenRiskCheck,
}: {
  onStartCreate: () => void;
  onStartJoin: () => void;
  onOpenRiskCheck?: () => void;
}) {
  return (
    <div data-screen="S-01" className="mx-auto max-w-lg space-y-3.5">
      <Card variant="navy">
        <CardHeader className="p-4 sm:p-5">
          <Badge variant="accent" className="w-fit">
            Privat Antar-Keluarga
          </Badge>
          <CardTitle className="mt-2 text-2xl text-white sm:text-[26px]">
            Lingkar Aman Keluarga
          </CardTitle>
          <CardDescription className="text-white/85">
            Pantau posisi dan keselamatan anggota keluarga berdasarkan data
            resmi gunung api. Cukup buat kode 6 karakter — tanpa pendaftaran
            rumit.
          </CardDescription>
        </CardHeader>
      </Card>

      <Card>
        <CardContent className="space-y-3 p-4 sm:p-5">
          <Button type="button" className="w-full" onClick={onStartCreate}>
            <Users className="size-4" aria-hidden="true" />
            <span>Buat Lingkar Keluarga</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={onStartJoin}
          >
            <KeyRound className="size-4" aria-hidden="true" />
            <span>Gabung dengan Kode</span>
          </Button>

          {onOpenRiskCheck && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-auto min-h-10 w-full whitespace-normal py-2 text-center text-muted-foreground hover:text-foreground"
              onClick={onOpenRiskCheck}
            >
              <Compass className="size-4 shrink-0" aria-hidden="true" />
              <span>Cek Risiko Suatu Tempat (Tanpa Bergabung)</span>
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ============================================================================
// S-02: Buat Lingkar Keluarga
// ============================================================================

export function CircleCreateScreen({
  onBack,
  onCreated,
}: {
  onBack: () => void;
  onCreated: (payload: {
    circle: { id: string; name: string; code: string };
    member: { id: string; nickname: string; role: "admin" };
  }) => void;
}) {
  const [circleName, setCircleName] = useState("");
  const [preset, setPreset] = useState<NicknamePreset>("Ayah");
  const [extraName, setExtraName] = useState("");
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const composedNickname = composeNickname(preset, extraName);
  const canSubmit =
    circleName.trim().length > 0 &&
    composedNickname !== null &&
    consent &&
    !submitting;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit || !composedNickname) return;

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await createCircle({
        circle_name: circleName.trim(),
        nickname: composedNickname,
        consent: true,
      });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      onCreated(res.data);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      data-screen="S-02"
      onSubmit={handleSubmit}
      className="mx-auto max-w-lg space-y-4"
    >
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Kembali ke beranda lingkar"
          onClick={onBack}
        >
          <ArrowLeft className="size-5" />
        </Button>
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-foreground">
            Buat Lingkar Keluarga
          </h2>
          <p className="text-xs text-muted-foreground">
            Anda akan menjadi pengelola pertama yang menyetujui anggota keluarga.
          </p>
        </div>
      </div>

      <Card>
        <CardContent className="space-y-5 p-5">
          <div className="space-y-1.5">
            <label
              htmlFor="circle-name-input"
              className="block text-sm font-bold text-foreground"
            >
              Nama Lingkar Keluarga
            </label>
            <Input
              id="circle-name-input"
              value={circleName}
              maxLength={40}
              disabled={submitting}
              onChange={(e) => setCircleName(e.target.value)}
              placeholder="Contoh: Keluarga Suryo"
            />
          </div>

          <div className="space-y-2">
            <span className="block text-sm font-bold text-foreground">
              Nama Panggilan Anda
            </span>
            <NicknamePresetPicker
              preset={preset}
              extraText={extraName}
              onPresetChange={setPreset}
              onExtraTextChange={setExtraName}
              disabled={submitting}
            />
          </div>

          <label
            htmlFor="circle-create-consent"
            className="flex cursor-pointer items-start gap-3 rounded-2xl border border-border bg-background p-3.5"
          >
            <Checkbox
              id="circle-create-consent"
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

          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl bg-destructive/10 px-3.5 py-2.5 text-xs font-semibold text-destructive"
            >
              {errorMsg}
            </div>
          )}

          <Button type="submit" className="w-full" disabled={!canSubmit}>
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>Membuat Lingkar...</span>
              </>
            ) : (
              <span>Buat Lingkar</span>
            )}
          </Button>
        </CardContent>
      </Card>
    </form>
  );
}

// ============================================================================
// S-03: Undang Keluarga (Kode K7Q-2XM + Tombol WhatsApp)
// ============================================================================

export function CircleInviteScreen({
  circleName,
  invite,
  onContinue,
}: {
  circleName: string;
  invite: CircleInviteResponse;
  onContinue: () => void;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(invite.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard mungkin dibatasi pada konteks non-HTTPS
    }
  }

  return (
    <div data-screen="S-03" className="mx-auto max-w-lg space-y-4">
      <Card>
        <CardHeader className="text-center">
          <Badge variant="accent" className="mx-auto w-fit">
            Undang Anggota Keluarga
          </Badge>
          <CardTitle className="mt-2 text-2xl">{circleName}</CardTitle>
          <CardDescription>
            Bagikan kode atau tautan ini hanya kepada anggota keluarga.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="rounded-[24px] bg-ink px-6 py-6 text-center text-white">
            <p className="text-xs font-semibold uppercase tracking-widest text-white/70">
              Kode Keluarga
            </p>
            <p className="mt-2 font-mono text-4xl font-extrabold tracking-[0.18em] text-accent">
              {invite.code_display}
            </p>
            <p className="mt-2 truncate text-xs text-white/75">{invite.url}</p>
          </div>

          <Button type="button" variant="safe" className="w-full" asChild>
            <a href={invite.wa_url} target="_blank" rel="noreferrer">
              <MessageCircle className="size-4" aria-hidden="true" />
              <span>Undang lewat WhatsApp</span>
            </a>
          </Button>

          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={handleCopy}
          >
            {copied ? (
              <>
                <Check className="size-4 text-safe" aria-hidden="true" />
                <span>Tautan Disalin!</span>
              </>
            ) : (
              <>
                <Copy className="size-4" aria-hidden="true" />
                <span>Salin Tautan Undangan</span>
              </>
            )}
          </Button>

          <Button
            type="button"
            variant="default"
            className="w-full"
            onClick={onContinue}
          >
            Lanjut ke Peta Lingkar
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

// ============================================================================
// S-06: Pengantar Izin Lokasi Lingkar Keluarga
// ============================================================================

export function CircleLocationIntroScreen({
  onDone,
}: {
  onDone: (locationGranted: boolean) => void;
}) {
  const [requesting, setRequesting] = useState(false);

  async function handleAllow() {
    setRequesting(true);
    try {
      const geo = await requestBrowserLocationOnce(10_000);
      if (geo.ok) {
        await submitCircleLocation({
          lat: geo.lat,
          lng: geo.lng,
          accuracy_m: geo.accuracy_m,
          recorded_at: new Date().toISOString(),
        });
        onDone(true);
        return;
      }
      onDone(false);
    } finally {
      setRequesting(false);
    }
  }

  return (
    <div data-screen="S-06" className="mx-auto max-w-lg space-y-4">
      <Card>
        <CardHeader className="text-center">
          <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary">
            <MapPin className="size-7" aria-hidden="true" />
          </div>
          <CardTitle className="mt-2 text-2xl">
            Bagikan Lokasi ke Keluarga
          </CardTitle>
          <CardDescription className="text-sm leading-relaxed">
            Lokasi Anda dipakai untuk menghitung jarak ke gunung api dan zona
            bahaya, dan hanya terlihat oleh keluarga di lingkar ini. Lokasi
            dikirim saat aplikasi dibuka.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-3">
          <Button
            type="button"
            className="w-full"
            disabled={requesting}
            onClick={handleAllow}
          >
            {requesting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>Meminta Izin Lokasi...</span>
              </>
            ) : (
              <>
                <MapPin className="size-4" aria-hidden="true" />
                <span>Izinkan Lokasi</span>
              </>
            )}
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-full text-muted-foreground hover:text-foreground"
            disabled={requesting}
            onClick={() => onDone(false)}
          >
            Nanti Saja (Tetap Bisa Check-in Manual)
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
