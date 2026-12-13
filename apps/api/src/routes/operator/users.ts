import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import {
  isProductionCookieMode,
  requireAdmin,
  type VulkasSessionVariables,
} from "../../middleware";
import {
  createOperatorSessionMiddleware,
  type OperatorRoutesOptions,
} from "./auth";
import {
  hashOperatorPassword,
  OPERATOR_PASSWORD_MAX,
  OPERATOR_PASSWORD_MIN,
} from "./password";
import {
  createPrismaOperatorAuthStore,
  toPublicOperatorUser,
} from "./store";

const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,32}$/;

const createUserSchema = z
  .object({
    username: z
      .string()
      .trim()
      .regex(
        USERNAME_RE,
        "Username harus 3–32 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).",
      ),
    display_name: z
      .string()
      .trim()
      .min(1, "Nama tampilan wajib diisi.")
      .max(80, "Nama tampilan maksimal 80 karakter."),
    role: z.enum(["admin", "operator", "instansi"]),
    agency_id: z.string().trim().min(1).max(64).optional(),
    password: z
      .string()
      .min(
        OPERATOR_PASSWORD_MIN,
        `Kata sandi minimal ${OPERATOR_PASSWORD_MIN} karakter.`,
      )
      .max(
        OPERATOR_PASSWORD_MAX,
        `Kata sandi maksimal ${OPERATOR_PASSWORD_MAX} karakter.`,
      ),
  })
  .strict();

const patchUserSchema = z
  .object({
    display_name: z.string().trim().min(1).max(80).optional(),
    role: z.enum(["admin", "operator"]).optional(),
    disabled: z.boolean().optional(),
    password: z
      .string()
      .min(
        OPERATOR_PASSWORD_MIN,
        `Kata sandi minimal ${OPERATOR_PASSWORD_MIN} karakter.`,
      )
      .max(
        OPERATOR_PASSWORD_MAX,
        `Kata sandi maksimal ${OPERATOR_PASSWORD_MAX} karakter.`,
      )
      .optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.display_name !== undefined ||
      data.role !== undefined ||
      data.disabled !== undefined ||
      data.password !== undefined,
    { message: "Minimal satu field perubahan wajib diisi." },
  );

export function createOperatorUsersRoutes(options: OperatorRoutesOptions = {}) {
  const store = options.store ?? createPrismaOperatorAuthStore();
  const isProd = options.isProd ?? isProductionCookieMode();
  const now = options.now ?? (() => Date.now());

  const router = new Hono<{
    Variables: Partial<VulkasSessionVariables> & {
      operatorTokenHash?: Buffer | null;
    };
  }>();

  router.use(
    "*",
    createOperatorSessionMiddleware({ ...options, store, isProd, now }),
  );
  router.use("*", requireAdmin());

  router.get("/", async (c) => {
    const operators = await store.listOperators();
    return c.json({
      users: operators.map(toPublicOperatorUser),
    });
  });

  router.post(
    "/",
    zValidator("json", createUserSchema, (result, c) => {
      if (!result.success) {
        const firstMsg =
          result.error.issues[0]?.message ?? "Data akun operator tidak valid.";
        return c.json({ error: "VALIDATION_ERROR", message: firstMsg }, 400);
      }
    }),
    async (c) => {
      const actor = c.get("operator")!;
      const body = c.req.valid("json");
      if (body.role === "instansi" && !(await store.hasAgencyTasks?.())) {
        return c.json({error:"MIGRATION_REQUIRED",message:"Migrasi database penugasan instansi belum diterapkan."}, 503);
      }
      if (body.role === "instansi" ? !body.agency_id || !await store.isActiveAgency?.(body.agency_id) : !!body.agency_id) {
        return c.json({ error: "INVALID_AGENCY", message: "Pilih instansi aktif hanya untuk akun instansi." }, 400);
      }
      const normalizedUsername = body.username.toLowerCase();

      const existing = await store.findByUsername(normalizedUsername);
      if (existing) {
        return c.json(
          {
            error: "USERNAME_TAKEN",
            message: `Nama pengguna '${normalizedUsername}' sudah digunakan.`,
          },
          409,
        );
      }

      const passwordHash = await hashOperatorPassword(body.password);
      const created = await store.createOperator({
        username: normalizedUsername,
        displayName: body.display_name,
        passwordHash,
        role: body.role,
        agencyId: body.agency_id,
      });

      await store.writeAuditLog({
        operatorId: actor.id,
        action: "operator_created",
        target: created.id,
        detail: {
          username: created.username,
          role: created.role,
          agency_id: body.agency_id,
        },
        at: new Date(now()),
      });

      return c.json({ user: toPublicOperatorUser(created) }, 201);
    },
  );

  router.patch(
    "/:id",
    zValidator("json", patchUserSchema, (result, c) => {
      if (!result.success) {
        const firstMsg =
          result.error.issues[0]?.message ?? "Data pembaruan akun tidak valid.";
        return c.json({ error: "VALIDATION_ERROR", message: firstMsg }, 400);
      }
    }),
    async (c) => {
      const actor = c.get("operator")!;
      const targetId = c.req.param("id");
      const body = c.req.valid("json");

      const target = await store.findById(targetId);
      if (!target) {
        return c.json(
          {
            error: "USER_NOT_FOUND",
            message: "Akun operator tidak ditemukan.",
          },
          404,
        );
      }

      if (target.role === "instansi" && body.role !== undefined) {
        return c.json({ error: "FIXED_AGENCY", message: "Akun instansi tidak bisa dialihkan ke peran internal." }, 409);
      }

      // Larangan mengubah role atau status aktif diri sendiri (409 SELF_CHANGE)
      if (
        target.id === actor.id &&
        (body.role !== undefined || body.disabled !== undefined)
      ) {
        return c.json(
          {
            error: "SELF_CHANGE",
            message:
              "Admin tidak dapat mengubah peran atau menonaktifkan akun dirinya sendiri.",
          },
          409,
        );
      }

      // R-LAST-ADMIN: admin aktif terakhir tidak boleh diturunkan atau dinonaktifkan
      const isTargetActiveAdmin =
        target.role === "admin" && target.disabledAt === null;
      const wouldDemote = body.role === "operator";
      const wouldDisable = body.disabled === true;

      if (isTargetActiveAdmin && (wouldDemote || wouldDisable)) {
        const activeAdmins = await store.countActiveAdmins();
        if (activeAdmins <= 1) {
          return c.json(
            {
              error: "LAST_ADMIN",
              message:
                "Admin aktif terakhir tidak dapat dinonaktifkan atau diturunkan perannya.",
            },
            409,
          );
        }
      }

      const nowDate = new Date(now());
      const passwordHash =
        body.password !== undefined
          ? await hashOperatorPassword(body.password)
          : undefined;

      const disabledAt =
        body.disabled === undefined
          ? undefined
          : body.disabled
            ? nowDate
            : null;

      // Menonaktifkan akun atau mereset kata sandi otomatis mencabut seluruh sesi aktifnya
      const shouldRevokeSessions =
        body.disabled === true || body.password !== undefined;

      const updated = await store.updateOperator(
        target.id,
        {
          displayName: body.display_name,
          role: body.role,
          passwordHash,
          disabledAt,
        },
        shouldRevokeSessions ? nowDate : undefined,
      );

      if (!updated) {
        return c.json(
          {
            error: "USER_NOT_FOUND",
            message: "Akun operator tidak ditemukan.",
          },
          404,
        );
      }

      await store.writeAuditLog({
        operatorId: actor.id,
        action: "operator_updated",
        target: updated.id,
        detail: {
          ...(body.role !== undefined ? { role: body.role } : {}),
          ...(body.disabled !== undefined ? { disabled: body.disabled } : {}),
          ...(body.password !== undefined ? { password_reset: true } : {}),
          ...(body.display_name !== undefined ? { display_name_changed: true } : {}),
          sessions_revoked: shouldRevokeSessions,
        },
        at: nowDate,
      });

      return c.json({ user: toPublicOperatorUser(updated) });
    },
  );

  return router;
}
