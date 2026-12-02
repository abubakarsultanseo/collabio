import { api, baseUrl, production } from "./api.js";

const byId = (id) => document.getElementById(id);
const saved = await chrome.storage.local.get(["base", "token", "provider"]);
byId("base").value = saved.base || production;
byId("token").value = saved.token || "";
byId("provider").value = saved.provider || "";

byId("settings").addEventListener("submit", async (event) => {
  event.preventDefault();
  byId("test").disabled = true;
  try {
    const config = {
      base: baseUrl(byId("base").value),
      token: byId("token").value.trim(),
      provider: byId("provider").value,
    };
    if (!/^[A-Za-z0-9_-]{43}$/.test(config.token))
      throw new Error("Paste the complete device token.");
    // Chrome match patterns are scoped to a host, not a port.
    const url = new URL(config.base);
    const pattern = url.protocol + "//" + url.hostname + "/*";
    const bundled = [production, "https://www.collabio.online"].includes(
      config.base,
    );
    if (!bundled && !(await chrome.permissions.request({ origins: [pattern] })))
      throw new Error("Allow access to this Collabio site to connect.");
    byId("status").textContent = "Testing connection…";
    const status = await api(config, "/api/ai/status");
    await chrome.storage.local.set(config);
    byId("status").textContent = Object.values(status.providers).some(Boolean)
      ? "Connected. Extension settings saved."
      : "Connected. API key not set yet. Extension settings saved.";
  } catch (error) {
    byId("status").textContent = error.message || "Could not connect.";
  } finally {
    byId("test").disabled = false;
  }
});
byId("clear").addEventListener("click", async () => {
  await chrome.storage.local.remove("token");
  byId("token").value = "";
  byId("status").textContent = "Token cleared on this device.";
});
