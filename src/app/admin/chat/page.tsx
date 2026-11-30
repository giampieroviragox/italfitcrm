import type { Metadata } from "next";
import { StaffChatWorkspace } from "@/modules/crm/staff-chat";
export const metadata: Metadata = { title: "Chat" };
export default function Page() {
  return <StaffChatWorkspace />;
}
