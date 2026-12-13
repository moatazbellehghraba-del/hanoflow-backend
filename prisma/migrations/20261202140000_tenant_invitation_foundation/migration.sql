BEGIN;

CREATE TYPE public."TenantInvitationKind" AS ENUM ('INITIAL_OWNER', 'MEMBER');
CREATE TYPE public."TenantInvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED');

CREATE TABLE public."TenantInvitation" (
    "id" uuid NOT NULL DEFAULT gen_random_uuid(),
    "tenantId" uuid NOT NULL,
    "kind" public."TenantInvitationKind" NOT NULL,
    "status" public."TenantInvitationStatus" NOT NULL DEFAULT 'PENDING',
    "roleCode" public."RoleTemplate",
    "recipientCanonicalEmail" varchar(254) COLLATE "C" NOT NULL,
    "tokenDigest" bytea NOT NULL,
    "issuedByMembershipId" uuid NOT NULL,
    "issuedByUserId" uuid NOT NULL,
    "issuedAt" timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
    "expiresAt" timestamptz(3) NOT NULL,
    "acceptedAt" timestamptz(3),
    "acceptedMembershipId" uuid,
    "revokedAt" timestamptz(3),
    "revokedByMembershipId" uuid,
    "revokedByUserId" uuid,
    "expiredAt" timestamptz(3),
    "replacesId" uuid,
    CONSTRAINT "TenantInvitation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TenantInvitation_tenantId_id_key" UNIQUE ("tenantId", "id"),
    -- Enable INITIAL_OWNER in a forward migration once it can name its real issuer.
    CONSTRAINT "TenantInvitation_kind_role_check" CHECK ("kind" = 'MEMBER' AND "roleCode" IS NOT NULL),
    CONSTRAINT "TenantInvitation_email_check" CHECK (
        "recipientCanonicalEmail" <> '' AND "recipientCanonicalEmail" =
        (lower(btrim("recipientCanonicalEmail", E' \t\n\r\f\013') COLLATE "pg_unicode_fast") COLLATE "C")
    ),
    CONSTRAINT "TenantInvitation_digest_check" CHECK (octet_length("tokenDigest") = 32),
    CONSTRAINT "TenantInvitation_expiry_check" CHECK ("expiresAt" = "issuedAt" + interval '72 hours'),
    CONSTRAINT "TenantInvitation_self_replace_check" CHECK ("replacesId" IS DISTINCT FROM "id"),
    CONSTRAINT "TenantInvitation_disposition_check" CHECK (
        (("acceptedAt" IS NOT NULL) = ("status" = 'ACCEPTED')) AND
        (("acceptedMembershipId" IS NOT NULL) = ("status" = 'ACCEPTED')) AND
        (("revokedAt" IS NOT NULL) = ("status" = 'REVOKED')) AND
        (("revokedByMembershipId" IS NOT NULL) = ("status" = 'REVOKED')) AND
        (("revokedByUserId" IS NOT NULL) = ("status" = 'REVOKED')) AND
        (("expiredAt" IS NOT NULL) = ("status" = 'EXPIRED')) AND
        ("acceptedAt" IS NULL OR ("acceptedAt" >= "issuedAt" AND "acceptedAt" < "expiresAt")) AND
        ("revokedAt" IS NULL OR ("revokedAt" >= "issuedAt" AND "revokedAt" < "expiresAt")) AND
        ("expiredAt" IS NULL OR "expiredAt" >= "expiresAt")
    ),
    CONSTRAINT "TenantInvitation_tenantId_fkey" FOREIGN KEY ("tenantId")
        REFERENCES public."Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "TenantInvitation_tenantId_roleCode_fkey" FOREIGN KEY ("tenantId", "roleCode")
        REFERENCES public."Role" ("tenantId", "code") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "TenantInvitation_issuer_fkey" FOREIGN KEY ("tenantId", "issuedByMembershipId", "issuedByUserId")
        REFERENCES public."Membership" ("tenantId", "id", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "TenantInvitation_revoker_fkey" FOREIGN KEY ("tenantId", "revokedByMembershipId", "revokedByUserId")
        REFERENCES public."Membership" ("tenantId", "id", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "TenantInvitation_recipient_fkey" FOREIGN KEY ("tenantId", "acceptedMembershipId")
        REFERENCES public."Membership" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "TenantInvitation_replaces_fkey" FOREIGN KEY ("tenantId", "replacesId")
        REFERENCES public."TenantInvitation" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX "TenantInvitation_tokenDigest_key" ON public."TenantInvitation" ("tokenDigest");
CREATE UNIQUE INDEX "TenantInvitation_tenantId_replacesId_key" ON public."TenantInvitation" ("tenantId", "replacesId");
CREATE UNIQUE INDEX "TenantInvitation_pending_member_key" ON public."TenantInvitation" ("tenantId", "recipientCanonicalEmail")
    WHERE "status" = 'PENDING' AND "kind" = 'MEMBER';
CREATE UNIQUE INDEX "TenantInvitation_pending_initial_owner_key" ON public."TenantInvitation" ("tenantId")
    WHERE "status" = 'PENDING' AND "kind" = 'INITIAL_OWNER';
CREATE INDEX "TenantInvitation_tenantId_status_issuedAt_id_idx" ON public."TenantInvitation" ("tenantId", "status", "issuedAt", "id");
CREATE INDEX "TenantInvitation_status_expiresAt_id_idx" ON public."TenantInvitation" ("status", "expiresAt", "id");

CREATE FUNCTION hf_security.enforce_invitation_lifecycle() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    observed_at timestamptz := clock_timestamp();
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'PENDING' THEN
            RAISE EXCEPTION 'Invitation must start pending' USING ERRCODE = '23514';
        END IF;
        IF NEW."replacesId" IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM public."TenantInvitation" prior
            WHERE prior."tenantId" = NEW."tenantId" AND prior.id = NEW."replacesId"
              AND prior.kind = NEW.kind
              AND prior."recipientCanonicalEmail" = NEW."recipientCanonicalEmail"
              AND prior."issuedAt" < NEW."issuedAt"
              AND ((prior.status = 'REVOKED' AND prior."revokedAt" <= NEW."issuedAt")
                OR (prior.status = 'EXPIRED' AND prior."expiredAt" <= NEW."issuedAt"))
        ) THEN
            RAISE EXCEPTION 'Invalid invitation predecessor' USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
    END IF;

    IF NEW IS NOT DISTINCT FROM OLD THEN RETURN NEW; END IF;
    IF OLD.status <> 'PENDING' OR NEW.status = 'PENDING' OR
       ROW(NEW.id, NEW."tenantId", NEW.kind, NEW."roleCode", NEW."recipientCanonicalEmail",
           NEW."tokenDigest", NEW."issuedByMembershipId", NEW."issuedByUserId",
           NEW."issuedAt", NEW."expiresAt", NEW."replacesId")
       IS DISTINCT FROM
       ROW(OLD.id, OLD."tenantId", OLD.kind, OLD."roleCode", OLD."recipientCanonicalEmail",
           OLD."tokenDigest", OLD."issuedByMembershipId", OLD."issuedByUserId",
           OLD."issuedAt", OLD."expiresAt", OLD."replacesId") THEN
        RAISE EXCEPTION 'Invalid invitation change' USING ERRCODE = '23514';
    END IF;

    -- Evaluated by the row trigger after acquiring the row lock.
    IF (NEW.status IN ('ACCEPTED', 'REVOKED') AND observed_at >= OLD."expiresAt")
       OR (NEW.status = 'EXPIRED' AND observed_at < OLD."expiresAt")
       OR COALESCE(NEW."acceptedAt", NEW."revokedAt", NEW."expiredAt") > observed_at THEN
        RAISE EXCEPTION 'Invalid invitation transition time' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION hf_security.enforce_invitation_lifecycle() FROM PUBLIC;
CREATE TRIGGER tenant_invitation_lifecycle
BEFORE INSERT OR UPDATE ON public."TenantInvitation"
FOR EACH ROW EXECUTE FUNCTION hf_security.enforce_invitation_lifecycle();

ALTER TABLE public."TenantInvitation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."TenantInvitation" FORCE ROW LEVEL SECURITY;

COMMIT;
