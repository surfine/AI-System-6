// @ts-check
import { tr } from "./config.ts";
(function installServiceCapabilities() {
  "use strict";

  type CapabilityError={ name: string; message: string; code?: string; capability?: string; unavailable?: boolean; };

  const capabilities = new Map();
  const providers = new Map();

  const normalize = (name: unknown) => String(name || "").trim();
  const snapshot = (name: unknown, fallback: unknown) => {
    const current = capabilities.get(normalize(name));
    return current
      ? { ...current }
      : { available: false, provider: "none", reason: fallback || "unknown-capability" };
  };

  function registerServiceProvider(name: unknown, provider: { id?: unknown; request?: Function; }) {
    const key = normalize(name);
    if (!key || !provider || !provider.id) {
      throw new Error("A service provider needs an id.");
    }
    providers.set(key, Object.freeze({ ...provider }));
  }

  function setCapability(name: unknown, providerId: unknown, reason: unknown = "") {
    capabilities.set(normalize(name), {
      available: true,
      provider: providerId,
      reason: reason || "",
    });
  }

  function disableCapability(name: unknown, reason: unknown = "service-unavailable") {
    const current = capabilities.get(normalize(name));
    capabilities.set(normalize(name), {
      available: false,
      provider: current?.provider || "none",
      reason: reason || "service-unavailable",
    });
  }

  function getCapability(name: unknown) {
    return snapshot(name, "unknown-capability");
  }

  function capabilityAvailable(name: unknown) {
    return snapshot(name, "unknown-capability").available === true;
  }

  function requestService(name: string, input: unknown) {
    const capability = snapshot(name, "unknown-capability");
    if (!capability.available) {
      const error: CapabilityError = new Error(typeof tr === "function" ? tr("service_unavailable") : name);
      error.code = capability.reason || "service-unavailable";
      error.capability = name;
      error.unavailable = true;
      throw error;
    }
    const provider = providers.get(normalize(name));
    if (!provider?.request) {
      const error: CapabilityError = new Error(typeof tr === "function" ? tr("service_unavailable") : name);
      error.code = "provider-missing";
      error.capability = name;
      error.unavailable = true;
      throw error;
    }
    return provider.request(input, {
      capability: name,
      provider: capability.provider,
    });
  }

  // Browser-owned product capabilities are available immediately. They do not
  // wait for a service probe, and they are the same in Static, Edge, and
  // Companion deployments.
  ["project.storage", "artifact.export", "project.backup", "project.restore", "file.download", "file.share", "reader.local"]
    .forEach((name) => setCapability(name, "browser"));

  window.AISystem6Capabilities = (Object.freeze({
    getCapability,
    capabilityAvailable,
    registerServiceProvider,
    requestService,
    setCapability,
    disableCapability,
  }) as typeof window.AISystem6Capabilities);
})();
