import { expect, it } from "bun:test";
import { createLiveRecommendationFilter } from "./live-recommendations";

it("menutup data lama dan mencocokkan ID serta waktu penerimaan MAGMA", () => {
  const filter = createLiveRecommendationFilter();
  expect(filter.where()).toEqual({ AND: { id: { in: [] } } });
  const first = new Date(1000);
  const next = new Date(2000);
  filter.record("VAR-SMR", first);
  filter.record("VAR-MER", first);
  filter.record("VAR-SMR", next);
  expect(filter.where()).toEqual({
    AND: { OR: [
      { id: { in: ["VAR-SMR"] }, fetchedAt: next },
      { id: { in: ["VAR-MER"] }, fetchedAt: first },
    ] },
  });
});
