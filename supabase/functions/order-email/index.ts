// Supabase Edge Function: order-email
// Sends the customer an "Your order has been received" email right after an order is saved.
// The email always goes to the address stored INSIDE the order in your database, and only once per order,
// so nobody can use this function to send mail to other people.
//
// Secrets to set (Edge Functions > Secrets):  GMAIL_USER, GMAIL_APP_PASSWORD   (optional: STORE_NAME, CONTACT_EMAIL)
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const money = (n: unknown) => "$" + (Number(n) || 0).toFixed(2);

function jwtRole(req: Request): string {
  try {
    const t = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const p = JSON.parse(atob(t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return String(p.role || "");
  } catch (_) { return ""; }
}

function buildEmail(o: any, store: string, contact: string) {
  const c = o.customer || {}, t = o.totals || {}, pay = o.payment || {};
  const first = String(c.name || "").trim().split(/\s+/)[0] || "there";
  const items: any[] = Array.isArray(o.items) ? o.items : [];
  if (!items.length && o.donationOnly) {
    const amt = money(t.total);
    const text = `Hi ${first},\n\nThank you for your generous donation of ${amt}! We have received it.\n\nReference: ${o.id}\n` +
      (pay.method && pay.method !== "PayPal" ? "\nCrypto donations are confirmed by us after the transfer is verified.\n" : "") +
      `\nQuestions? Reply to this email${contact ? " or write to " + contact : ""} and mention your reference.\n\nWith gratitude,\n${store}`;
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#222"><h2 style="margin:0 0 4px">Thank you for your donation &#128157;</h2><p style="color:#555">Hi ${esc(first)}, we received your donation of <b>${esc(amt)}</b>.</p><p style="font-size:13px;color:#555">Reference: ${esc(o.id)}</p>${pay.method && pay.method !== "PayPal" ? `<p style="font-size:13px;color:#555">Crypto donations are confirmed by us after the transfer is verified.</p>` : ""}<p style="font-size:13px;color:#555">With gratitude,<br>${esc(store)}</p></div>`;
    return { text, html, subject: `Thank you for your donation - ${o.id}` };
  }
  const lines: string[] = [];
  lines.push(`Hi ${first},`, "", "Your order has been received. Thank you!", "");
  lines.push(`Order number: ${o.id}`, "");
  items.forEach((i) => {
    lines.push(`${i.quantity} x ${i.title}${i.variant ? " (" + i.variant + (i.size ? " - " + i.size : "") + ")" : ""} - ${money(Number(i.unitPrice) * Number(i.quantity))}`);
  });
  lines.push("");
  lines.push(`Shipping: ${money(t.shipping)}`);
  if (Number(t.donation) > 0) lines.push(`Donation: ${money(t.donation)}`);
  lines.push(`Total: ${money(t.total)}`, "");
  if (pay.method) lines.push(`Payment: ${pay.method}${pay.network ? " - " + pay.network : ""}`);
  if (pay.method && pay.method !== "PayPal") lines.push("Crypto payments are confirmed by us after the transfer is verified.");
  const addr = [c.street, [c.city, c.state].filter(Boolean).join(", ") + (c.zip ? " " + c.zip : ""), c.destination].filter(Boolean).join(", ");
  if (addr) lines.push("", `Shipping to: ${addr}`);
  lines.push("", "Printing and packing usually take 2-5 business days, then your order ships.");
  lines.push(`Questions? Reply to this email${contact ? " or write to " + contact : ""} and mention your order number.`, "", `Thank you for shopping with ${store}!`);
  const text = lines.join("\n");

  const rows = items.map((i) =>
    `<tr><td style="padding:6px 0;border-bottom:1px solid #eee">${esc(i.quantity)} &times; ${esc(i.title)}${i.variant ? `<br><span style="color:#777;font-size:12px">${esc(i.variant)}${i.size ? " &middot; " + esc(i.size) : ""}</span>` : ""}</td><td style="padding:6px 0;border-bottom:1px solid #eee;text-align:right">${money(Number(i.unitPrice) * Number(i.quantity))}</td></tr>`).join("");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#222">
<h2 style="margin:0 0 4px">Your order has been received &#10003;</h2>
<p style="margin:0 0 16px;color:#555">Hi ${esc(first)}, thank you for your order! Order number: <b>${esc(o.id)}</b></p>
<table style="width:100%;border-collapse:collapse;font-size:14px">${rows}
<tr><td style="padding:6px 0">Shipping</td><td style="padding:6px 0;text-align:right">${money(t.shipping)}</td></tr>
${Number(t.donation) > 0 ? `<tr><td style="padding:6px 0">Donation</td><td style="padding:6px 0;text-align:right">${money(t.donation)}</td></tr>` : ""}
<tr><td style="padding:8px 0;font-weight:bold">Total</td><td style="padding:8px 0;text-align:right;font-weight:bold">${money(t.total)}</td></tr></table>
${pay.method && pay.method !== "PayPal" ? `<p style="font-size:13px;color:#555">Crypto payments are confirmed by us after the transfer is verified.</p>` : ""}
${addr ? `<p style="font-size:13px;color:#555"><b>Shipping to:</b> ${esc(addr)}</p>` : ""}
<p style="font-size:13px;color:#555">Printing and packing usually take 2-5 business days, then your order ships.</p>
<p style="font-size:13px;color:#555">Questions? Reply to this email${contact ? " or write to " + esc(contact) : ""} and mention your order number.</p>
<p style="font-size:13px;color:#555">Thank you for shopping with ${esc(store)}!</p></div>`;
  return { text, html };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  try {
    const { orderId, force, custom } = await req.json();
    if (!/^[A-Za-z0-9_-]{4,60}$/.test(String(orderId || ""))) return json({ ok: false, error: "bad order id" }, 400);
    const url = Deno.env.get("SUPABASE_URL")!, key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const clean = (v: string | undefined) => (v || "").replace(/["'\s]/g, "");   // removes spaces, quotes and line breaks pasted by mistake
    const user = clean(Deno.env.get("GMAIL_USER")), pass = clean(Deno.env.get("GMAIL_APP_PASSWORD"));
    if (!user || !pass) return json({ ok: false, error: "GMAIL_USER / GMAIL_APP_PASSWORD secrets are not set" }, 500);
    const H = { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" };

    const r = await fetch(`${url}/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}&select=id,data`, { headers: H });
    const rows = await r.json();
    if (!Array.isArray(rows) || !rows.length) return json({ ok: false, error: "order not found" }, 404);
    const o = { ...rows[0].data, id: rows[0].id };
    const admin = jwtRole(req) === "authenticated";
    const to = String((o.customer && o.customer.email) || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return json({ ok: false, error: "the order has no valid email" }, 422);
    if (custom) {
      // a message written by the store owner in Admin > Orders (only a logged-in admin may use this)
      if (!admin) return json({ ok: false, error: "admin login required" }, 403);
      const subj = String(custom.subject || "").slice(0, 200) || `An update about your order ${o.id}`;
      const body = String(custom.text || "").slice(0, 20000);
      const st = Deno.env.get("STORE_NAME") || "Our Store";
      try {
        const cl = new SMTPClient({ connection: { hostname: "smtp.gmail.com", port: 465, tls: true, auth: { username: user, password: pass } } });
        await cl.send({ from: `${st} <${user}>`, to, replyTo: user, subject: subj, content: body, html: `<div style="font-family:Arial,sans-serif;font-size:14px;white-space:pre-wrap;color:#222">${esc(body)}</div>` });
        await cl.close();
      } catch (e) { return json({ ok: false, error: "send failed: " + String((e as Error).message || e) }, 502); }
      return json({ ok: true });
    }
    if (o.confirmationSentAt && !(force && admin)) return json({ ok: true, already: true });

    const store = Deno.env.get("STORE_NAME") || "Our Store", contact = Deno.env.get("CONTACT_EMAIL") || user;
    const mail = buildEmail(o, store, contact);
    // mark first, so a double click / retry can never send two emails
    const stamp = async (v: string | null) => {
      const fresh = await (await fetch(`${url}/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}&select=data`, { headers: H })).json();
      const data = { ...(fresh[0]?.data || o) }; delete data.id;
      if (v) data.confirmationSentAt = v; else delete data.confirmationSentAt;
      await fetch(`${url}/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}`, { method: "PATCH", headers: { ...H, Prefer: "return=minimal" }, body: JSON.stringify({ data }) });
    };
    await stamp(new Date().toISOString());
    try {
      const client = new SMTPClient({ connection: { hostname: "smtp.gmail.com", port: 465, tls: true, auth: { username: user, password: pass } } });
      await client.send({ from: `${store} <${user}>`, to, replyTo: user, subject: (mail as any).subject || `Your order has been received - ${o.id}`, content: mail.text, html: mail.html });
      await client.close();
    } catch (e) {
      await stamp(null);
      return json({ ok: false, error: "send failed: " + String((e as Error).message || e) }, 502);
    }
    return json({ ok: true });
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message || e) }, 500);
  }
});
