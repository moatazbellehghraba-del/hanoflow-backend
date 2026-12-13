BEGIN;

CREATE TABLE public."SelfServiceCompanyCreation" (
    "tenantId" uuid NOT NULL,
    "creatorUserId" uuid NOT NULL,
    "attemptId" uuid NOT NULL,
    "completedAt" timestamptz(3) NOT NULL DEFAULT statement_timestamp(),
    CONSTRAINT "SelfServiceCompanyCreation_pkey" PRIMARY KEY ("tenantId"),
    CONSTRAINT "SelfServiceCompanyCreation_tenantId_fkey" FOREIGN KEY ("tenantId")
        REFERENCES public."Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SelfServiceCompanyCreation_creatorUserId_fkey" FOREIGN KEY ("creatorUserId")
        REFERENCES public."User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX "SelfServiceCompanyCreation_attemptId_key"
    ON public."SelfServiceCompanyCreation" ("attemptId");
CREATE INDEX "SelfServiceCompanyCreation_creatorUserId_tenantId_idx"
    ON public."SelfServiceCompanyCreation" ("creatorUserId", "tenantId");

CREATE FUNCTION hf_security.reject_creation_receipt_change() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    RAISE EXCEPTION 'Self-service creation receipt is immutable' USING ERRCODE = '23514';
END;
$$;

REVOKE ALL ON FUNCTION hf_security.reject_creation_receipt_change() FROM PUBLIC;
CREATE TRIGGER self_service_creation_receipt_immutable
BEFORE UPDATE OR DELETE ON public."SelfServiceCompanyCreation"
FOR EACH ROW EXECUTE FUNCTION hf_security.reject_creation_receipt_change();

ALTER TABLE public."SelfServiceCompanyCreation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."SelfServiceCompanyCreation" FORCE ROW LEVEL SECURITY;

COMMIT;
