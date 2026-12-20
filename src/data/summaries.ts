import type { DaySummary } from '../types/curriculum';

export const DAY_SUMMARIES: DaySummary[] = [
  {
    "day": 1,
    "week": 1,
    "theme": "Progressive Stores & Safety Pre-Filters",
    "codingTitle": "In-Memory KV Store: Basic CRUD & Prefix Scan",
    "codingDsLabel": "Hash Map (Nested Dict)",
    "designTitle": "Model Access API Gateway & Safety Pre-Filter",
    "bookAnchor": "Alex Xu Vol. 1 Ch. 4 (Rate Limiter & API Gateway)"
  },
  {
    "day": 2,
    "week": 1,
    "theme": "Temporal State & Immutable Eval Storage",
    "codingTitle": "In-Memory DB: TTL, Historical Lookup & Backup",
    "codingDsLabel": "Versioned Hash Map",
    "designTitle": "S3-Like Immutable Eval Dataset & Checkpoint Store",
    "bookAnchor": "Alex Xu Vol. 2 Ch. 9 (S3-Like Object Storage)"
  },
  {
    "day": 3,
    "week": 1,
    "theme": "Profiling Traces & Regression Alerting",
    "codingTitle": "Stack-Sample Profiler to Confirmed Trace Events",
    "codingDsLabel": "Call Stack Diff Engine",
    "designTitle": "Metrics Monitoring & Safety Regression Alerting",
    "bookAnchor": "Alex Xu Vol. 2 Ch. 5 (Metrics Monitoring & Alerting)"
  },
  {
    "day": 4,
    "week": 1,
    "theme": "Durable Caches & Release-Gating Platforms",
    "codingTitle": "Persistent LRU Cache with TTL & Recovery Log",
    "codingDsLabel": "Doubly-Linked List + Hash Map",
    "designTitle": "Safeguards Evaluation & Release-Gating Platform",
    "bookAnchor": "Alex Xu Vol. 2 (Distributed Task Orchestrator) + RSP Gating"
  },
  {
    "day": 5,
    "week": 1,
    "theme": "Multi-Tenant Storage & Moderation Queues",
    "codingTitle": "Cloud Storage: User Quotas & Content Dedup",
    "codingDsLabel": "Quota + Refcount Map",
    "designTitle": "Distributed Message Queue for Moderation Events",
    "bookAnchor": "Alex Xu Vol. 2 Ch. 4 (Distributed Message Queue)"
  },
  {
    "day": 6,
    "week": 1,
    "theme": "Min-Heap Ledgers & Idempotent Enforcement",
    "codingTitle": "Banking Ledger: Scheduled & Pending Transfers",
    "codingDsLabel": "Min-Heap Event Queue",
    "designTitle": "Idempotent Enforcement & Moderation Ledger",
    "bookAnchor": "Alex Xu Vol. 2 Ch. 11-12 (Payment System & Digital Wallet)"
  },
  {
    "day": 7,
    "week": 1,
    "theme": "Concurrent Crawlers & Safety Data Pipelines",
    "codingTitle": "Concurrent Same-Hostname Web Crawler",
    "codingDsLabel": "Bounded Worker Queue + Lock",
    "designTitle": "Scalable Web Crawler for Safety & Training Data",
    "bookAnchor": "Alex Xu Vol. 1 Ch. 9 (Design a Web Crawler)"
  },
  {
    "day": 8,
    "week": 2,
    "theme": "Rate Limiting & Real-Time Abuse Streams",
    "codingTitle": "Token Bucket & Sliding-Window Quota Limiter",
    "codingDsLabel": "Sliding Window Deque + Token Bucket",
    "designTitle": "Real-Time Abuse & Misuse Stream Aggregation",
    "bookAnchor": "Alex Xu Vol. 2 Ch. 6 (Ad Click Event Aggregation)"
  },
  {
    "day": 9,
    "week": 2,
    "theme": "Sweep-Line Intervals & Real-Time Threat Leaderboards",
    "codingTitle": "Worker Time-Tracking & Double-Paid Intervals",
    "codingDsLabel": "Sweep-Line Interval Array",
    "designTitle": "Real-Time Threat & Emerging Abuse Leaderboard",
    "bookAnchor": "Alex Xu Vol. 2 Ch. 10 (Real-Time Gaming Leaderboard)"
  },
  {
    "day": 10,
    "week": 2,
    "theme": "BPE Tokenizers & High-Throughput Inference Serving",
    "codingTitle": "Byte-Pair Encoding (BPE) Tokenizer & Debugging",
    "codingDsLabel": "Token Doubly-Linked List + Pair Map",
    "designTitle": "Large-Model Inference Serving & Continuous Batching",
    "bookAnchor": "vLLM PagedAttention + Continuous Batching + Prefill/Decode Split"
  },
  {
    "day": 11,
    "week": 2,
    "theme": "Policy Tries & Prompt Injection Defense-in-Depth",
    "codingTitle": "Trie-Based Policy Rule & Injection Matcher",
    "codingDsLabel": "Policy Prefix & Keyword Trie",
    "designTitle": "Multi-Turn Prompt Injection Defense-in-Depth",
    "bookAnchor": "Instruction Hierarchy + Spotlighting + Tool Capability Sandboxing"
  },
  {
    "day": 12,
    "week": 2,
    "theme": "Top-K Anomaly Detection & Investigation Search",
    "codingTitle": "Streaming Top-K Anomalous Traffic Detector",
    "codingDsLabel": "Size-K Min-Heap + Dual Windows",
    "designTitle": "Distributed Search & Case Index for Abuse Investigations",
    "bookAnchor": "Elasticsearch / Inverted Index + Hybrid Vector Search"
  },
  {
    "day": 13,
    "week": 2,
    "theme": "Probabilistic Bitsets & Geo-Compliance Routing",
    "codingTitle": "Bitset & Bloom Filter for 10B URL Dedup",
    "codingDsLabel": "Compact Bitset & Bloom Filter",
    "designTitle": "Geo-Fenced Regional Policy Compliance Router",
    "bookAnchor": "Alex Xu Vol. 2 Ch. 1 (Proximity / Geo-Routing) + Data Residency"
  },
  {
    "day": 14,
    "week": 2,
    "theme": "Control-Flow Graphs & Collaborative Incident Rooms",
    "codingTitle": "Bootloader Instruction Simulator & Repair",
    "codingDsLabel": "Instruction CFG & Cycle Detector",
    "designTitle": "Real-Time Collaborative Safety Incident Room",
    "bookAnchor": "WebSockets + CRDT/OT Sync + Chain-of-Custody Audit"
  },
  {
    "day": 15,
    "week": 3,
    "theme": "Multi-Turn Safety Evals & Policy Authoring",
    "codingTitle": "Multi-Turn Safety Eval Runner & Precision/Recall",
    "codingDsLabel": "Confusion Matrix & Metric Grid",
    "designTitle": "Prompt Playground & Policy-Expert Eval Authoring",
    "bookAnchor": "Interactive Eval Workbench + Git-Backed Promotion Pipeline"
  },
  {
    "day": 16,
    "week": 3,
    "theme": "LLM-as-a-Judge Calibration & Human-in-the-Loop",
    "codingTitle": "LLM-as-a-Judge Calibration & Cohen's Kappa",
    "codingDsLabel": "Inter-Rater Agreement Matrix",
    "designTitle": "Automated LLM Grader & Human-in-the-Loop Pipeline",
    "bookAnchor": "Calibrated LLM-as-a-Judge + Active Learning HITL Queue"
  },
  {
    "day": 17,
    "week": 3,
    "theme": "Agentic Trajectory Scoring & Misuse Eval Harnesses",
    "codingTitle": "Agentic Trajectory Replay & Tool DAG Scorer",
    "codingDsLabel": "Tool-Call Execution DAG",
    "designTitle": "Agentic Misuse Investigation Eval Harness",
    "bookAnchor": "Sandboxed Agent Eval Harness + Deterministic World State + Milestone Grading"
  },
  {
    "day": 18,
    "week": 3,
    "theme": "Tool Policy Sandboxes & RL Environment Farms",
    "codingTitle": "Tool-Call Policy Sandbox & Argument Validator",
    "codingDsLabel": "Policy Capability & Path Tree",
    "designTitle": "RL Safety Environment Orchestrator & Sandbox Farm",
    "bookAnchor": "10k-Scale MicroVM Sandbox Farm + Warm Snapshot Pools"
  },
  {
    "day": 19,
    "week": 3,
    "theme": "MinHash LSH Dedup & Synthetic Red-Team Pipelines",
    "codingTitle": "Near-Duplicate Red-Team Filter (MinHash)",
    "codingDsLabel": "MinHash Signature + LSH Bands",
    "designTitle": "Synthetic Red-Team & Real-Harm Dataset Pipeline",
    "bookAnchor": "Automated Adversarial Generation + LSH Diversity + Zero-Contamination Vault"
  },
  {
    "day": 20,
    "week": 3,
    "theme": "Statistical Release Gates & Safety A/B Platforms",
    "codingTitle": "Bootstrap Confidence Intervals & Regression Gate",
    "codingDsLabel": "Paired Bootstrap Sample Matrix",
    "designTitle": "Safety Intervention A/B & Refusal-Rate Platform",
    "bookAnchor": "Controlled Online A/B Testing + Guardrail Metrics + SRM"
  },
  {
    "day": 21,
    "week": 3,
    "theme": "Trajectory DP Alignment & Long-Context Benchmarks",
    "codingTitle": "Dynamic Programming: Trajectory Edit Alignment",
    "codingDsLabel": "2D Edit-Distance Alignment Table",
    "designTitle": "Long-Context & Multi-Turn Benchmark Runner",
    "bookAnchor": "Checkpointed Multi-Turn State Machine + Prefix-Cached Long-Context Harness"
  },
  {
    "day": 22,
    "week": 4,
    "theme": "Coordinated Abuse Graphs & Influence-Op Detection",
    "codingTitle": "Coordinated Bad-Actor Graph Cluster Detection",
    "codingDsLabel": "Disjoint-Set / Graph Clusterer",
    "designTitle": "Cross-Account Influence-Operation Graph Detector",
    "bookAnchor": "Distributed Bipartite Entity Graph + Sybil Ring Detection"
  },
  {
    "day": 23,
    "week": 4,
    "theme": "External Merge Joins & Feature Store Replay",
    "codingTitle": "External Merge Sort & Join for 20GB Eval Logs",
    "codingDsLabel": "K-Way Min-Heap Merge Buffer",
    "designTitle": "Distributed Feature Store & Historical Traffic Replay",
    "bookAnchor": "Dual Online/Offline Feature Store + Point-in-Time ASOF Joins"
  },
  {
    "day": 24,
    "week": 4,
    "theme": "Backpressure Schedulers & Preemptible Compute",
    "codingTitle": "Async Batch Eval Scheduler with Backpressure",
    "codingDsLabel": "Priority Queue + Backpressure Gate",
    "designTitle": "Batch Eval Scheduler on Preemptible Compute",
    "bookAnchor": "Spot/Preemptible GPU Scheduler + Work-Stealing + Priority Preemption"
  },
  {
    "day": 25,
    "week": 4,
    "theme": "Monotonic Binary Search & Streaming Output Guardrails",
    "codingTitle": "Binary Search on Classifier Recall/FPR Cutoff",
    "codingDsLabel": "Monotonic Threshold Binary Search",
    "designTitle": "Low-Latency Streaming Token Output Guardrail",
    "bookAnchor": "Inline SSE Token Holdback + Incremental KV Output Classifier"
  },
  {
    "day": 26,
    "week": 4,
    "theme": "Adversarial Mutation Trees & Global Kill-Switches",
    "codingTitle": "Adversarial Prompt Mutator & Saturation Check",
    "codingDsLabel": "Mutation Expansion Search Tree",
    "designTitle": "Global Canary Rollout & Safety Classifier Kill-Switch",
    "bookAnchor": "Progressive Regional Canaries + Control-Plane-Independent Kill-Switch"
  },
  {
    "day": 27,
    "week": 4,
    "theme": "A* / Dijkstra Shortest Paths & Geospatial Routing",
    "codingTitle": "Multi-Hop Investigation Shortest Path (A*/BFS)",
    "codingDsLabel": "Weighted Investigation Graph (A*/Dijkstra)",
    "designTitle": "Hierarchical Geospatial Routing (Google Maps Pattern)",
    "bookAnchor": "Alex Xu Vol. 2 Ch. 3 (Google Maps \u2014 Routing Tiles & Live ETA)"
  },
  {
    "day": 28,
    "week": 4,
    "theme": "Property-Based Grader Fuzzing & Encrypted Harm Vaults",
    "codingTitle": "Property-Based Boundary Suite for Safety Graders",
    "codingDsLabel": "Invariant Check Bitmask Vector",
    "designTitle": "Encrypted High-Risk Harm-Dataset Governance Vault",
    "bookAnchor": "Zero-Trust Envelope KMS + Confidential Compute Enclaves + Merkle Audit"
  },
  {
    "day": 29,
    "week": 4,
    "theme": "Mock OA Capstone & RSP Launch Gate",
    "codingTitle": "Mock OA: 4-Level Progressive Eval Registry",
    "codingDsLabel": "Progressive 4-Level Registry Store",
    "designTitle": "Responsible Scaling Policy (RSP) Launch Gate",
    "bookAnchor": "End-to-End ASL Capability & Safeguards Release Gate"
  },
  {
    "day": 30,
    "week": 4,
    "theme": "Mock Onsite Capstone & Unified Safeguards Platform",
    "codingTitle": "Mock Onsite: Concurrent Investigation Queue",
    "codingDsLabel": "Priority Work Queue + Lease Locks",
    "designTitle": "Unified Safeguards Evals & Enforcement Platform",
    "bookAnchor": "Closed-Loop Pre-Deployment RSP + Real-Time Guardrails + Incident Feedback"
  }
];
