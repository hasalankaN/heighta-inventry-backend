import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as SibApiV3Sdk from 'sib-api-v3-sdk';

export interface EmailOptions {
  to: string;
  toName?: string;
  subject: string;
  htmlContent: string;
}

/**
 * Transactional email via Brevo (same approach as the court-booking backend).
 * If BREVO_API_KEY is not set, emails are skipped (logged only) so the app still runs.
 * Failures never throw: a failed email must not break a stock transaction.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly apiClient: any;
  private readonly fromEmail: string;
  private readonly fromName: string;

  constructor(private readonly config: ConfigService) {
    const apiKey = this.config.get<string>('BREVO_API_KEY');
    this.fromEmail =
      this.config.get<string>('BREVO_SENDER_EMAIL') ||
      'no-reply@chemical-inventory.example';
    this.fromName =
      this.config.get<string>('BREVO_SENDER_NAME')?.replace(/"/g, '') ||
      'Chemical Inventory';

    if (apiKey) {
      SibApiV3Sdk.ApiClient.instance.authentications['api-key'].apiKey = apiKey;
      this.apiClient = new SibApiV3Sdk.TransactionalEmailsApi();
    }
  }

  /** Wraps content in a simple branded layout. */
  wrapTemplate(title: string, content: string): string {
    return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>${title}</title></head>
<body style="font-family:Arial,Helvetica,sans-serif;background:#f4f6f8;padding:20px;color:#222">
  <div style="max-width:600px;margin:0 auto;background:#fff;border-radius:8px;overflow:hidden">
    <div style="background:#0f4c81;color:#fff;padding:20px 28px;font-size:20px;font-weight:bold">${this.fromName}</div>
    <div style="padding:28px;line-height:1.6">${content}</div>
  </div>
</body></html>`;
  }

  async sendCustomEmail(options: EmailOptions): Promise<void> {
    const { to, toName, subject, htmlContent } = options;
    if (!this.apiClient) {
      this.logger.warn(`BREVO_API_KEY not configured - email to ${to} not sent`);
      return;
    }
    try {
      await this.apiClient.sendTransacEmail({
        to: [toName ? { email: to, name: toName } : { email: to }],
        sender: { name: this.fromName, email: this.fromEmail },
        subject,
        htmlContent,
      });
      this.logger.log(`Email sent to ${to}: ${subject}`);
    } catch (err: any) {
      this.logger.error(`Failed to send email to ${to}: ${err?.message || err}`);
    }
  }
}
