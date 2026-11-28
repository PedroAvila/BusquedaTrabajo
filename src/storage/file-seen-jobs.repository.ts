import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { dirname } from 'path';
import { SeenJobsRepository } from './seen-jobs.repository';

interface SeenEntry {
  fingerprint: string;
  title: string;
  company: string;
  source: string;
  url: string;
  sentAt: string;
}

/**
 * Local development fallback: persists seen jobs in a JSON file.
 * Not intended for production use.
 */
@Injectable()
export class FileSeenJobsRepository implements SeenJobsRepository {
  private readonly logger = new Logger(FileSeenJobsRepository.name);
  private readonly filePath: string;

  constructor(private readonly configService: ConfigService) {
    this.filePath = this.configService.get<string>(
      'LOCAL_SEEN_JOBS_PATH',
      'data/seen-jobs.json',
    );
  }

  private load(): Map<string, SeenEntry> {
    try {
      if (!existsSync(this.filePath)) return new Map();
      const data = JSON.parse(readFileSync(this.filePath, 'utf-8')) as SeenEntry[];
      return new Map(data.map((e) => [e.fingerprint, e]));
    } catch {
      return new Map();
    }
  }

  private save(map: Map<string, SeenEntry>): void {
    const dir = dirname(this.filePath);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    writeFileSync(this.filePath, JSON.stringify([...map.values()], null, 2), 'utf-8');
  }

  async filterUnseen(fingerprints: string[]): Promise<string[]> {
    const seen = this.load();
    return fingerprints.filter((fp) => !seen.has(fp));
  }

  async markAsSeen(
    entries: Array<{ fingerprint: string; title: string; company: string; source: string; url: string }>,
  ): Promise<void> {
    const seen = this.load();
    for (const entry of entries) {
      seen.set(entry.fingerprint, { ...entry, sentAt: new Date().toISOString() });
    }
    this.save(seen);
    this.logger.log(`Marked ${entries.length} jobs as seen in local file.`);
  }
}
