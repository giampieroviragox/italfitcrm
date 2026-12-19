import type { Metadata } from "next";
import { LessonOpeningsPage } from "@/modules/crm/lesson-openings-view";
import { PermissionGate } from "@/modules/crm/permission-gate";
export const metadata: Metadata = { title: "Iscrizioni · Calendario" };
export default function Page() {
  return (
    <PermissionGate permission="lessons">
      <LessonOpeningsPage />
    </PermissionGate>
  );
}
