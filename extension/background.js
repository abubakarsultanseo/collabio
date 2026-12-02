chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "collabio-create",
    title: "Create Collabio request for this page",
    contexts: ["page", "selection"],
  });
});
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== "collabio-create" || !tab?.id) return;
  await chrome.storage.session.set({
    context: {
      tab: tab.id,
      anchor: (info.selectionText || "").trim().slice(0, 160),
      time: Date.now(),
    },
  });
  try {
    await chrome.action.openPopup();
  } catch {
    await chrome.action.setBadgeText({ tabId: tab.id, text: "AI" });
  }
});
