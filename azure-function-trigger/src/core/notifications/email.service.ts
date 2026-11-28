import { existsSync, mkdirSync, writeFileSync } from 'fs';
import { dirname } from 'path';
import * as nodemailer from 'nodemailer';
import { AppConfig } from '../config';
import { createLogger, Logger } from '../logger';

export class EmailService {
  private readonly logger: Logger = createLogger(EmailService.name);

  constructor(private readonly config: AppConfig) {}

  async send(subject: string, html: string): Promise<void> {
    if (this.config.dryRun) {
      const outputPath = this.config.dryRunOutputPath;
      const dir = dirname(outputPath);
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      writeFileSync(outputPath, html, 'utf-8');
      this.logger.log(
        `DRY_RUN=true — Email NOT sent. Preview saved to: ${outputPath}`,
      );
      return;
    }

    const transporter = nodemailer.createTransport({
      host: this.config.smtp.host,
      port: this.config.smtp.port,
      secure: this.config.smtp.secure,
      auth: {
        user: this.config.smtp.user,
        pass: this.config.smtp.pass,
      },
    });

    const info = await transporter.sendMail({
      from: this.config.smtp.from,
      to: this.config.smtp.to,
      subject,
      html,
    });

    this.logger.log(`Email sent — MessageId: ${info.messageId}`);
  }
}
