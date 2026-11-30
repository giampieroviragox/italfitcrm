import type { Metadata } from "next";
import { StaffChatWorkspace } from "@/modules/crm/staff-chat";
export const metadata: Metadata = { title: "Chat" };
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <StaffChatWorkspace studentId={id} />;
}
