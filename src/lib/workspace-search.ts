export const searchLimit = 8;

export type SearchItem = {
  id: string;
  label: string;
  detail?: string;
  href: string;
};

export type WorkspaceSearch = {
  requests: SearchItem[];
  partners: SearchItem[];
  unavailable?: boolean;
};

export function normalizeSearch(value: string) {
  return value
    .replace(/[,%()\\]/g, " ")
    .trim()
    .slice(0, 80);
}
