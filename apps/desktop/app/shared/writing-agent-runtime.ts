// Pure Writing Agent contracts shared by browser orchestration and feature tests.
// This module intentionally has no DOM, storage, network, or project-global access.

/**
 * Mutable dispatch allowance shared by every provider request of one run.
 */
export interface WritingCallBudget {
    maxRequests: number;
    maxRepairs: number;
    requests: number;
    repairs: number;
    stopped: boolean;
    stopReason: string;
}
export type WritingCallBudgetSnapshot = Readonly<{
  maxRequests: number; maxRepairs: number; requests: number; repairs: number;
  remainingRequests: number; remainingRepairs: number; stopped: boolean; stopReason: string;
}>;
/**
 * An error as it travels through the writing runtime: a thrown value may
 * carry provider fields and the markers this module adds.
 */
export type WritingError = Error&{
  code?: string; status?: number; response?: { status?: number; };
  stopReason?: string; recoverable?: boolean; callBudget?: WritingCallBudgetSnapshot|null;
  partialContent?: string; toolCalls?: unknown[]; agentRun?: AgentRun;
};
/**
 * Any thrown value inspected for provider quota and rate-limit markers.
 */
export type WritingErrorLike = { code?: unknown; message?: unknown; status?: unknown; stopReason?: unknown; response?: { status?: unknown; }|null; };
export interface WritingEvidence {
    projectId?: string;
    sourceId?: string;
    citation?: string;
    citationId?: string;
}
export interface WritingStateStep {
    state: string;
    at: string;
    note?: string;
}
export interface AgentRun {
    schemaVersion: number;
    id: string;
    projectId: string;
    sourceScope: { sourceIds: string[]; citationIds: string[]; };
    taskKind: string;
    retryOf: string;
    promptVersion: string;
    policyVersion: string;
    skillVersion: string;
    evidence: unknown[];
    toolCalls: unknown[];
    output: unknown;
    state: string;
    stateHistory: WritingStateStep[];
    startedAt: string;
    endedAt: string;
    error: unknown;
    callBudget?: WritingCallBudgetSnapshot|null;
}
export interface AgentRunInput {
    id?: string;
    projectId?: string;
    sourceScope?: unknown;
    taskKind?: string;
    retryOf?: string;
    promptVersion?: string;
    policyVersion?: string;
    skillVersion?: string;
}
export interface AgentRunDependencies {
    now?: () => string;
    idFactory?: () => string;
}
export interface AgentRunDetails {
    note?: string;
    evidence?: unknown[];
    toolCalls?: unknown[];
    output?: unknown;
    error?: unknown;
}
export interface ResearchClaim {
    kind: string;
    statement?: string;
    citationIds?: string[];
    counterCitationIds?: string[];
    limitation?: string;
}
export interface ResearchContext {
    projectId?: string;
    sourceScope?: unknown;
    evidence?: WritingEvidence[];
}
export interface WritingJsonSchema {
    type?: string|string[];
    enum?: unknown[];
    const?: unknown;
    minLength?: number;
    maxLength?: number;
    pattern?: string;
    minimum?: number;
    maximum?: number;
    minItems?: number;
    maxItems?: number;
    items?: WritingJsonSchema;
    properties?: Record<string,WritingJsonSchema>;
    required?: string[];
    additionalProperties?: boolean|WritingJsonSchema;
}
/**
 * validateSchema's view of a schema: every numeric bound is read only after
 * Number.isFinite() has accepted it, so absent bounds never reach a comparison.
 */
export interface WritingCheckedSchema {
    type?: string|string[];
    enum?: unknown[];
    const?: unknown;
    minLength: number;
    maxLength: number;
    pattern?: string;
    minimum: number;
    maximum: number;
    minItems: number;
    maxItems: number;
    items?: WritingCheckedSchema;
    properties?: Record<string,WritingCheckedSchema>;
    required?: string[];
    additionalProperties?: boolean|WritingCheckedSchema;
}
export type WritingJsonValue = null|boolean|number|string|(WritingJsonValue|undefined)[]|{ [key: string]: WritingJsonValue|undefined; };
export type WritingPrepared = { evidence?: unknown[];[key: string]: unknown; };
/**
 * What generate() hands back. A bare string is also tolerated at runtime and
 * read as the output text.
 */
export type WritingGenerated = { output?: unknown; toolCalls?: unknown[]; }|null|undefined;
export interface WritingToolContext {
    projectId?: string;
    sourceScope?: unknown;
    allowedEffects?: (string|undefined)[];
    invokedBy?: string;
    userConfirmed?: boolean;
    commitToken?: unknown;
}
export interface WritingToolEnvelope {
    ok: boolean;
    data: unknown;
    provenance: WritingEvidence[];
    truncated: boolean;
    error: string|null;
}
export interface WritingToolDefinition {
    name?: string;
    description?: string;
    effect?: string;
    scope?: string[];
    timeoutMs?: number;
    maxResults?: number;
    inputSchema?: WritingJsonSchema;
    outputSchema?: WritingJsonSchema;
    run?: (context: WritingToolContext,input: Record<string,unknown>) => unknown;
}
export type WritingTool = Readonly<{
  name: string; description: string; inputSchema: WritingJsonSchema; outputSchema: WritingJsonSchema;
  scope: readonly string[]; effect: string|undefined; timeoutMs: number; maxResults: number;
  run: (context: WritingToolContext,input: Record<string,unknown>) => unknown;
}>;
export interface ProviderToolCall {
    id: string;
    name: string;
    input: Record<string,unknown>;
    argumentError: string;
}
export interface ToolLoopStep {
    done?: boolean;
    calls?: ProviderToolCall[];
    output?: unknown;
}
export interface ToolLoopOptions {
    next?: (step: Record<string,unknown>) => Promise<ToolLoopStep|null|undefined>|ToolLoopStep|null|undefined;
    context?: WritingToolContext;
    initial?: unknown;
    maxRounds?: number;
    signal?: AbortSignal|null;
    callBudget?: WritingCallBudget|null;
}
export interface WritingCoordinatorInput {
    signal?: AbortSignal|null;
    options?: { invocation?: { callBudget?: WritingCallBudget|null; }; callBudget?: WritingCallBudget|null; };
    callBudget?: WritingCallBudget|null;
    id?: string;
    projectId?: string;
    sourceScope?: unknown;
    taskKind?: string;
    retryOf?: string;
    promptVersion?: string;
    policyVersion?: string;
    skillVersion?: string;
}
export interface WritingCoordinatorDependencies {
    generate: (input: WritingCoordinatorInput,run: AgentRun,prepared: WritingPrepared) => WritingGenerated|Promise<WritingGenerated>;
    now?: () => string;
    idFactory?: () => string;
    onTransition?: (run: AgentRun,state: string,input: WritingCoordinatorInput) => void;
    preflight?: (input: WritingCoordinatorInput,run: AgentRun) => Promise<Record<string,unknown>>|Record<string,unknown>;
    retrieve?: (input: WritingCoordinatorInput,run: AgentRun,preflight: Record<string,unknown>) => Promise<WritingPrepared|null|undefined>|WritingPrepared|null|undefined;
}

export const runStates = Object.freeze([
  "preparing",
  "retrieving",
  "generating",
  "awaitingCommit",
  "committed",
  "aborted",
  "failed",
]);
const terminalRunStates = new Set(["committed", "aborted", "failed"]);
const allowedTransitions = Object.freeze({
  preparing: new Set(["retrieving", "generating", "aborted", "failed"]),
  retrieving: new Set(["generating", "aborted", "failed"]),
  generating: new Set(["awaitingCommit", "aborted", "failed"]),
  awaitingCommit: new Set(["committed", "aborted", "failed"]),
  committed: new Set(),
  aborted: new Set(),
  failed: new Set(),
});
export const toolEffects: readonly (string|undefined)[] = Object.freeze(["read", "proposal", "commit"]);
export const toolScopes = Object.freeze(["project", "source", "docmap", "scrap", "draft", "manuscript", "terms"]);

export function stableHash(value: string = ""): string {
  const text = String(value || "");
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

function clone<T>(value: T): T {
  if (value === undefined) return (undefined as T);
  return JSON.parse(JSON.stringify(value));
}

function defaultIdFactory(): string {
  if (globalThis?.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `run-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function normalizeSourceScope(scope: unknown): { sourceIds: string[]; citationIds: string[]; } {
  if (!scope) return { sourceIds: [], citationIds: [] };
  if (Array.isArray(scope)) {
    return { sourceIds: [...new Set(scope.map(String).filter(Boolean))], citationIds: [] };
  }
  const record = (scope as { sourceIds?: unknown[], citationIds?: unknown[] });
  return {
    sourceIds: [...new Set((record.sourceIds || []).map(String).filter(Boolean))],
    citationIds: [...new Set((record.citationIds || []).map(String).filter(Boolean))],
  };
}

// Dispatch allowances are parent-call bounds, not estimates of money spent.
// One synchronous reservation covers one real provider request, including
// retries and repairs; tool rounds all share the same mutable allowance.
export function createWritingCallBudget(options: { maxRequests?: number; maxRepairs?: number; } = {}): WritingCallBudget {
  return {
    maxRequests: Math.min(5, Math.max(0, (Number.isInteger(options.maxRequests) ? (options.maxRequests as number) : 5))),
    maxRepairs: Math.min(1, Math.max(0, (Number.isInteger(options.maxRepairs) ? (options.maxRepairs as number) : 1))),
    requests: 0,
    repairs: 0,
    stopped: false,
    stopReason: "",
  };
}

export function snapshotWritingCallBudget(budget: WritingCallBudget|null|undefined): WritingCallBudgetSnapshot|null {
  if (!budget) return null;
  return Object.freeze({
    maxRequests: budget.maxRequests,
    maxRepairs: budget.maxRepairs,
    requests: budget.requests,
    repairs: budget.repairs,
    remainingRequests: Math.max(0, budget.maxRequests - budget.requests),
    remainingRepairs: Math.max(0, budget.maxRepairs - budget.repairs),
    stopped: !!budget.stopped,
    stopReason: String(budget.stopReason || ""),
  });
}

function writingCallStopReason(error: WritingErrorLike|null|undefined): string {
  const code = String(error?.code || "").toLowerCase();
  const message = String(error?.message || "").toLowerCase();
  if (code === "writing_call_budget_exhausted") return String(error?.stopReason || "call-budget");
  if (/shared_cloud_(?:session_limit|daily_request_limit|daily_token_limit)|subscription_cli_quota|insufficient[_ -](?:quota|balance)|quota[_ -](?:exceeded|exhausted)|billing_hard_limit/.test(`${code} ${message}`)) return "quota-exhausted";
  if (Number(error?.status || error?.response?.status) === 429
      || /rate[_ -]?limit|too many requests/.test(`${code} ${message}`)) return "rate-limit";
  return "";
}

export function stopWritingCallBudget(budget: WritingCallBudget|null|undefined, error: WritingErrorLike|null|undefined): boolean {
  const reason = writingCallStopReason(error);
  if (!reason) return false;
  if (budget) {
    budget.stopped = true;
    budget.stopReason = budget.stopReason || reason;
  }
  return true;
}

export function assertWritingModelCallBudget(budget: WritingCallBudget|null|undefined, options: { kind?: string; } = {}): void {
  const { kind = "model" } = options;
  if (!budget) return;
  if (!budget.stopped && budget.requests < budget.maxRequests
      && (kind !== "repair" || budget.repairs < budget.maxRepairs)) return;
  const error = (new Error("The writing call allowance is exhausted; resume with an explicit retry.") as Error & { code?: string, stopReason?: string, recoverable?: boolean, callBudget?: WritingCallBudgetSnapshot | null });
  error.code = "writing_call_budget_exhausted";
  error.stopReason = budget.stopReason || (kind === "repair" && budget.repairs >= budget.maxRepairs ? "repair-budget" : "call-budget");
  error.recoverable = true;
  stopWritingCallBudget(budget, error);
  error.callBudget = snapshotWritingCallBudget(budget);
  throw error;
}

export function reserveWritingModelCall(budget: WritingCallBudget|null|undefined, options: { kind?: string; } = {}): WritingCallBudgetSnapshot|null {
  assertWritingModelCallBudget(budget, options);
  if (!budget) return null;
  budget.requests += 1;
  if (options.kind === "repair") budget.repairs += 1;
  return snapshotWritingCallBudget(budget);
}

export function createAgentRun(input: AgentRunInput = {}, dependencies: AgentRunDependencies = {}): AgentRun {
  const now = dependencies.now || (() => new Date().toISOString());
  const idFactory = dependencies.idFactory || defaultIdFactory;
  const startedAt = now();
  return {
    schemaVersion: 1,
    id: String(input.id || idFactory()),
    projectId: String(input.projectId || ""),
    sourceScope: normalizeSourceScope(input.sourceScope),
    taskKind: String(input.taskKind || "chat"),
    retryOf: String(input.retryOf || ""),
    promptVersion: String(input.promptVersion || ""),
    policyVersion: String(input.policyVersion || ""),
    skillVersion: String(input.skillVersion || ""),
    evidence: [],
    toolCalls: [],
    output: null,
    state: "preparing",
    stateHistory: [{ state: "preparing", at: startedAt }],
    startedAt,
    endedAt: "",
    error: null,
  };
}

export function transitionAgentRun(run: AgentRun, nextState: string, details: AgentRunDetails = {}, dependencies: AgentRunDependencies = {}): AgentRun {
  if (!run || !runStates.includes(run.state)) throw new TypeError("AgentRun has an invalid current state.");
  if (!runStates.includes(nextState)) throw new TypeError(`Unknown AgentRun state: ${nextState}`);
  if (!((allowedTransitions as Record<string, Set<string>>)[run.state] as Set<string>).has(nextState)) {
    throw new Error(`Invalid AgentRun transition: ${run.state} -> ${nextState}`);
  }
  const now = dependencies.now || (() => new Date().toISOString());
  run.state = nextState;
  run.stateHistory.push({
    state: nextState,
    at: now(),
    ...(details.note ? { note: String(details.note) } : {}),
  });
  if (Object.prototype.hasOwnProperty.call(details, "evidence")) run.evidence = clone(details.evidence || []);
  if (Object.prototype.hasOwnProperty.call(details, "toolCalls")) run.toolCalls = clone(details.toolCalls || []);
  if (Object.prototype.hasOwnProperty.call(details, "output")) run.output = clone(details.output);
  if (Object.prototype.hasOwnProperty.call(details, "error")) run.error = clone(details.error);
  if (terminalRunStates.has(nextState)) run.endedAt = now();
  return run;
}

export function snapshotAgentRun(run: AgentRun): AgentRun {
  return clone(run);
}

// This records a proposed reading of evidence, never certifies a fact or saves
// a document. Unknown/out-of-scope citation IDs fail instead of gaining authority.
export function proposeResearchNote(context: ResearchContext = {}, claims: ResearchClaim[] = []): { data: { kind: string; status: string; entries: object[]; }; provenance: WritingEvidence[]; } {
  const kinds = new Set(["source-statement", "personal-experience", "inference", "unresolved"]);
  const evidence = (context.evidence || []).filter((item: WritingEvidence) =>
    String(item.projectId || "") === String(context.projectId || "")
    && sourceScopeAllows(normalizeSourceScope(context.sourceScope), item)
  );
  const provenance: WritingEvidence[] = [];
  const entries = claims.map((claim: ResearchClaim) => {
    if (!kinds.has(claim.kind)) throw new Error("Research notes cannot certify verified facts.");
    const resolve = (ids: string[] = []) => ids.map((id: string) => {
      const matches = evidence.filter((item: WritingEvidence) => item.citation === id || item.citationId === id);
      if (!matches.length) throw new Error(`Citation is absent from authorized evidence: ${id}`);
      provenance.push(...matches);
      return { citationId: id, passages: clone(matches) };
    });
    const sources = resolve(claim.citationIds);
    const counterevidence = resolve(claim.counterCitationIds);
    if (claim.kind === "source-statement" && !sources.length) {
      throw new Error("A source statement needs a passage actually supplied to this run.");
    }
    return {
      statement: String(claim.statement || ""), kind: claim.kind,
      sources, counterevidence, limitation: String(claim.limitation || ""),
      verification: "not-certified",
    };
  });
  return { data: { kind: "research-note", status: "proposal", entries }, provenance };
}

function schemaTypeMatches(value: unknown, type: string): boolean {
  if (type === "null") return value === null;
  if (type === "array") return Array.isArray(value);
  if (type === "object") return !!value && typeof value === "object" && !Array.isArray(value);
  if (type === "integer") return Number.isInteger(value);
  if (type === "number") return typeof value === "number" && Number.isFinite(value);
  return typeof value === type;
}

export function validateSchema(schema: WritingCheckedSchema|null|undefined, value: unknown, path: string = "$"): string[] {
  if (!schema || typeof schema !== "object") return [];
  const errors = [];
  const declaredTypes = Array.isArray(schema.type) ? schema.type : (schema.type ? [schema.type] : []);
  if (declaredTypes.length && !declaredTypes.some((type: string) => schemaTypeMatches(value, type))) {
    return [`${path} must be ${declaredTypes.join(" or ")}.`];
  }
  if (schema.enum && !schema.enum.some((candidate: unknown) => Object.is(candidate, value))) {
    errors.push(`${path} must be one of the declared enum values.`);
  }
  if (Object.prototype.hasOwnProperty.call(schema, "const") && !Object.is(schema.const, value)) {
    errors.push(`${path} must equal the declared constant.`);
  }
  if (typeof value === "string") {
    if (Number.isFinite(schema.minLength) && value.length < schema.minLength) errors.push(`${path} is shorter than minLength.`);
    if (Number.isFinite(schema.maxLength) && value.length > schema.maxLength) errors.push(`${path} is longer than maxLength.`);
    if (schema.pattern) {
      try {
        if (!new RegExp(schema.pattern).test(value)) errors.push(`${path} does not match the required pattern.`);
      } catch {
        errors.push(`${path} has an invalid schema pattern.`);
      }
    }
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    if (Number.isFinite(schema.minimum) && value < schema.minimum) errors.push(`${path} is below minimum.`);
    if (Number.isFinite(schema.maximum) && value > schema.maximum) errors.push(`${path} is above maximum.`);
  }
  if (Array.isArray(value)) {
    if (Number.isFinite(schema.minItems) && value.length < schema.minItems) errors.push(`${path} has too few items.`);
    if (Number.isFinite(schema.maxItems) && value.length > schema.maxItems) errors.push(`${path} has too many items.`);
    if (schema.items) value.forEach((item, index) => errors.push(...validateSchema(schema.items, item, `${path}[${index}]`)));
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const properties = schema.properties || {};
    (schema.required || []).forEach((key: string) => {
      if (!Object.prototype.hasOwnProperty.call(value, key)) errors.push(`${path}.${key} is required.`);
    });
    Object.entries(value).forEach(([key, child]) => {
      if (properties[key]) {
        errors.push(...validateSchema(properties[key], child, `${path}.${key}`));
      } else if (schema.additionalProperties === false) {
        errors.push(`${path}.${key} is not allowed.`);
      } else if (schema.additionalProperties && typeof schema.additionalProperties === "object") {
        errors.push(...validateSchema(schema.additionalProperties, child, `${path}.${key}`));
      }
    });
  }
  return errors;
}

export function normalizeToolDefinition(definition: WritingToolDefinition = {}): WritingTool {
  const name = String(definition.name || "").trim();
  if (!/^[a-z][a-zA-Z0-9]{1,63}$/.test(name)) throw new TypeError("Tool name must be a stable lower-camel identifier.");
  if (!toolEffects.includes(definition.effect)) throw new TypeError(`Tool ${name} has an invalid effect.`);
  const scopes = [...new Set((definition.scope || []).map(String))];
  if (!scopes.length || scopes.some((scope) => !toolScopes.includes(scope))) {
    throw new TypeError(`Tool ${name} has an invalid or empty scope.`);
  }
  if (typeof definition.run !== "function") throw new TypeError(`Tool ${name} is missing run(context, input).`);
  const timeoutMs = Number(definition.timeoutMs || 8000);
  const maxResults = Number(definition.maxResults || 12);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000) throw new TypeError(`Tool ${name} has an invalid timeoutMs.`);
  if (!Number.isInteger(maxResults) || maxResults < 1 || maxResults > 100) throw new TypeError(`Tool ${name} has an invalid maxResults.`);
  return Object.freeze({
    name,
    description: String(definition.description || ""),
    inputSchema: clone(definition.inputSchema || { type: "object", additionalProperties: false }),
    outputSchema: clone(definition.outputSchema || {}),
    scope: Object.freeze(scopes),
    effect: definition.effect,
    timeoutMs,
    maxResults,
    run: definition.run,
  });
}

export function providerToolDefinitions(definitions: WritingToolDefinition[] = [], allowedEffects: string[] = ["read", "proposal"]): { type: string; function: { name: string; description: string; parameters: WritingJsonSchema; }; }[] {
  const allowed = new Set((allowedEffects || []).map(String));
  return [...definitions]
    .filter((tool) => tool && allowed.has(String(tool.effect || "")) && tool.effect !== "commit")
    .map((tool) => ({
      type: "function",
      function: {
        name: String(tool.name || ""),
        description: String(tool.description || ""),
        parameters: clone(tool.inputSchema || { type: "object", additionalProperties: false }),
      },
    }));
}

export function normalizeProviderToolCalls(message: { tool_calls?: { id?: string; function?: { name?: string; arguments?: unknown; }; }[]; }|null = {}): ProviderToolCall[] {
  const rawCalls = Array.isArray(message?.tool_calls) ? message.tool_calls : [];
  return rawCalls.map((call: { id?: string; function?: { name?: string; arguments?: unknown; }; }, index: number) => {
    const rawArguments = call?.function?.arguments;
    let input = {};
    let argumentError = "";
    if (rawArguments && typeof rawArguments === "object") {
      input = clone(rawArguments);
    } else if (typeof rawArguments === "string" && rawArguments.trim()) {
      try {
        const parsed = JSON.parse(rawArguments);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          argumentError = "Tool arguments must decode to an object.";
        } else {
          input = parsed;
        }
      } catch (error) {
        argumentError = `Tool arguments are not valid JSON: ${error instanceof Error ? error.message : String(error)}`;
      }
    }
    return {
      id: String(call?.id || `tool-call-${index + 1}`),
      name: String(call?.function?.name || ""),
      input,
      argumentError,
    };
  });
}

function normalizeToolEnvelope(result: unknown, maxResults: number): WritingToolEnvelope {
  const source: { data?: unknown; truncated?: boolean; ok?: boolean; provenance?: WritingEvidence[]; error?: unknown; } = result && typeof result === "object" && !Array.isArray(result)
    ? result
    : { data: result };
  let data = Object.prototype.hasOwnProperty.call(source, "data") ? source.data : null;
  let truncated = !!source.truncated;
  if (Array.isArray(data) && data.length > maxResults) {
    data = data.slice(0, maxResults);
    truncated = true;
  }
  return {
    ok: source.ok !== false,
    data,
    provenance: Array.isArray(source.provenance) ? source.provenance.map((item: WritingEvidence) => ({ ...item })) : [],
    truncated,
    error: source.error ? String(source.error) : null,
  };
}

function sourceScopeAllows(scope: unknown, item: WritingEvidence = {}): boolean {
  const normalized = normalizeSourceScope(scope);
  if (normalized.sourceIds.length && !normalized.sourceIds.includes(String(item.sourceId || ""))) return false;
  if (normalized.citationIds.length && !normalized.citationIds.includes(String(item.citationId || item.citation || ""))) return false;
  return true;
}

function validateToolProvenance(envelope: WritingToolEnvelope, context: WritingToolContext = {}): void {
  const projectId = String(context.projectId || "");
  for (const item of envelope.provenance) {
    if (projectId && String(item.projectId || "") !== projectId) {
      throw new Error("Tool provenance escaped the active project.");
    }
    if (!sourceScopeAllows(context.sourceScope, item)) {
      throw new Error("Tool provenance escaped the allowed source scope.");
    }
  }
}

export function authorizeToolCall(tool: WritingTool|undefined, context: WritingToolContext = {}): { ok: boolean; error: string|null; } {
  if (!tool) return { ok: false, error: "Unknown tool." };
  if (context.allowedEffects && !context.allowedEffects.includes(tool.effect)) {
    return { ok: false, error: `Tool effect ${tool.effect} is not allowed for this run.` };
  }
  if (tool.effect === "commit") {
    if (context.invokedBy === "model") return { ok: false, error: "Models cannot invoke commit tools." };
    if (context.userConfirmed !== true) return { ok: false, error: "Commit requires an explicit user action." };
    if (!context.commitToken) return { ok: false, error: "Commit requires a one-use confirmation token." };
  }
  if (tool.scope.includes("project") && !context.projectId) {
    return { ok: false, error: "Project-scoped tool requires a project ID." };
  }
  return { ok: true, error: null };
}

export function createToolRegistry(options: { maxRounds?: number; } = {}) {
  const tools: Map<string,WritingTool> = new Map();
  const defaultMaxRounds = (Number.isInteger(options.maxRounds) ? (options.maxRounds as number) : 3);

  function register(definition: WritingToolDefinition) {
    const tool = normalizeToolDefinition(definition);
    if (tools.has(tool.name)) throw new Error(`Tool already registered: ${tool.name}`);
    tools.set(tool.name, tool);
    return tool;
  }

  async function invoke(name: string, context: WritingToolContext = {}, input: Record<string,unknown> = {}): Promise<WritingToolEnvelope> {
    const tool = tools.get(String(name || ""));
    if (!tool) return { ok: false, data: null, provenance: [], truncated: false, error: `Unknown tool: ${name}` };
    const authorization = authorizeToolCall(tool, context);
    if (!authorization.ok) return { ok: false, data: null, provenance: [], truncated: false, error: authorization.error };
    const inputErrors = validateSchema((tool.inputSchema as WritingCheckedSchema), input);
    if (inputErrors.length) {
      return { ok: false, data: null, provenance: [], truncated: false, error: inputErrors.join(" ") };
    }

    let timeoutId;
    try {
      const timeout = new Promise((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error(`Tool timed out after ${tool.timeoutMs}ms.`)), tool.timeoutMs);
      });
      const result = await Promise.race([Promise.resolve(tool.run(context, clone(input))), timeout]);
      const envelope = normalizeToolEnvelope(result, tool.maxResults);
      validateToolProvenance(envelope, context);
      if (envelope.ok && tool.outputSchema && Object.keys(tool.outputSchema).length) {
        const outputErrors = validateSchema((tool.outputSchema as WritingCheckedSchema), envelope.data);
        if (outputErrors.length) throw new Error(`Invalid tool output: ${outputErrors.join(" ")}`);
      }
      return envelope;
    } catch (error) {
      return {
        ok: false,
        data: null,
        provenance: [],
        truncated: false,
        error: error instanceof Error ? error.message : String(error || "Tool failed."),
      };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async function runToolLoop(options: ToolLoopOptions = ({} as ToolLoopOptions)): Promise<{ output: unknown; toolCalls: Record<string,unknown>[]; rounds: number; stopReason?: string; truncated?: boolean; }> {
    const { next, context = {}, initial = null, maxRounds = defaultMaxRounds, signal, callBudget = null } = options;
    if (typeof next !== "function") throw new TypeError("runToolLoop requires next().");
    if (!Number.isInteger(maxRounds) || maxRounds < 1 || maxRounds > 3) {
      throw new RangeError("Tool loops are limited to one through three rounds.");
    }
    const calls: Record<string,unknown>[] = [];
    const resultsByInput = new Map();
    const canonical = (value: WritingJsonValue|undefined): WritingJsonValue|undefined => {
      if (Array.isArray(value)) return value.map(canonical);
      if (!value || typeof value !== "object") return value;
      return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
    };
    let modelState = initial;
    let completedRounds = 0;
    let stopReason = "budget";
    const nextWithinBudget = async (stepInput: Record<string,unknown>): Promise<ToolLoopStep|null|undefined> => {
      try {
        assertWritingModelCallBudget(callBudget);
        return await next(stepInput);
      } catch (error) {
        const failure = (error as WritingError);
        if (stopWritingCallBudget(callBudget, failure)) {
          if (!String(failure.partialContent || "").trim() && typeof modelState === "string") failure.partialContent = modelState;
          failure.toolCalls = clone(calls);
          failure.stopReason = writingCallStopReason(failure);
          failure.recoverable = true;
          failure.callBudget = snapshotWritingCallBudget(callBudget);
        }
        throw failure;
      }
    };
    for (let round = 1; round <= maxRounds; round += 1) {
      throwIfAborted(signal);
      const step = await nextWithinBudget({ round, modelState, toolResults: calls.map((entry) => clone(entry)) });
      throwIfAborted(signal);
      if (!step || step.done === true || !Array.isArray(step.calls) || !step.calls.length) {
        return { output: step?.output ?? modelState, toolCalls: calls, rounds: round - 1 };
      }
      let newCalls = 0;
      for (const call of step.calls) {
        throwIfAborted(signal);
        const key = JSON.stringify([call.name, canonical((call.input as WritingJsonValue | undefined) || {}), call.argumentError || ""]);
        const cached = resultsByInput.has(key);
        const result = cached ? clone(resultsByInput.get(key)) : call.argumentError
          ? {
              ok: false,
              data: null,
              provenance: [],
              truncated: false,
              error: String(call.argumentError),
            }
          : await invoke(call.name, { ...context, invokedBy: "model" }, call.input || {});
        throwIfAborted(signal);
        if (!cached) {
          resultsByInput.set(key, clone(result));
          newCalls += 1;
        }
        calls.push({
          round,
          id: String(call.id || ""),
          name: String(call.name || ""),
          input: clone(call.input || {}),
          result,
          cached,
        });
      }
      modelState = step.output ?? modelState;
      completedRounds = round;
      if (!newCalls) {
        stopReason = "no-progress";
        break;
      }
    }
    throwIfAborted(signal);
    const finalStep = await nextWithinBudget({
      round: completedRounds + 1,
      modelState,
      toolResults: calls.map((entry) => clone(entry)),
      toolsDisabled: true,
      stopReason,
    });
    throwIfAborted(signal);
    const ignoredCalls = Array.isArray(finalStep?.calls) ? finalStep.calls.length : 0;
    return {
      output: finalStep?.output ?? modelState,
      toolCalls: calls,
      rounds: completedRounds,
      stopReason,
      truncated: ignoredCalls > 0,
    };
  }

  return Object.freeze({
    register,
    get: (name: string) => tools.get(String(name || "")) || null,
    list: () => [...tools.values()],
    invoke,
    runToolLoop,
  });
}

function abortError(): Error {
  if (typeof DOMException === "function") return new DOMException("The writing task was stopped.", "AbortError");
  const error = new Error("The writing task was stopped.");
  error.name = "AbortError";
  return error;
}

function throwIfAborted(signal: AbortSignal|null|undefined): void {
  if (signal?.aborted) throw abortError();
}

export function createWritingAgentCoordinator(dependencies: WritingCoordinatorDependencies = ({} as WritingCoordinatorDependencies)) {
  if (typeof dependencies.generate !== "function") throw new TypeError("Writing Agent coordinator requires generate().");
  const now = dependencies.now || (() => new Date().toISOString());
  const idFactory = dependencies.idFactory || defaultIdFactory;

  async function run(input: WritingCoordinatorInput = {}): Promise<{ output: string; run: AgentRun; generated: WritingGenerated; }> {
    const runRecord = createAgentRun(input, { now, idFactory });
    const callBudget = input.options?.invocation?.callBudget || input.options?.callBudget || input.callBudget || null;
    const notify = (state: string) => dependencies.onTransition?.(snapshotAgentRun(runRecord), state, input);
    notify("preparing");
    try {
      throwIfAborted(input.signal);
      const preflight = typeof dependencies.preflight === "function"
        ? await dependencies.preflight(input, snapshotAgentRun(runRecord))
        : {};
      throwIfAborted(input.signal);

      let prepared: WritingPrepared = {};
      if (typeof dependencies.retrieve === "function" && preflight?.skipRetrieval !== true) {
        transitionAgentRun(runRecord, "retrieving", {}, { now });
        notify("retrieving");
        prepared = await dependencies.retrieve(input, snapshotAgentRun(runRecord), preflight) || {};
        throwIfAborted(input.signal);
        runRecord.evidence = clone(prepared.evidence || []);
      }

      transitionAgentRun(runRecord, "generating", { evidence: runRecord.evidence }, { now });
      notify("generating");
      const generated = await dependencies.generate(input, snapshotAgentRun(runRecord), {
        ...preflight,
        ...prepared,
      });
      throwIfAborted(input.signal);
      const output = typeof generated === "string" ? generated : String(generated?.output || "");
      const outputDescriptor = {
        hash: stableHash(output),
        chars: output.length,
      };
      transitionAgentRun(runRecord, "awaitingCommit", {
        output: outputDescriptor,
        toolCalls: generated?.toolCalls || [],
      }, { now });
      notify("awaitingCommit");
      return { output, run: snapshotAgentRun(runRecord), generated };
    } catch (error) {
      const failure = (error as WritingError);
      const recoverable = stopWritingCallBudget(callBudget, failure);
      const partialContent = String(failure?.partialContent || "");
      const nextState = failure?.name === "AbortError" || input.signal?.aborted ? "aborted" : "failed";
      if (!terminalRunStates.has(runRecord.state)) {
        transitionAgentRun(runRecord, nextState, {
          error: {
            name: String(failure?.name || "Error"),
            message: String(failure?.message || failure || "Writing task failed."),
            ...(recoverable ? { code: String(failure?.code || ""), stopReason: writingCallStopReason(failure), recoverable: true } : {}),
          },
          ...(partialContent ? { output: { hash: stableHash(partialContent), chars: partialContent.length } } : {}),
          ...(failure?.toolCalls ? { toolCalls: failure.toolCalls } : {}),
        }, { now });
        notify(nextState);
      }
      if (recoverable) {
        failure.recoverable = true;
        failure.callBudget = snapshotWritingCallBudget(callBudget);
        runRecord.callBudget = failure.callBudget;
      }
      failure.agentRun = snapshotAgentRun(runRecord);
      throw error;
    }
  }

  return Object.freeze({ run });
}


const api = Object.freeze({
  runStates,
  toolEffects,
  toolScopes,
  stableHash,
  createWritingCallBudget,
  snapshotWritingCallBudget,
  reserveWritingModelCall,
  assertWritingModelCallBudget,
  stopWritingCallBudget,
  normalizeSourceScope,
  createAgentRun,
  transitionAgentRun,
  snapshotAgentRun,
  proposeResearchNote,
  validateSchema,
  normalizeToolDefinition,
  providerToolDefinitions,
  normalizeProviderToolCalls,
  authorizeToolCall,
  createToolRegistry,
  createWritingAgentCoordinator,
});
const root = (globalThis as unknown as { window?: Record<string, unknown> }).window;
if (root) root.AISystem6WritingAgentRuntime = api;
