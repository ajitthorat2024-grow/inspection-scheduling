import "server-only";

const GRAPH_TENANT_ID = process.env.GRAPH_TENANT_ID;
const GRAPH_CLIENT_ID = process.env.GRAPH_CLIENT_ID;
const GRAPH_CLIENT_SECRET = process.env.GRAPH_CLIENT_SECRET;
const GRAPH_SENDER_EMAIL = process.env.GRAPH_SENDER_EMAIL;

interface SendMailOptions {
  to: string;
  subject: string;
  body: string;
}

interface CachedToken {
  value: string;
  expiresAt: number;
}

let cachedToken: CachedToken | null = null;

/**
 * App-only (client credentials) Graph token, cached in memory for its
 * lifetime minus a 30s safety margin — this route can be hit repeatedly in
 * a demo session and each token is valid for ~60 minutes.
 */
async function getAccessToken(): Promise<string> {
  if (!GRAPH_TENANT_ID || !GRAPH_CLIENT_ID || !GRAPH_CLIENT_SECRET) {
    throw new Error(
      "Microsoft Graph is not configured. Set GRAPH_TENANT_ID, GRAPH_CLIENT_ID, and GRAPH_CLIENT_SECRET in inspectiq-demo/.env.local.",
    );
  }
  if (cachedToken && cachedToken.expiresAt > Date.now() + 30_000) {
    return cachedToken.value;
  }

  const response = await fetch(`https://login.microsoftonline.com/${GRAPH_TENANT_ID}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: GRAPH_CLIENT_ID,
      client_secret: GRAPH_CLIENT_SECRET,
      scope: "https://graph.microsoft.com/.default",
    }),
  });
  if (!response.ok) {
    throw new Error(`Failed to acquire a Microsoft Graph access token (${response.status}): ${await response.text()}`);
  }
  const { access_token, expires_in } = (await response.json()) as {
    access_token: string;
    expires_in: number;
  };
  cachedToken = { value: access_token, expiresAt: Date.now() + expires_in * 1000 };
  return access_token;
}

/**
 * Sends a plain-text email via Microsoft Graph's application-permission
 * sendMail (Mail.Send), always as the fixed GRAPH_SENDER_EMAIL demo mailbox
 * — never as the recipient inspector, since this demo's inspector roster
 * doesn't have real Microsoft 365 mailboxes of its own.
 */
export async function sendMail({ to, subject, body }: SendMailOptions): Promise<void> {
  if (!GRAPH_SENDER_EMAIL) {
    throw new Error("Microsoft Graph is not configured. Set GRAPH_SENDER_EMAIL in inspectiq-demo/.env.local.");
  }
  const token = await getAccessToken();

  const response = await fetch(
    `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(GRAPH_SENDER_EMAIL)}/sendMail`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: {
          subject,
          body: { contentType: "Text", content: body },
          toRecipients: [{ emailAddress: { address: to } }],
        },
        saveToSentItems: false,
      }),
    },
  );
  if (!response.ok) {
    throw new Error(`Failed to send email via Microsoft Graph (${response.status}): ${await response.text()}`);
  }
}
