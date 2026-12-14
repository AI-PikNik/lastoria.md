import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { clientIpFrom } from "@/lib/client-ip";
import { isLimited, recordFailure, resetLimit } from "@/lib/rate-limit";
import { audit } from "@/lib/audit";

/** Неудачных попыток входа: на один email и с одного IP за 15 минут */
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_PER_EMAIL = 5;
const LOGIN_MAX_PER_IP = 20;
/** Хеш-заглушка: при неизвестном email тратим столько же времени, сколько при неверном пароле */
const DUMMY_HASH = "$2b$10$w0dehRY2IkRr4RDhLlT1B.9gORRDNfe.BhuBScov11JczsUBz2YMq";

export class LoginRateLimited extends CredentialsSignin {
  code = "rate_limited";
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  // Cookie живёт год и продлевается при работе; сколько действует сеанс на
  // самом деле, решает настройка сотрудника (sessionPolicy) — проверяется на
  // каждом запросе в lib/auth-guard.ts
  session: { strategy: "jwt", maxAge: 365 * 24 * 60 * 60 },
  pages: { signIn: "/admin/login" },
  // Приложение почти всегда работает за обратным прокси (Nginx в aaPanel и т.п.),
  // поэтому доверяем заголовку host от прокси. Прокси обязан безопасно
  // прокидывать реальный внешний host — см. README, раздел про aaPanel.
  trustHost: true,
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Пароль", type: "password" },
      },
      // Ограничение перебора стоит здесь, а не в форме: так его не обойти
      // прямым запросом к /api/auth/callback/credentials
      authorize: async (credentials, request) => {
        const email = credentials?.email;
        const password = credentials?.password;
        if (typeof email !== "string" || typeof password !== "string" || password.length > 200) {
          return null;
        }
        const emailKey = `login:email:${email.trim().toLowerCase()}`;
        const ipKey = `login:ip:${clientIpFrom(request.headers)}`;
        if (isLimited(emailKey, LOGIN_MAX_PER_EMAIL) || isLimited(ipKey, LOGIN_MAX_PER_IP)) {
          throw new LoginRateLimited();
        }

        const user = await prisma.user.findFirst({ where: { email: { equals: email.trim(), mode: "insensitive" } } });
        const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
        const ip = clientIpFrom(request.headers);
        if (!user || !user.isActive || !valid) {
          recordFailure(emailKey, LOGIN_WINDOW_MS);
          recordFailure(ipKey, LOGIN_WINDOW_MS);
          // В журнал — только попытки на существующие учётки (перебор чужих адресов не засоряет его)
          if (user) {
            await audit(user, {
              section: "auth",
              action: "login_failed",
              summary: user.isActive ? `Неверный пароль при входе (IP ${ip})` : `Попытка входа в отключённую учётку (IP ${ip})`,
              entityId: user.id,
            });
          }
          return null;
        }
        resetLimit(emailKey);
        await audit(user, { section: "auth", action: "login", summary: `Вход в админку (IP ${ip})`, entityId: user.id });

        await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
        };
      },
    }),
  ],
  callbacks: {
    jwt: async ({ token, user }) => {
      if (user) {
        token.role = (user as { role: string }).role;
        // Время входа: от него считается срок сеанса (до полуночи, 8 часов…)
        token.loginAt = Date.now();
      }
      return token;
    },
    session: async ({ session, token }) => {
      if (session.user) {
        session.user.id = token.sub as string;
        session.user.role = token.role as string;
        session.loginAt = typeof token.loginAt === "number" ? token.loginAt : undefined;
      }
      return session;
    },
  },
});
