import { app } from "./app";

const port = Number(process.env.PORT ?? 3000);

export default {
  port,
  idleTimeout: 60,
  fetch: app.fetch,
};
