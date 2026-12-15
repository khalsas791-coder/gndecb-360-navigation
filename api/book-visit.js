/**
 * Optional Vercel Serverless Function for College Visit Booking Emails.
 * Configure RESEND_API_KEY (and optional BOOKING_FROM_EMAIL) in Vercel Project Env Vars
 * to deliver direct server-side emails to khalsas791@gmail.com.
 */
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) {
    return res.status(501).json({ ok: false, configured: false, error: 'Server email relay not configured' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim();
    const phone = String(body.phone || '').trim();
    const visitDate = String(body.visitDate || '').trim();
    const tourPreference = 'College Tour';

    if (!name || !email || !visitDate) {
      return res.status(400).json({ ok: false, error: 'Name, email, and visit date are required.' });
    }

    const recipient = 'khalsas791@gmail.com';
    const fromAddress = process.env.BOOKING_FROM_EMAIL || 'GNDEC Bidar 360 Tour <onboarding@resend.dev>';

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [recipient],
        reply_to: email,
        subject: `New College Tour Booking: ${name} (${visitDate})`,
        html: `
          <h2>New GNDECB College Visit Appointment</h2>
          <table style="border-collapse:collapse;font-family:sans-serif;font-size:14px;">
            <tr><td style="padding:6px 12px;font-weight:bold;">Visitor Name</td><td style="padding:6px 12px;">${escapeHtml(name)}</td></tr>
            <tr><td style="padding:6px 12px;font-weight:bold;">Visitor Email</td><td style="padding:6px 12px;">${escapeHtml(email)}</td></tr>
            ${phone ? `<tr><td style="padding:6px 12px;font-weight:bold;">Phone</td><td style="padding:6px 12px;">${escapeHtml(phone)}</td></tr>` : ''}
            <tr><td style="padding:6px 12px;font-weight:bold;">Tour Preference</td><td style="padding:6px 12px;">${tourPreference}</td></tr>
            <tr><td style="padding:6px 12px;font-weight:bold;">Preferred Date</td><td style="padding:6px 12px;">${escapeHtml(visitDate)}</td></tr>
          </table>
        `
      })
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return res.status(502).json({ ok: false, error: data.message || 'Email provider error' });
    }
    return res.status(200).json({ ok: true, id: data.id || null });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || 'Internal error' });
  }
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
