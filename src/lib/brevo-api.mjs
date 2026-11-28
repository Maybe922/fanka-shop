// Brevo transactional email over HTTPS (port 443).
// The Japan server's provider blocks outbound SMTP (25/465/587/2525), so mail
// goes through https://api.brevo.com instead of smtp-relay.brevo.com.
// Never log the API key, recipients or message bodies.
const ENDPOINT = 'https://api.brevo.com/v3/smtp/email';

/**
 * @param {{apiKey: string, sender: {name: string, email: string}, to: string, subject: string, text: string, html?: string}} mail
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<boolean>} true only when Brevo accepted the message.
 */
export async function sendBrevoEmail(mail, fetchImpl = fetch) {
  const res = await fetchImpl(ENDPOINT, {
    method: 'POST',
    headers: { 'api-key': mail.apiKey, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: mail.sender,
      to: [{ email: mail.to }],
      subject: mail.subject,
      textContent: mail.text,
      ...(mail.html ? { htmlContent: mail.html } : {}),
    }),
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  });
  if (res.status !== 201) {
    // Status only: the body can echo request details.
    console.warn('[brevo] send rejected', res.status);
    return false;
  }
  const data = await res.json().catch(() => null);
  return typeof data?.messageId === 'string';
}
