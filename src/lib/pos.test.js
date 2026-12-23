import { describe, expect, it } from "vitest";
import { allocateFefoStock, validateSaleDiscount } from "./pos.js";

const inventory = [
  { id: "later", medicineId: "med-1", expiry: "2027-06-01", qty: 4, cost: 30, minPrice: 45, price: 100, maxDiscountPct: 10 },
  { id: "earlier", medicineId: "med-1", expiry: "2027-01-01", qty: 2, cost: 20, minPrice: 40, price: 100, maxDiscountPct: 10 },
  { id: "expired", medicineId: "med-1", expiry: "2025-01-01", qty: 12, cost: 5, minPrice: 10, price: 100, maxDiscountPct: 10 },
  { id: "recalled", medicineId: "med-1", expiry: "2027-02-01", qty: 12, cost: 5, minPrice: 10, price: 100, maxDiscountPct: 10, recalled: true },
  { id: "invalid-date", medicineId: "med-1", expiry: "2027-99-99", qty: 12, cost: 5, minPrice: 10, price: 100, maxDiscountPct: 10 },
];

describe("FEFO checkout allocation", () => {
  it("allocates each requested unit once, earliest eligible expiry first", () => {
    const allocation = allocateFefoStock(
      inventory,
      [{ key: "med-1", brand: "Medicine", dosage: "Tablets", qty: 3, unitPrice: 100 }],
      "2026-12-23"
    );

    expect(allocation.inventory.map(({ id, qty }) => [id, qty])).toEqual([
      ["later", 3],
      ["earlier", 0],
      ["expired", 12],
      ["recalled", 12],
      ["invalid-date", 12],
    ]);
    expect(allocation.lines[0].batches.map(({ batchId, qty }) => [batchId, qty]))
      .toEqual([["earlier", 2], ["later", 1]]);
    expect(allocation.cogs).toBe(70);
    expect(allocation.minimumSaleTotal).toBe(125);
    expect(allocation.maximumBatchDiscount).toBe(30);
  });

  it("rejects a checkout if only expired or recalled stock could satisfy it", () => {
    expect(() => allocateFefoStock(
      inventory,
      [{ key: "med-1", qty: 7, unitPrice: 100 }],
      "2026-12-23"
    )).toThrow(/Insufficient unexpired stock/);
  });

  it("rejects stale cart prices instead of charging an outdated price", () => {
    expect(() => allocateFefoStock(
      inventory,
      [{ key: "med-1", brand: "Medicine", qty: 1, unitPrice: 90 }],
      "2026-12-23"
    )).toThrow(/price changed/);
  });

  it("applies both role discount caps and allocated batch minimum prices", () => {
    const allocation = allocateFefoStock(
      inventory,
      [{ key: "med-1", brand: "Medicine", qty: 3, unitPrice: 100 }],
      "2026-12-23"
    );

    expect(validateSaleDiscount(300, 30, 15, allocation)).toBe(270);
    expect(() => validateSaleDiscount(300, 31, 15, allocation)).toThrow(/permitted maximum/);
    expect(() => validateSaleDiscount(
      300,
      176,
      100,
      { ...allocation, maximumBatchDiscount: 200 }
    )).toThrow(/minimum batch price/);
  });
});
