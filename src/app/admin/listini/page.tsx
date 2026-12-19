import type { Metadata } from "next";
import { PermissionGate } from "@/modules/crm/permission-gate";
import { PriceListWorkspace } from "@/modules/crm/price-list-workspace";
export const metadata: Metadata = { title: "Listini" };
export default function Page() {
  return (
    <PermissionGate permission="settings">
      <PriceListWorkspace />
    </PermissionGate>
  );
}
