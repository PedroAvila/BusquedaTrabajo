import { GEO_POLICY } from '../candidate-profile.config';
import {
  GREENHOUSE_LATAM_LOCATION_PATTERNS,
  GREENHOUSE_NON_LATAM_LOCATION_PATTERNS,
  GREENHOUSE_REMOTE_LOCATION_PATTERN,
} from '../search-queries.config';
import { RemoteType } from '../providers/job-provider.interface';
import { NormalizedJob } from './job-normalizer.service';

export type GeoScope =
  | 'peru-hybrid'
  | 'latam-remote'
  | 'latam-expanded-remote'
  | 'international-remote'
  | 'unverified'
  | 'ineligible';

export interface GeoDecision {
  eligible: boolean;
  scope: GeoScope;
  reason: string;
}

function matches(patterns: RegExp[], text: string): boolean {
  return patterns.some((pattern) => pattern.test(text));
}

/**
 * Decides whether a job is compatible with living in Lima, Peru (ADR-0003).
 *
 * Accepted:
 * - Remote jobs without country restrictions.
 * - Remote jobs with LATAM/Americas/Peru/Worldwide/Anywhere scope.
 * - Hybrid jobs in Lima/Callao.
 * - Remote jobs from target countries when the offer explicitly allows
 *   working from Peru/LATAM or is location-agnostic.
 *
 * Rejected:
 * - Any on-site job.
 * - Hybrid jobs outside Lima/Callao.
 * - "Remote" jobs tied to a foreign residence/work permit.
 * - Ambiguous "Remote - <foreign country>" offers, unless
 *   allowUnverifiedForeignRemote is enabled (and the country is in scope).
 */
export class GeoEligibilityService {
  constructor(private readonly allowUnverifiedForeignRemote = false) {}

  decide(job: NormalizedJob): GeoDecision {
    if (job.raw.sourceScope === 'greenhouse-latam') {
      return this.decideGreenhouseLatam(job);
    }

    const location = job.raw.location ?? '';
    const text = [
      job.raw.title,
      location,
      job.raw.remoteType,
      job.raw.tags.join(' '),
      job.cleanDescription,
    ].join(' ');

    const modality = this.detectModality(job);
    const locationHasForeignCountry = matches(
      GEO_POLICY.foreignCountryPatterns,
      location,
    );
    const locationHasTargetCountry = matches(
      GEO_POLICY.targetCountryPatterns,
      location,
    );
    const locationInPeru = matches(GEO_POLICY.peruLocationPatterns, location);
    const locationInLima = matches(GEO_POLICY.limaPatterns, location);

    const inPeru =
      locationInPeru ||
      (!locationHasForeignCountry &&
        matches(GEO_POLICY.peruLocationPatterns, text));
    const inLima =
      locationInLima ||
      (!locationHasForeignCountry &&
        !locationInPeru &&
        matches(GEO_POLICY.limaPatterns, text));

    const latam = matches(GEO_POLICY.latamPatterns, text);
    const globalOpen =
      matches(GEO_POLICY.globalOpenPatterns, text) ||
      matches(GEO_POLICY.globalLocationPatterns, location.trim());
    const foreignAnywhere =
      locationHasForeignCountry ||
      matches(GEO_POLICY.foreignCountryPatterns, text);
    const restricted =
      foreignAnywhere && matches(GEO_POLICY.residencyRestrictionPatterns, text);
    const relocation = matches(GEO_POLICY.relocationPatterns, text);

    if (modality === 'hybrid') {
      return inLima
        ? this.accept(
            'peru-hybrid',
            `Híbrido en Lima/Callao (${location || 'sin ubicación'})`,
          )
        : this.reject(
            `Híbrido fuera de Lima/Callao (${location || 'sin ubicación'})`,
          );
    }

    if (modality === 'onsite') {
      return this.reject(
        `Presencial no admitido (${location || 'sin ubicación'})`,
      );
    }

    if (modality === 'unknown') {
      return this.reject(
        `Modalidad no identificada (${location || 'sin ubicación'})`,
      );
    }

    if (relocation) {
      return this.reject('La oferta exige reubicación');
    }

    if (restricted) {
      return this.reject('Exige residencia o permiso de trabajo fuera de Perú');
    }

    if (latam) {
      return this.accept('latam-remote', 'Remoto LATAM/Americas/Perú');
    }

    if (inPeru) {
      return this.accept('latam-remote', 'Remoto con base en Perú');
    }

    if (globalOpen) {
      return this.accept(
        'international-remote',
        'Remoto internacional abierto (worldwide/anywhere/global)',
      );
    }

    if (!locationHasForeignCountry) {
      return this.accept('latam-remote', 'Remoto sin restricción de país');
    }

    if (locationHasTargetCountry) {
      if (this.allowUnverifiedForeignRemote) {
        return this.accept(
          'international-remote',
          `Remoto en país objetivo sin restricción explícita (${location})`,
        );
      }
      return {
        eligible: false,
        scope: 'unverified',
        reason: `Remoto en ${location} sin confirmar que acepte Perú`,
      };
    }

    return this.reject(
      `Remoto limitado a un país fuera del alcance (${location})`,
    );
  }

  /**
   * Greenhouse LATAM source scope. This source targets backend roles open to
   * USA, Mexico and every South American country, so this scope deliberately
   * accepts "Remote - USA" / "Remote - Mexico" offers that the default
   * ADR-0003 policy would leave as `unverified`. It still requires a remote
   * modality: on-site or hybrid roles abroad are not actionable from Lima.
   */
  private decideGreenhouseLatam(job: NormalizedJob): GeoDecision {
    const location = job.raw.location ?? '';
    const text = [
      job.raw.title,
      location,
      job.raw.remoteType,
      job.raw.tags.join(' '),
      job.cleanDescription,
    ].join(' ');
    const modality = this.detectModality(job);

    if (modality === 'hybrid') {
      return matches(GEO_POLICY.limaPatterns, location)
        ? this.accept(
            'peru-hybrid',
            `Híbrido en Lima/Callao (${location || 'sin ubicación'})`,
          )
        : this.reject(
            `Híbrido fuera de Lima/Callao (${location || 'sin ubicación'})`,
          );
    }

    if (modality === 'onsite') {
      return this.reject(
        `Presencial no admitido (${location || 'sin ubicación'})`,
      );
    }

    if (modality === 'unknown') {
      return this.reject(
        `Modalidad no identificada (${location || 'sin ubicación'})`,
      );
    }

    if (matches(GEO_POLICY.relocationPatterns, text)) {
      return this.reject('La oferta exige reubicación');
    }

    if (matches([...GREENHOUSE_LATAM_LOCATION_PATTERNS], location)) {
      return this.accept(
        'latam-expanded-remote',
        `Remoto LATAM ampliado: USA/México/Sudamérica (${location})`,
      );
    }

    if (matches([...GREENHOUSE_NON_LATAM_LOCATION_PATTERNS], location)) {
      return this.reject(`Remoto fuera del alcance LATAM/USA (${location})`);
    }

    if (GREENHOUSE_REMOTE_LOCATION_PATTERN.test(location)) {
      return this.accept(
        'latam-expanded-remote',
        `Remoto sin restricción de país (${location || 'sin ubicación'})`,
      );
    }

    return this.reject(
      `Ubicación fuera del alcance LATAM/USA (${location || 'sin ubicación'})`,
    );
  }

  private detectModality(job: NormalizedJob): RemoteType {
    if (job.raw.remoteType !== 'unknown') return job.raw.remoteType;

    // For cards without an explicit remoteType, the location is the most
    // reliable signal ("Remote", "Lima, Peru", "Hybrid - Berlin").
    const fromLocation = this.inferFromText(job.raw.location);
    if (fromLocation !== 'unknown') return fromLocation;

    // Last resort: scan the description. Local-language words are included
    // because JobTech (Swedish) and NAV (Norwegian) publish in their language.
    return this.inferFromText(`${job.raw.title} ${job.cleanDescription}`);
  }

  private inferFromText(text: string): RemoteType {
    const value = text.toLowerCase();
    if (/\b(hybrid|h[ií]brido|mixto|hybridarbeit)\b/.test(value)) {
      return 'hybrid';
    }
    if (
      /\b(remote|remoto|teletrabajo|home\s*office|anywhere|worldwide|distans|distansarbete|hjemmekontor|fjernarbeid)\b/.test(
        value,
      )
    ) {
      return 'remote';
    }
    if (/\b(on-?site|presencial|p[aå]\s*plats)\b/.test(value)) {
      return 'onsite';
    }
    return 'unknown';
  }

  private accept(scope: GeoScope, reason: string): GeoDecision {
    return { eligible: true, scope, reason };
  }

  private reject(reason: string): GeoDecision {
    return { eligible: false, scope: 'ineligible', reason };
  }
}
