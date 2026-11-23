// POST { action: 'create', plan } → creates a Razorpay order for the signed-in user
// POST { action: 'verify', razorpay_order_id, razorpay_payment_id, razorpay_signature } → verifies and activates
// Secrets: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET (use rzp_test_ keys until go-live)
import { PLANS, corsFor, originAllowed, jsonFor, serviceClient, hmacHex, safeEqual, activatePayment } from '../_shared/razorpay.ts';

Deno.serve(async (req) => {
  const json = jsonFor(req);
  if (req.method === 'OPTIONS') return new Response('ok', { status: originAllowed(req) ? 200 : 403, headers: corsFor(req) });
  if (!originAllowed(req)) return json({ error: 'Origin not allowed' }, 403);
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const keyId = Deno.env.get('RAZORPAY_KEY_ID'), secret = Deno.env.get('RAZORPAY_KEY_SECRET');
    if (!keyId || !secret) return json({ error: 'Payments are not configured yet.' }, 503);

    // Who is calling?
    // The platform already verified the user's JWT (verify_jwt = true); read who it belongs to.
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const db = serviceClient();
    const { data: { user } } = await db.auth.getUser(jwt);
    if (!user) return json({ error: 'Please sign in first.' }, 401);

    const body = await req.json().catch(() => ({}));

    if (body.action === 'create') {
      const plan = PLANS[body.plan];
      if (!plan) return json({ error: 'Unknown plan.' }, 400);
      // Introductory price only on a member's first monthly payment
      const { count } = await db.from('payments').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('status', 'paid');
      const amount = (count ?? 0) > 0 ? plan.regular : plan.first;
      const res = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: { Authorization: 'Basic ' + btoa(`${keyId}:${secret}`), 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount, currency: 'INR', receipt: `tw_${Date.now()}`, notes: { user_id: user.id, plan: body.plan } }),
      });
      const order = await res.json();
      if (!res.ok) return json({ error: order?.error?.description || 'Could not start payment.' }, 502);
      const { error } = await db.from('payments').insert({ user_id: user.id, plan: body.plan, amount_paise: amount, razorpay_order_id: order.id, status: 'created' });
      if (error) throw error;
      return json({ order_id: order.id, amount, key_id: keyId });
    }

    if (body.action === 'verify') {
      const { razorpay_order_id: o, razorpay_payment_id: p, razorpay_signature: s } = body;
      if (!o || !p || !s) return json({ error: 'Missing payment details.' }, 400);
      const expected = await hmacHex(secret, `${o}|${p}`);
      if (!safeEqual(expected, String(s))) return json({ error: 'Payment could not be verified.' }, 400);
      const { data: pay } = await db.from('payments').select('user_id').eq('razorpay_order_id', o).maybeSingle();
      if (!pay || pay.user_id !== user.id) return json({ error: 'Order not found.' }, 404);
      const r = await activatePayment(db, o, p, { source: 'client-verify', payment_id: p });
      return json({ ok: true, ...r });
    }

    return json({ error: 'Unknown action.' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: 'Something went wrong. If money was deducted it will be confirmed shortly.' }, 500);
  }
});