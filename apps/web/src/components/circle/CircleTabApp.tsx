import { CheckCircle2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  type CircleInviteResponse,
  type CircleMemberStateDto,
  type CircleMeResponse,
  type CirclePendingRequestDto,
  type CircleRiskProfileDto,
  type CircleStateResponse,
  extractInviteCodeFromUrl,
  fetchCircleInvite,
  fetchCircleMe,
  fetchCircleState,
  flushPendingCircleOutbox,
  formatClockHHmm,
  shouldShowEmergencyReportPrompt,
} from "@/lib/circle-api";
import {
  circleOfflineStore,
  requestCirclePersistentStorage,
} from "@/lib/circle-offline-store";
import { detectGeolocationPermission } from "@/lib/citizen-api";
import {
  CircleCheckinScreen,
  CircleEmergencyReportScreen,
  CircleSafetyStatusScreen,
  CircleWithMemberScreen,
} from "./CircleCheckinAndStatusScreens";
import {
  CircleMemberDetailScreen,
  CirclePointSimScreen,
  CircleRecommendationScreen,
} from "./CircleDetailAndSimScreens";
import {
  CircleFixedPinFormScreen,
  CircleFixedPinsScreen,
  CircleShareSummaryScreen,
} from "./CircleFixedPinsAndShareScreens";
import {
  CircleJoinScreen,
  CircleRevokedScreen,
  CircleWaitingScreen,
} from "./CircleJoinAndWaitingScreens";
import { CircleMainMapScreen } from "./CircleMainMapScreen";
import {
  CircleJoinRequestsScreen,
  CircleSettingsScreen,
} from "./CircleManagerScreens";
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
      nextAfterLocation: "S-03" | "S-07";
      circle: { id: string; name: string; code?: string };
      member: { id: string; nickname: string; role: "admin" | "member" };
    }
  | { view: "S-07"; joinedNotice?: string | null }
  | { view: "S-08"; memberId: string }
  | { view: "S-09" }
  | { view: "S-10"; initialMemberId?: string }
  | { view: "S-11"; initialSelectedMemberId?: string }
  | { view: "S-12"; notice?: string | null }
  | { view: "S-13"; pinId?: string; returnTo?: "S-09" | "S-12" }
  | { view: "S-14"; returnTo?: "S-07" | "S-15" }
  | { view: "S-15"; notice?: string | null }
  | { view: "S-16" }
  | {
      view: "S-17";
      volcanoName: string;
      recommendation: NonNullable<CircleRiskProfileDto["recommendation"]>;
      returnTo: "S-07" | "S-08" | "S-18";
      memberId?: string;
    }
  | { view: "S-18" }
  | { view: "S-19"; returnTo: "S-01" | "S-07" }
  | { view: "S-20"; message?: string };

export interface CircleTabAppProps {
  /** Jika true (halaman `/j/:code`), langsung buka form S-04 dengan kode terisi otomatis. */
  inviteMode?: boolean;
  /** Callback opsional saat pengguna mengetuk "Cek Risiko Suatu Tempat". */
  onOpenRiskCheck?: () => void;
}

/**
 * Orkestrator Lingkar Keluarga (S-01..S-08, S-17, S-19, S-20).
 * Bebas istilah "akun", "login", dan "password".
 */
export function CircleTabApp({
  inviteMode = false,
}: CircleTabAppProps) {
  const [state, setState] = useState<CircleViewState>({ view: "loading" });
  const [circleState, setCircleState] = useState<CircleStateResponse | null>(
    null,
  );
  const [refreshingState, setRefreshingState] = useState(false);
  const [offline, setOffline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine === false : false,
  );
  const [lastSavedTimeStr, setLastSavedTimeStr] = useState<string | null>(null);
  const [pendingOutboxCount, setPendingOutboxCount] = useState(0);
  const [locationDenied, setLocationDenied] = useState(false);
  const [dismissedEmergencyUntil, setDismissedEmergencyUntil] = useState<
    string | null
  >(null);

  const syncOutboxCount = useCallback(async () => {
    const items = await circleOfflineStore.listOutbox();
    setPendingOutboxCount(items.length);
  }, []);

  const loadFullCircleState = useCallback(async (): Promise<CircleStateResponse | null> => {
    setRefreshingState(true);
    try {
      const res = await fetchCircleState();
      if (res.ok) {
        setCircleState(res.data);
        setOffline(false);
        const saved = await circleOfflineStore.saveSnapshot(res.data);
        setLastSavedTimeStr(formatClockHHmm(saved.saved_at));
        await syncOutboxCount();
        return res.data;
      }
      if (res.status === 401) {
        await circleOfflineStore.clearAll();
        setPendingOutboxCount(0);
        setState({ view: "S-20" });
      } else if (res.status === 0) {
        setOffline(true);
        const snap = await circleOfflineStore.loadSnapshot();
        if (snap) {
          setCircleState(snap.state);
          setLastSavedTimeStr(formatClockHHmm(snap.saved_at));
          await syncOutboxCount();
          return snap.state;
        }
      }
      return null;
    } finally {
      setRefreshingState(false);
    }
  }, [syncOutboxCount]);

  useEffect(() => {
    detectGeolocationPermission().then((perm) => {
      setLocationDenied(perm === "denied");
    });
  }, []);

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

    fetchCircleMe().then(async (me) => {
      if (!active) return;
      if (!me) {
        // Jika jaringan terputus saat membuka aplikasi, tampilkan snapshot terakhir dari IndexedDB
        const snap = await circleOfflineStore.loadSnapshot();
        if (snap && active) {
          setCircleState(snap.state);
          setLastSavedTimeStr(formatClockHHmm(snap.saved_at));
          setOffline(true);
          await syncOutboxCount();
          setState({ view: "S-07" });
          return;
        }
        setState(
          urlCode ? { view: "S-04", initialCode: urlCode } : { view: "S-01" },
        );
        return;
      }

      if (me.state === "anonymous") {
        setState(
          urlCode ? { view: "S-04", initialCode: urlCode } : { view: "S-01" },
        );
        return;
      }

      if (me.state === "revoked") {
        await circleOfflineStore.clearAll();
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

      void requestCirclePersistentStorage();
      const loaded = await loadFullCircleState();
      if (active) {
        if (
          loaded &&
          shouldShowEmergencyReportPrompt(loaded, dismissedEmergencyUntil)
        ) {
          setState({ view: "S-18" });
        } else {
          setState({ view: "S-07" });
        }
      }
    });

    return () => {
      active = false;
    };
  }, [inviteMode, loadFullCircleState, dismissedEmergencyUntil, syncOutboxCount]);

  // Kirim otomatis antrean outbox IndexedDB saat online / aplikasi kembali terlihat (Bagian 11.4)
  useEffect(() => {
    if (typeof window === "undefined") return;

    async function tryFlushOutbox() {
      if (navigator.onLine === false) {
        setOffline(true);
        return;
      }
      setOffline(false);
      const res = await flushPendingCircleOutbox();
      setPendingOutboxCount(res.remainingCount);
      if (res.sentCount > 0) {
        await loadFullCircleState();
        setState((prev) =>
          prev.view === "S-07"
            ? {
                view: "S-07",
                joinedNotice: `${res.sentCount} laporan offline berhasil dikirim.`,
              }
            : prev,
        );
      }
    }

    const handleOnline = () => {
      void tryFlushOutbox();
    };
    const handleOffline = () => {
      setOffline(true);
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void tryFlushOutbox();
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [loadFullCircleState]);

  // Tampilkan S-18 otomatis jika polling S-07 mendeteksi Mode Darurat baru yang belum dilaporkan
  useEffect(() => {
    if (
      state.view === "S-07" &&
      circleState &&
      shouldShowEmergencyReportPrompt(circleState, dismissedEmergencyUntil)
    ) {
      setState({ view: "S-18" });
    }
  }, [state.view, circleState, dismissedEmergencyUntil]);

  // Polling state setiap 30 detik selama S-07/S-08 terbuka & tab terlihat (Bagian 11.2)
  useEffect(() => {
    if (state.view !== "S-07" && state.view !== "S-08") return;
    const timer = setInterval(() => {
      if (
        typeof document === "undefined" ||
        document.visibilityState === "visible"
      ) {
        void loadFullCircleState();
      }
    }, 30_000);
    return () => clearInterval(timer);
  }, [state.view, loadFullCircleState]);

  const openInviteScreen = useCallback(
    async (circleName: string) => {
      const invite = await fetchCircleInvite();
      if (invite) {
        setState({ view: "S-03", circleName, invite });
        return;
      }
      await loadFullCircleState();
      setState({ view: "S-07" });
    },
    [loadFullCircleState],
  );

  const handleCreated = useCallback(
    async (payload: {
      circle: { id: string; name: string; code: string };
      member: { id: string; nickname: string; role: "admin" };
    }) => {
      const perm = await detectGeolocationPermission();
      if (perm === "granted") {
        await openInviteScreen(payload.circle.name);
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
        await loadFullCircleState();
        setState({
          view: "S-07",
          joinedNotice: `Anda sudah bergabung di ${me.circle.name}.`,
        });
      } else {
        setState({
          view: "S-06",
          nextAfterLocation: "S-07",
          circle: me.circle,
          member: me.member,
        });
      }
    },
    [loadFullCircleState],
  );

  if (state.view === "loading") {
    return (
      <div className="mx-auto max-w-lg py-10 text-center text-sm font-semibold text-muted-foreground">
        Memuat Lingkar Keluarga...
      </div>
    );
  }

  if (state.view === "S-01") {
    return (
      <CircleHomeScreen
        onStartCreate={() => setState({ view: "S-02" })}
        onStartJoin={() => setState({ view: "S-04", initialCode: "" })}
        onOpenRiskCheck={() => setState({ view: "S-19", returnTo: "S-01" })}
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
        onContinue={async () => {
          if (inviteMode && typeof window !== "undefined") {
            window.location.href = "/?tab=keluarga";
            return;
          }
          await loadFullCircleState();
          setState({ view: "S-07" });
        }}
      />
    );
  }

  if (state.view === "S-04") {
    return (
      <CircleJoinScreen
        initialCode={state.initialCode}
        onBack={inviteMode ? undefined : () => setState({ view: "S-01" })}
        onJoined={(data) =>
          handleApproved({
            state: "active",
            circle: data.circle,
            member: data.member,
          })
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
        onDone={async (granted) => {
          setLocationDenied(!granted);
          if (state.nextAfterLocation === "S-03") {
            await openInviteScreen(state.circle.name);
          } else {
            if (inviteMode && typeof window !== "undefined") {
              window.location.href = "/?tab=keluarga";
              return;
            }
            await loadFullCircleState();
            setState({
              view: "S-07",
              joinedNotice: `Anda sudah bergabung di ${state.circle.name}.`,
            });
          }
        }}
      />
    );
  }

  if (state.view === "S-17") {
    return (
      <CircleRecommendationScreen
        volcanoName={state.volcanoName}
        recommendation={state.recommendation}
        onBack={() => {
          if (state.returnTo === "S-08" && state.memberId) {
            setState({ view: "S-08", memberId: state.memberId });
          } else if (state.returnTo === "S-18") {
            setState({ view: "S-18" });
          } else {
            setState({ view: "S-07" });
          }
        }}
      />
    );
  }

  if (state.view === "S-18" && circleState) {
    const emergencyRec =
      circleState.members.find((m) => m.risk_profile?.recommendation)
        ?.risk_profile?.recommendation ??
      circleState.fixed_pins.find((p) => p.risk_profile?.recommendation)
        ?.risk_profile?.recommendation ??
      null;

    return (
      <CircleEmergencyReportScreen
        state={circleState}
        onSubmitted={async (notice) => {
          if (circleState.emergency.until) {
            setDismissedEmergencyUntil(circleState.emergency.until);
          }
          await loadFullCircleState();
          setState({ view: "S-07", joinedNotice: notice });
        }}
        onOpenRecommendation={
          emergencyRec
            ? () =>
                setState({
                  view: "S-17",
                  volcanoName:
                    circleState.emergency.volcano_name ?? "Gunung Api",
                  recommendation: emergencyRec,
                  returnTo: "S-18",
                })
            : undefined
        }
        onLater={() => {
          setDismissedEmergencyUntil(
            circleState.emergency.until ?? "dismissed",
          );
          setState({ view: "S-07" });
        }}
      />
    );
  }

  if (state.view === "S-09" && circleState) {
    return (
      <CircleCheckinScreen
        fixedPins={circleState.fixed_pins}
        locationDenied={locationDenied}
        onLocationDeniedChange={setLocationDenied}
        onAddFixedPin={() => setState({ view: "S-13", returnTo: "S-09" })}
        onBack={() => setState({ view: "S-07" })}
        onSuccess={async (notice) => {
          await loadFullCircleState();
          setState({ view: "S-07", joinedNotice: notice });
        }}
      />
    );
  }

  if (state.view === "S-12" && circleState) {
    return (
      <div className="space-y-3">
        {state.notice && (
          <div
            role="status"
            className="mx-auto flex max-w-xl items-center gap-2 rounded-2xl bg-safe/10 px-4 py-3 text-sm font-bold text-safe"
          >
            <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
            <span>{state.notice}</span>
          </div>
        )}
        <CircleFixedPinsScreen
          fixedPins={circleState.fixed_pins}
          onBack={() => setState({ view: "S-07" })}
          onAddPin={() => setState({ view: "S-13", returnTo: "S-12" })}
          onEditPin={(pin) =>
            setState({ view: "S-13", pinId: pin.id, returnTo: "S-12" })
          }
        />
      </div>
    );
  }

  if (state.view === "S-13" && circleState) {
    const editingPin = state.pinId
      ? circleState.fixed_pins.find((p) => p.id === state.pinId) ?? null
      : null;
    const returnView = state.returnTo ?? "S-12";
    return (
      <CircleFixedPinFormScreen
        pin={editingPin}
        onBack={() =>
          setState(returnView === "S-09" ? { view: "S-09" } : { view: "S-12" })
        }
        onSaved={async (notice) => {
          await loadFullCircleState();
          setState(
            returnView === "S-09"
              ? { view: "S-09" }
              : { view: "S-12", notice },
          );
        }}
        onDeleted={async (notice) => {
          await loadFullCircleState();
          setState({ view: "S-12", notice });
        }}
      />
    );
  }

  if (state.view === "S-16") {
    return (
      <CircleShareSummaryScreen onBack={() => setState({ view: "S-07" })} />
    );
  }

  if (state.view === "S-14" && circleState) {
    const returnTo = state.returnTo ?? "S-07";
    return (
      <CircleJoinRequestsScreen
        requests={circleState.pending_requests ?? []}
        myNickname={circleState.me.nickname}
        onBack={() =>
          setState(returnTo === "S-15" ? { view: "S-15" } : { view: "S-07" })
        }
        onChanged={async (notice) => {
          await loadFullCircleState();
          setState(
            returnTo === "S-15"
              ? { view: "S-15", notice }
              : { view: "S-07", joinedNotice: notice },
          );
        }}
      />
    );
  }

  if (state.view === "S-15" && circleState) {
    return (
      <div className="space-y-3">
        {state.notice && (
          <div
            role="status"
            className="mx-auto flex max-w-xl items-center gap-2 rounded-2xl bg-safe/10 px-4 py-3 text-sm font-bold text-safe"
          >
            <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
            <span>{state.notice}</span>
          </div>
        )}
        <CircleSettingsScreen
          state={circleState}
          onBack={() => setState({ view: "S-07" })}
          onOpenInvite={() => openInviteScreen(circleState.circle.name)}
          onOpenJoinRequests={() =>
            setState({ view: "S-14", returnTo: "S-15" })
          }
          onRefresh={async (notice) => {
            await loadFullCircleState();
            setState({ view: "S-15", notice: notice ?? null });
          }}
          onLeftOrDissolved={async (message) => {
            await circleOfflineStore.clearAll();
            setPendingOutboxCount(0);
            setCircleState(null);
            setState({ view: "S-20", message });
          }}
        />
      </div>
    );
  }

  if (state.view === "S-10" && circleState) {
    return (
      <CircleSafetyStatusScreen
        members={circleState.members}
        meId={circleState.me.id}
        initialMemberId={state.initialMemberId}
        onBack={() => setState({ view: "S-07" })}
        onSuccess={async (notice) => {
          await loadFullCircleState();
          setState({ view: "S-07", joinedNotice: notice });
        }}
      />
    );
  }

  if (state.view === "S-11" && circleState) {
    return (
      <CircleWithMemberScreen
        members={circleState.members}
        meId={circleState.me.id}
        meNickname={circleState.me.nickname}
        initialSelectedMemberId={state.initialSelectedMemberId}
        onBack={() => setState({ view: "S-07" })}
        onSuccess={async (notice) => {
          await loadFullCircleState();
          setState({ view: "S-07", joinedNotice: notice });
        }}
      />
    );
  }

  if (state.view === "S-19") {
    return (
      <CirclePointSimScreen
        onBack={() =>
          setState(state.returnTo === "S-07" ? { view: "S-07" } : { view: "S-01" })
        }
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

  if (state.view === "S-08" && circleState) {
    const selectedMember = circleState.members.find(
      (m) => m.id === state.memberId,
    );
    if (selectedMember) {
      return (
        <CircleMemberDetailScreen
          member={selectedMember}
          isMe={selectedMember.id === circleState.me.id}
          onBack={() => setState({ view: "S-07" })}
          onOpenRecommendation={(volcanoName, rec) =>
            setState({
              view: "S-17",
              volcanoName,
              recommendation: rec,
              returnTo: "S-08",
              memberId: selectedMember.id,
            })
          }
          onOpenSafetyStatus={(memberId) =>
            setState({ view: "S-10", initialMemberId: memberId })
          }
          onOpenWithMember={(memberId) =>
            setState({ view: "S-11", initialSelectedMemberId: memberId })
          }
        />
      );
    }
  }

  // S-07: Peta Lingkar Bersama & Daftar Anggota
  if (!circleState) {
    return (
      <div className="mx-auto max-w-lg py-10 text-center text-sm font-semibold text-muted-foreground">
        Memuat peta &amp; daftar anggota keluarga...
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {state.view === "S-07" && state.joinedNotice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl bg-safe/10 px-4 py-3 text-sm font-bold text-safe"
        >
          <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          <span>{state.joinedNotice}</span>
        </div>
      )}

      <CircleMainMapScreen
        state={circleState}
        offline={offline}
        lastSavedTimeStr={lastSavedTimeStr}
        pendingOutboxCount={pendingOutboxCount}
        locationDenied={locationDenied}
        refreshing={refreshingState}
        onRefresh={loadFullCircleState}
        onSelectMember={(member: CircleMemberStateDto) =>
          setState({ view: "S-08", memberId: member.id })
        }
        onOpenInvite={() => openInviteScreen(circleState.circle.name)}
        onOpenRecommendation={(volcanoName, rec) => {
          if (!rec) return;
          setState({
            view: "S-17",
            volcanoName,
            recommendation: rec,
            returnTo: "S-07",
          });
        }}
        onOpenPointSim={() => setState({ view: "S-19", returnTo: "S-07" })}
        onOpenCheckin={() => setState({ view: "S-09" })}
        onOpenSafetyStatus={() => setState({ view: "S-10" })}
        onOpenWithMember={() => setState({ view: "S-11" })}
        onOpenFixedPins={() => setState({ view: "S-12" })}
        onOpenShareSummary={() => setState({ view: "S-16" })}
        onOpenJoinRequests={() => setState({ view: "S-14", returnTo: "S-07" })}
        onOpenSettings={() => setState({ view: "S-15" })}
      />
    </div>
  );
}
