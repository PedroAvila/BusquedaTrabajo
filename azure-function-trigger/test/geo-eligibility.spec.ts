import {
  GeoEligibilityService,
  GeoScope,
} from '../src/core/matching/geo-eligibility.service';
import { NormalizedJob } from '../src/core/matching/job-normalizer.service';

function makeJob(
  overrides: Partial<NormalizedJob['raw']> & { description?: string },
): NormalizedJob {
  const description = overrides.description ?? '';
  return {
    fingerprint: 'geo-test-fp',
    summarySnippet: description.slice(0, 100),
    cleanDescription: description,
    raw: {
      externalId: '1',
      source: 'Test',
      title: overrides.title ?? 'Senior C# .NET Developer',
      company: 'Acme',
      location: overrides.location ?? 'Remote',
      remoteType: overrides.remoteType ?? 'remote',
      url: 'https://example.com/job/1',
      description,
      tags: overrides.tags ?? [],
      ...overrides,
    },
  };
}

function scopeFor(
  job: NormalizedJob,
  allowUnverifiedForeignRemote = false,
): GeoScope {
  return new GeoEligibilityService(allowUnverifiedForeignRemote).decide(job)
    .scope;
}

describe('GeoEligibilityService', () => {
  it('accepts a remote job without a country as LATAM/global remote', () => {
    expect(scopeFor(makeJob({ location: 'Remote' }))).toBe('latam-remote');
  });

  it('accepts remote LATAM, Americas and Peru', () => {
    expect(scopeFor(makeJob({ location: 'Remote LATAM' }))).toBe(
      'latam-remote',
    );
    expect(scopeFor(makeJob({ location: 'Remote Americas' }))).toBe(
      'latam-remote',
    );
    expect(scopeFor(makeJob({ location: 'Remote - Peru' }))).toBe(
      'latam-remote',
    );
  });

  it('accepts hybrid jobs in Lima and Callao', () => {
    expect(
      scopeFor(makeJob({ location: 'San Isidro, Lima', remoteType: 'hybrid' })),
    ).toBe('peru-hybrid');
    expect(
      scopeFor(makeJob({ location: 'Callao, Peru', remoteType: 'hybrid' })),
    ).toBe('peru-hybrid');
  });

  it('rejects hybrid jobs outside Lima/Callao', () => {
    expect(
      scopeFor(makeJob({ location: 'Arequipa, Peru', remoteType: 'hybrid' })),
    ).toBe('ineligible');
    expect(
      scopeFor(makeJob({ location: 'Berlin, Germany', remoteType: 'hybrid' })),
    ).toBe('ineligible');
  });

  it('rejects every on-site job, including Lima', () => {
    expect(
      scopeFor(makeJob({ location: 'Lima, Peru', remoteType: 'onsite' })),
    ).toBe('ineligible');
    expect(
      scopeFor(makeJob({ location: 'Madrid, Spain', remoteType: 'onsite' })),
    ).toBe('ineligible');
  });

  it('rejects an ambiguous "Remote - USA" offer by default', () => {
    const decision = new GeoEligibilityService().decide(
      makeJob({ location: 'Remote - USA' }),
    );

    expect(decision.eligible).toBe(false);
    expect(decision.scope).toBe('unverified');
    expect(decision.reason).toMatch(/sin confirmar/i);
  });

  it('accepts a foreign remote job when it is open worldwide or LATAM', () => {
    expect(
      scopeFor(
        makeJob({
          location: 'Remote - USA',
          description: 'Open to candidates worldwide. C# .NET Azure.',
        }),
      ),
    ).toBe('international-remote');
    expect(
      scopeFor(
        makeJob({
          location: 'Remote - USA',
          description: 'We hire across LATAM. C# .NET Azure.',
        }),
      ),
    ).toBe('latam-remote');
    expect(
      scopeFor(
        makeJob({
          location: 'Remote - USA',
          description: 'Trabaja desde América Latina. C# .NET Azure.',
        }),
      ),
    ).toBe('latam-remote');
    expect(
      scopeFor(
        makeJob({
          location: 'Remote - Germany',
          description: 'Weltweit remote. C# .NET Azure.',
        }),
      ),
    ).toBe('international-remote');
    expect(scopeFor(makeJob({ location: 'Anywhere' }))).toBe(
      'international-remote',
    );
  });

  it('does not confuse regional or company wording with global openness', () => {
    expect(
      scopeFor(
        makeJob({
          location: 'Remote - Germany',
          description: 'Anywhere in Europe. C# .NET Azure.',
        }),
      ),
    ).toBe('unverified');
    expect(
      scopeFor(
        makeJob({
          location: 'Remote - Germany',
          description: 'Join our global team. C# .NET Azure.',
        }),
      ),
    ).toBe('unverified');
    expect(
      scopeFor(
        makeJob({
          location: 'Remote - USA',
          description: 'International company. C# .NET Azure.',
        }),
      ),
    ).toBe('unverified');
  });

  it('rejects offers that require foreign residency or work authorization', () => {
    expect(
      scopeFor(
        makeJob({
          location: 'Remote - Canada',
          description: 'Must reside in Canada. C# .NET.',
        }),
      ),
    ).toBe('ineligible');
    expect(
      scopeFor(
        makeJob({
          location: 'Remote - Germany',
          description: 'You must be authorized to work in Germany. C# .NET.',
        }),
      ),
    ).toBe('ineligible');
    expect(
      scopeFor(
        makeJob({
          location: 'Remote - France',
          description: 'This is a remote within France position. .NET.',
        }),
      ),
    ).toBe('ineligible');
    expect(
      scopeFor(
        makeJob({
          location: 'Remote - USA',
          description: 'Must be eligible to work in the US. C# .NET.',
        }),
      ),
    ).toBe('ineligible');
    expect(
      scopeFor(
        makeJob({
          location: 'Remote',
          description: 'Work authorization in the US is required. C# .NET.',
        }),
      ),
    ).toBe('ineligible');
    expect(
      scopeFor(
        makeJob({
          location: 'Remote - Europe',
          description: 'EU only. C# .NET backend role.',
        }),
      ),
    ).toBe('ineligible');
  });

  it('rejects remote offers from countries outside the target list', () => {
    expect(scopeFor(makeJob({ location: 'Remote - Brazil' }))).toBe(
      'ineligible',
    );
  });

  it('treats the requested European markets as target countries', () => {
    const locations = [
      'Remote - Serbia',
      'Remote - Switzerland',
      'Remote - Austria',
      'Remote - Belgium',
      'Remote - Australia',
      'Remote - Poland',
      'Remote - Hungary',
      'Remote - Denmark',
      'Remote - Netherlands',
    ];

    for (const location of locations) {
      expect(scopeFor(makeJob({ location }), true)).toBe(
        'international-remote',
      );
    }
  });

  it('recognizes local-language names for the requested markets', () => {
    const locations = [
      'Remote - Srbija',
      'Remote - Schweiz',
      'Remote - Österreich',
      'Remote - België',
      'Remote - Magyarország',
      'Remote - Danmark',
      'Remote - Holanda',
      'Remote - Nederland',
    ];

    for (const location of locations) {
      expect(scopeFor(makeJob({ location }), true)).toBe(
        'international-remote',
      );
    }
  });

  it('rejects residency restrictions in the requested markets', () => {
    expect(
      scopeFor(
        makeJob({
          location: 'Remote - Denmark',
          description: 'Candidates must reside in Denmark. C# .NET.',
        }),
      ),
    ).toBe('ineligible');
    expect(
      scopeFor(
        makeJob({
          location: 'Remote - Serbia',
          description: 'Serbia only. C# .NET backend.',
        }),
      ),
    ).toBe('ineligible');
    expect(
      scopeFor(
        makeJob({
          location: 'Remote - Netherlands',
          description: 'Dutch only. C# .NET backend.',
        }),
      ),
    ).toBe('ineligible');
    expect(
      scopeFor(
        makeJob({
          location: 'Remote',
          description:
            'Work authorization in Switzerland is required. C# .NET.',
        }),
      ),
    ).toBe('ineligible');
  });

  it('still accepts a truly worldwide offer that mentions a non-target country', () => {
    expect(
      scopeFor(
        makeJob({
          location: 'Remote - India',
          description: 'Work from anywhere in the world. C# .NET.',
        }),
      ),
    ).toBe('international-remote');
  });

  it('honors allowUnverifiedForeignRemote only for target countries', () => {
    expect(scopeFor(makeJob({ location: 'Remote - Germany' }), true)).toBe(
      'international-remote',
    );
    expect(scopeFor(makeJob({ location: 'Remote - Brazil' }), true)).toBe(
      'ineligible',
    );
  });

  it('rejects relocation requirements', () => {
    expect(
      scopeFor(
        makeJob({
          location: 'Berlin, Germany',
          description: 'Relocation required. C# .NET Azure.',
        }),
      ),
    ).toBe('ineligible');
  });

  it('does not reject timezone overlap requirements', () => {
    expect(
      scopeFor(
        makeJob({
          location: 'Remote',
          description: 'Must overlap EST. C# .NET Azure backend.',
        }),
      ),
    ).toBe('latam-remote');
  });

  it('infers hybrid Lima when the portal does not expose a modality', () => {
    expect(
      scopeFor(
        makeJob({
          location: 'Lima, Peru',
          remoteType: 'unknown',
          description: 'Esquema híbrido. C# .NET.',
        }),
      ),
    ).toBe('peru-hybrid');
  });

  it('rejects unknown modality when it cannot prove remote or hybrid', () => {
    expect(
      scopeFor(
        makeJob({
          location: 'Berlin, Germany',
          remoteType: 'unknown',
          description: 'C# .NET Azure backend role.',
        }),
      ),
    ).toBe('ineligible');
  });
});

describe('GeoEligibilityService — Greenhouse LATAM source scope', () => {
  it('accepts remote roles in USA, Mexico and South America', () => {
    for (const location of [
      'Remote - USA',
      'Remote - Mexico',
      'Remote - Brazil',
      'Remote - Argentina',
      'Remote - Colombia',
      'Remote - Chile',
    ]) {
      expect(
        scopeFor(makeJob({ location, sourceScope: 'greenhouse-latam' })),
      ).toBe('latam-expanded-remote');
    }
  });

  it('accepts a Greenhouse remote role without a country', () => {
    expect(
      scopeFor(
        makeJob({ location: 'Remote', sourceScope: 'greenhouse-latam' }),
      ),
    ).toBe('latam-expanded-remote');
  });

  it('still rejects locations outside the requested scope', () => {
    expect(
      scopeFor(
        makeJob({
          location: 'Remote - United Kingdom',
          sourceScope: 'greenhouse-latam',
        }),
      ),
    ).toBe('ineligible');
    expect(
      scopeFor(
        makeJob({
          location: 'Remote - Canada',
          sourceScope: 'greenhouse-latam',
        }),
      ),
    ).toBe('ineligible');
  });

  it('still rejects on-site and unidentifiable modalities', () => {
    expect(
      scopeFor(
        makeJob({
          location: 'Mexico City',
          remoteType: 'onsite',
          sourceScope: 'greenhouse-latam',
        }),
      ),
    ).toBe('ineligible');
    expect(
      scopeFor(
        makeJob({
          location: 'Mexico City',
          remoteType: 'unknown',
          sourceScope: 'greenhouse-latam',
          description: 'C# .NET Azure backend role.',
        }),
      ),
    ).toBe('ineligible');
  });

  it('does not change the default policy for other sources', () => {
    expect(scopeFor(makeJob({ location: 'Remote - USA' }))).toBe('unverified');
  });
});
