// Sign-in link email for the learning portal. Sent as HTML with a plain-text
// alternative, so a mail program that won't show the design still gets the
// same words and the link. Colors and type follow the site (global.css):
// paper, ink, CfA green, gold.

const PAPER = '#efeee6';
const RAISED = '#f7f6f0';
const INK = '#232a24';
const GREEN = '#2e5e4e';
const GOLD = '#b07e22';
const LINE = '#d9d8cd';
const SOFT = '#5a6055';
const SERIF = "'Iowan Old Style','Palatino Linotype',Palatino,'Book Antiqua',Georgia,serif";
const SANS = "'Avenir Next',Avenir,'Segoe UI',-apple-system,Helvetica,Arial,sans-serif";

export const SIGN_IN_SUBJECT = 'Your Center for Anthroposophy sign-in link';

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildSignInEmail({ firstName, signInLink, requestUrl }) {
  const name = String(firstName || '').trim() || 'colleague';

  const text = [
    `Dear ${name},`,
    '',
    'Here is your secure sign-in link for the Center for Anthroposophy',
    'learning portal:',
    '',
    signInLink,
    '',
    'The link is personal to you, works once and expires shortly. If it has expired,',
    `request a fresh one any time at ${requestUrl}`,
    '',
    "If you didn't request this, you can safely ignore this email.",
    '',
    'Warmly,',
    'Center for Anthroposophy',
    'office@centerforanthroposophy.org',
  ].join('\n');

  const link = escapeHtml(signInLink);
  const request = escapeHtml(requestUrl);
  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:${PAPER};">
<div style="font-family:${SANS};max-width:520px;margin:0 auto;padding:40px 20px;background:${PAPER};color:${INK};">
  <div style="margin-bottom:28px;padding-bottom:14px;border-bottom:2px solid ${GOLD};">
    <span style="font-family:${SERIF};font-size:22px;font-weight:600;color:${GREEN};letter-spacing:-0.01em;">Center for Anthroposophy</span>
  </div>
  <p style="font-size:15px;line-height:1.65;margin:0 0 12px;">Dear ${escapeHtml(name)},</p>
  <h1 style="font-family:${SERIF};font-size:26px;font-weight:400;color:${INK};margin:0 0 16px;line-height:1.25;">Here is your sign-in link.</h1>
  <p style="font-size:15px;color:${SOFT};line-height:1.65;margin:0 0 20px;">Click the button below to sign in to the Center for Anthroposophy learning portal. The link is personal to you, works once and expires shortly.</p>
  <a href="${link}" style="display:inline-block;background:${GREEN};color:#ffffff;text-decoration:none;padding:13px 26px;border-radius:8px;font-size:15px;font-weight:600;margin-top:4px;">Sign in</a>
  <p style="font-size:12px;color:${SOFT};line-height:1.6;margin:16px 0 0;word-break:break-all;">Or paste this link into your browser:<br><a href="${link}" style="color:${GREEN};">${link}</a></p>
  <div style="margin-top:28px;padding:14px 16px;background:${RAISED};border:1px solid ${LINE};border-radius:8px;font-size:13px;color:${SOFT};line-height:1.6;">
    If the link has expired, <a href="${request}" style="color:${GREEN};">request a fresh one</a> any time.
  </div>
  <p style="font-size:12px;color:${SOFT};margin-top:32px;border-top:1px solid ${LINE};padding-top:20px;line-height:1.6;">If you didn't request this, you can safely ignore this email.</p>
  <p style="font-size:13px;color:${INK};margin:8px 0 0;line-height:1.6;">Warmly,<br>Center for Anthroposophy<br><a href="mailto:office@centerforanthroposophy.org" style="color:${GREEN};text-decoration:none;">office@centerforanthroposophy.org</a></p>
</div>
</body></html>`;

  return { subject: SIGN_IN_SUBJECT, text, html };
}
