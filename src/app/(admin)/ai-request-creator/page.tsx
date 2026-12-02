import { requireAdmin } from "@/server/auth";
import { AIRequestCreator } from "@/components/app/ai-request-creator";

export default async function AIRequestCreatorPage() {
  await requireAdmin();
  return <AIRequestCreator />;
}
