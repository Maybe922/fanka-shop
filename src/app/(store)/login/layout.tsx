import { noIndex } from "@/lib/seo";
export const metadata = noIndex;
export default function PrivateLayout({ children }: { children: React.ReactNode }) { return children; }
