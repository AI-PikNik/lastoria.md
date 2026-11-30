import nodemailer, { type Transporter } from "nodemailer";
import type { EmailProvider, SendEmailParams } from "./types";

/**
 * Отправка почты через произвольный SMTP-сервер (например, собственный
 * почтовый сервер на хостинге, Яндекс.Почта, Mail.ru и т.п.) — альтернатива
 * Resend для тех, кто не хочет заводить сторонний почтовый сервис.
 */
/** SMTP_TLS_SERVERNAME: пусто — проверка по SMTP_HOST; иначе — доменное имя (без порта и схемы) */
export function smtpTlsServername(): string | undefined {
  const value = process.env.SMTP_TLS_SERVERNAME?.trim().toLowerCase();
  if (!value) return undefined;
  if (!/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(value)) {
    throw new Error(`SMTP_TLS_SERVERNAME="${value}": нужно доменное имя из сертификата, например pro-team.dev (без https:// и порта)`);
  }
  return value;
}

export class SmtpEmailProvider implements EmailProvider {
  private transporter: Transporter;
  private from: string;

  constructor() {
    const host = process.env.SMTP_HOST;
    const port = Number(process.env.SMTP_PORT ?? 587);
    const user = process.env.SMTP_USER;
    const password = process.env.SMTP_PASSWORD;
    const from = process.env.EMAIL_FROM;
    const secure = process.env.SMTP_SECURE === "true" || port === 465;
    // Имя, по которому проверяется сертификат сервера, если оно отличается от
    // SMTP_HOST (сертификат выписан на pro-team.dev, а подключаемся к
    // mail.pro-team.dev). Проверка сертификата при этом остаётся включённой.
    const servername = smtpTlsServername();

    if (!host || !from) {
      throw new Error(
        "SMTP email provider is not configured: set SMTP_HOST and EMAIL_FROM"
      );
    }

    this.from = from;
    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: user && password ? { user, pass: password } : undefined,
      ...(servername ? { tls: { servername } } : {}),
    });
  }

  async send(params: SendEmailParams): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
    });
  }
}
