import type { Metadata } from "next";
import { GuidedWorkspace } from "@/modules/crm/guided-workspace";
import { PermissionGate } from "@/modules/crm/permission-gate";
export const metadata: Metadata = { title: "Programmi guidati" };
export default function Page() {
  return (
    <PermissionGate permission="plans">
      <GuidedWorkspace />
    </PermissionGate>
  );
}
