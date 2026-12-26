import type { DaySummary } from '../types/curriculum';

export const DAY_SUMMARIES: DaySummary[] = [
  {
    "day": 1,
    "week": 1,
    "theme": "Progressive Stores & Safety Pre-Filters",
    "codingTitle": "In-Memory KV Store: Basic CRUD & Prefix Scan",
    "codingDsLabel": "Hash Map (Nested Dict)",
    "designTitle": "Model Access Gateway & Safety Pre-Filter",
    "bookAnchor": "Rate Limiting & Front-Door Gateway Patterns (Alex Xu Vol. 1 Ch. 4)"
  },
  {
    "day": 2,
    "week": 1,
    "theme": "Temporal State & Immutable Eval Storage",
    "codingTitle": "In-Memory DB: TTL, Historical Lookup & Backup",
    "codingDsLabel": "Versioned Hash Map",
    "designTitle": "Large Immutable File & Model Store",
    "bookAnchor": "Large Immutable File Storage Patterns (Alex Xu Vol. 2 Ch. 9)"
  },
  {
    "day": 3,
    "week": 1,
    "theme": "Profiling Traces & Regression Alerting",
    "codingTitle": "Stack-Sample Profiler to Confirmed Trace Events",
    "codingDsLabel": "Call Stack Diff Engine",
    "designTitle": "Safety Metrics Monitoring & Alerting",
    "bookAnchor": "Metrics Monitoring & Alerting Systems (Alex Xu Vol. 2 Ch. 5)"
  },
  {
    "day": 4,
    "week": 1,
    "theme": "Durable Caches & Release-Gating Platforms",
    "codingTitle": "Persistent LRU Cache with TTL & Recovery Log",
    "codingDsLabel": "Doubly-Linked List + Hash Map",
    "designTitle": "Safety Evaluation & Release-Gating Platform",
    "bookAnchor": "Distributed Task Orchestrator & Safety Release Gates (Alex Xu Vol. 2)"
  },
  {
    "day": 5,
    "week": 1,
    "theme": "Multi-Tenant Storage & Moderation Queues",
    "codingTitle": "Cloud Storage: User Quotas & Content Dedup",
    "codingDsLabel": "Quota + Refcount Map",
    "designTitle": "Distributed Event Queue for Safety Moderation",
    "bookAnchor": "Distributed Message Queue Design (Alex Xu Vol. 2 Ch. 4)"
  },
  {
    "day": 6,
    "week": 1,
    "theme": "Min-Heap Ledgers & Idempotent Enforcement",
    "codingTitle": "Banking Ledger: Scheduled & Pending Transfers",
    "codingDsLabel": "Min-Heap Event Queue",
    "designTitle": "Repeat-Proof Enforcement & Moderation Ledger",
    "bookAnchor": "Payment Ledger & Wallet Consistency Patterns (Alex Xu Vol. 2 Ch. 11-12)"
  },
  {
    "day": 7,
    "week": 1,
    "theme": "Concurrent Crawlers & Safety Data Pipelines",
    "codingTitle": "Concurrent Same-Hostname Web Crawler",
    "codingDsLabel": "Bounded Worker Queue + Lock",
    "designTitle": "Polite Web Crawler for Safety & Training Data",
    "bookAnchor": "Large-Scale Web Crawler Architecture (Alex Xu Vol. 1 Ch. 9)"
  },
  {
    "day": 8,
    "week": 2,
    "theme": "Rate Limiting & Real-Time Abuse Streams",
    "codingTitle": "Token Bucket & Sliding-Window Quota Limiter",
    "codingDsLabel": "Sliding Window Deque + Token Bucket",
    "designTitle": "Real-Time Abuse & Misuse Event Counting",
    "bookAnchor": "Alex Xu Vol. 2 Ch. 6 (Real-Time Event Counting)"
  },
  {
    "day": 9,
    "week": 2,
    "theme": "Sweep-Line Intervals & Real-Time Threat Leaderboards",
    "codingTitle": "Worker Time-Tracking & Double-Paid Intervals",
    "codingDsLabel": "Sweep-Line Interval Array",
    "designTitle": "Real-Time Threat & Emerging Abuse Leaderboard",
    "bookAnchor": "Alex Xu Vol. 2 Ch. 10 (Real-Time Leaderboard)"
  },
  {
    "day": 10,
    "week": 2,
    "theme": "BPE Tokenizers & High-Throughput Inference Serving",
    "codingTitle": "Byte-Pair Encoding (BPE) Tokenizer & Debugging",
    "codingDsLabel": "Token Doubly-Linked List + Pair Map",
    "designTitle": "Large AI Model Serving & Live Continuous Batching",
    "bookAnchor": "Memory-Block Paging + Continuous Batching + Split Prompt/Generation Pools"
  },
  {
    "day": 11,
    "week": 2,
    "theme": "Policy Tries & Prompt Injection Defense-in-Depth",
    "codingTitle": "Trie-Based Policy Rule & Injection Matcher",
    "codingDsLabel": "Policy Prefix & Keyword Trie",
    "designTitle": "Multi-Turn Prompt Injection Defense-in-Depth",
    "bookAnchor": "Instruction Boundaries + Untrusted Data Tagging + Tool Permission Sandboxing"
  },
  {
    "day": 12,
    "week": 2,
    "theme": "Top-K Anomaly Detection & Investigation Search",
    "codingTitle": "Streaming Top-K Anomalous Traffic Detector",
    "codingDsLabel": "Size-K Min-Heap + Dual Windows",
    "designTitle": "Distributed Search & Case Index for Abuse Investigations",
    "bookAnchor": "Keyword Search Index + Meaning-Based Similarity Search"
  },
  {
    "day": 13,
    "week": 2,
    "theme": "Probabilistic Bitsets & Geo-Compliance Routing",
    "codingTitle": "Bitset & Bloom Filter for 10B URL Dedup",
    "codingDsLabel": "Compact Bitset & Bloom Filter",
    "designTitle": "Regional Data-Residency & Policy Compliance Router",
    "bookAnchor": "Alex Xu Vol. 2 Ch. 1 (Regional Routing) + Data Residency"
  },
  {
    "day": 14,
    "week": 2,
    "theme": "Control-Flow Graphs & Collaborative Incident Rooms",
    "codingTitle": "Bootloader Instruction Simulator & Repair",
    "codingDsLabel": "Instruction CFG & Cycle Detector",
    "designTitle": "Real-Time Collaborative Safety Incident Room",
    "bookAnchor": "Live Sockets + Conflict-Free Shared Notes + Tamper-Proof Evidence Log"
  },
  {
    "day": 15,
    "week": 3,
    "theme": "Multi-Turn Safety Evals & Policy Authoring",
    "codingTitle": "Multi-Turn Safety Eval Runner & Precision/Recall",
    "codingDsLabel": "Confusion Matrix & Metric Grid",
    "designTitle": "Prompt Playground & Policy-Expert Test Authoring",
    "bookAnchor": "Interactive Test Workbench + Version-Controlled Promotion Pipeline"
  },
  {
    "day": 16,
    "week": 3,
    "theme": "LLM-as-a-Judge Calibration & Human-in-the-Loop",
    "codingTitle": "LLM-as-a-Judge Calibration & Cohen's Kappa",
    "codingDsLabel": "Inter-Rater Agreement Matrix",
    "designTitle": "Automated Model Grader & Human Review Pipeline",
    "bookAnchor": "Calibrated Automated Grader Cascade + Active Human Review Queue"
  },
  {
    "day": 17,
    "week": 3,
    "theme": "Agentic Trajectory Scoring & Misuse Eval Harnesses",
    "codingTitle": "Agentic Trajectory Replay & Tool DAG Scorer",
    "codingDsLabel": "Tool-Call Execution DAG",
    "designTitle": "Autonomous Agent Misuse Safety Test Harness",
    "bookAnchor": "Air-Gapped Agent Test Harness + Clean World Reset + Milestone Grading"
  },
  {
    "day": 18,
    "week": 3,
    "theme": "Tool Policy Sandboxes & Safety Sandbox Farms",
    "codingTitle": "Tool-Call Policy Sandbox & Argument Validator",
    "codingDsLabel": "Policy Capability & Path Tree",
    "designTitle": "Reinforcement Learning Safety Sandbox Farm",
    "bookAnchor": "10,000-Scale Mini-VM Sandbox Farm + Pre-Warmed Snapshot Pools"
  },
  {
    "day": 19,
    "week": 3,
    "theme": "Near-Duplicate Filtering & Synthetic Red-Team Pipelines",
    "codingTitle": "Near-Duplicate Red-Team Filter (MinHash)",
    "codingDsLabel": "MinHash Signature + LSH Bands",
    "designTitle": "Synthetic Red-Team & Real-Harm Dataset Pipeline",
    "bookAnchor": "Diversity-Seeking Attack Generation + Similarity Clustering + Zero-Leak Holdout Vault"
  },
  {
    "day": 20,
    "week": 3,
    "theme": "Statistical Release Gates & Safety A/B Platforms",
    "codingTitle": "Bootstrap Confidence Intervals & Regression Gate",
    "codingDsLabel": "Paired Bootstrap Sample Matrix",
    "designTitle": "Safety Intervention A/B & Refusal-Rate Platform",
    "bookAnchor": "Controlled Live A/B Testing + Safety Guardrails + Split-Ratio Checks"
  },
  {
    "day": 21,
    "week": 3,
    "theme": "Trajectory DP Alignment & Long-Context Benchmarks",
    "codingTitle": "Dynamic Programming: Trajectory Edit Alignment",
    "codingDsLabel": "2D Edit-Distance Alignment Table",
    "designTitle": "Long-Context & Multi-Turn Safety Benchmark Runner",
    "bookAnchor": "Turn-Checkpointed Dialogue Runner + Shared-Prefix Long-Context Harness"
  },
  {
    "day": 22,
    "week": 4,
    "theme": "Coordinated Abuse Graphs & Influence-Op Detection",
    "codingTitle": "Coordinated Bad-Actor Graph Cluster Detection",
    "codingDsLabel": "Disjoint-Set / Graph Clusterer",
    "designTitle": "Coordinated Fake-Account & Influence Ring Detector",
    "bookAnchor": "Two-Sided Account Connection Map & Fake-Account Ring Detection"
  },
  {
    "day": 23,
    "week": 4,
    "theme": "External Merge Joins & Feature Store Replay",
    "codingTitle": "External Merge Sort & Join for 20GB Eval Logs",
    "codingDsLabel": "K-Way Min-Heap Merge Buffer",
    "designTitle": "Live Safety Feature Store & Historical Traffic Replay",
    "bookAnchor": "Split Live/Archive Signal Store + Point-in-Time Historical Lookup"
  },
  {
    "day": 24,
    "week": 4,
    "theme": "Backpressure Schedulers & Interruptible GPUs",
    "codingTitle": "Async Batch Eval Scheduler with Backpressure",
    "codingDsLabel": "Priority Queue + Backpressure Gate",
    "designTitle": "Batch Evaluation Scheduler on Interruptible GPUs",
    "bookAnchor": "Interruptible GPU Scheduler + Priority Preemption + Fair Sharing"
  },
  {
    "day": 25,
    "week": 4,
    "theme": "Monotonic Binary Search & Streaming Output Guardrails",
    "codingTitle": "Binary Search on Classifier Recall/FPR Cutoff",
    "codingDsLabel": "Monotonic Threshold Binary Search",
    "designTitle": "Low-Latency Live Output Safety Guardrail",
    "bookAnchor": "Token Holdback Buffer + Incremental Safety Checker"
  },
  {
    "day": 26,
    "week": 4,
    "theme": "Adversarial Mutation Trees & Global Kill-Switches",
    "codingTitle": "Adversarial Prompt Mutator & Saturation Check",
    "codingDsLabel": "Mutation Expansion Search Tree",
    "designTitle": "Global Canary Rollout & Safety Classifier Kill-Switch",
    "bookAnchor": "Staged Regional Rollouts + Independent Emergency Kill-Switch"
  },
  {
    "day": 27,
    "week": 4,
    "theme": "A* / Dijkstra Shortest Paths & Geospatial Routing",
    "codingTitle": "Multi-Hop Investigation Shortest Path (A*/BFS)",
    "codingDsLabel": "Weighted Investigation Graph (A*/Dijkstra)",
    "designTitle": "Planet-Scale Road Routing & Live Traffic Navigation",
    "bookAnchor": "Hierarchical Map Routing Tiles & Live Arrival-Time Updates"
  },
  {
    "day": 28,
    "week": 4,
    "theme": "Property-Based Grader Fuzzing & Encrypted Harm Vaults",
    "codingTitle": "Property-Based Boundary Suite for Safety Graders",
    "codingDsLabel": "Invariant Check Bitmask Vector",
    "designTitle": "Encrypted High-Risk Safety Dataset Vault",
    "bookAnchor": "Two-Layer Key Encryption + Hardware-Isolated Enclaves + Chained Audit Log"
  },
  {
    "day": 29,
    "week": 4,
    "theme": "Mock Capstone & Safety Launch Gate",
    "codingTitle": "Mock OA: 4-Level Progressive Eval Registry",
    "codingDsLabel": "Progressive 4-Level Registry Store",
    "designTitle": "Frontier Model Safety Launch Gate",
    "bookAnchor": "Capability-to-Safeguard Launch Gate & Signed Deploy Certificates"
  },
  {
    "day": 30,
    "week": 4,
    "theme": "Mock Onsite Capstone & Unified Safeguards Platform",
    "codingTitle": "Mock Onsite: Concurrent Investigation Queue",
    "codingDsLabel": "Priority Work Queue + Lease Locks",
    "designTitle": "Unified Safeguards Evaluation & Enforcement Platform",
    "bookAnchor": "Closed-Loop Pre-Launch Gates + Live Guardrails + 24-Hour Incident Loop"
  }
];
