import RequestListWorkspace from "@/components/request-list-workspace";

const headings = {
  today: "Deadline today",
  overdue: "Overdue requests",
  waiting: "Waiting for my answer",
};

export default async function PendingOverduePage({
  searchParams,
}: {
  searchParams: Promise<{ queue?: string }>;
}) {
  const { queue } = await searchParams;
  const review =
    queue === "today" || queue === "overdue" || queue === "waiting"
      ? queue
      : undefined;
  return (
    <RequestListWorkspace
      scope="pending"
      title={review ? headings[review] : "Pending & Overdue"}
      reviewQueue={review}
    />
  );
}
