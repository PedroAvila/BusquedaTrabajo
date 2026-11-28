export interface JobContactInfo {
  emails: string[];
  phonesOrWhatsapp: string[];
  applyUrl: string;
  postingUrl: string;
  companyWebsite?: string;
  linkedinUrls: string[];
  recruiterName?: string;
  recruiterSearchUrl: string;
  howToApplySummary: string;
}

const EMAIL_RE =
  /\b[a-z0-9._%+\-]+@(?!example\.|noreply\.|no-reply\.|donotreply\.|mailchimp\.|sendgrid\.)[a-z0-9.\-]+\.[a-z]{2,}\b/gi;

const PHONE_RE = /(?:\+?\d[\d\s\-().]{7,}\d)/g;

const LINKEDIN_RE = /https?:\/\/(?:www\.)?linkedin\.com\/[^\s"'<>)]+/gi;

const NOREPLY_DOMAINS = [
  'noreply.',
  'no-reply.',
  'donotreply.',
  'mailer.',
  'bounce.',
];
const NOREPLY_USERS = [
  'noreply',
  'no-reply',
  'donotreply',
  'notifications',
  'bounce',
  'mailer',
];

export class ContactExtractorService {
  extract(
    description: string,
    postingUrl: string,
    applyUrl: string | undefined,
    companyName: string,
    companyUrl?: string,
    recruiterName?: string,
    contactEmail?: string,
  ): JobContactInfo {
    const text = description || '';

    // --- Emails ---
    const rawEmails = [...(text.match(EMAIL_RE) ?? [])];
    if (contactEmail) {
      const [user, domain] = contactEmail.split('@');
      if (
        !NOREPLY_DOMAINS.some((d) => (domain ?? '').includes(d)) &&
        !NOREPLY_USERS.includes(user ?? '')
      ) {
        rawEmails.unshift(contactEmail);
      }
    }
    const emails = [
      ...new Set(
        rawEmails
          .map((e) => e.toLowerCase())
          .filter((e) => {
            const [user, domain] = e.split('@');
            return (
              !NOREPLY_DOMAINS.some((d) => (domain ?? '').includes(d)) &&
              !NOREPLY_USERS.includes(user ?? '')
            );
          }),
      ),
    ];

    // --- Phones / WhatsApp ---
    const rawPhones = [...(text.match(PHONE_RE) ?? [])];
    const phonesOrWhatsapp = [
      ...new Set(
        rawPhones
          .map((p) => p.trim())
          .filter((p) => p.replace(/\D/g, '').length >= 7),
      ),
    ].slice(0, 3);

    // --- LinkedIn URLs in text ---
    const linkedinUrls = [
      ...new Set([...(text.match(LINKEDIN_RE) ?? [])]),
    ].slice(0, 3);

    // --- Company website ---
    const companyWebsite = companyUrl || undefined;

    // --- Recruiter search fallback ---
    const searchQuery = encodeURIComponent(
      `${companyName} talent acquisition recruiter`,
    );
    const recruiterSearchUrl = `https://www.linkedin.com/search/results/people/?keywords=${searchQuery}`;

    // --- Apply URL resolution ---
    const resolvedApplyUrl = applyUrl || postingUrl;

    // --- howToApplySummary ---
    let summary = '';
    if (emails.length > 0) {
      summary += `Envía tu CV directamente a: ${emails.slice(0, 2).join(', ')}. `;
    }
    if (resolvedApplyUrl && resolvedApplyUrl !== postingUrl) {
      summary += `Postula directamente en el ATS de la empresa. `;
    } else if (resolvedApplyUrl) {
      summary += `Postula desde el enlace de la publicación. `;
    }
    if (linkedinUrls.length > 0) {
      summary += `LinkedIn del equipo/empresa disponible. `;
    }
    if (emails.length === 0 && linkedinUrls.length === 0) {
      summary += `No se encontró correo directo — usa el enlace sugerido para contactar al equipo de Talent Acquisition en LinkedIn.`;
    }

    return {
      emails,
      phonesOrWhatsapp,
      applyUrl: resolvedApplyUrl,
      postingUrl,
      companyWebsite,
      linkedinUrls,
      recruiterName,
      recruiterSearchUrl,
      howToApplySummary: summary.trim(),
    };
  }
}
