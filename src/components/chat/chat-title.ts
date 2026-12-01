export function requestChatTitle(url: string, anchor: string) {
  try {
    return `${new URL(url).hostname} (${anchor})`;
  } catch {
    return anchor;
  }
}
