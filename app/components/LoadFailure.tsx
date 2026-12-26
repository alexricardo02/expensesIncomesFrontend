import { redirect } from "next/navigation";
import type { FetchFailure } from "@/lib/serverFetch";
import LoadError from "./LoadError";
import UnavailableCard from "./UnavailableCard";

/** What a server page shows when its data could not be loaded. */
export default function LoadFailure({ failure }: { failure: FetchFailure }) {
  // The middleware only checks the token's expiry, so a revoked session gets this far.
  if (failure.status === 401) redirect("/login");
  if (failure.unavailable) return <UnavailableCard />;
  return <LoadError />;
}
