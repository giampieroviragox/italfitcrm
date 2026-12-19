import Image from "next/image";
import Link from "next/link";
import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

/** Photos of the team in `public/photos`, with the point to keep in view. */
export const photos = {
  accesso: { src: "/photos/accesso.webp", focus: "object-[50%_22%]" },
  password: { src: "/photos/password.webp", focus: "object-[50%_45%]" },
  benvenuto: { src: "/photos/benvenuto.webp", focus: "object-[58%_40%]" },
  hyrox: { src: "/photos/hyrox.webp", focus: "object-[60%_38%]" },
  hybrid: { src: "/photos/hybrid.webp", focus: "object-[80%_28%]" },
  "old-school": {
    src: "/photos/old-school.webp",
    focus: "object-[50%_42%]",
  },
  "home-edition": {
    src: "/photos/home-edition.webp",
    focus: "object-[55%_40%]",
  },
} as const;
export type PhotoName = keyof typeof photos;

/**
 * Public pages: a photo with a few large words beside the content, above it on
 * phones. The words sit on a dark fade, so they stay readable on any photo.
 */
export function PhotoLayout({
  photo,
  caption,
  compact = false,
  children,
}: {
  photo: PhotoName;
  caption?: React.ReactNode;
  /** Less photo on phones, when the form is what people come for. */
  compact?: boolean;
  children: React.ReactNode;
}) {
  const { src, focus } = photos[photo];
  return (
    <main className="access-area min-h-dvh bg-background lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div
        className={cn(
          "relative isolate max-h-96 overflow-hidden bg-black text-white lg:sticky lg:top-0 lg:h-dvh lg:max-h-none",
          compact ? "h-[32svh] min-h-52" : "h-[42svh] min-h-64",
        )}
      >
        <Image
          src={src}
          alt=""
          fill
          preload
          decoding="sync"
          sizes="(min-width: 1024px) 53vw, 100vw"
          className={cn("-z-20 object-cover", focus)}
        />
        <div className="absolute inset-0 -z-10 bg-linear-to-t from-black/85 via-black/15 to-black/45" />
        <Link
          href="/login"
          aria-label="Team Italfit"
          className="absolute top-5 left-5 sm:top-7 sm:left-8 lg:top-10 lg:left-10"
        >
          <Brand className="[&>span:first-child]:size-9 [&>span:first-child]:ring-1 [&>span:first-child]:ring-white/25 [&>span:last-child]:text-base" />
        </Link>
        {caption && (
          <div className="absolute inset-x-5 bottom-5 sm:inset-x-8 sm:bottom-7 lg:inset-x-10 lg:bottom-10">
            {caption}
          </div>
        )}
      </div>
      <div className="relative flex flex-col px-5 pt-8 pb-12 sm:px-8 lg:min-h-dvh lg:justify-center lg:px-14 lg:py-16">
        <div className="absolute top-3 right-3 lg:top-7 lg:right-7">
          <ThemeToggle />
        </div>
        {/* Below 16 px iPhone zooms the page when a field is focused. */}
        <div className="mx-auto w-full max-w-[420px] max-sm:[&_input]:text-base">
          {children}
        </div>
      </div>
    </main>
  );
}

/** The large words on the photo. */
export const captionClass =
  "block max-w-xl text-[2.75rem] leading-[0.95] font-extrabold tracking-[-0.055em] text-balance sm:text-6xl xl:text-7xl";
