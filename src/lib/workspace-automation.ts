import { z } from "zod";

export const automationInput = z
  .object({
    staleEnabled: z.boolean(),
    staleDays: z.number().int().min(2).max(60),
    warningLead: z.number().int().min(1).max(59),
    statementsEnabled: z.boolean(),
  })
  .refine((data) => data.warningLead < data.staleDays, {
    message: "Warning lead must be shorter than the auto-close period.",
  });

export const automationDefaults = {
  staleEnabled: false,
  staleDays: 7,
  warningLead: 2,
  statementsEnabled: false,
};
