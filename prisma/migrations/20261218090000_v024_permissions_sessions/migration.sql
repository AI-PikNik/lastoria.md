-- Права по разделам, время жизни сеанса, активность сотрудников
ALTER TABLE "users" ADD COLUMN "permissions" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "users" ADD COLUMN "sessionPolicy" TEXT NOT NULL DEFAULT 'D30';
ALTER TABLE "users" ADD COLUMN "sessionsValidFrom" TIMESTAMP(3);
ALTER TABLE "users" ADD COLUMN "lastSeenAt" TIMESTAMP(3);

CREATE TABLE "role_permissions" (
    "role" "UserRole" NOT NULL,
    "module" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role","module")
);
