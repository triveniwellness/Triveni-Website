// Razorpay → Supabase webhook (backup path: activates membership even if the
// client closes the app before verification). Deploy with --no-verify-jwt.
// Razorpay Dashboard → Webhooks → URL: https://<project>.supabase.co/functions/v1/razorpay-webhook
// Events: payment.captured, order.paid · Secret: RAZORPAY_WEBHOOK_SECRET
import { serviceClient, hmacHex, safeEqual, activatePayment } from '../_shared/razorpay.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const secret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET');
  if (!secret) return new Response('Not configured', { status: 503 });
  const raw = await req.text();
  const sig = req.headers.get('x-razorpay-signature') || '';
  if (!safeEqual(await hmacHex(secret, raw), sig)) return new Response('Bad signature', { status: 400 });

  const evt = JSON.parse(raw);
  const payment = evt?.payload?.payment?.entity;
  const orderId = evt?.payload?.order?.entity?.id || payment?.order_id;
  try {
    if ((evt.event === 'payment.captured' || evt.event === 'order.paid') && orderId && payment?.id) {
      await activatePayment(serviceClient(), orderId, payment.id, { source: 'webhook', event: evt.event, payment_id: payment.id, method: payment.method });
    } else if (evt.event === 'payment.failed' && orderId) {
      await serviceClient().from('payments').update({ status: 'failed', raw: { source: 'webhook', reason: payment?.error_description } }).eq('razorpay_order_id', orderId).eq('status', 'created');
    }
  } catch (e) {
    console.error(e);
    if (String(e).includes('Unknown order')) return new Response('ignored', { status: 200 }); // not ours
    return new Response('error', { status: 500 }); // Razorpay will retry
  }
  return new Response('ok', { status: 200 });
});
