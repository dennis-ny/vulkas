import { Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { MagmaError } from "../magma";
import {
  createVolcano3dService,
  type Volcano3dService,
} from "./service";
import { HttpError, pathParam, validateCode, validateDateRange } from "./validate";

export function createVolcano3dRoutes(
  service: Volcano3dService = createVolcano3dService(),
): Hono {
  const router = new Hono();

  router.onError((err, c) => {
    if (err instanceof HttpError) {
      return c.json(
        { error: err.message },
        err.status as ContentfulStatusCode,
      );
    }
    if (err instanceof MagmaError) {
      if (err.code === "NOT_FOUND") {
        return c.json({ error: err.message }, 404);
      }
      if (err.code === "BAD_REQUEST") {
        return c.json({ error: err.message }, 400);
      }
      return c.json({ error: err.message }, 502);
    }
    return c.json({ error: "Terjadi kesalahan internal server" }, 500);
  });

  router.get("/status", async (c) => {
    const status = await service.getStatus();
    return c.json(status);
  });

  router.get("/volcanoes", async (c) => {
    const result = await service.getVolcanoes();
    return c.json(result);
  });

  router.get("/volcano/:code", async (c) => {
    const code = validateCode(pathParam(c.req.param("code")));
    const result = await service.getVolcanoDetail(code);
    return c.json(result);
  });

  router.get("/history/:code", async (c) => {
    const code = validateCode(pathParam(c.req.param("code")));
    const { startDate, endDate } = validateDateRange(
      c.req.query("start_date"),
      c.req.query("end_date"),
    );
    const result = await service.getHistory(code, startDate, endDate);
    return c.json(result);
  });

  return router;
}
