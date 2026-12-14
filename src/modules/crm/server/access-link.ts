import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { signInvite } from "@/modules/auth/invite-context";
import { appUrl } from "@/lib/supabase/config";
import { HttpError } from "./errors";

/**
 * Prepares the personal access link of a student or team member and links
 * the auth account to their record. Used by «Invita» in the CRM and by the
 * automatic invite after a purchase on the website.
 */
export async function prepareAccessLink(
  actorUserId: string,
  kind: "student" | "admin",
  person: { id: string; email: string; access?: unknown },
) {
  const admin = createAdminClient();
  let generated = await admin.auth.admin.generateLink({
    type: person.access ? "recovery" : "invite",
    email: person.email,
  });
  if (generated.error && !person.access) {
    generated = await admin.auth.admin.generateLink({
      type: "recovery",
      email: person.email,
    });
  }
  if (
    generated.error ||
    !generated.data.user ||
    !generated.data.properties?.hashed_token
  )
    throw new HttpError(
      503,
      "Impossibile preparare il link di accesso. Riprova tra poco.",
    );
  const { error } = await admin.rpc("crm_link_access_v2", {
    p_actor: actorUserId,
    p_user: generated.data.user.id,
    p_role: kind,
    p_record: person.id,
    p_email: person.email,
  });
  if (error)
    throw new HttpError(
      409,
      "L’account è già collegato oppure la scheda è cambiata. Ricarica e verifica l’email.",
    );
  const type =
    generated.data.properties.verification_type === "invite"
      ? "invite"
      : "recovery";
  const link = new URL("/invito", appUrl());
  link.searchParams.set(
    "access",
    signInvite(
      {
        email: generated.data.user.email ?? person.email,
        token_hash: generated.data.properties.hashed_token,
        type,
      },
      process.env.SUPABASE_SECRET_KEY ?? "",
    ),
  );
  return { link: link.toString(), email: person.email };
}
