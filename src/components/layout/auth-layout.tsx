import { captionClass, PhotoLayout, type PhotoName } from "./photo-layout";

/** Single-task frame for sign-in, invitation and password pages. */
export function AuthLayout({
  title,
  description,
  children,
  footer,
  photo = "accesso",
  caption,
}: {
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  photo?: PhotoName;
  /** A few words on the photo. */
  caption?: string;
}) {
  return (
    <PhotoLayout
      photo={photo}
      compact
      caption={caption && <p className={captionClass}>{caption}</p>}
    >
      <h1 className="pr-10 text-3xl leading-tight font-bold tracking-[-0.045em]">
        {title}
      </h1>
      {description && (
        <p className="mt-2 text-[15px] leading-6 text-muted-foreground">
          {description}
        </p>
      )}
      {children}
      {footer && (
        <div className="mt-6 text-center text-sm text-muted-foreground">
          {footer}
        </div>
      )}
    </PhotoLayout>
  );
}
