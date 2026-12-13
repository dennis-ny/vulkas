import { app } from "./app";
import { createLlmClient } from "./llm";
import { createMagmaSyncWorker } from "./worker";

const port = Number(process.env.PORT ?? 3000);

if (process.env.PROPOSAL_WORKER === "true") {
  const worker = createMagmaSyncWorker({ llmClient: createLlmClient() });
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

export default { port, idleTimeout: 60, fetch: app.fetch };
