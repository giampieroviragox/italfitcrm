import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/** The owner's account: automatic jobs read and write the CRM as the owner. */
export async function ownerAccount() {
  const { data, error } = await createAdminClient()
    .from("crm_access")
    .select("user_id, record_id")
    .eq("role", "owner")
    .eq("active", true)
    .limit(1)
    .single();
  if (error || !data) throw new Error("Nessun proprietario attivo.");
  return { userId: data.user_id, recordId: data.record_id };
}
