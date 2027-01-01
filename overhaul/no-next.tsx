import type { ReactNode } from "react";

// What a page takes from Next when it is only turned into text.

export const useRouter = () => ({});
export const usePathname = () => "/";
export const useSearchParams = () => new URLSearchParams();
export default ({ href, children }: { readonly href: string; readonly children: ReactNode }) => (
  <a href={href}>{children}</a>
);
