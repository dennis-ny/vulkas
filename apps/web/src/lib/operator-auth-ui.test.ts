import { expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildOperatorLoginUrl, sanitizeNextPath } from "./operator-radar";

it("S-01: sanitizeNextPath menolak open-redirect dan mencegah loop ke /operator/masuk", () => {
  expect(sanitizeNextPath("/operator?tab=radar")).toBe("/operator?tab=radar");
  expect(sanitizeNextPath("/operator")).toBe("/operator");
  expect(sanitizeNextPath("https://evil.example/steal")).toBe("/operator");
  expect(sanitizeNextPath("//evil.example/steal")).toBe("/operator");
  expect(sanitizeNextPath("/\\evil.example")).toBe("/operator");
  expect(sanitizeNextPath("/%2f/evil.example")).toBe("/operator");
  expect(sanitizeNextPath("javascript:alert(1)")).toBe("/operator");
  expect(sanitizeNextPath("/operator/masuk?next=/operator")).toBe("/operator");
  expect(sanitizeNextPath("")).toBe("/operator");
  expect(buildOperatorLoginUrl("/operator?tab=radar")).toBe(
    "/operator/masuk?next=%2Foperator%3Ftab%3Dradar",
  );
});

it("S-11: Kelola Operator khusus admin dan melindungi akun sendiri", () => {
  const usersSrc = readFileSync(
    join(import.meta.dir, "../components/operator/OperatorUsersView.tsx"),
    "utf8",
  );
  expect(usersSrc).toContain("Hanya admin yang bisa membuka halaman ini.");
  expect(usersSrc).toContain("isSelf");
  expect(usersSrc).toContain("Minta admin lain melakukan ini.");
});
