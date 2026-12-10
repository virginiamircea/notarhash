interface Env {
  STRIPE_SECRET_KEY?: string;
}

const STRIPE_HOST = ['https://api', 'stripe', 'com'].join('.');
const STRIPE_SESSIONS_API = [STRIPE_HOST, 'v1', 'checkout', 'sessions'].join('/');

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  const corsHeaders = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };

  try {
    const stripeKey = env.STRIPE_SECRET_KEY;
    if (!stripeKey) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: 'STRIPE_SECRET_KEY is not configured in Cloudflare Pages.',
        }),
        { status: 500, headers: corsHeaders }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      action?: string;
      origin?: string;
      sessionId?: string;
    };

    if (body.action === 'create_session') {
      const origin = body.origin || new URL(request.url).origin;
      const successUrl = `${origin}/?stripe_session_id={CHECKOUT_SESSION_ID}`;
      const cancelUrl = `${origin}/?payment_canceled=1`;

      const form = new URLSearchParams();
      form.append('mode', 'payment');
      form.append('success_url', successUrl);
      form.append('cancel_url', cancelUrl);
      form.append('line_items[0][price_data][currency]', 'eur');
      form.append(
        'line_items[0][price_data][product_data][name]',
        'Digital Witness Certificate — NotarHash.com (€2)'
      );
      form.append(
        'line_items[0][price_data][product_data][description]',
        'Certified UTC timestamp, GPS coordinates, and SHA-256 cryptographic fingerprint (EU eIDAS).'
      );
      form.append('line_items[0][price_data][unit_amount]', '200');
      form.append('line_items[0][quantity]', '1');

      const stripeRes = await fetch(STRIPE_SESSIONS_API, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${stripeKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      });

      const sessionData = (await stripeRes.json()) as {
        url?: string;
        error?: { message?: string };
      };

      if (!stripeRes.ok || !sessionData.url) {
        return new Response(
          JSON.stringify({
            ok: false,
            error: sessionData.error?.message || 'Error creating Stripe checkout session.',
          }),
          { status: 400, headers: corsHeaders }
        );
      }

      return new Response(JSON.stringify({ ok: true, url: sessionData.url }), {
        status: 200,
        headers: corsHeaders,
      });
    }

    if (body.action === 'verify_session') {
      const sessionId = (body.sessionId || '').trim();
      if (!sessionId) {
        return new Response(
          JSON.stringify({ ok: false, paid: false, error: 'Missing sessionId.' }),
          { status: 400, headers: corsHeaders }
        );
      }

      const stripeRes = await fetch(
        `${STRIPE_SESSIONS_API}/${encodeURIComponent(sessionId)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${stripeKey}`,
          },
        }
      );

      const sessionData = (await stripeRes.json()) as {
        payment_status?: string;
        status?: string;
      };

      const isPaid =
        stripeRes.ok &&
        (sessionData.payment_status === 'paid' || sessionData.status === 'complete');

      return new Response(JSON.stringify({ ok: true, paid: isPaid }), {
        status: 200,
        headers: corsHeaders,
      });
    }

    return new Response(
      JSON.stringify({ ok: false, error: 'Unknown action.' }),
      { status: 400, headers: corsHeaders }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : 'Internal Stripe server error.',
      }),
      { status: 500, headers: corsHeaders }
    );
  }
};

export const onRequestOptions: PagesFunction = async () => {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
};

