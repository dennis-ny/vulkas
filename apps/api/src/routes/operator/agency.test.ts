import { expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { app } from "../../app";
import { prisma } from "../../db";
import { activeLoads, participants, transitions } from "../../pic/agency-tasks";
import { hashOperatorPassword } from "./password";

it("memisahkan instansi dan mencegah penyelesaian sebelum diterima", () => {
  const { ids } = participants({
    primaryAgencyId: "a",
    supportAgencyIds: ["b", "a"],
    pointOwners: [null, "c"],
    extraActions: [{ agency_id: "d", text: "Uji" }],
  });
  expect([...ids]).toEqual(["a", "b", "c", "d"]);
  expect(transitions.pending).not.toContain("completed");
  expect(transitions.completed).toEqual([]);
  expect(transitions.returned).toEqual([]);
});

// Run only against a disposable loopback database with the migrations applied.
const isolated =
  process.env.DATABASE_URL ===
  "postgresql://postgres@127.0.0.1:55439/instansi_test";
it.skipIf(!isolated)(
  "akun instansi, isolasi, kapasitas, audit, dan penggantian versi",
  async () => {
    const tag = randomUUID().slice(0, 8);
    const password = randomUUID() + "Z9!";
    const ids = ["a", "b", "c"].map((x) => x + tag);
    const recId = "VAR-" + tag.toUpperCase();
    const admin = "admin" + tag;
    const call = (path: string, cookie = "", body?: object) =>
      app.request("/api/" + path, {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
          Origin:
            process.env.APP_ORIGIN?.split(",")[0] || "http://localhost:4321",
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    async function login(username: string) {
      const res = await call("operator/auth/login", "", { username, password });
      expect(res.status).toBe(200);
      return res.headers.get("set-cookie")!.split(";")[0]!;
    }
    await prisma.operator.create({
      data: {
        username: admin,
        displayName: admin,
        role: "admin",
        passwordHash: await hashOperatorPassword(password),
      },
    });
    const root = await login(admin);
    const cookies: string[] = [];
    for (const id of ids) {
      await prisma.agency.create({
        data: { id, name: id, role: "Uji", keywords: [], maxCapacity: 2 },
      });
      const result = await call("operator/users", root, {
        username: id,
        display_name: id,
        password,
        role: "instansi",
        agency_id: id,
      });
      expect(result.status).toBe(201);
      cookies.push(await login(id));
    }
    const [primary, support, other] = cookies;
    const colleague = "second" + tag;
    const account = {
      username: colleague,
      display_name: colleague,
      password,
      role: "instansi",
    };
    expect((await call("operator/users", root, account)).status).toBe(400);
    expect(
      (await call("operator/users", root, { ...account, agency_id: ids[0] }))
        .status,
    ).toBe(201);
    const second = await login(colleague);
    const endpoint = "operator/agency-tasks";
    expect((await call(endpoint)).status).toBe(401);
    expect((await call(endpoint, root)).status).toBe(403);
    for (const path of [
      "operator/users",
      "operator/recommendations",
      "operator/radar/overview",
      "events/operator",
      "operator/export.csv",
    ]) {
      expect((await call(path, primary)).status).toBe(403);
    }
    const key = { recommendationId: recId };
    await prisma.recommendation.create({
      data: {
        id: recId,
        category: "VAR",
        sourceRef: recId,
        title: "Uji",
        location: "Contoh",
        officialStatus: "Level I",
        publishedAt: new Date(),
        fetchedAt: new Date(),
        priority: "Rendah",
        contentHash: tag,
        recommendationText: "Uji",
        recommendationPts: ["Satu", "Dua"],
        assignment: {
          create: {
            origin: "rules",
            primaryAgencyId: ids[0]!,
            supportAgencyIds: [ids[1]!],
            pointOwners: ids.slice(0, 2),
            priority: "Rendah",
            slaTarget: "Rutin",
            basedOnHash: tag,
          },
        },
      },
    });
    async function inbox(cookie: string) {
      const res = await call(endpoint, cookie);
      expect(res.status).toBe(200);
      return (
        (await res.json()) as { items: { status: string; actions: string[] }[] }
      ).items;
    }
    const act = (cookie: string, status: string, note = "", version = 1) =>
      call(endpoint + "/" + recId, cookie, { status, note, version });
    expect(await inbox(primary!)).toHaveLength(0);
    await prisma.assignment.update({
      where: key,
      data: { status: "approved" },
    });
    expect((await inbox(primary!))[0]?.actions).toEqual(["Satu"]);
    expect((await inbox(support!))[0]?.actions).toEqual(["Dua"]);
    expect(await inbox(other!)).toHaveLength(0);
    expect((await act(other!, "accepted")).status).toBe(404);
    expect((await act(primary!, "returned")).status).toBe(400);
    expect((await act(primary!, "completed", "x")).status).toBe(409);
    const attempts = await Promise.all([
      act(primary!, "accepted"),
      act(second, "accepted"),
    ]);
    expect(attempts.map((x) => x.status).sort()).toEqual([200, 409]);
    expect((await act(support!, "accepted")).status).toBe(200);
    expect(await activeLoads(prisma, ids[1])).toHaveLength(1);
    expect((await inbox(second))[0]?.status).toBe("accepted");
    const detail = await call("operator/recommendations/" + recId, root);
    expect(detail.status).toBe(200);
    const progress = (
      (await detail.json()) as { agency_progress: { status: string }[] }
    ).agency_progress;
    expect(progress.map((row) => row.status)).toEqual(["accepted", "accepted"]);
    const workload = await call("operator/workload", root);
    expect(workload.status).toBe(200);
    const loads = (
      (await workload.json()) as {
        items: { agency_id: string; active_count: number }[];
      }
    ).items;
    expect(loads.find((row) => row.agency_id === ids[1])?.active_count).toBe(1);
    expect((await act(support!, "in_progress", "Uji")).status).toBe(200);
    expect((await act(support!, "completed", "Selesai")).status).toBe(200);
    expect(await activeLoads(prisma, ids[1])).toHaveLength(0);
    expect(await activeLoads(prisma, ids[0])).toHaveLength(1);
    expect((await inbox(primary!))[0]?.status).toBe("accepted");
    expect(
      await prisma.auditLog.count({
        where: { target: recId, action: "agency_task" },
      }),
    ).toBe(4);
    await prisma.assignment.update({ where: key, data: { version: 2 } });
    expect((await act(primary!, "completed", "lama")).status).toBe(409);
    expect(await activeLoads(prisma, ids[0])).toHaveLength(0);
    expect((await act(primary!, "returned", "Perlu koreksi", 2)).status).toBe(
      200,
    );
    expect((await inbox(primary!))[0]?.status).toBe("returned");
    expect((await inbox(support!))[0]?.status).toBe("pending");
    await prisma.agency.update({
      where: { id: ids[0] },
      data: { active: false },
    });
    expect((await call(endpoint, primary)).status).toBe(403);
    expect((await call("operator/auth/logout", primary, {})).status).toBe(204);
    expect((await call(endpoint, primary)).status).toBe(401);
  },
  30000,
);
