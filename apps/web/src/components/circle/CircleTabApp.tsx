import { CheckCircle2, Share2, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import {
  type CircleInviteResponse,
  type CircleMeResponse,
  type CirclePendingRequestDto,
  extractInviteCodeFromUrl,
  fetchCircleInvite,
  fetchCircleMe,
} from "@/lib/circle-api";
import { detectGeolocationPermission } from "@/lib/citizen-api";
import {
  CircleJoinScreen,
  CircleRevokedScreen,
  CircleWaitingScreen,
} from "./CircleJoinAndWaitingScreens";
import {
  CircleCreateScreen,
  CircleHomeScreen,
  CircleInviteScreen,
  CircleLocationIntroScreen,
} from "./CircleOnboardingScreens";

type CircleViewState =
  | { view: "loading" }
  | { view: "S-01" }
  | { view: "S-02" }
  | {
      view: "S-03";
      circleName: string;
      invite: CircleInviteResponse;
    }
  | { view: "S-04"; initialCode: string }
  | {
      view: "S-05";
      request: CirclePendingRequestDto;
      status: "pending" | "rejected" | "expired";
    }
  | {
      view: "S-06";
      nextAfterLocation: "S-03" | "active";
      circle: { id: string; name: string; code?: string };
      member: { id: string; nickname: string; role: "admin" | "member" };
    }
  | { view: "S-20"; message?: string }
  | {
      view: "active";
      circle: { id: string; name: string; code?: string };
      member: { id: string; nickname: string; role: "admin" | "member" };
      joinedNotice?: string | null;
    };

export interface CircleTabAppProps {
  /** Jika true (halaman `/j/:code`), langsung buka form S-04 dengan kode terisi otomatis. */
  inviteMode?: boolean;
  /** Callback opsional saat pengguna mengetuk "Cek Risiko Suatu Tempat". */
  onOpenRiskCheck?: () => void;
}

/**
 * Orkestrator alur masuk Lingkar Aman Keluarga (S-01..S-06, S-20).
 * Bebas istilah "akun", "login", dan "password".
 */
export function CircleTabApp({
  inviteMode = false,
  onOpenRiskCheck,
}: CircleTabAppProps) {
  const [state, setState] = useState<CircleViewState>({ view: "loading" });

  useEffect(() => {
    let active = true;

    const urlCode =
      typeof window !== "undefined"
        ? extractInviteCodeFromUrl(
            window.location.pathname,
            window.location.search,
          )
        : "";

    if (inviteMode && urlCode) {
      setState({ view: "S-04", initialCode: urlCode });
      return;
    }

    fetchCircleMe().then((me) => {
      if (!active) return;
      if (!me || me.state === "anonymous") {
        setState(
          urlCode
            ? { view: "S-04", initialCode: urlCode }
            : { view: "S-01" },
        );
        return;
      }

      if (me.state === "revoked") {
        setState({ view: "S-20", message: me.message });
        return;
      }

      if (
        me.state === "pending" ||
        me.state === "rejected" ||
        me.state === "expired"
      ) {
        setState({
          view: "S-05",
          request: me.request,
          status: me.state,
        });
        return;
      }

      setState({
        view: "active",
        circle: me.circle,
        member: me.member,
      });
    });

    return () => {
      active = false;
    };
  }, [inviteMode]);

  const openInviteScreen = useCallback(
    async (
      circle: { id: string; name: string; code?: string },
      member: { id: string; nickname: string; role: "admin" | "member" },
    ) => {
      const invite = await fetchCircleInvite();
      if (invite) {
        setState({ view: "S-03", circleName: circle.name, invite });
        return;
      }
      setState({ view: "active", circle, member });
    },
    [],
  );

  const handleCreated = useCallback(
    async (payload: {
      circle: { id: string; name: string; code: string };
      member: { id: string; nickname: string; role: "admin" };
    }) => {
      const perm = await detectGeolocationPermission();
      if (perm === "granted") {
        await openInviteScreen(payload.circle, payload.member);
      } else {
        setState({
          view: "S-06",
          nextAfterLocation: "S-03",
          circle: payload.circle,
          member: payload.member,
        });
      }
    },
    [openInviteScreen],
  );

  const handleApproved = useCallback(
    async (me: Extract<CircleMeResponse, { state: "active" }>) => {
      const perm = await detectGeolocationPermission();
      if (perm === "granted") {
        setState({
          view: "active",
          circle: me.circle,
          member: me.member,
          joinedNotice: `Anda sudah bergabung di ${me.circle.name}.`,
        });
      } else {
        setState({
          view: "S-06",
          nextAfterLocation: "active",
          circle: me.circle,
          member: me.member,
        });
      }
    },
    [],
  );

  if (state.view === "loading") {
    return (
      <div className="mx-auto max-w-lg py-10 text-center text-sm font-semibold text-muted-foreground">
        Memuat Lingkar Aman Keluarga...
      </div>
    );
  }

  if (state.view === "S-01") {
    return (
      <CircleHomeScreen
        onStartCreate={() => setState({ view: "S-02" })}
        onStartJoin={() => setState({ view: "S-04", initialCode: "" })}
        onOpenRiskCheck={onOpenRiskCheck}
      />
    );
  }

  if (state.view === "S-02") {
    return (
      <CircleCreateScreen
        onBack={() => setState({ view: "S-01" })}
        onCreated={handleCreated}
      />
    );
  }

  if (state.view === "S-03") {
    return (
      <CircleInviteScreen
        circleName={state.circleName}
        invite={state.invite}
        onContinue={() => {
          if (inviteMode && typeof window !== "undefined") {
            window.location.href = "/?tab=keluarga";
            return;
          }
          fetchCircleMe().then((me) => {
            if (me?.state === "active") {
              setState({
                view: "active",
                circle: me.circle,
                member: me.member,
              });
            } else {
              setState({ view: "S-01" });
            }
          });
        }}
      />
    );
  }

  if (state.view === "S-04") {
    return (
      <CircleJoinScreen
        initialCode={state.initialCode}
        onBack={inviteMode ? undefined : () => setState({ view: "S-01" })}
        onSubmitted={(request) =>
          setState({ view: "S-05", request, status: "pending" })
        }
      />
    );
  }

  if (state.view === "S-05") {
    return (
      <CircleWaitingScreen
        request={state.request}
        status={state.status}
        onApproved={handleApproved}
        onCancelToHome={() => setState({ view: "S-01" })}
        onRetryJoin={() => setState({ view: "S-04", initialCode: "" })}
      />
    );
  }

  if (state.view === "S-06") {
    return (
      <CircleLocationIntroScreen
        onDone={async () => {
          if (state.nextAfterLocation === "S-03") {
            await openInviteScreen(state.circle, state.member);
          } else {
            if (inviteMode && typeof window !== "undefined") {
              window.location.href = "/?tab=keluarga";
              return;
            }
            setState({
              view: "active",
              circle: state.circle,
              member: state.member,
              joinedNotice: `Anda sudah bergabung di ${state.circle.name}.`,
            });
          }
        }}
      />
    );
  }

  if (state.view === "S-20") {
    return (
      <CircleRevokedScreen
        message={state.message}
        onRejoin={() => setState({ view: "S-04", initialCode: "" })}
        onGoHome={() => setState({ view: "S-01" })}
      />
    );
  }

  // Active circle placeholder card (akan diisi peta S-07 penuh di CIRCLE-05)
  return (
    <div data-screen="S-07-ready" className="mx-auto max-w-lg space-y-4">
      {state.joinedNotice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl bg-safe/10 px-4 py-3 text-sm font-bold text-safe"
        >
          <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          <span>{state.joinedNotice}</span>
        </div>
      )}

      <Card variant="hero">
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="accent">
              {state.member.role === "admin"
                ? "Pengelola Lingkar ★"
                : "Anggota Lingkar"}
            </Badge>
            <Badge
              variant="outline"
              className="border-white/30 bg-white/10 text-white"
            >
              {state.member.nickname}
            </Badge>
          </div>
          <CardTitle className="mt-2 text-2xl">{state.circle.name}</CardTitle>
          <CardDescription className="text-white/85">
            Perangkat Anda sudah terhubung ke Lingkar Aman Keluarga.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {state.member.role === "admin" && (
            <Button
              type="button"
              variant="accent"
              size="sm"
              onClick={() => openInviteScreen(state.circle, state.member)}
            >
              <Share2 className="size-4" aria-hidden="true" />
              <span>Undang Keluarga</span>
            </Button>
          )}
          {inviteMode && (
            <Button type="button" variant="secondary" size="sm" asChild>
              <a href="/?tab=keluarga">
                <Users className="size-4" aria-hidden="true" />
                <span>Buka Peta Lingkar</span>
              </a>
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
