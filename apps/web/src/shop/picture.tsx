import { cx } from "@eightblocks/ui";

/** Without a photo a coffee gets a drawn bag with its name, never a broken picture (docs/WORDS.md, part 8). */
export function CoffeePhoto({
  photo,
  name,
  className,
  first,
}: {
  readonly photo: { readonly url: string; readonly alt: string } | null;
  readonly name: string;
  readonly className?: string;
  /** Seen at once, so it is loaded before everything else. */
  readonly first?: boolean;
}) {
  if (photo) {
    return (
      <img
        className={cx("photo", className)}
        src={photo.url}
        alt=""
        loading={first ? "eager" : "lazy"}
        fetchPriority={first ? "high" : undefined}
        decoding="async"
      />
    );
  }
  return (
    <span className={cx("photo bag-drawn", className)} aria-hidden="true">
      <span>
        <b>{name}</b>
      </span>
    </span>
  );
}
