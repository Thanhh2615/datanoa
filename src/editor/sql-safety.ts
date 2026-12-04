// src/editor/sql-safety.ts
// Thin TypeScript re-export wrapper of ../shared-sql-safety.js

export {
  analyzeDangerousSql,
  analyzeReadOnlyAdvisorySql,
  validateReadOnlyProfileOptions,
  type AnalyzeReadOnlyAdvisoryOptions,
  type DangerousSqlFinding,
  type DangerousSqlKind,
  type ReadOnlyAdvisorySqlFinding,
  type ReadOnlyAdvisorySqlKind,
  type ReadOnlyProfileValidationInput,
  type ReadOnlyProfileValidationResult,
} from '../shared-sql-safety.js'
