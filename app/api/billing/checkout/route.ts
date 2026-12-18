import { clerkClient } from "@clerk/nextjs/server";
import Stripe from "stripe";
import { account } from "../../../../lib/account";

export async function POST(req: Request) {
  const id = await account();
  if (!id) return new Response("Sign in first", { status: 401 });
  const origin = process.env.SITE_ORIGIN,
    price = process.env.STRIPE_PRO_PRICE_ID,
    key = process.env.STRIPE_SECRET_KEY;
  if (
    !key ||
    !origin ||
    !price ||
    !process.env.STRIPE_WEBHOOK_SECRET ||
    process.env.BILLING_ENABLED !== "true"
  )
    return new Response("Billing unavailable", { status: 503 });
  if (req.headers.get("origin") !== origin)
    return new Response(null, { status: 403 });
  const stripe = new Stripe(key);
  const { users } = await clerkClient();
  const user = await users.getUser(id);
  const field = key.startsWith("sk_live_")
    ? "stripeCustomerLive"
    : "stripeCustomerTest";
  let customer = user.privateMetadata[field];
  if (typeof customer !== "string") {
    const created = await stripe.customers.create(
      { metadata: { clerkId: id } },
      { idempotencyKey: "seebio-customer-" + id },
    );
    customer = created.id;
    await users.updateUserMetadata(id, {
      privateMetadata: { [field]: customer },
    });
  }
  const customerId = String(customer);
  const subscriptions = await stripe.subscriptions.list({
    customer: customerId,
    status: "all",
    limit: 100,
  });
  if (
    subscriptions.data.some(
      (s) => !["canceled", "incomplete_expired"].includes(s.status),
    )
  ) {
    const portal = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: origin + "/pricing",
    });
    return Response.redirect(portal.url, 303);
  }
  const open = await stripe.checkout.sessions.list({
    customer: customerId,
    status: "open",
    limit: 10,
  });
  const previous = open.data.find(
    (s) => s.client_reference_id === id && s.metadata?.price === price,
  );
  if (previous?.url) return Response.redirect(previous.url, 303);
  const session = await stripe.checkout.sessions.create(
    {
      customer: customerId,
      mode: "subscription",
      client_reference_id: id,
      metadata: { price },
      line_items: [{ price, quantity: 1 }],
      subscription_data: { metadata: { clerkId: id } },
      success_url: origin + "/workspace?view=settings",
      cancel_url: origin + "/pricing",
    },
    {
      idempotencyKey: `seebio-${id}-${price}-${Math.floor(Date.now() / 60000)}`,
    },
  );
  return Response.redirect(session.url!, 303);
}
