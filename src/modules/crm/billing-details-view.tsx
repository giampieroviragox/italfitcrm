import { billingAddress, type BillingDetails } from "./billing-details";

/** Invoice data of a student, as typed at the checkout of the website. */
export function BillingLines({
  billing,
  showName = false,
}: {
  billing?: BillingDetails;
  showName?: boolean;
}) {
  if (!billing)
    return (
      <p className="text-muted-foreground">
        Dati di fatturazione non disponibili
      </p>
    );
  return (
    <>
      {showName && <p className="font-medium">{billing.name}</p>}
      <p className="text-muted-foreground">
        C.F.{" "}
        {billing.taxCode ? (
          <span className="text-foreground select-all">{billing.taxCode}</span>
        ) : (
          "mancante"
        )}
      </p>
      <p className="text-muted-foreground">{billingAddress(billing)}</p>
    </>
  );
}
