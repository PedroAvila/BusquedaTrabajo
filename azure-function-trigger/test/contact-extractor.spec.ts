import { ContactExtractorService } from '../src/core/matching/contact-extractor.service';

describe('ContactExtractorService', () => {
  let service: ContactExtractorService;

  beforeEach(() => {
    service = new ContactExtractorService();
  });

  it('extracts valid emails from description', () => {
    const result = service.extract(
      'Send your CV to jobs@acme.com or hr@acme.io',
      'https://acme.com/job/1',
      undefined,
      'Acme Corp',
    );
    expect(result.emails).toContain('jobs@acme.com');
    expect(result.emails).toContain('hr@acme.io');
  });

  it('filters out noreply emails', () => {
    const result = service.extract(
      'Contact noreply@acme.com for info',
      'https://acme.com/job/1',
      undefined,
      'Acme Corp',
    );
    expect(result.emails).toHaveLength(0);
  });

  it('extracts LinkedIn URLs from description', () => {
    const result = service.extract(
      'Visit https://www.linkedin.com/company/acme for more info.',
      'https://acme.com/job/1',
      undefined,
      'Acme Corp',
    );
    expect(result.linkedinUrls.length).toBeGreaterThan(0);
    expect(result.linkedinUrls[0]).toContain('linkedin.com');
  });

  it('provides recruiter search fallback when no contact info found', () => {
    const result = service.extract(
      'No contact info here.',
      'https://acme.com/job/1',
      undefined,
      'Acme Corp',
    );
    expect(result.recruiterSearchUrl).toContain('linkedin.com/search');
    expect(result.recruiterSearchUrl).toContain('Acme');
    expect(result.howToApplySummary).toContain('LinkedIn');
  });

  it('distinguishes applyUrl from postingUrl when different', () => {
    const result = service.extract(
      '',
      'https://portal.com/job/123',
      'https://ats.greenhouse.io/apply/123',
      'Acme Corp',
    );
    expect(result.postingUrl).toBe('https://portal.com/job/123');
    expect(result.applyUrl).toBe('https://ats.greenhouse.io/apply/123');
  });

  it('uses postingUrl as applyUrl fallback when applyUrl is undefined', () => {
    const result = service.extract(
      '',
      'https://portal.com/job/456',
      undefined,
      'Acme Corp',
    );
    expect(result.applyUrl).toBe('https://portal.com/job/456');
  });
});
