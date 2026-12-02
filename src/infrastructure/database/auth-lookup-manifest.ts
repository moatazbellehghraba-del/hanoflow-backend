// Source-pinned contract from the accepted rollback-only sixth-migration probe.
export const AUTH_LOOKUP_MANIFEST = {
  policies: [
    {
      tablename: 'PasswordCredential',
      policyname: 'password_credential_auth_lock',
      permissive: 'PERMISSIVE',
      roles: '{hanoflow_runtime}',
      cmd: 'UPDATE',
      qual: '((current_setting(\u0027app.access_path\u0027::text, true) = \u0027auth_lookup\u0027::text) AND ("userId" = hf_security.context_uuid(\u0027app.login_user_id\u0027::text)) AND (EXISTS ( SELECT 1\n   FROM "User" u\n  WHERE (u.id = "PasswordCredential"."userId"))))',
      with_check:
        '((current_setting(\u0027app.access_path\u0027::text, true) = \u0027auth_lookup\u0027::text) AND ("userId" = hf_security.context_uuid(\u0027app.login_user_id\u0027::text)) AND (EXISTS ( SELECT 1\n   FROM "User" u\n  WHERE (u.id = "PasswordCredential"."userId"))))',
    },
    {
      tablename: 'PasswordCredential',
      policyname: 'password_credential_auth_select',
      permissive: 'PERMISSIVE',
      roles: '{hanoflow_runtime}',
      cmd: 'SELECT',
      qual: '((current_setting(\u0027app.access_path\u0027::text, true) = \u0027auth_lookup\u0027::text) AND ("userId" = hf_security.context_uuid(\u0027app.login_user_id\u0027::text)) AND (EXISTS ( SELECT 1\n   FROM "User" u\n  WHERE (u.id = "PasswordCredential"."userId"))))',
      with_check: null,
    },
    {
      tablename: 'User',
      policyname: 'user_auth_lookup_owner_select',
      permissive: 'PERMISSIVE',
      roles: '{hanoflow_migrator}',
      cmd: 'SELECT',
      qual: '((current_setting(\u0027app.access_path\u0027::text, true) = \u0027auth_lookup\u0027::text) AND (("canonicalEmail")::text = hf_security.login_email()))',
      with_check: null,
    },
    {
      tablename: 'User',
      policyname: 'user_runtime_lock',
      permissive: 'PERMISSIVE',
      roles: '{hanoflow_runtime}',
      cmd: 'UPDATE',
      qual: '(id = hf_security.context_uuid(\u0027app.user_id\u0027::text))',
      with_check:
        '(id = hf_security.context_uuid(\u0027app.user_id\u0027::text))',
    },
    {
      tablename: 'User',
      policyname: 'user_runtime_select',
      permissive: 'PERMISSIVE',
      roles: '{hanoflow_runtime}',
      cmd: 'SELECT',
      qual: '\nCASE\n    WHEN (current_setting(\u0027app.access_path\u0027::text, true) = \u0027auth_lookup\u0027::text) THEN (("canonicalEmail")::text = hf_security.login_email())\n    ELSE ((id = hf_security.context_uuid(\u0027app.user_id\u0027::text)) OR (EXISTS ( SELECT 1\n       FROM "Membership" m\n      WHERE ((m."userId" = "User".id) AND (m."tenantId" = hf_security.tenant())))))\nEND',
      with_check: null,
    },
  ],
  dependencies: [
    {
      signature: 'hf_security.login_email()',
      sha256:
        'd8c507d9b2cbb5d969bbed71e9df55ade88cbdcc0f0e5ae701a65dd1ccaa0117',
    },
    {
      signature: 'hf_security.immutable_credential_user_id()',
      sha256:
        '76195f26e7348e4282c88946fb715e90fd4b2d289afbf307cb9e5e805046923a',
    },
  ],
  columns: [
    {
      table_name: 'AccessToken',
      column_name: 'contextVersion',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'AccessToken',
      column_name: 'contextVersion',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'AccessToken',
      column_name: 'createdAt',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'AccessToken',
      column_name: 'createdAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'AccessToken',
      column_name: 'digest',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'AccessToken',
      column_name: 'digest',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'AccessToken',
      column_name: 'expiresAt',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'AccessToken',
      column_name: 'expiresAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'AccessToken',
      column_name: 'id',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'AccessToken',
      column_name: 'id',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'AccessToken',
      column_name: 'sessionId',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'AccessToken',
      column_name: 'sessionId',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'AuditEvent',
      column_name: 'action',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'AuditEvent',
      column_name: 'actorUserId',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'AuditEvent',
      column_name: 'correlationId',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'AuditEvent',
      column_name: 'createdAt',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'AuditEvent',
      column_name: 'id',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'AuditEvent',
      column_name: 'metadata',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'AuditEvent',
      column_name: 'outcome',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'AuditEvent',
      column_name: 'scope',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'AuditEvent',
      column_name: 'targetId',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'AuditEvent',
      column_name: 'targetType',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'AuditEvent',
      column_name: 'tenantId',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'Membership',
      column_name: 'createdAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Membership',
      column_name: 'id',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Membership',
      column_name: 'joinedAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Membership',
      column_name: 'removedAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Membership',
      column_name: 'removedAt',
      privilege_type: 'UPDATE',
    },
    {
      table_name: 'Membership',
      column_name: 'status',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Membership',
      column_name: 'status',
      privilege_type: 'UPDATE',
    },
    {
      table_name: 'Membership',
      column_name: 'tenantId',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Membership',
      column_name: 'updatedAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Membership',
      column_name: 'updatedAt',
      privilege_type: 'UPDATE',
    },
    {
      table_name: 'Membership',
      column_name: 'userId',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'MembershipRole',
      column_name: 'grantedAt',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'MembershipRole',
      column_name: 'grantedAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'MembershipRole',
      column_name: 'grantedByUserId',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'MembershipRole',
      column_name: 'grantedByUserId',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'MembershipRole',
      column_name: 'id',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'MembershipRole',
      column_name: 'id',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'MembershipRole',
      column_name: 'membershipId',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'MembershipRole',
      column_name: 'membershipId',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'MembershipRole',
      column_name: 'removedAt',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'MembershipRole',
      column_name: 'removedAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'MembershipRole',
      column_name: 'removedAt',
      privilege_type: 'UPDATE',
    },
    {
      table_name: 'MembershipRole',
      column_name: 'removedByUserId',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'MembershipRole',
      column_name: 'removedByUserId',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'MembershipRole',
      column_name: 'removedByUserId',
      privilege_type: 'UPDATE',
    },
    {
      table_name: 'MembershipRole',
      column_name: 'roleId',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'MembershipRole',
      column_name: 'roleId',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'MembershipRole',
      column_name: 'tenantId',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'MembershipRole',
      column_name: 'tenantId',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'PasswordCredential',
      column_name: 'passwordChangedAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'PasswordCredential',
      column_name: 'passwordHash',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'PasswordCredential',
      column_name: 'updatedAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'PasswordCredential',
      column_name: 'userId',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'PasswordCredential',
      column_name: 'userId',
      privilege_type: 'UPDATE',
    },
    {
      table_name: 'Permission',
      column_name: 'code',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Permission',
      column_name: 'description',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Permission',
      column_name: 'scope',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'RefreshToken',
      column_name: 'consumedAt',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'RefreshToken',
      column_name: 'consumedAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'RefreshToken',
      column_name: 'consumedAt',
      privilege_type: 'UPDATE',
    },
    {
      table_name: 'RefreshToken',
      column_name: 'contextVersion',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'RefreshToken',
      column_name: 'contextVersion',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'RefreshToken',
      column_name: 'createdAt',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'RefreshToken',
      column_name: 'createdAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'RefreshToken',
      column_name: 'digest',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'RefreshToken',
      column_name: 'digest',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'RefreshToken',
      column_name: 'expiresAt',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'RefreshToken',
      column_name: 'expiresAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'RefreshToken',
      column_name: 'id',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'RefreshToken',
      column_name: 'id',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'RefreshToken',
      column_name: 'predecessorId',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'RefreshToken',
      column_name: 'predecessorId',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'RefreshToken',
      column_name: 'sessionId',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'RefreshToken',
      column_name: 'sessionId',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Role',
      column_name: 'code',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Role',
      column_name: 'createdAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Role',
      column_name: 'id',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Role',
      column_name: 'name',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Role',
      column_name: 'status',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Role',
      column_name: 'templateVersion',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Role',
      column_name: 'tenantId',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Role',
      column_name: 'updatedAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'RolePermission',
      column_name: 'permissionCode',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'RolePermission',
      column_name: 'roleId',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'RolePermission',
      column_name: 'scope',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'RolePermission',
      column_name: 'tenantId',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Session',
      column_name: 'absoluteExpiresAt',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'Session',
      column_name: 'absoluteExpiresAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Session',
      column_name: 'client',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'Session',
      column_name: 'client',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Session',
      column_name: 'contextVersion',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'Session',
      column_name: 'contextVersion',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Session',
      column_name: 'contextVersion',
      privilege_type: 'UPDATE',
    },
    {
      table_name: 'Session',
      column_name: 'createdAt',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'Session',
      column_name: 'createdAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Session',
      column_name: 'id',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'Session',
      column_name: 'id',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Session',
      column_name: 'idleExpiresAt',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'Session',
      column_name: 'idleExpiresAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Session',
      column_name: 'idleExpiresAt',
      privilege_type: 'UPDATE',
    },
    {
      table_name: 'Session',
      column_name: 'lastActivityAt',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'Session',
      column_name: 'lastActivityAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Session',
      column_name: 'lastActivityAt',
      privilege_type: 'UPDATE',
    },
    {
      table_name: 'Session',
      column_name: 'membershipId',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'Session',
      column_name: 'membershipId',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Session',
      column_name: 'membershipId',
      privilege_type: 'UPDATE',
    },
    {
      table_name: 'Session',
      column_name: 'revocationReason',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'Session',
      column_name: 'revocationReason',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Session',
      column_name: 'revocationReason',
      privilege_type: 'UPDATE',
    },
    {
      table_name: 'Session',
      column_name: 'revokedAt',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'Session',
      column_name: 'revokedAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Session',
      column_name: 'revokedAt',
      privilege_type: 'UPDATE',
    },
    {
      table_name: 'Session',
      column_name: 'scope',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'Session',
      column_name: 'scope',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Session',
      column_name: 'scope',
      privilege_type: 'UPDATE',
    },
    {
      table_name: 'Session',
      column_name: 'tenantId',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'Session',
      column_name: 'tenantId',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Session',
      column_name: 'tenantId',
      privilege_type: 'UPDATE',
    },
    {
      table_name: 'Session',
      column_name: 'userId',
      privilege_type: 'INSERT',
    },
    {
      table_name: 'Session',
      column_name: 'userId',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Tenant',
      column_name: 'createdAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Tenant',
      column_name: 'id',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Tenant',
      column_name: 'id',
      privilege_type: 'UPDATE',
    },
    {
      table_name: 'Tenant',
      column_name: 'name',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Tenant',
      column_name: 'slug',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Tenant',
      column_name: 'status',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'Tenant',
      column_name: 'updatedAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'User',
      column_name: 'emailVerifiedAt',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'User',
      column_name: 'id',
      privilege_type: 'SELECT',
    },
    {
      table_name: 'User',
      column_name: 'id',
      privilege_type: 'UPDATE',
    },
    {
      table_name: 'User',
      column_name: 'status',
      privilege_type: 'SELECT',
    },
  ],
  functionDefinitionSha256:
    'c62ba3b52d1be05c3d88134afee81ae0612e3e80c5f8a63a4f7a7a50535ca7d9',
} as const;
