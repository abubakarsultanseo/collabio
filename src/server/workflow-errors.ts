import { createAdminClient } from "@/lib/supabase/admin";

export async function reportWorkflowError(route: string, caught: unknown) {
  try {
    const error =
      typeof caught === "object" &&
      caught &&
      "code" in caught &&
      typeof caught.code === "string" &&
      /^[a-z0-9_]{1,25}$/i.test(caught.code)
        ? caught.code
        : "unexpected";
    const safeClass =
      caught instanceof TypeError
        ? "type_error"
        : caught instanceof RangeError
          ? "range_error"
          : error;
    const frame =
      caught instanceof Error
        ? (caught.stack
            ?.split("\n")
            .slice(1, 4)
            .map((line) => {
              const location = line.match(
                /(?:\/|\\)([\w.-]+\.(?:js|tsx?|mjs)):(\d+):\d+/,
              );
              return location ? `${location[1]}:${location[2]}` : "";
            })
            .join("|") ?? "")
        : "";
    async function hash(value: string) {
      const data = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(value),
      );
      return Array.from(new Uint8Array(data), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
    }
    const stack = await hash(frame);
    await createAdminClient().rpc("collabio_error_event", {
      p_fingerprint: await hash(`${route}:${safeClass}:${stack}`),
      p_day: new Date().toISOString().slice(0, 10),
      p_route: route,
      p_message: safeClass,
      p_stack: stack,
    });
  } catch {
    /* Error reporting must not interrupt an existing response. */
  }
}
