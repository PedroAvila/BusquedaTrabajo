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
    service = new ProfileMatcherService({
      minMatchScore: 45,
      allowUnverifiedForeignRemote: false,
    });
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

  it('matches Nest.js and Node.js spelling variants', () => {
    const job = makeJob({
      title: 'Senior Nest.js / Node.js Developer',
      description:
        'Nest.js, NodeJS and TypeScript. Design of APIs REST. Remote LATAM.',
      location: 'Remote LATAM',
    });
    const result = service.score(job);

    expect(result.matchedSkills).toEqual(
      expect.arrayContaining(['NestJS', 'Node.js', 'TypeScript', 'REST API']),
    );
    expect(result.score).toBeGreaterThanOrEqual(45);
  });

  it('keeps a bare Node backend role', () => {
    const job = makeJob({
      title: 'Backend Engineer',
      description: 'Node, TypeScript and REST APIs. Remote LATAM.',
      location: 'Remote LATAM',
    });
    const results = service.filter([job]);

    expect(results).toHaveLength(1);
    expect(results[0].matchedSkills).toContain('Node.js');
    expect(results[0].score).toBeGreaterThanOrEqual(45);
  });

  it('accepts title-only cards when the title names a must-have stack', () => {
    const job = makeJob({
      title: 'C# Developer',
      description: '',
      location: 'Remote',
    });
    const results = service.filter([job]);

    expect(results).toHaveLength(1);
    expect(results[0].score).toBeGreaterThanOrEqual(45);
  });

  it('rejects Azure-only roles without a backend stack', () => {
    const job = makeJob({
      title: 'Azure DevOps Engineer',
      description:
        'Azure Functions, App Service, API Management, Blob Storage, Docker, microservices and SQL Server.',
      location: 'Remote',
    });

    expect(service.filter([job])).toHaveLength(0);
  });

  it('rejects SQL Server DBA roles', () => {
    const job = makeJob({
      title: 'SQL Server DBA',
      description: 'SQL Server, T-SQL, Azure, Docker and microservices.',
      location: 'Remote',
    });

    expect(service.filter([job])).toHaveLength(0);
  });

  it('rejects QA automation roles even when C# appears', () => {
    const job = makeJob({
      title: 'Senior QA Automation Engineer',
      description: 'C#, .NET, Azure and SQL Server test automation.',
      location: 'Remote',
    });

    expect(service.filter([job])).toHaveLength(0);
  });

  it('accepts a generic backend title when the description names the stack', () => {
    const job = makeJob({
      title: 'Backend Developer',
      description: 'C# .NET Core, Azure and SQL Server. Remote LATAM.',
      location: 'Remote LATAM',
    });
    const results = service.filter([job]);

    expect(results).toHaveLength(1);
    expect(results[0].matchedSkills).toEqual(
      expect.arrayContaining(['C#', '.NET', 'Azure', 'SQL Server']),
    );
  });

  it('rejects a frontend TypeScript role', () => {
    const job = makeJob({
      title: 'Frontend TypeScript Developer',
      description: 'React, TypeScript, REST API and Docker. Remote.',
      location: 'Remote',
    });

    expect(service.filter([job])).toHaveLength(0);
  });

  it('accepts a hybrid C# role in Lima', () => {
    const job = makeJob({
      title: 'Senior .NET Developer',
      description: 'C# .NET Core, Azure and SQL Server.',
      location: 'San Isidro, Lima',
      remoteType: 'hybrid',
    });

    const results = service.filter([job]);

    expect(results).toHaveLength(1);
    expect(results[0].geo.scope).toBe('peru-hybrid');
  });

  it('rejects a hybrid C# role outside Lima/Callao', () => {
    const job = makeJob({
      title: 'Senior .NET Developer',
      description: 'C# .NET Core, Azure and SQL Server.',
      location: 'Arequipa, Peru',
      remoteType: 'hybrid',
    });

    expect(service.filter([job])).toHaveLength(0);
  });

  it('rejects an ambiguous "Remote - USA" offer', () => {
    const job = makeJob({
      title: 'Senior .NET Developer',
      description: 'C# .NET Core, Azure and SQL Server.',
      location: 'Remote - USA',
    });

    const results = service.filter([job]);

    expect(results).toHaveLength(0);
    expect(service.score(job).geo.scope).toBe('unverified');
  });

  it('accepts a German remote role open worldwide', () => {
    const job = makeJob({
      title: 'Senior .NET Developer',
      description:
        'C# .NET Core, Azure and SQL Server. Work from anywhere in the world.',
      location: 'Remote - Germany',
    });

    const results = service.filter([job]);

    expect(results).toHaveLength(1);
    expect(results[0].geo.scope).toBe('international-remote');
  });

  it('rejects a remote role that requires Canadian residency', () => {
    const job = makeJob({
      title: 'Senior .NET Developer',
      description: 'C# .NET Core, Azure and SQL Server. Must reside in Canada.',
      location: 'Remote - Canada',
    });

    expect(service.filter([job])).toHaveLength(0);
    expect(service.score(job).geo.scope).toBe('ineligible');
  });

  it('accepts semi-senior, semisenior, SSR and senior levels', () => {
    const titles = [
      'Desarrollador Semi Senior .NET',
      'Desarrollador Semisenior .NET',
      'Desarrollador SSR .NET',
      'Desarrollador Semi Sr. .NET',
      'Senior .NET Developer',
    ];

    for (const title of titles) {
      const job = makeJob({
        title,
        description: 'C# .NET Core and SQL Server. Remote LATAM.',
        location: 'Remote LATAM',
      });
      const results = service.filter([job]);

      expect(results).toHaveLength(1);
      expect(results[0].matchedSkills).toContain('Semi Senior / Senior / Lead');
    }
  });

  it('accepts short .NET/C# cards with no description (Case B)', () => {
    const titles = [
      'C# Developer',
      '.NET Developer',
      'Senior .NET Developer',
      'Desarrollador .NET',
    ];

    for (const title of titles) {
      const job = makeJob({
        title,
        description: '',
        location: 'Remote LATAM',
      });
      const results = service.filter([job]);

      expect(results).toHaveLength(1);
      expect(results[0].score).toBeGreaterThanOrEqual(45);
    }
  });

  it('rejects frontend-heavy full-stack .NET roles', () => {
    const jobs = [
      makeJob({
        title:
          'Senior Full-Stack Web Developer (.NET/C#/MongoDB/Angular/Redux)',
        description: 'C# .NET backend APIs and Angular/Redux frontend.',
      }),
      makeJob({
        title: 'Full-Stack C#/.NET + React',
        description: 'C# .NET ASP.NET Core and React in production.',
      }),
      makeJob({
        title: 'Desarrollador Semi Senior Vue y C# (.NET)',
        description: 'Vue 3, TypeScript and C# .NET backend.',
      }),
      makeJob({
        title: 'Senior Full Stack .NET Developer',
        description: 'C# .NET Core backend and React/Angular SPAs.',
      }),
    ];

    for (const job of jobs) {
      expect(service.filter([job])).toHaveLength(0);
    }
  });

  it('keeps a backend-focused full-stack .NET role without frontend frameworks', () => {
    const job = makeJob({
      title: 'Software Engineer Full-Stack',
      description: 'C# .NET Azure SQL Server backend services. Remote LATAM.',
      location: 'Remote LATAM',
    });

    expect(service.filter([job])).toHaveLength(1);
  });

  it('accepts Node/NestJS roles paired with Angular or React', () => {
    const jobs = [
      makeJob({
        title: 'Senior Full-Stack NestJS React (LATAM)',
        description:
          'NestJS, TypeScript and React 18+ with PostgreSQL, microservices and Docker. Remote LATAM.',
        location: 'Remote LATAM',
      }),
      makeJob({
        title: 'Desarrollador/a Full-Stack (NestJS + Angular/React)',
        description:
          'TypeScript en ambos lados: NestJS/Node en backend y Angular o React en frontend, APIs REST. Remote LATAM.',
        location: 'Remote LATAM',
      }),
      makeJob({
        title: 'Desarrollador Full-Stack Node.js/angular',
        description:
          'Angular, TypeScript, Node.js y NestJS con APIs REST y SQL Server. Remote LATAM.',
        location: 'Remote LATAM',
      }),
      makeJob({
        title: 'Full-Stack Developer Senior (LATAM)',
        description:
          'Node.js, NestJS, TypeScript, React 18 y PostgreSQL. Microservicios y Docker. Remote LATAM.',
        location: 'Remote LATAM',
      }),
      makeJob({
        title: 'Desarrollador/a Full-Stack (Node.js/angular)',
        description:
          'Experiencia en Node.js, Angular, APIs REST y MongoDB. Remote LATAM.',
        location: 'Remote LATAM',
      }),
    ];

    for (const job of jobs) {
      const results = service.filter([job]);
      expect(results).toHaveLength(1);
      expect(results[0].score).toBeGreaterThanOrEqual(45);
    }
  });

  it('rejects Node/NestJS roles paired with Vue or Ionic only', () => {
    const jobs = [
      makeJob({
        title: 'Desarrollador Full-Stack Vue y Node.js',
        description: 'Vue 3, Node.js y NestJS con APIs REST. Remote LATAM.',
        location: 'Remote LATAM',
      }),
      makeJob({
        title: 'Full-Stack Developer',
        description: 'NestJS, Node.js and Vue 3 for a remote product team.',
        location: 'Remote LATAM',
      }),
    ];

    for (const job of jobs) {
      expect(service.filter([job])).toHaveLength(0);
    }
  });

  it('rejects generic loose TypeScript/Node descriptions without a backend role', () => {
    const job = makeJob({
      title: 'Senior Software Engineer',
      description:
        'Node.js, TypeScript, REST API, Microservices and Docker. Remote LATAM.',
      location: 'Remote LATAM',
    });

    expect(service.score(job).score).toBeLessThan(45);
    expect(service.filter([job])).toHaveLength(0);
  });

  it('does not let generic Web API or bare TypeScript satisfy the stack gate', () => {
    const webApiOnly = makeJob({
      title: 'Senior Backend Developer',
      description:
        'Web API, REST API, Microservices, Docker, Azure and SQL Server. Remote LATAM.',
      location: 'Remote LATAM',
    });
    const typeScriptOnly = makeJob({
      title: 'Senior Software Engineer',
      description:
        'TypeScript, REST API, Microservices, Docker, Azure and SQL Server. Remote LATAM.',
      location: 'Remote LATAM',
    });

    expect(service.filter([webApiOnly])).toHaveLength(0);
    expect(service.filter([typeScriptOnly])).toHaveLength(0);
  });

  it('rejects wrong-focus and other-language roles from real emails', () => {
    const titles = [
      'Sr Dynamics 365 App Developer (remote)',
      'Senior Data Engineer',
      'Senior React Full-stack Developer',
      'Senior Magento Developer',
      'Java Back-end Developer',
      'Desarrollador Back-end Java / Quarkus / Kafka',
      'Senior AI Engineer',
      'AI Software Engineer (m/f/d)',
      'Fullstack Engineer (Typescript), AI Engineering: Duo Client SDK',
      'Code Reviewer - C++/C# (LATAM)',
      'Senior Engineering Manager - GTM',
      'System Engineer (Compute Node)',
      'Storage Engineer (Capacity & Data Protection)',
    ];

    for (const title of titles) {
      const job = makeJob({
        title,
        description:
          'C# .NET Azure Functions SQL Server Node.js TypeScript. Remote LATAM.',
        location: 'Remote LATAM',
      });

      expect(service.filter([job])).toHaveLength(0);
    }
  });

  it('favors .NET over the secondary Node stack', () => {
    const dotnet = service.score(
      makeJob({
        title: 'Senior Backend Developer',
        description: 'C# .NET Core, SQL Server and Azure. Remote LATAM.',
      }),
    );
    const node = service.score(
      makeJob({
        title: 'Senior Backend Developer',
        description: 'Node.js, TypeScript, SQL Server and Azure. Remote LATAM.',
      }),
    );

    expect(dotnet.score).toBeGreaterThan(node.score);
  });
});
