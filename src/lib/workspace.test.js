import { describe, expect, it } from "vitest";
import { normalizeWorkspacePayload, workspaceForStorage } from "./workspace.js";

const validWorkspace = () => ({
  pharmacyId: "legacy-pharmacy",
  settings: { name: "Legacy Pharmacy" },
  users: [{ username: "admin", password: "plain-text-secret" }],
  inventory: [],
  salesHistory: [],
  receiveHistory: [],
  stockTakeHistory: [],
  expenses: [],
  transferHistory: [],
});

describe("workspace backup migration", () => {
  it("removes legacy user credentials before cloud storage", () => {
    const migrated = normalizeWorkspacePayload(validWorkspace());

    expect(migrated).not.toHaveProperty("users");
    expect(migrated.schemaVersion).toBe(1);
    expect(JSON.stringify(migrated)).not.toContain("plain-text-secret");
  });

  it("rejects incomplete or non-object backups", () => {
    expect(() => normalizeWorkspacePayload(null)).toThrow(/workspace object/);
    expect(() => normalizeWorkspacePayload({ ...validWorkspace(), inventory: {} }))
      .toThrow(/inventory list/);
    expect(() => normalizeWorkspacePayload({ ...validWorkspace(), schemaVersion: 99 }))
      .toThrow(/Unsupported workspace backup version/);
  });

  it("binds an imported workspace to the signed-in pharmacy", () => {
    const migrated = workspaceForStorage(validWorkspace(), "cloud-pharmacy");

    expect(migrated.pharmacyId).toBe("cloud-pharmacy");
    expect(migrated).not.toHaveProperty("users");
  });
});
