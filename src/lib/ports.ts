// Future service boundaries. Guest monitoring has no dependency on these ports.
import type { Detection, Rule } from "./vision";
import type { LocalEvent } from "./store";
export type TenantContext = {
  organizationId: string;
  userId: string;
  projectId: string;
};
export interface AccountRepository {
  current(): Promise<TenantContext | null>;
}
export interface EventRepository {
  list(context: TenantContext): Promise<LocalEvent[]>;
  put(context: TenantContext, event: LocalEvent): Promise<void>;
  delete(context: TenantContext, id: string): Promise<void>;
}
export interface RuleRepository {
  list(context: TenantContext): Promise<Rule[]>;
  put(context: TenantContext, id: string, rule: Rule): Promise<void>;
}
export interface EvidenceStorage {
  put(
    context: TenantContext,
    blob: Blob,
    consentAt: number,
    expiresAt: number,
  ): Promise<string>;
  delete(context: TenantContext, key: string): Promise<void>;
}
export interface CloudInferenceProvider {
  analyzeSample(
    frame: Blob,
    rule: Rule,
    signal: AbortSignal,
  ): Promise<Detection[]>;
}
export interface UsagePolicy {
  authorize(
    context: TenantContext,
    operation: "inference" | "delivery" | "storage",
  ): Promise<boolean>;
}
