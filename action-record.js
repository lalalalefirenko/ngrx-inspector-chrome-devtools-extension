// Loaded synchronously in the content script's isolated world and in the DevTools panel.
globalThis.ngrxInspectorIsActionRecord = (record) => {
  return (
    typeof record === "object" &&
    record !== null &&
    !Array.isArray(record) &&
    Number.isFinite(record.id) &&
    typeof record.type === "string" &&
    record.type.trim().length > 0 &&
    Number.isFinite(record.timestamp) &&
    Object.hasOwn(record, "state") &&
    (record.isMeta === undefined || typeof record.isMeta === "boolean") &&
    (record.isNew === undefined || typeof record.isNew === "boolean")
  );
};
