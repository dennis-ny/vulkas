import { app } from "./app";
import { createLlmClient } from "./llm";
import {
  createLiveMagmaSyncDataProvider,
  createMagmaSyncWorker,
} from "./worker";

const port = Number(process.env.PORT ?? 3000);

const enableMagmaSync = process.env.MAGMA_SYNC_WORKER === "true";
const enableProposalWorker = process.env.PROPOSAL_WORKER === "true";

if (enableMagmaSync || enableProposalWorker) {
  const worker = createMagmaSyncWorker({
    provider: createLiveMagmaSyncDataProvider(),
    llmClient: createLlmClient(),
  });

  if (enableMagmaSync) {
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
