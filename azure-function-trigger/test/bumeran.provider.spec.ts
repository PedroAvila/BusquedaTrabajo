import { AppConfig } from '../src/core/config';
import {
  BumeranProvider,
  detectBumeranRemoteType,
  extractBumeranId,
  extractBumeranJobPosting,
  isRelevantBumeranUrl,
  mapBumeranJobPosting,
  parseBumeranSitemap,
} from '../src/core/providers/implementations/bumeran.provider';

const SITEMAP_FIXTURE = `<?xml version="1.0" encoding="utf-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://www.bumeran.com.pe/empleos/desarrollador-net-azure-1118682200.html</loc>
    <lastmod>2026-11-30</lastmod>
  </url>
  <url>
    <loc>https://www.bumeran.com.pe/empleos/vendedor-de-cafe-1118682201.html</loc>
    <lastmod>2026-11-30</lastmod>
  </url>
  <url>
    <loc>https://www.bumeran.com.pe/perfiles/empresa_acme_13118569.html</loc>
  </url>
</urlset>`;

const JOB_PAGE_FIXTURE = `<!DOCTYPE html>
<html>
  <head>
    <script type="application/ld+json" data-react-helmet="true">
      {"@context":"http://schema.org","@type":"BreadcrumbList","itemListElement":[]}
    </script>
    <script type="application/ld+json" data-react-helmet="true">
      {
        "title": "Desarrollador .NET Senior",
        "description": "<p>Buscamos un desarrollador .NET con Azure. Modalidad 100% remoto.</p>",
        "datePosted": "2026-11-30T00:00:00.000Z",
        "validThrough": "2027-02-28T00:00:00.000Z",
        "employmentType": "FULL_TIME",
        "jobLocation": {
          "@type": "Place",
          "address": {
            "@type": "PostalAddress",
            "addressLocality": "Lima",
            "addressRegion": "Lima",
            "addressCountry": "PE"
          }
        },
        "hiringOrganization": {
          "@type": "Organization",
          "name": "Acme",
          "sameAs": "https://www.bumeran.com.pe/perfiles/empresa_acme_13118569.html"
        },
        "baseSalary": {
          "@type": "MonetaryAmount",
          "currency": "PEN",
          "value": {
            "@type": "QuantitativeValue",
            "value": 1300,
            "unitText": "MONTH"
          }
        },
        "@type": "JobPosting",
        "@context": "http://schema.org"
      }
    </script>
  </head>
  <body>
    <noscript>You need to enable JavaScript to run this app.</noscript>
  </body>
</html>`;

describe('BumeranProvider helpers', () => {
  it('parses job entries from the sitemap and ignores other URLs', () => {
    const entries = parseBumeranSitemap(SITEMAP_FIXTURE);

    expect(entries).toHaveLength(2);
    expect(entries[0]).toEqual({
      url: 'https://www.bumeran.com.pe/empleos/desarrollador-net-azure-1118682200.html',
      lastmod: '2026-11-30',
      externalId: '1118682200',
    });
  });

  it('extracts the numeric id from a posting URL', () => {
    expect(
      extractBumeranId(
        'https://www.bumeran.com.pe/empleos/desarrollador-net-azure-1118682200.html',
      ),
    ).toBe('1118682200');
    expect(extractBumeranId('https://www.bumeran.com.pe/empleos.html')).toBe(
      null,
    );
  });

  it('filters slugs by the candidate stack', () => {
    expect(
      isRelevantBumeranUrl(
        'https://www.bumeran.com.pe/empleos/desarrollador-net-azure-1118682200.html',
      ),
    ).toBe(true);
    expect(
      isRelevantBumeranUrl(
        'https://www.bumeran.com.pe/empleos/backend-node-nestjs-1118682202.html',
      ),
    ).toBe(true);
    expect(
      isRelevantBumeranUrl(
        'https://www.bumeran.com.pe/empleos/analista-programador-net-1118682204.html',
      ),
    ).toBe(true);
    expect(
      isRelevantBumeranUrl(
        'https://www.bumeran.com.pe/empleos/tech-lead-1118682205.html',
      ),
    ).toBe(true);
    expect(
      isRelevantBumeranUrl(
        'https://www.bumeran.com.pe/empleos/desarrollador-full-stack-1118682206.html',
      ),
    ).toBe(true);
    expect(
      isRelevantBumeranUrl(
        'https://www.bumeran.com.pe/empleos/vendedor-de-cafe-1118682201.html',
      ),
    ).toBe(false);
    expect(
      isRelevantBumeranUrl(
        'https://www.bumeran.com.pe/empleos/internet-sales-1118682203.html',
      ),
    ).toBe(false);
  });

  it('reads the JobPosting block and ignores other JSON-LD blocks', () => {
    const posting = extractBumeranJobPosting(JOB_PAGE_FIXTURE);

    expect(posting?.title).toBe('Desarrollador .NET Senior');
    expect(posting?.hiringOrganization?.name).toBe('Acme');
  });

  it('maps a JobPosting to a RawJobOffer', () => {
    const posting = extractBumeranJobPosting(JOB_PAGE_FIXTURE);
    if (!posting) throw new Error('Expected a JobPosting JSON-LD block');

    const job = mapBumeranJobPosting(
      posting,
      'https://www.bumeran.com.pe/empleos/desarrollador-net-azure-1118682200.html',
    );

    expect(job).toMatchObject({
      externalId: '1118682200',
      source: 'Bumeran',
      title: 'Desarrollador .NET Senior',
      company: 'Acme',
      companyUrl:
        'https://www.bumeran.com.pe/perfiles/empresa_acme_13118569.html',
      location: 'Lima, Lima, PE',
      remoteType: 'remote',
      salary: 'PEN 1300 / month',
      url: 'https://www.bumeran.com.pe/empleos/desarrollador-net-azure-1118682200.html',
    });
    expect(job?.publishedAt?.toISOString()).toBe('2026-11-30T00:00:00.000Z');
  });

  it('omits the salary when the posting hides the amount', () => {
    const job = mapBumeranJobPosting(
      {
        title: 'Backend .NET',
        hiringOrganization: { name: 'Acme' },
        baseSalary: {
          currency: 'PEN',
          value: { value: '', unitText: 'MONTH' },
        },
      },
      'https://www.bumeran.com.pe/empleos/backend-net-1118682204.html',
    );

    expect(job?.salary).toBeUndefined();
  });

  it('returns null when the page is the JavaScript-only shell', () => {
    expect(
      extractBumeranJobPosting(
        '<html><body>You need to enable JavaScript to run this app.</body></html>',
      ),
    ).toBeNull();
  });

  it('detects remote and hybrid modalities from the posting text', () => {
    expect(
      detectBumeranRemoteType('Backend .NET', 'Lima', 'Trabajo 100% remoto'),
    ).toBe('remote');
    expect(
      detectBumeranRemoteType('Backend .NET', 'Lima', 'Esquema híbrido'),
    ).toBe('hybrid');
    expect(
      detectBumeranRemoteType('Backend .NET', 'Lima', 'Puesto presencial'),
    ).toBe('onsite');
  });

  it('can be disabled through configuration', () => {
    const provider = new BumeranProvider({
      enableBumeran: false,
    } as AppConfig);

    expect(provider.isEnabled()).toBe(false);
  });
});
