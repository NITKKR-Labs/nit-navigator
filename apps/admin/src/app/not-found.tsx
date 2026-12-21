import Link from "next/link";
import { CompassMark } from "@/components/logo";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <CompassMark size={36} />
      <h1 className="text-xl font-semibold">This page isn’t on the map</h1>
      <p className="text-[13px] text-muted">The link may be old, or the page may have moved.</p>
      <Link href="/" className="mt-2 text-sm font-medium text-brand-text hover:underline">
        Go to the overview
      </Link>
    </div>
  );
}
