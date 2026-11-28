import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { mkdirSync, writeFileSync, existsSync } from 'fs';
import { dirname } from 'path';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  constructor(private readonly configService: ConfigService) {}

  async send(subject: string, html: string): Promise<void> {
    const dryRun = this.configService.get<boolean>('DRY_RUN', true);

    if (dryRun) {
      const outputPath = this.configService.get<string>(
        'DRY_RUN_OUTPUT_PATH',
        'tmp/last-email-preview.html',
      );
      const dir = dirname(outputPath);
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      writeFileSync(outputPath, html, 'utf-8');
      this.logger.log(
        `DRY_RUN=true — Email NOT sent. Preview saved to: ${outputPath}`,
      );
      return;
    }

    const transporter = nodemailer.createTransport({
      host: this.configService.get<string>('SMTP_HOST', 'smtp.gmail.com'),
      port: this.configService.get<number>('SMTP_PORT', 465),
      secure: this.configService.get<boolean>('SMTP_SECURE', true),
      auth: {
        user: this.configService.get<string>('SMTP_USER', ''),
        pass: this.configService.get<string>('SMTP_PASS', ''),
      },
    });

    const mailOptions = {
      from: this.configService.get<string>('MAIL_FROM', ''),
      to: this.configService.get<string>('MAIL_TO', ''),
      subject,
      html,
    };

    const info = await transporter.sendMail(mailOptions);
    this.logger.log(`Email sent — MessageId: ${info.messageId}`);
  }
}
