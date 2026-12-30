(() => {
  let sourcePort = null;
  let detected = false;
  let bridgeReady = false;
  let detectionNotified = false;

  // Navigation checks need only this document's detection flag, never its snapshots.
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "NGRX_DETECTION_QUERY") sendResponse({ detected });
  });

  function publishCapture() {
    if (!bridgeReady) return;
    window.dispatchEvent(
      new globalThis.CustomEvent("ngrx-inspector:capture", {
        detail: sourcePort !== null,
      }),
    );
  }

  function releaseSource(port) {
    if (sourcePort !== port) return;
    sourcePort = null;
    publishCapture();
  }

  function closeSource(port) {
    releaseSource(port);
    try {
      port.disconnect();
    } catch {
      // The extension context may have been invalidated.
    }
  }

  function sendToSource(message) {
    const port = sourcePort;
    if (!port) return;
    try {
      port.postMessage(message);
    } catch {
      closeSource(port);
    }
  }

  // The source channel exists only while the inspector panel is subscribed.
  // Its disconnect event also disables capture if the worker shuts down.
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== "ngrx-inspector-source") return;
    const previous = sourcePort;
    sourcePort = port;
    if (previous) closeSource(previous);
    port.onDisconnect.addListener(() => releaseSource(port));
    sendToSource({ type: "SOURCE_STATUS", detected });
    if (sourcePort === port) publishCapture();
  });

  function markDetected() {
    detected = true;

    if (!detectionNotified) {
      try {
        detectionNotified = true;
        chrome.runtime.sendMessage({ type: "NGRX_DETECTED" }).catch(() => {
          detectionNotified = false;
        });
      } catch {
        detectionNotified = false;
      }
    }
  }

  // Reply synchronously before the bridge sends its first snapshot.
  window.addEventListener("ngrx-inspector:ready", () => {
    bridgeReady = true;
    publishCapture();
    const wasDetected = detected;
    markDetected();
    if (!wasDetected) sendToSource({ type: "SOURCE_STATUS", detected });
  });

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data?.source !== "ngrx-inspector")
      return;
    if (!globalThis.ngrxInspectorIsActionRecord(event.data.payload)) return;
    markDetected();
    if (sourcePort) {
      sendToSource({ type: "NGRX_ACTION", action: event.data.payload });
    }
  });

  // Register listeners before announcing this document, including after navigation.
  try {
    chrome.runtime.sendMessage({ type: "NGRX_CONTENT_READY" }).catch(() => {});
  } catch {
    // A page can retain this content script after the extension is reloaded.
  }
})();
