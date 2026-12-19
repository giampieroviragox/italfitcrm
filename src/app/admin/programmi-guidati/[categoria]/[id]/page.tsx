import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuidedClient } from "@/modules/crm/guided-client";
import { PermissionGate } from "@/modules/crm/permission-gate";
import { isGuidedCategory } from "@/modules/crm/plan-cycles";
export const metadata: Metadata = { title: "Iscritto · Programmi guidati" };
export default async function Page({
  params,
}: {
  params: Promise<{ categoria: string; id: string }>;
}) {
  const { categoria, id } = await params;
  if (!isGuidedCategory(categoria)) notFound();
  return (
    <PermissionGate permission="plans">
      <GuidedClient category={categoria} id={id} />
    </PermissionGate>
  );
}
