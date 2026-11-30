import { ProfileMatcherService } from '../src/core/matching/profile-matcher.service';
import { NormalizedJob } from '../src/core/matching/job-normalizer.service';

function makeJob(
  overrides: Partial<NormalizedJob['raw']> & { description?: string },
): NormalizedJob {
  const description = overrides.description ?? '';
  return {
    fingerprint: 'test-fp',
    summarySnippet: description.slice(0, 100),
    cleanDescription: description,
    raw: {
      externalId: '1',
      source: 'Test',
      title: overrides.title ?? 'Software Developer',
      company: overrides.company ?? 'Acme',
      location: overrides.location ?? 'Remote',
      remoteType: overrides.remoteType ?? 'remote',
      url: 'https://example.com/job/1',
      description,
      tags: overrides.tags ?? [],
      ...overrides,
    },
  };
}

describe('ProfileMatcherService', () => {
  let service: ProfileMatcherService;

  beforeEach(() => {
    service = new ProfileMatcherService({ minMatchScore: 45 });
  });

  it('scores C# .NET Azure job highly', () => {
    const job = makeJob({
      title: 'Senior C# .NET Developer',
      description:
        'We need a Senior C# developer with Azure Functions, .NET Core 6, SQL Server and Microservices.',
      location: 'Remote LATAM',
    });
    const result = service.score(job);
    expect(result.score).toBeGreaterThanOrEqual(60);
    expect(result.matchedSkills).toContain('C#');
    expect(result.matchedSkills).toContain('.NET');
  });

  it('scores NestJS Node.js job positively', () => {
    const job = makeJob({
      title: 'Senior Backend Developer NestJS',
      description:
        'NestJS, Node.js, TypeScript, Azure App Service, SQL Server backend role. Remote.',
      location: 'Remote USA',
    });
    const result = service.score(job);
    expect(result.score).toBeGreaterThanOrEqual(45);
    expect(result.matchedSkills).toContain('NestJS');
  });

  it('passes a pure NestJS/Node backend role without Azure or SQL', () => {
    const job = makeJob({
      title: 'Senior NestJS Backend Developer',
      description:
        'NestJS, Node.js and TypeScript for a remote product team building backend services.',
      location: 'Remote LATAM',
    });
    const result = service.score(job);

    expect(result.score).toBeGreaterThanOrEqual(45);
    expect(result.matchedSkills).toEqual(
      expect.arrayContaining(['NestJS', 'Node.js', 'TypeScript']),
    );
  });

  it('excludes Junior jobs', () => {
    const job = makeJob({
      title: 'Junior .NET Developer',
      description: 'C# .NET junior role. Remote.',
      location: 'Remote',
    });
    const results = service.filter([job]);
    expect(results).toHaveLength(0);
  });

  it('excludes on-site only jobs', () => {
    const job = makeJob({
      title: 'Senior .NET Developer',
      description: 'On-site only. No remote. C# Azure SQL Server.',
      location: 'Lima Peru',
      remoteType: 'onsite',
    });
    const results = service.filter([job]);
    expect(results).toHaveLength(0);
  });

  it('filters jobs below minimum score threshold', () => {
    const job = makeJob({
      title: 'Marketing Manager',
      description: 'Digital marketing campaigns and social media management.',
      location: 'Remote',
    });
    const result = service.score(job);
    expect(result.score).toBeLessThan(45);
  });

  it('sorts results by score descending', () => {
    const high = makeJob({
      title: 'Senior C# .NET Azure Backend',
      description:
        'C# .NET Core Azure Functions App Service SQL Server Microservices. Remote LATAM.',
    });
    const low = makeJob({
      title: 'Backend Developer',
      description: 'C# developer. Remote.',
    });
    const results = service.filter([low, high]);
    if (results.length >= 2) {
      expect(results[0].score).toBeGreaterThanOrEqual(results[1].score);
    }
  });
});
