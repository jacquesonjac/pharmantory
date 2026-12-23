export function normalizeWorkspacePayload(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("The backup must contain a pharmacy workspace object.");
  }
  if (value.schemaVersion !== undefined && value.schemaVersion !== 1) {
    throw new Error(`Unsupported workspace backup version: ${value.schemaVersion}.`);
  }

  const requiredArrays = [
    "inventory",
    "salesHistory",
    "receiveHistory",
    "stockTakeHistory",
    "expenses",
    "transferHistory",
  ];
  for (const key of requiredArrays) {
    if (!Array.isArray(value[key])) {
      throw new Error(`The backup is missing a valid ${key} list.`);
    }
  }
  if (!value.settings || typeof value.settings !== "object" || Array.isArray(value.settings)) {
    throw new Error("The backup is missing pharmacy settings.");
  }

  const { users, ...workspace } = value;
  return { ...workspace, schemaVersion: 1 };
}

export function workspaceForStorage(workspace, pharmacyId) {
  const normalized = normalizeWorkspacePayload(workspace);
  return {
    ...normalized,
    pharmacyId,
  };
}
