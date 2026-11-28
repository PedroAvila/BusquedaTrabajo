import { TableClient, TableEntity, odata } from '@azure/data-tables';
import { createLogger, Logger } from '../logger';
import { SeenJobsRepository } from './seen-jobs.repository';

/**
 * Production implementation using Azure Table Storage.
 * The table is created automatically on first use.
 */
export class AzureTableSeenJobsRepository implements SeenJobsRepository {
  private readonly logger: Logger = createLogger(
    AzureTableSeenJobsRepository.name,
  );
  private client?: TableClient;

  constructor(
    private readonly connectionString: string,
    private readonly tableName: string,
  ) {}

  async init(): Promise<void> {
    if (this.client) return;

    const client = TableClient.fromConnectionString(
      this.connectionString,
      this.tableName,
    );

    try {
      await client.createTable();
    } catch (err: unknown) {
      // 409 Conflict means the table already exists — that's fine.
      if ((err as { statusCode?: number })?.statusCode !== 409) {
        throw err;
      }
    }

    this.client = client;
    this.logger.log(`Azure Table Storage ready: table="${this.tableName}"`);
  }

  private async getClient(): Promise<TableClient> {
    if (!this.client) await this.init();
    return this.client as TableClient;
  }

  /**
   * Partition key is "YYYY-MM" to keep partitions small and enable
   * TTL-style cleanup.
   */
  private partitionKey(): string {
    return new Date().toISOString().slice(0, 7);
  }

  async filterUnseen(fingerprints: string[]): Promise<string[]> {
    if (fingerprints.length === 0) return [];

    const client = await this.getClient();
    const existingSet = new Set<string>();
    const batchSize = 20;

    for (let i = 0; i < fingerprints.length; i += batchSize) {
      const batch = fingerprints.slice(i, i + batchSize);
      const filter = batch.map((fp) => odata`RowKey eq ${fp}`).join(' or ');

      try {
        const entities = client.listEntities<TableEntity>({
          queryOptions: { filter },
        });
        for await (const entity of entities) {
          existingSet.add(entity.rowKey as string);
        }
      } catch (err) {
        this.logger.warn(
          'Error querying seen jobs, treating batch as unseen',
          err,
        );
      }
    }

    return fingerprints.filter((fp) => !existingSet.has(fp));
  }

  async markAsSeen(
    entries: Array<{
      fingerprint: string;
      title: string;
      company: string;
      source: string;
      url: string;
    }>,
  ): Promise<void> {
    if (entries.length === 0) return;

    const client = await this.getClient();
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
        await client.upsertEntity(entity, 'Replace');
      } catch (err) {
        this.logger.warn(
          `Failed to mark job as seen: ${entry.fingerprint}`,
          err,
        );
      }
    }
  }
}
