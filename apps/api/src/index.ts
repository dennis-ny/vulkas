import { app } from "./app";
import { createLlmClient } from "./llm";
import { createMagmaSyncWorker } from "./worker";

const port = Number(process.env.PORT ?? 3000);

const proposalsEnabled = process.env.PROPOSAL_WORKER === "true";
const worker = createMagmaSyncWorker({
  llmClient: proposalsEnabled ? createLlmClient() : null,
});

async function startWorker() {
  await worker.startSync();
  if (!proposalsEnabled) return;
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
  await run();
  setInterval(run, 60_000);
}

void startWorker().catch(() => {
  console.error("[worker] gagal memulai sinkronisasi MAGMA");
});

export default { port, idleTimeout: 60, fetch: app.fetch };
