import { JobNormalizerService } from '../src/core/matching/job-normalizer.service';
import { RawJobOffer } from '../src/core/providers/job-provider.interface';

function makeRaw(overrides: Partial<RawJobOffer>): RawJobOffer {
  return {
    externalId: overrides.externalId ?? '1',
    source: overrides.source ?? 'Test',
    title: overrides.title ?? 'Developer',
    company: overrides.company ?? 'Acme',
    location: 'Remote',
    remoteType: 'remote',
    url: overrides.url ?? 'https://example.com/job/1',
    description: overrides.description ?? '',
    tags: [],
    ...overrides,
  };
}

describe('JobNormalizerService', () => {
  let service: JobNormalizerService;

  beforeEach(() => {
    service = new JobNormalizerService();
  });

  it('removes HTML from description', () => {
    const raw = makeRaw({
      description: '<p>We need a <strong>C#</strong> developer.</p>',
    });
    const [normalized] = service.normalize([raw]);
    expect(normalized.cleanDescription).toBe('We need a C# developer.');
    expect(normalized.cleanDescription).not.toContain('<');
  });

  it('deduplicates jobs with same source and externalId', () => {
    const raw = makeRaw({ externalId: 'abc123', source: 'Remotive' });
    const results = service.normalize([raw, raw]);
    expect(results).toHaveLength(1);
  });

  it('strips UTM params from canonical URL', () => {
    const raw = makeRaw({
      url: 'https://example.com/job/1?utm_source=linkedin&utm_campaign=test',
    });
    const [normalized] = service.normalize([raw]);
    expect(normalized.raw.url).not.toContain('utm_source');
    expect(normalized.raw.url).toContain('example.com/job/1');
  });

  it('generates a 48-char fingerprint', () => {
    const raw = makeRaw({ externalId: 'xyz', source: 'Remotive' });
    const [normalized] = service.normalize([raw]);
    expect(normalized.fingerprint).toHaveLength(48);
  });
});
