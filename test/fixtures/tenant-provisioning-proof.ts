import { randomUUID } from 'node:crypto';
import type {
  ProvisioningIntent,
  VerifyProvisioningProof,
} from '../../src/modules/onboarding/tenant-provisioning.service.js';

// Each suite owns its issued IDs and the only reference to its minting registry.
export function createProvisioningProofHarness() {
  const users = new Set<string>();
  const tenants = new Set<string>();
  const proofs = new WeakMap<object, ProvisioningIntent>();
  return {
    users: () => [...users],
    tenants: () => [...tenants],
    allocateUser() {
      const id = randomUUID();
      users.add(id);
      return id;
    },
    allocateTenant() {
      const id = randomUUID();
      tenants.add(id);
      return id;
    },
    issue<const T extends ProvisioningIntent>(intent: T) {
      if (
        !users.has(intent.actorId) ||
        !users.has(intent.ownerId) ||
        !tenants.has(intent.tenantId)
      )
        throw new Error('Proof target is outside this test run');
      const binding = { ...intent };
      Object.freeze(binding);
      proofs.set(binding, binding);
      return binding;
    },
    verify: ((proof) =>
      typeof proof === 'object' && proof !== null
        ? proofs.get(proof)
        : undefined) satisfies VerifyProvisioningProof,
  };
}
