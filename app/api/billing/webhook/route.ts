import { clerkClient } from "@clerk/nextjs/server";
import Stripe from "stripe";

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET,
    key = process.env.STRIPE_SECRET_KEY,
    price = process.env.STRIPE_PRO_PRICE_ID;
  if (!secret || !key || !price || !process.env.CLERK_SECRET_KEY)
    return new Response(null, { status: 503 });
  const stripe = new Stripe(key);
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      await req.text(),
      req.headers.get("stripe-signature") ?? "",
      secret,
    );
  } catch {
    return new Response(null, { status: 400 });
  }
  if (event.livemode !== key.startsWith("sk_live_"))
    return new Response(null, { status: 400 });
  if (
    event.type === "customer.subscription.created" ||
    event.type === "customer.subscription.updated" ||
    event.type === "customer.subscription.deleted"
  ) {
    const sub = event.data.object;
    const customer =
      typeof sub.customer === "string" ? sub.customer : sub.customer.id;
    const id = sub.metadata.clerkId;
    if (!id) return new Response(null, { status: 204 });
    const { users } = await clerkClient();
    const user = await users.getUser(id);
    if (
      user.privateMetadata[
        event.livemode ? "stripeCustomerLive" : "stripeCustomerTest"
      ] !== customer
    )
      return new Response(null, { status: 403 });
    // Re-read current entitlements so replayed or delayed cancellations cannot revoke a newer subscription.
    const current = await stripe.subscriptions.list({
      customer,
      price,
      status: "all",
      limit: 100,
    });
    const pro = current.data.some(
      (s) =>
        s.metadata.clerkId === id && ["active", "trialing"].includes(s.status),
    );
    await users.updateUserMetadata(id, {
      publicMetadata: { plan: pro ? "pro" : "free" },
    });
  }
  return new Response(null, { status: 204 });
}
