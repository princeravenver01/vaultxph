const nodemailer = require('nodemailer');

function getTransporter() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.hostinger.com',
    port: Number(process.env.SMTP_PORT || 465),
    secure: process.env.SMTP_SECURE !== 'false',
    auth: {
      user: process.env.SMTP_USER || 'noreply@vaultxph.vip',
      pass: process.env.SMTP_PASS || 'VUVUKa2026!',
    },
  });
}

function buildOtpEmailHtml({ fullName, otpCode, purpose = 'Security Verification' }) {
  const safeName = String(fullName || 'Valued Member')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const safePurpose = String(purpose || 'Security Verification')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const digits = String(otpCode || '').split('');

  const digitCells = digits
    .map(
      (d) => `
      <td style="padding: 0 4px;">
        <div style="width: 44px; height: 54px; line-height: 54px; text-align: center; border-radius: 10px; background: #070B12; border: 1px solid rgba(226, 193, 133, 0.45); color: #E2C185; font-family: 'Courier New', monospace; font-size: 26px; font-weight: 800; letter-spacing: 0;">
          ${d}
        </div>
      </td>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>VaultX PH — ${safePurpose}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #070B12; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #F8FAFC;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #070B12; padding: 36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 560px; background: #0C1320; border: 1px solid rgba(226, 193, 133, 0.28); border-radius: 20px; overflow: hidden; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);">
          <!-- Top Gold Accent Bar -->
          <tr>
            <td style="height: 4px; background: linear-gradient(90deg, #B8914B 0%, #E2C185 50%, #B8914B 100%);"></td>
          </tr>

          <!-- Brand Header -->
          <tr>
            <td style="padding: 28px 32px 18px; border-bottom: 1px solid rgba(255, 255, 255, 0.06);">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td>
                    <div style="font-size: 22px; font-weight: 800; letter-spacing: 0.04em; color: #F8FAFC;">
                      VAULT<span style="color: #E2C185;">X</span> <span style="font-size: 12px; font-weight: 700; color: #E2C185; letter-spacing: 0.14em; vertical-align: middle;">PH</span>
                    </div>
                  </td>
                  <td align="right">
                    <span style="display: inline-block; padding: 5px 12px; border-radius: 999px; background: rgba(226, 193, 133, 0.12); border: 1px solid rgba(226, 193, 133, 0.3); color: #E2C185; font-size: 11px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase;">
                      ${safePurpose}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Body Content -->
          <tr>
            <td style="padding: 30px 32px 24px;">
              <p style="margin: 0 0 10px; font-size: 14px; color: #94A3B8;">
                Hello, <strong style="color: #F8FAFC;">${safeName}</strong>
              </p>
              <h1 style="margin: 0 0 12px; font-size: 22px; font-weight: 800; color: #F8FAFC; letter-spacing: -0.02em;">
                Your One-Time Verification Code
              </h1>
              <p style="margin: 0 0 24px; font-size: 14px; line-height: 1.6; color: #CBD5E1;">
                Use the 6-digit security code below to authorize your <strong style="color: #E2C185;">${safePurpose}</strong> request on VaultX PH.
              </p>

              <!-- OTP Box -->
              <div style="padding: 22px 16px; border-radius: 16px; background: #101A2C; border: 1px solid rgba(226, 193, 133, 0.22); text-align: center; margin-bottom: 22px;">
                <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center">
                  <tr>
                    ${digitCells}
                  </tr>
                </table>
                <div style="margin-top: 14px; font-size: 12px; color: #94A3B8;">
                  This code expires in <strong style="color: #E2C185;">15 minutes</strong>.
                </div>
              </div>

              <!-- Security Notice -->
              <div style="padding: 14px 16px; border-radius: 12px; background: rgba(248, 113, 113, 0.07); border: 1px solid rgba(248, 113, 113, 0.2); font-size: 12.5px; line-height: 1.55; color: #CBD5E1;">
                <strong style="color: #FCA5A5;">Security Notice:</strong> VaultX PH staff will never ask you for this verification code. If you did not initiate this request, please ignore this email and review your account security settings immediately.
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 18px 32px 26px; border-top: 1px solid rgba(255, 255, 255, 0.06); text-align: center;">
              <p style="margin: 0 0 4px; font-size: 12px; color: #64748B;">
                VaultX PH • Quantitative Asset &amp; Yield Architecture
              </p>
              <p style="margin: 0; font-size: 11px; color: #475569;">
                Automated security message from noreply@vaultxph.vip — please do not reply.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendOtpEmail({ to, fullName, otpCode, purpose = 'Security Verification' }) {
  const transporter = getTransporter();
  const from = process.env.SMTP_FROM || '"VaultX PH" <noreply@vaultxph.vip>';
  const subject = `VaultX PH — ${otpCode} is your ${purpose} code`;

  return transporter.sendMail({
    from,
    to,
    subject,
    text: `Hello ${fullName || 'Member'}, your VaultX PH ${purpose} OTP code is ${otpCode}. It expires in 15 minutes. Never share this code with anyone.`,
    html: buildOtpEmailHtml({ fullName, otpCode, purpose }),
  });
}

module.exports = {
  sendOtpEmail,
  buildOtpEmailHtml,
};

