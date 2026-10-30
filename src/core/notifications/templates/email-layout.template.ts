import { emailConfig } from '@/core/config/email.config'
import { TemplateEngine } from '@/core/notifications/services/TemplateEngine'

/**
 * Action link/button options for email layout.
 */
export interface EmailActionLink {
  label: string
  url: string
  variant?: 'primary' | 'secondary'
}

/**
 * Standard configuration options for COALRR HTML Email Layout.
 */
export interface EmailLayoutOptions {
  /** Optional subject/title displayed as a prominent header */
  title?: string
  /** Optional department or category subtitle */
  subtitle?: string
  /** Recipient greeting name (e.g. "Rajesh Mondal" or "Sir") */
  recipientName?: string
  /** Main message HTML or plain text body */
  messageHtml: string
  /** Optional interactive button/link (e.g. Reset Password, View Claim) */
  actionLink?: { label: string; url: string; variant?: 'primary' | 'secondary' }
  /** Optional One-Time Password (OTP) displayed in a high-visibility security box */
  otp?: string
  /** OTP validity window in minutes (defaults to 10) */
  otpExpiresInMinutes?: number
  /** Optional additional footer text placed before the statutory disclaimer */
  footerText?: string
  /** Configurable logo URL (defaults to emailConfig defaultLogoPath) */
  logoUrl?: string
  /** Optional claim reference, proposal code, or notice tracking number */
  referenceId?: string
}

/**
 * Helper to escape HTML characters safely using TemplateEngine.
 */
function escape(str?: string): string {
  if (!str) return ''
  return TemplateEngine.escapeHtml(str)
}

/**
 * Formats a message string into HTML paragraphs if raw HTML is not provided.
 */
function formatMessageContent(content: string): string {
  if (!content) return ''

  // If the content already contains block HTML tags, preserve it
  if (/<(p|div|table|ul|ol|h[1-6]|blockquote)/i.test(content)) {
    return content
  }

  // Convert double newlines into distinct paragraphs, and single newlines into <br/>
  const paragraphs = content
    .split(/\r?\n\r?\n/)
    .map((para) => para.trim())
    .filter(Boolean)

  if (paragraphs.length === 0) {
    return `<p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">${escape(content).replace(/\r?\n/g, '<br/>')}</p>`
  }

  return paragraphs
    .map(
      (para) =>
        `<p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">${escape(para).replace(/\r?\n/g, '<br/>')}</p>`
    )
    .join('')
}

/**
 * Renders the responsive, client-compatible HTML email template.
 * Features:
 *  - Header with Eastern Coalfields Limited (ECL) logo and bilingual identity
 *  - Personalized greeting & formatted body content
 *  - Optional OTP verification box
 *  - Optional action link/button
 *  - Footer with mandatory NIC / ECL statutory disclaimer
 */
export function renderEmailLayout(options: EmailLayoutOptions): string {
  const {
    title,
    subtitle,
    recipientName,
    messageHtml,
    actionLink,
    otp,
    otpExpiresInMinutes = 10,
    footerText,
    logoUrl,
    referenceId,
  } = options

  // Resolve absolute logo URL (fall back to absolute appUrl + default path)
  const resolvedLogoUrl =
    logoUrl ||
    (emailConfig.defaultLogoPath.startsWith('http')
      ? emailConfig.defaultLogoPath
      : `${emailConfig.appUrl.replace(/\/$/, '')}${emailConfig.defaultLogoPath}`)

  // Determine greeting
  let greeting = 'Hello Sir / Madam,'
  if (recipientName && recipientName.trim()) {
    const trimmed = recipientName.trim()
    if (/^(dear|hello|namaste|respec)/i.test(trimmed)) {
      greeting = escape(trimmed)
      if (!greeting.endsWith(',')) greeting += ','
    } else if (trimmed.toLowerCase() === 'sir') {
      greeting = 'Hello Sir,'
    } else {
      greeting = `Dear ${escape(trimmed)},`
    }
  }

  const formattedBody = formatMessageContent(messageHtml)

  // OTP HTML block (if provided)
  const otpBlockHtml = otp
    ? `
      <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin: 24px 0;">
        <tr>
          <td align="center" style="background-color: #f0f7ff; border: 1.5px dashed #0284c7; border-radius: 8px; padding: 20px 24px;">
            <div style="font-size: 11px; font-weight: 700; letter-spacing: 1.5px; color: #0369a1; text-transform: uppercase; margin-bottom: 8px;">
              ONE-TIME PASSWORD (OTP)
            </div>
            <div style="font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #0f172a; font-family: 'Courier New', Courier, monospace; margin: 8px 0;">
              ${escape(otp)}
            </div>
            <div style="font-size: 12px; color: #64748b; line-height: 1.4; margin-top: 8px;">
              Valid for <strong>${otpExpiresInMinutes} minutes</strong>. Do not share this OTP with anyone, including ECL officials.
            </div>
          </td>
        </tr>
      </table>
    `
    : ''

  // Action Button HTML block (if provided)
  const actionButtonHtml = actionLink
    ? `
      <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin: 28px 0 16px 0;">
        <tr>
          <td align="center">
            <table role="presentation" border="0" cellpadding="0" cellspacing="0">
              <tr>
                <td align="center" bgcolor="#0b2572" style="border-radius: 6px;">
                  <a href="${escape(actionLink.url)}" target="_blank" style="display: inline-block; padding: 14px 32px; font-size: 15px; font-weight: 600; color: #ffffff; text-decoration: none; border-radius: 6px; background-color: #0b2572; border: 1px solid #0b2572;">
                    ${escape(actionLink.label)} &rarr;
                  </a>
                </td>
              </tr>
            </table>
            <div style="font-size: 12px; color: #64748b; line-height: 1.5; margin-top: 14px; text-align: center;">
              If the button does not work, copy and paste this link into your browser:<br/>
              <a href="${escape(actionLink.url)}" style="color: #0284c7; word-break: break-all; text-decoration: underline;">${escape(actionLink.url)}</a>
            </div>
          </td>
        </tr>
      </table>
    `
    : ''

  // Reference Badge (if provided)
  const referenceBadgeHtml = referenceId
    ? `
      <div style="display: inline-block; background-color: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 4px; padding: 4px 10px; font-size: 12px; font-weight: 600; color: #475569; margin-bottom: 16px; font-family: monospace;">
        Reference: ${escape(referenceId)}
      </div>
    `
    : ''

  // Title header block (if provided)
  const titleBlockHtml = title
    ? `
      <h2 style="font-size: 20px; font-weight: 700; color: #0f172a; margin: 0 0 12px 0; line-height: 1.35;">
        ${escape(title)}
      </h2>
    `
    : ''

  const subtitleBlockHtml = subtitle
    ? `
      <p style="font-size: 13px; font-weight: 500; color: #64748b; margin: 0 0 16px 0; text-transform: uppercase; letter-spacing: 0.5px;">
        ${escape(subtitle)}
      </p>
    `
    : ''

  // Custom footer text (if provided)
  const customFooterHtml = footerText
    ? `
      <p style="font-size: 13px; color: #475569; line-height: 1.5; margin: 0 0 16px 0;">
        ${escape(footerText)}
      </p>
    `
    : ''

  return `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" lang="en">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="format-detection" content="telephone=no" />
  <meta name="x-apple-disable-message-reformatting" />
  <title>${escape(title || emailConfig.companyNameEn)}</title>
  <!--[if mso]>
  <style type="text/css">
    body, table, td, h1, h2, h3, p, a, div { font-family: Arial, sans-serif !important; }
  </style>
  <![endif]-->
  <style type="text/css">
    body {
      margin: 0;
      padding: 0;
      -webkit-text-size-adjust: 100%;
      -ms-text-size-adjust: 100%;
      background-color: #f1f5f9;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
    }
    table {
      border-collapse: collapse;
      mso-table-lspace: 0pt;
      mso-table-rspace: 0pt;
    }
    img {
      border: 0;
      height: auto;
      line-height: 100%;
      outline: none;
      text-decoration: none;
      -ms-interpolation-mode: bicubic;
    }
    a {
      color: #0284c7;
      text-decoration: none;
    }
    @media only screen and (max-width: 620px) {
      .email-container {
        width: 100% !important;
        margin: auto !important;
      }
      .stack-column {
        display: block !important;
        width: 100% !important;
        max-width: 100% !important;
        text-align: center !important;
      }
      .stack-logo {
        margin: 0 auto 12px auto !important;
      }
      .mobile-padding {
        padding-left: 20px !important;
        padding-right: 20px !important;
      }
    }
  </style>
</head>
<body style="margin: 0; padding: 24px 0; background-color: #f1f5f9; -webkit-font-smoothing: antialiased;">
  <!-- Hidden Preheader snippet -->
  <div style="display: none; font-size: 1px; color: #f1f5f9; line-height: 1px; max-height: 0px; max-width: 0px; opacity: 0; overflow: hidden;">
    ${escape(title || 'Official Notification from Eastern Coalfields Limited')}
  </div>

  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
    <tr>
      <td align="center">
        <!-- Main Card Container (600px Max) -->
        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" class="email-container" style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; border: 1px solid #e2e8f0; border-top: 4px solid #0b2572; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
          
          <!-- Header Section -->
          <tr>
            <td style="padding: 24px 32px 20px 32px; border-bottom: 2px solid #0b2572; background-color: #ffffff;" class="mobile-padding">
              <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                  <!-- ECL Logo -->
                  <td width="90" valign="middle" class="stack-column stack-logo">
                    <img src="${escape(resolvedLogoUrl)}" alt="ECL Logo" width="80" height="80" style="display: block; width: 80px; height: 80px; max-width: 80px; object-fit: contain;" />
                  </td>
                  <!-- Organization Branding -->
                  <td valign="middle" style="padding-left: 16px;" class="stack-column">
                    <div style="font-size: 16px; font-weight: 700; color: #0b2572; line-height: 1.25; margin-bottom: 2px;">
                      ${escape(emailConfig.companyNameHi)}
                    </div>
                    <div style="font-size: 15px; font-weight: 700; color: #0f172a; line-height: 1.25; letter-spacing: 0.2px;">
                      ${escape(emailConfig.companyNameEn.toUpperCase())}
                    </div>
                    <div style="font-size: 11px; font-weight: 500; color: #64748b; line-height: 1.35; margin-top: 2px;">
                      ${escape(emailConfig.subsidiaryText)}
                    </div>
                    <div style="font-size: 11px; font-weight: 600; color: #0369a1; line-height: 1.35; margin-top: 2px;">
                      ${escape(emailConfig.portalTitle)}
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Body Content Section -->
          <tr>
            <td style="padding: 32px; background-color: #ffffff;" class="mobile-padding">
              ${referenceBadgeHtml}
              ${titleBlockHtml}
              ${subtitleBlockHtml}

              <!-- Greeting -->
              <div style="font-size: 15px; font-weight: 600; color: #1e293b; margin: 0 0 16px 0;">
                ${greeting}
              </div>

              <!-- Main Message -->
              <div style="font-size: 15px; line-height: 1.6; color: #334155;">
                ${formattedBody}
              </div>

              <!-- OTP Box (Conditional) -->
              ${otpBlockHtml}

              <!-- Action Link / Button (Conditional) -->
              ${actionButtonHtml}

              <!-- Sign-off -->
              <div style="margin-top: 28px; padding-top: 16px; font-size: 14px; line-height: 1.5; color: #475569;">
                Regards,<br/>
                <strong style="color: #0f172a;">Land &amp; Revenue Department</strong><br/>
                <span>Eastern Coalfields Limited (CIL)</span>
              </div>
            </td>
          </tr>

          <!-- Footer Section -->
          <tr>
            <td style="padding: 24px 32px; background-color: #f8fafc; border-top: 1px solid #e2e8f0;" class="mobile-padding">
              ${customFooterHtml}
              
              <!-- Helpdesk Note -->
              <div style="font-size: 12px; color: #64748b; line-height: 1.5; margin-bottom: 14px; text-align: center;">
                For support or inquiries, visit the official portal at 
                <a href="${emailConfig.appUrl}" style="color: #0284c7; text-decoration: underline;">${emailConfig.appUrl}</a>.
              </div>

              <!-- Statutory Disclaimer (NIC & ECL) -->
              <div style="padding: 12px 14px; background-color: #f1f5f9; border-radius: 6px; border: 1px solid #e2e8f0; font-size: 11px; line-height: 1.5; color: #475569; text-align: center; margin-bottom: 12px;">
                <strong>Statutory Disclaimer:</strong> ${escape(emailConfig.statutoryDisclaimer)}
              </div>

              <!-- System Notice -->
              <div style="font-size: 11px; color: #94a3b8; line-height: 1.4; text-align: center;">
                This is an automated system notification from COALRR. Please do not reply directly to this email address.
              </div>
            </td>
          </tr>

        </table>
        <!-- End Main Card Container -->
      </td>
    </tr>
  </table>
</body>
</html>`
}

/**
 * Renders a clean plain-text fallback version of the email layout.
 */
export function renderEmailText(options: EmailLayoutOptions): string {
  const {
    title,
    subtitle,
    recipientName,
    messageHtml,
    actionLink,
    otp,
    otpExpiresInMinutes = 10,
    footerText,
    referenceId,
  } = options

  // Strip any HTML tags from message content for clean text
  const plainMessage = messageHtml
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .trim()

  let greeting = 'Hello Sir / Madam,'
  if (recipientName && recipientName.trim()) {
    const trimmed = recipientName.trim()
    if (/^(dear|hello|namaste|respec)/i.test(trimmed)) {
      greeting = trimmed
      if (!greeting.endsWith(',')) greeting += ','
    } else if (trimmed.toLowerCase() === 'sir') {
      greeting = 'Hello Sir,'
    } else {
      greeting = `Dear ${trimmed},`
    }
  }

  const divider = '======================================================================'
  const subDivider = '----------------------------------------------------------------------'

  const lines: string[] = []

  lines.push(divider)
  lines.push(`${emailConfig.companyNameHi} / ${emailConfig.companyNameEn.toUpperCase()}`)
  lines.push(`${emailConfig.subsidiaryText} | ${emailConfig.portalTitle}`)
  lines.push(divider)
  lines.push('')

  if (referenceId) {
    lines.push(`[Reference: ${referenceId}]`)
    lines.push('')
  }

  if (title) {
    lines.push(title.toUpperCase())
    if (subtitle) lines.push(subtitle)
    lines.push(subDivider)
    lines.push('')
  }

  lines.push(greeting)
  lines.push('')
  lines.push(plainMessage)
  lines.push('')

  if (otp) {
    lines.push(subDivider)
    lines.push(`ONE-TIME PASSWORD (OTP): ${otp}`)
    lines.push(`(Valid for ${otpExpiresInMinutes} minutes. Do not share this OTP with anyone.)`)
    lines.push(subDivider)
    lines.push('')
  }

  if (actionLink) {
    lines.push(`ACTION: ${actionLink.label}`)
    lines.push(`URL: ${actionLink.url}`)
    lines.push('')
  }

  lines.push('Regards,')
  lines.push('Land & Revenue Department')
  lines.push('Eastern Coalfields Limited (CIL)')
  lines.push('')

  if (footerText) {
    lines.push(footerText)
    lines.push('')
  }

  lines.push(divider)
  lines.push(`Statutory Disclaimer: ${emailConfig.statutoryDisclaimer}`)
  lines.push('This is an automated system notification. Please do not reply directly to this email.')
  lines.push(divider)

  return lines.join('\n')
}

/**
 * Returns both HTML and text representations of the email wrapped in the official ECL layout.
 */
export function wrapInEmailLayout(options: EmailLayoutOptions): { html: string; text: string } {
  return {
    html: renderEmailLayout(options),
    text: renderEmailText(options),
  }
}
