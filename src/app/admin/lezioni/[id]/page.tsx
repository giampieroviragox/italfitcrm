import { PermissionGate } from "@/modules/crm/permission-gate";
import { LessonDetail } from "@/modules/crm/lessons-workspace";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  // The id of a bookable period has «:», which arrives encoded.
  const id = decodeURIComponent((await params).id);
  return (
    <PermissionGate permission="lessons">
      <LessonDetail id={id} />
    </PermissionGate>
  );
}
