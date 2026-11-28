import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TableClient, TableEntity, odata } from '@azure/data-tables';
import { SeenJobsRepository } from './seen-jobs.repository';

/**
 * Production implementation using Azure Table Storage.
 * Table is created automatically if it doesn't exist.
 */
@Injectable()
export class AzureTableSeenJobsRepository implements SeenJobsRepository, OnModuleInit {
  private readonly logger = new Logger(AzureTableSeenJobsRepository.name);
  private client!: TableClient;

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit() {
    const connectionString = this.configService.get<string>('AZURE_STORAGE_CONNECTION_STRING', '');
    const tableName = this.configService.get<string>('AZURE_TABLE_NAME', 'SeenJobOffers');
    this.client = TableClient.fromConnectionString(connectionString, tableName);
    try {
      await this.client.createTable();
      this.logger.log(`Azure Table Storage ready: table="${tableName}"`);
    } catch (err: unknown) {
      // 409 Conflict means table already exists — that's fine
      if ((err as { statusCode?: number })?.statusCode !== 409) {
        this.logger.error('Failed to create Azure table', err);
      }
    }
  }

  /**
   * Partition key is "YYYY-MM" to keep partitions small and enable TTL-style cleanup.
   */
  private partitionKey(): string {
    return new Date().toISOString().slice(0, 7);
  }

  async filterUnseen(fingerprints: string[]): Promise<string[]> {
    if (fingerprints.length === 0) return [];

    // Query existing fingerprints in batches (100 is Azure's max filter length)
    const existingSet = new Set<string>();
    const batchSize = 20;
    for (let i = 0; i < fingerprints.length; i += batchSize) {
      const batch = fingerprints.slice(i, i + batchSize);
      const filter = batch.map((fp) => odata`RowKey eq ${fp}`).join(' or ');
      try {
        const entities = this.client.listEntities<TableEntity>({ queryOptions: { filter } });
        for await (const entity of entities) {
          existingSet.add(entity.rowKey as string);
        }
      } catch (err) {
        this.logger.warn('Error querying seen jobs, treating batch as unseen', err);
      }
    }

    return fingerprints.filter((fp) => !existingSet.has(fp));
  }

  async markAsSeen(
    entries: Array<{ fingerprint: string; title: string; company: string; source: string; url: string }>,
  ): Promise<void> {
    if (entries.length === 0) return;

    const partitionKey = this.partitionKey();
    for (const entry of entries) {
      const entity: TableEntity = {
        partitionKey,
        rowKey: entry.fingerprint,
        title: entry.title.slice(0, 450),
        company: entry.company.slice(0, 200),
        source: entry.source,
        url: entry.url.slice(0, 500),
        sentAt: new Date().toISOString(),
      };
      try {
        await this.client.upsertEntity(entity, 'Replace');
      } catch (err) {
        this.logger.warn(`Failed to mark job as seen: ${entry.fingerprint}`, err);
      }
    }
  }
}
