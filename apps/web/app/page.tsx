import { HealthResponse } from "@hereabouts/contracts";
import { ButtonLink } from "@hereabouts/ui";

// PLACEHOLDER page for M0. It proves three things: the design tokens and fonts load,
// the shared UI package works, and the web app can reach the API. It becomes the
// signed-in "hello" page once Better Auth is wired, and is replaced by the real home in M6.
// The words on it are placeholders, not product copy.

export const dynamic = "force-dynamic";

const API_URL = process.env.API_URL ?? "http://localhost:4000";

async function apiIsUp(): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/healthz`, { cache: "no-store", signal: AbortSignal.timeout(2000) });
    return res.ok && HealthResponse.safeParse(await res.json()).success;
  } catch {
    return false;
  }
}

export default async function HomePage() {
  const up = await apiIsUp();

  return (
    <section className="hello">
      <h1>Hereabouts is being built.</h1>
      <p className="lede">This is the staging site. There is nothing to order yet.</p>

      <dl className="status">
        <div>
          <dt>Web</dt>
          <dd>Running</dd>
        </div>
        <div>
          <dt>API</dt>
          <dd>{up ? "Reachable" : "Not reachable"}</dd>
        </div>
      </dl>

      <div className="actions">
        <ButtonLink href={`${API_URL}/openapi.json`}>Open the API description</ButtonLink>
      </div>
    </section>
  );
}
