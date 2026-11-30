import type { Instrumentation } from "next";

export const onRequestError: Instrumentation.onRequestError = async (
  error,
  _request,
  context,
) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportWorkflowError } = await import("@/server/workflow-errors");
  await reportWorkflowError(context.routePath, error);
};
