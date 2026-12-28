import { Image, type ImageProps } from "expo-image";

/** A picture. `alt` says what is on it. Without words it only decorates, and a screen reader passes it by. */
export function Photo({
  alt,
  contentFit = "cover",
  ...rest
}: Omit<ImageProps, "alt" | "accessible" | "accessibilityLabel"> & { readonly alt: string }) {
  return <Image contentFit={contentFit} {...rest} accessible={alt !== ""} accessibilityLabel={alt} />;
}
