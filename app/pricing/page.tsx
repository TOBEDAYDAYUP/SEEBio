import { account } from "../../lib/account";
export default async function Pricing() {
  const id = await account();
  const ready =
    process.env.BILLING_ENABLED === "true" &&
    process.env.STRIPE_SECRET_KEY &&
    process.env.STRIPE_WEBHOOK_SECRET &&
    process.env.STRIPE_PRO_PRICE_ID &&
    process.env.SITE_ORIGIN;
  return (
    <main style={{ maxWidth: 920, margin: "8vh auto", padding: "0 24px" }}>
      <a href="/workspace?view=settings">← Back to settings</a>
      <h1>SEEBIO plans</h1>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(min(280px,100%),1fr))",
          gap: 20,
        }}
      >
        <section className="panel">
          <h2>Free</h2>
          <p>
            Explore stock charts, FDA products, clinical trials and basic
            valuations.
          </p>
          <a className="secondary small" href="/workspace">
            Open workspace
          </a>
        </section>
        <section className="panel">
          <h2>Pro</h2>
          <p>
            Planned benefits include unlimited cloud watchlists, email alerts,
            saved valuation scenarios, deeper stress tests and batch exports.
          </p>
          {!ready ? (
            <p className="muted">Subscriptions are not available yet.</p>
          ) : !id ? (
            <a href="/sign-in" className="primary small">
              Sign in to continue
            </a>
          ) : (
            <form action="/api/billing/checkout" method="post">
              <button className="primary small">
                Subscribe or manage billing →
              </button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}
