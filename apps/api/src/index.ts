import { app } from "./app";
import { getSseBroadcastHub } from "./events";
import { createLlmClient } from "./llm";
import {
  attachCircleEmergencyListener,
  createGeohazardPurgeScheduler,
  createHistoryPurgeScheduler,
  createInactiveMemberPurgeScheduler,
  createJoinRequestCleanupScheduler,
} from "./routes/circles";
import {
  createLiveMagmaSyncDataProvider,
  createMagmaSyncWorker,
} from "./worker";

const port = Number(process.env.PORT ?? 3000);

// Scheduler retensi & privasi Lingkar Aman Keluarga (J5, J6, J7, J8)
createHistoryPurgeScheduler().start();
createJoinRequestCleanupScheduler().start();
createInactiveMemberPurgeScheduler().start();
createGeohazardPurgeScheduler().start();

const enableMagmaSync = process.env.MAGMA_SYNC_WORKER === "true";
const enableProposalWorker = process.env.PROPOSAL_WORKER === "true";

if (enableMagmaSync || enableProposalWorker) {
  const worker = createMagmaSyncWorker({
    provider: createLiveMagmaSyncDataProvider(),
    llmClient: createLlmClient(),
  });

  if (enableMagmaSync) {
    const hub = getSseBroadcastHub();
    worker.onEvent((event) => {
      if (event.type === "new_ven") {
        hub.broadcastToOperators("volcano_level_changed", {
          volcano_code: event.volcanoCode,
          reason: "new_ven",
        });
      } else if (event.type === "volcano_status_escalated" || event.type === "volcano_status_lowered") {
        hub.broadcastToOperators("volcano_level_changed", {
          volcano_code: event.volcanoCode,
          reason: "level_changed",
        });
      }
    });
    attachCircleEmergencyListener(worker);
    console.log("[worker] MAGMA sync worker aktif (MAGMA_SYNC_WORKER=true)");
    void worker.start().catch((err) => {
      console.error(
        "[worker] magma sync start error:",
        err instanceof Error ? err.message : String(err),
      );
    });
  }

  if (enableProposalWorker) {
    console.log("[worker] proposal worker aktif");
    const run = async () => {
      try {
        const s = await worker.processProposals();
        console.log("[worker] processProposals:", JSON.stringify(s));
      } catch (err) {
        console.error(
          "[worker] processProposals error:",
          err instanceof Error ? err.message : String(err),
        );
      }
    };
    void run();
    setInterval(run, 60_000);
  }
}

export default { port, idleTimeout: 60, fetch: app.fetch };
