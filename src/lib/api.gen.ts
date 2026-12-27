/**
 * GENERATED — do not edit by hand.
 * Regenerate with: node scripts/generate-api.mjs
 *
 * Same module/function shape as the original generated 'api' object, so existing
 * call sites keep working. Each leaf is a FunctionRef { kind, module, name }
 * understood by the hooks in ./api. 376 functions across 62 modules.
 * Includes 70 internal* functions and 1 httpAction handler(s)
 * (same as the original api object); the server rejects internal calls from the
 * client, and httpAction leaves are HTTP handlers, not callable functions.
 *
 * The leaves conform to the FunctionRef type in ./api; no import is needed
 * here because the shape is structural.
 */

export const api = {
  agentRoles: {
    listRoles: { kind: "query", module: "agentRoles", name: "listRoles" },
  },
  agents: {
    runMultiAgent: { kind: "action", module: "agents", name: "runMultiAgent" },
  },
  agentThoughts: {
    clearForProject: {
      kind: "mutation",
      module: "agentThoughts",
      name: "clearForProject",
    },
    emit: { kind: "mutation", module: "agentThoughts", name: "emit" },
    listRecent: { kind: "query", module: "agentThoughts", name: "listRecent" },
  },
  apiKeys: {
    deleteKey: { kind: "mutation", module: "apiKeys", name: "deleteKey" },
    getAllKeysForUser: {
      kind: "query",
      module: "apiKeys",
      name: "getAllKeysForUser",
    },
    getKeyForProvider: {
      kind: "query",
      module: "apiKeys",
      name: "getKeyForProvider",
    },
    hasAnyKey: { kind: "query", module: "apiKeys", name: "hasAnyKey" },
    listMyKeys: { kind: "query", module: "apiKeys", name: "listMyKeys" },
    saveKey: { kind: "action", module: "apiKeys", name: "saveKey" },
    upsertKey: { kind: "mutation", module: "apiKeys", name: "upsertKey" },
  },
  auth: {
    currentUser: { kind: "query", module: "auth", name: "currentUser" },
    enabledOAuthProviders: {
      kind: "query",
      module: "auth",
      name: "enabledOAuthProviders",
    },
  },
  autoLearn: {
    extractLearnings: {
      kind: "action",
      module: "autoLearn",
      name: "extractLearnings",
    },
    getSmartContext: {
      kind: "action",
      module: "autoLearn",
      name: "getSmartContext",
    },
    listRecentLearnings: {
      kind: "query",
      module: "autoLearn",
      name: "listRecentLearnings",
    },
  },
  benchmark: {
    getModelLeaderboard: {
      kind: "query",
      module: "benchmark",
      name: "getModelLeaderboard",
    },
    listBenchmarks: {
      kind: "query",
      module: "benchmark",
      name: "listBenchmarks",
    },
    runBenchmark: { kind: "action", module: "benchmark", name: "runBenchmark" },
    saveBenchmark: {
      kind: "mutation",
      module: "benchmark",
      name: "saveBenchmark",
    },
  },
  buildLoop: {
    addStep: { kind: "mutation", module: "buildLoop", name: "addStep" },
    createSession: {
      kind: "mutation",
      module: "buildLoop",
      name: "createSession",
    },
    finishSession: {
      kind: "mutation",
      module: "buildLoop",
      name: "finishSession",
    },
    getActiveSession: {
      kind: "query",
      module: "buildLoop",
      name: "getActiveSession",
    },
    listSteps: { kind: "query", module: "buildLoop", name: "listSteps" },
    runBuildLoop: { kind: "action", module: "buildLoop", name: "runBuildLoop" },
  },
  changeHistory: {
    listByProject: {
      kind: "query",
      module: "changeHistory",
      name: "listByProject",
    },
    listBySuggestion: {
      kind: "query",
      module: "changeHistory",
      name: "listBySuggestion",
    },
    recordChange: {
      kind: "mutation",
      module: "changeHistory",
      name: "recordChange",
    },
    undoChange: {
      kind: "mutation",
      module: "changeHistory",
      name: "undoChange",
    },
    undoSuggestion: {
      kind: "mutation",
      module: "changeHistory",
      name: "undoSuggestion",
    },
  },
  chat: {
    addMessage: { kind: "mutation", module: "chat", name: "addMessage" },
    archiveSession: {
      kind: "mutation",
      module: "chat",
      name: "archiveSession",
    },
    createSession: { kind: "mutation", module: "chat", name: "createSession" },
    deleteSession: { kind: "mutation", module: "chat", name: "deleteSession" },
    getLatestModelForProjectInternal: {
      kind: "query",
      module: "chat",
      name: "getLatestModelForProjectInternal",
    },
    getOrCreateSession: {
      kind: "mutation",
      module: "chat",
      name: "getOrCreateSession",
    },
    getSession: { kind: "query", module: "chat", name: "getSession" },
    listMessages: { kind: "query", module: "chat", name: "listMessages" },
    listModels: { kind: "query", module: "chat", name: "listModels" },
    listSessions: { kind: "query", module: "chat", name: "listSessions" },
    renameSession: { kind: "mutation", module: "chat", name: "renameSession" },
    sendMessage: { kind: "action", module: "chat", name: "sendMessage" },
    updateModel: { kind: "mutation", module: "chat", name: "updateModel" },
  },
  ciGenerator: {
    generateSmokeTests: {
      kind: "action",
      module: "ciGenerator",
      name: "generateSmokeTests",
    },
  },
  cinema: {
    buildCinemaFromExisting: {
      kind: "action",
      module: "cinema",
      name: "buildCinemaFromExisting",
    },
    finalizeReplay: {
      kind: "mutation",
      module: "cinema",
      name: "finalizeReplay",
    },
    getAgentTree: { kind: "query", module: "cinema", name: "getAgentTree" },
    getFrames: { kind: "query", module: "cinema", name: "getFrames" },
    getTimelineSummary: {
      kind: "query",
      module: "cinema",
      name: "getTimelineSummary",
    },
    recordFrame: { kind: "mutation", module: "cinema", name: "recordFrame" },
  },
  codeReview: {
    createReview: {
      kind: "mutation",
      module: "codeReview",
      name: "createReview",
    },
    getReview: { kind: "query", module: "codeReview", name: "getReview" },
    listReviews: { kind: "query", module: "codeReview", name: "listReviews" },
    reviewChanges: {
      kind: "action",
      module: "codeReview",
      name: "reviewChanges",
    },
    updateReview: {
      kind: "mutation",
      module: "codeReview",
      name: "updateReview",
    },
  },
  collaboration: {
    createInvite: {
      kind: "mutation",
      module: "collaboration",
      name: "createInvite",
    },
    heartbeat: { kind: "mutation", module: "collaboration", name: "heartbeat" },
    joinByInvite: {
      kind: "mutation",
      module: "collaboration",
      name: "joinByInvite",
    },
    leave: { kind: "mutation", module: "collaboration", name: "leave" },
    listActive: { kind: "query", module: "collaboration", name: "listActive" },
  },
  completionScore: {
    computeScores: {
      kind: "action",
      module: "completionScore",
      name: "computeScores",
    },
    getLatestScores: {
      kind: "query",
      module: "completionScore",
      name: "getLatestScores",
    },
    listScores: {
      kind: "query",
      module: "completionScore",
      name: "listScores",
    },
    runFullAnalysis: {
      kind: "action",
      module: "completionScore",
      name: "runFullAnalysis",
    },
    saveScores: {
      kind: "mutation",
      module: "completionScore",
      name: "saveScores",
    },
  },
  contextAssembler: {
    assembleContext: {
      kind: "action",
      module: "contextAssembler",
      name: "assembleContext",
    },
    selectFilesForTask: {
      kind: "action",
      module: "contextAssembler",
      name: "selectFilesForTask",
    },
  },
  costEntries: {
    getByUser: { kind: "query", module: "costEntries", name: "getByUser" },
    getTotalCost: {
      kind: "query",
      module: "costEntries",
      name: "getTotalCost",
    },
    listByProject: {
      kind: "query",
      module: "costEntries",
      name: "listByProject",
    },
    log: { kind: "mutation", module: "costEntries", name: "log" },
  },
  crossProject: {
    extractGlobalInsights: {
      kind: "action",
      module: "crossProject",
      name: "extractGlobalInsights",
    },
    injectCrossProjectContext: {
      kind: "action",
      module: "crossProject",
      name: "injectCrossProjectContext",
    },
    listGlobalInsights: {
      kind: "query",
      module: "crossProject",
      name: "listGlobalInsights",
    },
    matchAntiPatterns: {
      kind: "action",
      module: "crossProject",
      name: "matchAntiPatterns",
    },
    upsertGlobalInsight: {
      kind: "mutation",
      module: "crossProject",
      name: "upsertGlobalInsight",
    },
  },
  dashboard: {
    getCostBreakdown: {
      kind: "query",
      module: "dashboard",
      name: "getCostBreakdown",
    },
    getDashboard: { kind: "query", module: "dashboard", name: "getDashboard" },
    getMissionTimeline: {
      kind: "query",
      module: "dashboard",
      name: "getMissionTimeline",
    },
  },
  debate: {
    approveEscalation: {
      kind: "mutation",
      module: "debate",
      name: "approveEscalation",
    },
    getDebate: { kind: "query", module: "debate", name: "getDebate" },
    listDebates: { kind: "query", module: "debate", name: "listDebates" },
    requireDebate: { kind: "action", module: "debate", name: "requireDebate" },
    runDebate: { kind: "action", module: "debate", name: "runDebate" },
    saveDebate: { kind: "mutation", module: "debate", name: "saveDebate" },
  },
  deployVercel: {
    deploy: { kind: "action", module: "deployVercel", name: "deploy" },
    getStatus: { kind: "action", module: "deployVercel", name: "getStatus" },
  },
  engine: {
    clearToolCalls: {
      kind: "mutation",
      module: "engine",
      name: "clearToolCalls",
    },
    createToolCall: {
      kind: "mutation",
      module: "engine",
      name: "createToolCall",
    },
    executeWorkItem: {
      kind: "action",
      module: "engine",
      name: "executeWorkItem",
    },
    listToolCalls: { kind: "query", module: "engine", name: "listToolCalls" },
    runMission: { kind: "action", module: "engine", name: "runMission" },
    updateToolCall: {
      kind: "mutation",
      module: "engine",
      name: "updateToolCall",
    },
  },
  errorIngestion: {
    autoFix: { kind: "action", module: "errorIngestion", name: "autoFix" },
    escalateIncident: {
      kind: "mutation",
      module: "errorIngestion",
      name: "escalateIncident",
    },
    getIncidentById: {
      kind: "query",
      module: "errorIngestion",
      name: "getIncidentById",
    },
    ingestFromWebhook: {
      kind: "action",
      module: "errorIngestion",
      name: "ingestFromWebhook",
    },
    ingestFromWebhookInternal: {
      kind: "action",
      module: "errorIngestion",
      name: "ingestFromWebhookInternal",
    },
    listIncidents: {
      kind: "query",
      module: "errorIngestion",
      name: "listIncidents",
    },
    recordFixAttempt: {
      kind: "mutation",
      module: "errorIngestion",
      name: "recordFixAttempt",
    },
    recordFixFailure: {
      kind: "mutation",
      module: "errorIngestion",
      name: "recordFixFailure",
    },
    recordIncident: {
      kind: "mutation",
      module: "errorIngestion",
      name: "recordIncident",
    },
    smartAutoFix: {
      kind: "action",
      module: "errorIngestion",
      name: "smartAutoFix",
    },
    updateIncidentStatus: {
      kind: "mutation",
      module: "errorIngestion",
      name: "updateIncidentStatus",
    },
  },
  export: {
    getProjectBundle: {
      kind: "query",
      module: "export",
      name: "getProjectBundle",
    },
  },
  files: {
    bulkInsert: { kind: "mutation", module: "files", name: "bulkInsert" },
    create: { kind: "mutation", module: "files", name: "create" },
    createInternal: {
      kind: "mutation",
      module: "files",
      name: "createInternal",
    },
    getByPath: { kind: "query", module: "files", name: "getByPath" },
    getByPathInternal: {
      kind: "query",
      module: "files",
      name: "getByPathInternal",
    },
    listByProject: { kind: "query", module: "files", name: "listByProject" },
    listByProjectInternal: {
      kind: "query",
      module: "files",
      name: "listByProjectInternal",
    },
    remove: { kind: "mutation", module: "files", name: "remove" },
    rename: { kind: "mutation", module: "files", name: "rename" },
    update: { kind: "mutation", module: "files", name: "update" },
    updateContent: { kind: "mutation", module: "files", name: "updateContent" },
    updateInternal: {
      kind: "mutation",
      module: "files",
      name: "updateInternal",
    },
  },
  forensic: {
    getReport: { kind: "query", module: "forensic", name: "getReport" },
    listReports: { kind: "query", module: "forensic", name: "listReports" },
    markMutationApplied: {
      kind: "mutation",
      module: "forensic",
      name: "markMutationApplied",
    },
    runForensicAnalysis: {
      kind: "action",
      module: "forensic",
      name: "runForensicAnalysis",
    },
    saveReport: { kind: "mutation", module: "forensic", name: "saveReport" },
  },
  git: {
    getActiveBranch: { kind: "query", module: "git", name: "getActiveBranch" },
    importFromGitHub: {
      kind: "action",
      module: "git",
      name: "importFromGitHub",
    },
    listBranches: { kind: "query", module: "git", name: "listBranches" },
    listCommits: { kind: "query", module: "git", name: "listCommits" },
    pushToGitHub: { kind: "action", module: "git", name: "pushToGitHub" },
    recordCommit: { kind: "mutation", module: "git", name: "recordCommit" },
    upsertBranch: { kind: "mutation", module: "git", name: "upsertBranch" },
  },
  github: {
    commitFile: { kind: "action", module: "github", name: "commitFile" },
    createBranch: { kind: "action", module: "github", name: "createBranch" },
    createPullRequest: {
      kind: "action",
      module: "github",
      name: "createPullRequest",
    },
    getSettings: { kind: "query", module: "github", name: "getSettings" },
    getTokenInternal: {
      kind: "query",
      module: "github",
      name: "getTokenInternal",
    },
    importRepo: { kind: "action", module: "github", name: "importRepo" },
    listRepos: { kind: "action", module: "github", name: "listRepos" },
    saveToken: { kind: "mutation", module: "github", name: "saveToken" },
    updateProfile: {
      kind: "mutation",
      module: "github",
      name: "updateProfile",
    },
    validateToken: { kind: "action", module: "github", name: "validateToken" },
  },
  gitops: {
    approveDeploy: { kind: "action", module: "gitops", name: "approveDeploy" },
    createDeployment: {
      kind: "mutation",
      module: "gitops",
      name: "createDeployment",
    },
    generateDeploymentCertificate: {
      kind: "action",
      module: "gitops",
      name: "generateDeploymentCertificate",
    },
    getDeployment: { kind: "query", module: "gitops", name: "getDeployment" },
    launchPipeline: {
      kind: "action",
      module: "gitops",
      name: "launchPipeline",
    },
    listDeployments: {
      kind: "query",
      module: "gitops",
      name: "listDeployments",
    },
    listPendingApprovals: {
      kind: "query",
      module: "gitops",
      name: "listPendingApprovals",
    },
    pollPRStatus: { kind: "action", module: "gitops", name: "pollPRStatus" },
    rollbackDeploy: {
      kind: "action",
      module: "gitops",
      name: "rollbackDeploy",
    },
    updateDeploymentStatus: {
      kind: "mutation",
      module: "gitops",
      name: "updateDeploymentStatus",
    },
  },
  gitWebhooks: {
    detectBranchConflicts: {
      kind: "query",
      module: "gitWebhooks",
      name: "detectBranchConflicts",
    },
    recordGitWebhookEvent: {
      kind: "mutation",
      module: "gitWebhooks",
      name: "recordGitWebhookEvent",
    },
  },
  intelligence: {
    deleteMemory: {
      kind: "mutation",
      module: "intelligence",
      name: "deleteMemory",
    },
    getActiveMemories: {
      kind: "query",
      module: "intelligence",
      name: "getActiveMemories",
    },
    getCostSummary: {
      kind: "query",
      module: "intelligence",
      name: "getCostSummary",
    },
    listAgentMessages: {
      kind: "query",
      module: "intelligence",
      name: "listAgentMessages",
    },
    listAgentTasks: {
      kind: "query",
      module: "intelligence",
      name: "listAgentTasks",
    },
    listBuildSessions: {
      kind: "query",
      module: "intelligence",
      name: "listBuildSessions",
    },
    listMemories: {
      kind: "query",
      module: "intelligence",
      name: "listMemories",
    },
    listRetrospectives: {
      kind: "query",
      module: "intelligence",
      name: "listRetrospectives",
    },
    listThoughts: {
      kind: "query",
      module: "intelligence",
      name: "listThoughts",
    },
    listToolCalls: {
      kind: "query",
      module: "intelligence",
      name: "listToolCalls",
    },
  },
  knowledgeGraph: {
    findEntity: { kind: "query", module: "knowledgeGraph", name: "findEntity" },
    getChangeImpact: {
      kind: "query",
      module: "knowledgeGraph",
      name: "getChangeImpact",
    },
    getIncomingEdges: {
      kind: "query",
      module: "knowledgeGraph",
      name: "getIncomingEdges",
    },
    getOutgoingEdges: {
      kind: "query",
      module: "knowledgeGraph",
      name: "getOutgoingEdges",
    },
    indexFile: { kind: "action", module: "knowledgeGraph", name: "indexFile" },
    indexProject: {
      kind: "action",
      module: "knowledgeGraph",
      name: "indexProject",
    },
    listEntities: {
      kind: "query",
      module: "knowledgeGraph",
      name: "listEntities",
    },
    replaceFileEntities: {
      kind: "mutation",
      module: "knowledgeGraph",
      name: "replaceFileEntities",
    },
  },
  limits: {
    checkCanRun: { kind: "query", module: "limits", name: "checkCanRun" },
    getMyLimits: { kind: "query", module: "limits", name: "getMyLimits" },
    getSpend: { kind: "query", module: "limits", name: "getSpend" },
    getUserPlanLimits: {
      kind: "action",
      module: "limits",
      name: "getUserPlanLimits",
    },
    getUserSub: { kind: "query", module: "limits", name: "getUserSub" },
    trackUsage: { kind: "mutation", module: "limits", name: "trackUsage" },
  },
  memory: {
    addMemory: { kind: "mutation", module: "memory", name: "addMemory" },
    applyMemoryDecay: {
      kind: "mutation",
      module: "memory",
      name: "applyMemoryDecay",
    },
    approveMemory: {
      kind: "mutation",
      module: "memory",
      name: "approveMemory",
    },
    createRetrospective: {
      kind: "mutation",
      module: "memory",
      name: "createRetrospective",
    },
    deleteMemory: { kind: "mutation", module: "memory", name: "deleteMemory" },
    getMemoriesForPrompt: {
      kind: "action",
      module: "memory",
      name: "getMemoriesForPrompt",
    },
    getMemoryStats: { kind: "query", module: "memory", name: "getMemoryStats" },
    listAgentMessages: {
      kind: "query",
      module: "memory",
      name: "listAgentMessages",
    },
    listMemories: { kind: "query", module: "memory", name: "listMemories" },
    listRetrospectives: {
      kind: "query",
      module: "memory",
      name: "listRetrospectives",
    },
    markMemoryUsed: {
      kind: "mutation",
      module: "memory",
      name: "markMemoryUsed",
    },
    patchRetrospectiveMemories: {
      kind: "mutation",
      module: "memory",
      name: "patchRetrospectiveMemories",
    },
    postAgentMessage: {
      kind: "mutation",
      module: "memory",
      name: "postAgentMessage",
    },
    runRetrospective: {
      kind: "action",
      module: "memory",
      name: "runRetrospective",
    },
    saveMemory: { kind: "mutation", module: "memory", name: "saveMemory" },
  },
  missionReplay: {
    getMissionReplayTimeline: {
      kind: "query",
      module: "missionReplay",
      name: "getMissionReplayTimeline",
    },
    recordMissionSnapshot: {
      kind: "mutation",
      module: "missionReplay",
      name: "recordMissionSnapshot",
    },
  },
  missions: {
    get: { kind: "query", module: "missions", name: "get" },
    listByProject: { kind: "query", module: "missions", name: "listByProject" },
  },
  multiEdit: {
    applyMultiEdit: {
      kind: "action",
      module: "multiEdit",
      name: "applyMultiEdit",
    },
    createEditSet: {
      kind: "mutation",
      module: "multiEdit",
      name: "createEditSet",
    },
    getEditSet: { kind: "query", module: "multiEdit", name: "getEditSet" },
    listEditSets: { kind: "query", module: "multiEdit", name: "listEditSets" },
    markEditSetApplied: {
      kind: "mutation",
      module: "multiEdit",
      name: "markEditSetApplied",
    },
    markEditSetFailed: {
      kind: "mutation",
      module: "multiEdit",
      name: "markEditSetFailed",
    },
    markEditSetRolledBack: {
      kind: "mutation",
      module: "multiEdit",
      name: "markEditSetRolledBack",
    },
    rollbackEditSet: {
      kind: "action",
      module: "multiEdit",
      name: "rollbackEditSet",
    },
  },
  mutation: {
    applyMutation: {
      kind: "action",
      module: "mutation",
      name: "applyMutation",
    },
    getActiveMutations: {
      kind: "query",
      module: "mutation",
      name: "getActiveMutations",
    },
    listMutations: { kind: "query", module: "mutation", name: "listMutations" },
    queueMutation: {
      kind: "mutation",
      module: "mutation",
      name: "queueMutation",
    },
    rollbackMutation: {
      kind: "action",
      module: "mutation",
      name: "rollbackMutation",
    },
    updateMutationStatus: {
      kind: "mutation",
      module: "mutation",
      name: "updateMutationStatus",
    },
  },
  orchestrator: {
    createSession: {
      kind: "mutation",
      module: "orchestrator",
      name: "createSession",
    },
    createTask: {
      kind: "mutation",
      module: "orchestrator",
      name: "createTask",
    },
    dispatchTasks: {
      kind: "action",
      module: "orchestrator",
      name: "dispatchTasks",
    },
    getActiveSession: {
      kind: "query",
      module: "orchestrator",
      name: "getActiveSession",
    },
    getSession: { kind: "query", module: "orchestrator", name: "getSession" },
    getSessionTasks: {
      kind: "query",
      module: "orchestrator",
      name: "getSessionTasks",
    },
    listSessions: {
      kind: "query",
      module: "orchestrator",
      name: "listSessions",
    },
    markTaskDone: {
      kind: "mutation",
      module: "orchestrator",
      name: "markTaskDone",
    },
    markTaskFailed: {
      kind: "mutation",
      module: "orchestrator",
      name: "markTaskFailed",
    },
    orchestrate: {
      kind: "action",
      module: "orchestrator",
      name: "orchestrate",
    },
    storePlan: { kind: "mutation", module: "orchestrator", name: "storePlan" },
    updateSessionState: {
      kind: "mutation",
      module: "orchestrator",
      name: "updateSessionState",
    },
  },
  planner: {
    clearWorkItems: {
      kind: "mutation",
      module: "planner",
      name: "clearWorkItems",
    },
    createWorkItem: {
      kind: "mutation",
      module: "planner",
      name: "createWorkItem",
    },
    generatePlan: { kind: "action", module: "planner", name: "generatePlan" },
    getExecutionOrder: {
      kind: "query",
      module: "planner",
      name: "getExecutionOrder",
    },
    getWorkItem: { kind: "query", module: "planner", name: "getWorkItem" },
    getWorkItemStats: {
      kind: "query",
      module: "planner",
      name: "getWorkItemStats",
    },
    listWorkItems: { kind: "query", module: "planner", name: "listWorkItems" },
    listWorkItemsByStatus: {
      kind: "query",
      module: "planner",
      name: "listWorkItemsByStatus",
    },
    startAutonomousExecution: {
      kind: "action",
      module: "planner",
      name: "startAutonomousExecution",
    },
    updateWorkItemStatus: {
      kind: "mutation",
      module: "planner",
      name: "updateWorkItemStatus",
    },
  },
  previews: {
    createShareLink: {
      kind: "action",
      module: "previews",
      name: "createShareLink",
    },
    getShareByToken: {
      kind: "query",
      module: "previews",
      name: "getShareByToken",
    },
    getShareLink: { kind: "query", module: "previews", name: "getShareLink" },
    incrementViewCount: {
      kind: "mutation",
      module: "previews",
      name: "incrementViewCount",
    },
    revokeShareLink: {
      kind: "mutation",
      module: "previews",
      name: "revokeShareLink",
    },
    upsertShare: { kind: "mutation", module: "previews", name: "upsertShare" },
  },
  projects: {
    create: { kind: "mutation", module: "projects", name: "create" },
    get: { kind: "query", module: "projects", name: "get" },
    list: { kind: "query", module: "projects", name: "list" },
    remove: { kind: "mutation", module: "projects", name: "remove" },
    setGithubRepo: {
      kind: "mutation",
      module: "projects",
      name: "setGithubRepo",
    },
    updateLastOpened: {
      kind: "mutation",
      module: "projects",
      name: "updateLastOpened",
    },
  },
  rag: {
    getContextForPrompt: {
      kind: "action",
      module: "rag",
      name: "getContextForPrompt",
    },
    indexProject: { kind: "action", module: "rag", name: "indexProject" },
    listAllProjectFiles: {
      kind: "query",
      module: "rag",
      name: "listAllProjectFiles",
    },
    search: { kind: "action", module: "rag", name: "search" },
    updateFileTags: { kind: "mutation", module: "rag", name: "updateFileTags" },
  },
  recovery: {
    createCheckpoint: {
      kind: "mutation",
      module: "recovery",
      name: "createCheckpoint",
    },
    detectStaleAgents: {
      kind: "query",
      module: "recovery",
      name: "detectStaleAgents",
    },
    emitEvent: { kind: "mutation", module: "recovery", name: "emitEvent" },
    getLatestCheckpoint: {
      kind: "query",
      module: "recovery",
      name: "getLatestCheckpoint",
    },
    getRecoveryState: {
      kind: "query",
      module: "recovery",
      name: "getRecoveryState",
    },
    getSessionEvents: {
      kind: "query",
      module: "recovery",
      name: "getSessionEvents",
    },
    heartbeat: { kind: "mutation", module: "recovery", name: "heartbeat" },
  },
  reflection: {
    getAllProjectIds: {
      kind: "query",
      module: "reflection",
      name: "getAllProjectIds",
    },
    listReflectionSessions: {
      kind: "query",
      module: "reflection",
      name: "listReflectionSessions",
    },
    monitorAndHeal: {
      kind: "action",
      module: "reflection",
      name: "monitorAndHeal",
    },
    monitorAndHealInternal: {
      kind: "action",
      module: "reflection",
      name: "monitorAndHealInternal",
    },
    runNightlyReflection: {
      kind: "action",
      module: "reflection",
      name: "runNightlyReflection",
    },
    runNightlyReflectionInternal: {
      kind: "action",
      module: "reflection",
      name: "runNightlyReflectionInternal",
    },
    runWeeklyStrategy: {
      kind: "action",
      module: "reflection",
      name: "runWeeklyStrategy",
    },
    runWeeklyStrategyInternal: {
      kind: "action",
      module: "reflection",
      name: "runWeeklyStrategyInternal",
    },
    saveReflectionSession: {
      kind: "mutation",
      module: "reflection",
      name: "saveReflectionSession",
    },
    tickMonitorAndHeal: {
      kind: "action",
      module: "reflection",
      name: "tickMonitorAndHeal",
    },
    tickNightlyReflection: {
      kind: "action",
      module: "reflection",
      name: "tickNightlyReflection",
    },
    tickWeeklyStrategy: {
      kind: "action",
      module: "reflection",
      name: "tickWeeklyStrategy",
    },
  },
  relay: {
    approveScope: { kind: "mutation", module: "relay", name: "approveScope" },
    denyScope: { kind: "mutation", module: "relay", name: "denyScope" },
    getRun: { kind: "query", module: "relay", name: "getRun" },
    getRunDoc: { kind: "query", module: "relay", name: "getRunDoc" },
    listModels: { kind: "query", module: "relay", name: "listModels" },
    listRuns: { kind: "query", module: "relay", name: "listRuns" },
    recordArtifact: {
      kind: "mutation",
      module: "relay",
      name: "recordArtifact",
    },
    recordEvent: { kind: "mutation", module: "relay", name: "recordEvent" },
    recordHop: { kind: "mutation", module: "relay", name: "recordHop" },
    runRelay: { kind: "action", module: "relay", name: "runRelay" },
    startRun: { kind: "mutation", module: "relay", name: "startRun" },
    stopRun: { kind: "mutation", module: "relay", name: "stopRun" },
    updateRun: { kind: "mutation", module: "relay", name: "updateRun" },
    upsertModel: { kind: "mutation", module: "relay", name: "upsertModel" },
  },
  repoImport: {
    getImportJob: { kind: "query", module: "repoImport", name: "getImportJob" },
    importRepo: { kind: "action", module: "repoImport", name: "importRepo" },
    listImportJobs: {
      kind: "query",
      module: "repoImport",
      name: "listImportJobs",
    },
    saveImportJob: {
      kind: "mutation",
      module: "repoImport",
      name: "saveImportJob",
    },
    updateImportJob: {
      kind: "mutation",
      module: "repoImport",
      name: "updateImportJob",
    },
  },
  seedTestUser: {
    seedTestUser: {
      kind: "action",
      module: "seedTestUser",
      name: "seedTestUser",
    },
  },
  sentry: {
    checkToolCall: { kind: "action", module: "sentry", name: "checkToolCall" },
    getViolationStats: {
      kind: "query",
      module: "sentry",
      name: "getViolationStats",
    },
    listViolations: { kind: "query", module: "sentry", name: "listViolations" },
    logViolation: { kind: "mutation", module: "sentry", name: "logViolation" },
  },
  sessions: {
    addCost: { kind: "mutation", module: "sessions", name: "addCost" },
    create: { kind: "mutation", module: "sessions", name: "create" },
    get: { kind: "query", module: "sessions", name: "get" },
    getActive: { kind: "query", module: "sessions", name: "getActive" },
    list: { kind: "query", module: "sessions", name: "list" },
    listActiveByProject: {
      kind: "query",
      module: "sessions",
      name: "listActiveByProject",
    },
    updateModel: { kind: "mutation", module: "sessions", name: "updateModel" },
  },
  spawnEngine: {
    executeSpawnPlan: {
      kind: "action",
      module: "spawnEngine",
      name: "executeSpawnPlan",
    },
    planSpawn: { kind: "action", module: "spawnEngine", name: "planSpawn" },
  },
  stripe: {
    createCheckoutSession: {
      kind: "action",
      module: "stripe",
      name: "createCheckoutSession",
    },
    getSubByCustomerId: {
      kind: "query",
      module: "stripe",
      name: "getSubByCustomerId",
    },
    stripeWebhook: { kind: "action", module: "stripe", name: "stripeWebhook" },
    upsertSubscription: {
      kind: "mutation",
      module: "stripe",
      name: "upsertSubscription",
    },
  },
  suggestions: {
    addSuggestion: {
      kind: "mutation",
      module: "suggestions",
      name: "addSuggestion",
    },
    generateSuggestions: {
      kind: "action",
      module: "suggestions",
      name: "generateSuggestions",
    },
    getAllAutonomousProjects: {
      kind: "query",
      module: "suggestions",
      name: "getAllAutonomousProjects",
    },
    getAutonomousMode: {
      kind: "query",
      module: "suggestions",
      name: "getAutonomousMode",
    },
    implementSuggestion: {
      kind: "action",
      module: "suggestions",
      name: "implementSuggestion",
    },
    listByProject: {
      kind: "query",
      module: "suggestions",
      name: "listByProject",
    },
    listPending: { kind: "query", module: "suggestions", name: "listPending" },
    markAutoRunAt: {
      kind: "mutation",
      module: "suggestions",
      name: "markAutoRunAt",
    },
    markAutoRunAtInternal: {
      kind: "mutation",
      module: "suggestions",
      name: "markAutoRunAtInternal",
    },
    runAutonomousCycle: {
      kind: "action",
      module: "suggestions",
      name: "runAutonomousCycle",
    },
    runAutonomousCycleInternal: {
      kind: "action",
      module: "suggestions",
      name: "runAutonomousCycleInternal",
    },
    setAutonomousMode: {
      kind: "mutation",
      module: "suggestions",
      name: "setAutonomousMode",
    },
    tickAutonomousCycles: {
      kind: "action",
      module: "suggestions",
      name: "tickAutonomousCycles",
    },
    updateStatus: {
      kind: "mutation",
      module: "suggestions",
      name: "updateStatus",
    },
    updateStatusInternal: {
      kind: "mutation",
      module: "suggestions",
      name: "updateStatusInternal",
    },
  },
  swarm: {
    addGitCommit: { kind: "mutation", module: "swarm", name: "addGitCommit" },
    createGitBranch: {
      kind: "mutation",
      module: "swarm",
      name: "createGitBranch",
    },
    createMemory: { kind: "mutation", module: "swarm", name: "createMemory" },
    createRetrospective: {
      kind: "mutation",
      module: "swarm",
      name: "createRetrospective",
    },
    getMessagesForAgent: {
      kind: "query",
      module: "swarm",
      name: "getMessagesForAgent",
    },
    getPendingTasks: {
      kind: "query",
      module: "swarm",
      name: "getPendingTasks",
    },
    getProjectFiles: {
      kind: "query",
      module: "swarm",
      name: "getProjectFiles",
    },
    getTaskAgents: { kind: "query", module: "swarm", name: "getTaskAgents" },
    getTopMemories: { kind: "query", module: "swarm", name: "getTopMemories" },
    logEvent: { kind: "mutation", module: "swarm", name: "logEvent" },
    logEventsBatch: {
      kind: "mutation",
      module: "swarm",
      name: "logEventsBatch",
    },
    logSandboxResult: {
      kind: "mutation",
      module: "swarm",
      name: "logSandboxResult",
    },
    ragIndexFile: { kind: "mutation", module: "swarm", name: "ragIndexFile" },
    ragSearch: { kind: "query", module: "swarm", name: "ragSearch" },
    sendAgentMessage: {
      kind: "mutation",
      module: "swarm",
      name: "sendAgentMessage",
    },
    setGitPR: { kind: "mutation", module: "swarm", name: "setGitPR" },
    spawnAgent: { kind: "mutation", module: "swarm", name: "spawnAgent" },
    updateAgentStatus: {
      kind: "mutation",
      module: "swarm",
      name: "updateAgentStatus",
    },
    updateTaskStatus: {
      kind: "mutation",
      module: "swarm",
      name: "updateTaskStatus",
    },
    useMemory: { kind: "mutation", module: "swarm", name: "useMemory" },
    writeFile: { kind: "mutation", module: "swarm", name: "writeFile" },
  },
  taskQueue: {
    countRunningAgents: {
      kind: "query",
      module: "taskQueue",
      name: "countRunningAgents",
    },
    dispatchTask: {
      kind: "mutation",
      module: "taskQueue",
      name: "dispatchTask",
    },
    enqueueTask: { kind: "mutation", module: "taskQueue", name: "enqueueTask" },
    getDeadLetterTasks: {
      kind: "query",
      module: "taskQueue",
      name: "getDeadLetterTasks",
    },
    getProjectsWithQueuedTasks: {
      kind: "query",
      module: "taskQueue",
      name: "getProjectsWithQueuedTasks",
    },
    getQueuedTasks: {
      kind: "query",
      module: "taskQueue",
      name: "getQueuedTasks",
    },
    recordTaskFailure: {
      kind: "mutation",
      module: "taskQueue",
      name: "recordTaskFailure",
    },
    schedulerTick: {
      kind: "action",
      module: "taskQueue",
      name: "schedulerTick",
    },
  },
  tasks: {
    createTask: { kind: "mutation", module: "tasks", name: "createTask" },
    listTasks: { kind: "query", module: "tasks", name: "listTasks" },
    updateTask: { kind: "mutation", module: "tasks", name: "updateTask" },
  },
  tokenGovernor: {
    checkTokenBudget: {
      kind: "query",
      module: "tokenGovernor",
      name: "checkTokenBudget",
    },
    verifyByokKey: {
      kind: "mutation",
      module: "tokenGovernor",
      name: "verifyByokKey",
    },
  },
  users: {
    completeOnboarding: {
      kind: "mutation",
      module: "users",
      name: "completeOnboarding",
    },
    deleteAccount: { kind: "mutation", module: "users", name: "deleteAccount" },
    getAiProfileInternal: {
      kind: "query",
      module: "users",
      name: "getAiProfileInternal",
    },
    getModelRoster: { kind: "query", module: "users", name: "getModelRoster" },
    getProfile: { kind: "query", module: "users", name: "getProfile" },
    updateAiProfile: {
      kind: "mutation",
      module: "users",
      name: "updateAiProfile",
    },
  },
  vision: {
    analyzeScreenshot: {
      kind: "action",
      module: "vision",
      name: "analyzeScreenshot",
    },
  },
  webSearch: {
    multiSearch: { kind: "action", module: "webSearch", name: "multiSearch" },
    search: { kind: "action", module: "webSearch", name: "search" },
    searchForAgent: {
      kind: "action",
      module: "webSearch",
      name: "searchForAgent",
    },
  },
  worktrees: {
    cleanupStaleWorktrees: {
      kind: "mutation",
      module: "worktrees",
      name: "cleanupStaleWorktrees",
    },
    commitToWorktree: {
      kind: "mutation",
      module: "worktrees",
      name: "commitToWorktree",
    },
    completeWorktree: {
      kind: "mutation",
      module: "worktrees",
      name: "completeWorktree",
    },
    createWorktree: {
      kind: "mutation",
      module: "worktrees",
      name: "createWorktree",
    },
    detectConflicts: {
      kind: "query",
      module: "worktrees",
      name: "detectConflicts",
    },
    getWorktreeFiles: {
      kind: "query",
      module: "worktrees",
      name: "getWorktreeFiles",
    },
    listWorktrees: {
      kind: "query",
      module: "worktrees",
      name: "listWorktrees",
    },
  },
  xray: {
    createXRayReport: {
      kind: "mutation",
      module: "xray",
      name: "createXRayReport",
    },
    getLatestXRay: { kind: "query", module: "xray", name: "getLatestXRay" },
    listXRayReports: { kind: "query", module: "xray", name: "listXRayReports" },
    runXRay: { kind: "action", module: "xray", name: "runXRay" },
    updateXRayReport: {
      kind: "mutation",
      module: "xray",
      name: "updateXRayReport",
    },
  },
} as const;

/** Same object as `api`, mirroring the old generated api export. */
export const internal = api;
