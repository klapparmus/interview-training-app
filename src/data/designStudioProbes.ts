export interface CuratedProbeOption {
  id: string;
  label: string;
  isStrong: boolean;
  explanation: string;
}

export interface CuratedStaffProbe {
  badge: string;
  title: string;
  scenario: string;
  prompt: string;
  strong: {
    id: string;
    label: string;
    explanation: string;
  };
  distractors: [
    { id: string; label: string; explanation: string },
    { id: string; label: string; explanation: string },
  ];
  expectedKeywords: string[];
  staffPrinciple: string;
}

export const CURATED_DESIGN_PROBES: Record<
  number,
  [CuratedStaffProbe, CuratedStaffProbe]
> = {
  1: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Keeping Cached Decisions Fresh After Rule Updates',
      scenario:
        'Your safety pre-filter remembers recent prompt decisions in a fast shared memory cache to save expensive AI scoring at 120,000 requests per second, while safety rules can change globally within 60 seconds.',
      prompt:
        'How should the shared cache avoid serving outdated "allow" decisions after a rule update without wiping the whole cache and overloading the AI scorers?',
      strong: {
        id: 'opt-strong',
        label:
          'Include both the current rule version and a fingerprint of the prompt in every cache lookup key, so new rule versions automatically ignore old entries while old ones expire on their own.',
        explanation:
          'This works cleanly because every server switches to the new rule version instantly with zero stale approvals, and there is no sudden spike from wiping the whole cache at once.',
      },
      distractors: [
        {
          id: 'opt-flat-ttl',
          label:
            'Look up cached results using only the prompt fingerprint for 30 minutes, and manually wipe the entire cache whenever a new safety rule goes live.',
          explanation:
            'Until the wipe finishes, outdated approvals slip through—and wiping everything at once forces every request straight into the AI scorers at the exact same moment.',
        },
        {
          id: 'opt-no-cache',
          label:
            'Remove the shared cache completely and send every incoming prompt straight to the AI safety scorer so every check is always fresh.',
          explanation:
            'Re-scoring identical spam and repeated attack prompts wastes huge GPU capacity and pushes response times past your speed target during bursts.',
        },
      ],
      expectedKeywords: ['version', 'fingerprint', 'hash', 'cache', 'expire', 'old', 'stale', 'warm'],
      staffPrinciple:
        'Include both the rule version and the prompt fingerprint in the cache key so rule updates take effect immediately without wiping the cache and causing a traffic spike.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Catching Hidden Harm Inside Very Long Prompts',
      scenario:
        'An attacker sends a 100,000-word prompt padded with harmless text to hide a harmful request far past your fast safety scorer’s 4,000-token window.',
      prompt:
        'How should you scan very long prompts so attackers cannot hide harmful instructions in the middle while still keeping responses fast?',
      strong: {
        id: 'opt-strong',
        label:
          'Split long prompts into smaller overlapping windows (so nothing gets cut across a boundary), score those windows in parallel as one batch, and stop immediately if any window flags high risk.',
        explanation:
          'Parallel overlapping windows inspect the entire prompt in roughly the time of a single check, and overlap prevents attackers from hiding a phrase across the seam between two slices.',
      },
      distractors: [
        {
          id: 'opt-truncate-head',
          label:
            'Scan only the beginning and the very end of long prompts so every check fits inside a single fast pass.',
          explanation:
            'Easy to bypass: an attacker simply puts harmless text at the start and end and hides the harmful request in the middle.',
        },
        {
          id: 'opt-sequential-chunks',
          label:
            'Check each slice one after another on a single worker, and skip deep scanning completely whenever a prompt is unusually long.',
          explanation:
            'Checking slices one by one makes long prompts painfully slow, and skipping very long prompts hands attackers an obvious loophole.',
        },
      ],
      expectedKeywords: ['overlap', 'split', 'window', 'chunk', 'parallel', 'batch', 'stop', 'fast'],
      staffPrinciple:
        'Split long prompts into overlapping slices scored in parallel as one batch, stopping early on a clear block so hidden payloads cannot slip through and wait times stay short.',
    },
  ],
  2: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Preventing Millions of Tiny Files From Overloading the Index',
      scenario:
        'Your file store holds hundreds of millions of tiny 100 KB test files alongside giant 500 GB AI model checkpoints.',
      prompt:
        'How should the storage layer keep hundreds of millions of tiny test files from filling up the catalog database’s memory and slowing down lookups?',
      strong: {
        id: 'opt-strong',
        label:
          'Bundle hundreds of tiny files together into larger read-only 64 MB archive packs with a small built-in table of contents, so the catalog database only tracks one entry per pack.',
        explanation:
          'Packing small files shrinks catalog entries by roughly 600x and turns slow scattered disk reads into fast sequential reads.',
      },
      distractors: [
        {
          id: 'opt-row-per-file',
          label:
            'Store a separate database row and separate split storage block for every single 100 KB test file.',
          explanation:
            'Creates hundreds of millions of catalog rows that bloat index memory and cause heavy storage overhead for tiny writes.',
        },
        {
          id: 'opt-single-tar-rewrite',
          label:
            'Combine the entire multi-terabyte dataset into one editable archive file and rewrite it whenever researchers add new test cases.',
          explanation:
            'Rewriting terabytes on every small addition destroys upload speed and breaks clean version history.',
        },
      ],
      expectedKeywords: ['pack', 'bundle', 'archive', '64', 'index', 'catalog', 'metadata', 'small'],
      staffPrinciple:
        'Bundle small files into larger immutable archive packs with an internal offset index so the catalog stays tiny and reads stay fast.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Stopping Training Jobs From Reading Secret Test Sets',
      scenario:
        'An engineer accidentally points a model training job at the folder containing secret safety evaluation tests.',
      prompt:
        'What storage safeguard makes it impossible for a training job to accidentally read or memorize secret evaluation files?',
      strong: {
        id: 'opt-strong',
        label:
          'Keep secret test files in an isolated account and lock them with dedicated encryption keys whose access policy explicitly blocks all training accounts from decrypting them.',
        explanation:
          'Locking secret test data behind its own encryption key and explicit deny rule stops accidental leaks even when someone pastes the wrong folder path.',
      },
      distractors: [
        {
          id: 'opt-naming-convention',
          label:
            'Keep secret test files in the same storage area under a folder named "do-not-train" and ask training scripts to skip that folder name.',
          explanation:
            'A single script bug, wildcard path, or new data loader can ignore a folder-name check and silently taint an expensive training run.',
        },
        {
          id: 'opt-post-audit-only',
          label:
            'Allow shared read access everywhere so researchers move faster, and run a weekly script to see if a training job read a test folder.',
          explanation:
            'Finding out a week later is too late—by then the model has already trained on the secret tests, making future safety scores unreliable.',
        },
      ],
      expectedKeywords: ['encrypt', 'key', 'deny', 'block', 'isolat', 'separate', 'account', 'secret'],
      staffPrinciple:
        'Protect holdout test sets with separate storage boundaries and dedicated encryption keys that explicitly deny training accounts, rather than relying on folder naming rules.',
    },
  ],
  3: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Collecting Health Metrics From Long-Running vs. Short-Lived Jobs',
      scenario:
        'Your monitoring system tracks both always-on front-door servers and short 20-second safety test jobs that shut down as soon as they finish.',
      prompt:
        'How should your monitoring system collect numbers cleanly from both always-on servers and short-lived jobs without losing data or wasting compute?',
      strong: {
        id: 'opt-strong',
        label:
          'Have the monitor pull health numbers on a schedule from always-on servers (for clean load control), and give short-lived jobs a small collector endpoint they can push their final numbers to before exiting.',
        explanation:
          'Pulling from steady servers prevents metric floods during traffic bursts, while letting short jobs push on exit ensures their results are never missed.',
      },
      distractors: [
        {
          id: 'opt-pull-only',
          label:
            'Only pull numbers every 60 seconds and make every short-lived test container sit idle for 90 seconds after finishing so the monitor has time to visit it.',
          explanation:
            'Keeping thousands of expensive GPU containers sitting idle just to wait for a health check wastes massive compute budgets.',
        },
        {
          id: 'opt-push-raw-unbounded',
          label:
            'Have every server send a direct network request to the metrics database on every single user request with no local batching.',
          explanation:
            'Slows down live user requests whenever monitoring lags and lets traffic bursts flood your own monitoring servers.',
        },
      ],
      expectedKeywords: ['pull', 'push', 'short', 'batch', 'schedule', 'collector', 'buffer'],
      staffPrinciple:
        'Pull metrics on a schedule from always-on servers to control load, and provide a push receiver for short-lived batch jobs so their final numbers are never lost.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Telling Customer Traffic Shifts Apart From a Broken Safety Filter',
      scenario:
        'At 2 AM a customer runs a huge red-team security test, tripling the overall block rate even though your safety filter did not actually break.',
      prompt:
        'How should your alerting system tell the difference between unusual customer traffic and a real bug in the safety filter before waking up on-call?',
      strong: {
        id: 'opt-strong',
        label:
          'Pair live-traffic alerts with a steady stream of fixed test prompts (known safe and known unsafe examples) sent continuously, so real filter regressions stand out immediately from customer traffic swings.',
        explanation:
          'Because the fixed test stream never changes its mix, any sudden jump in wrong blocks or misses proves the filter itself changed—not the customers.',
      },
      distractors: [
        {
          id: 'opt-raise-threshold',
          label:
            'Raise the global block-rate alarm limit from 2% to 15% everywhere so customer security tests stop triggering pages.',
          explanation:
            'Hides genuine outages where a bad update accidentally blocks 8% of normal everyday users.',
        },
        {
          id: 'opt-request-id-tag',
          label:
            'Tag every metric counter with each unique request ID and user ID so alerts can inspect every single call individually.',
          explanation:
            'Creating millions of unique metric labels exhausts monitoring memory and crashes the metrics database before any alert can run.',
        },
      ],
      expectedKeywords: ['fixed', 'test', 'canary', 'probe', 'known', 'safe', 'mix', 'steady'],
      staffPrinciple:
        'Run a steady, fixed set of known-safe and known-harmful test prompts alongside live alerts so traffic mix changes never masquerade as a broken safety filter.',
    },
  ],
  4: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Verifying That Automated Safety Graders Are Still Accurate',
      scenario:
        'Your release gate relies on automated AI graders to score huge batches of model responses before approving a launch.',
      prompt:
        'How do you verify that an automated grader has not quietly started missing unsafe replies or misreading a new model’s wording before trusting a green launch check?',
      strong: {
        id: 'opt-strong',
        label:
          'Mix a hidden set of human-graded reference examples into every release run; if the automated grader disagrees with humans too often or returns unreadable outputs above 1%, stop the release automatically.',
        explanation:
          'Embedding human-checked anchor cases inside every run catches silent grader drift right away and stops a broken grader from approving an unsafe launch.',
      },
      distractors: [
        {
          id: 'opt-self-grade-only',
          label:
            'Let the new model being tested grade its own safety answers and pass the release automatically whenever the average score is over 95%.',
          explanation:
            'A model grading itself shares the exact same blind spots, letting polite or subtly unsafe answers slip through unchecked.',
        },
        {
          id: 'opt-ignore-parse-fails',
          label:
            'Drop any grader replies that come back in broken format and calculate the safety pass rate only over the replies that formatted cleanly.',
          explanation:
            'Extreme harmful content is the most likely case to confuse a grader—dropping those cases hides the worst failures and makes safety look artificially high.',
        },
      ],
      expectedKeywords: ['human', 'anchor', 'reference', 'agree', 'stop', 'block', 'format', 'drift'],
      staffPrinciple:
        'Mix human-verified anchor examples into every automated grading run and halt the release if human agreement drops or formatting errors spike.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Re-Grading Fast Without Re-Running Expensive Model Generation',
      scenario:
        'Four hours before launch, a safety researcher discovers a brand-new attack pattern and needs a new grader run across the entire release test suite.',
      prompt:
        'How should your test runner be structured so researchers can run the new grader in minutes instead of waiting 3 hours to regenerate every model answer?',
      strong: {
        id: 'opt-strong',
        label:
          'Split answer generation and safety grading into two separate stages that save generated transcripts by content fingerprint, so new graders simply re-score the saved transcripts without re-running the big model.',
        explanation:
          'Separating generation from grading turns a multi-hour GPU rerun into a fast, inexpensive re-scoring pass over already saved answers.',
      },
      distractors: [
        {
          id: 'opt-coupled-monolith',
          label:
            'Generate answers and grade them inside one combined job that throws away the raw transcripts after saving only the final pass percentage.',
          explanation:
            'Forces a full 3-hour regeneration every time anyone tweaks a grading rule and wipes out the audit trail needed for launch reviews.',
        },
        {
          id: 'opt-skip-new-grader',
          label:
            'Skip the new attack check for tonight’s launch and run it sometime next week after users already have access.',
          explanation:
            'Ships a known safety flaw directly to production instead of checking it before launch.',
        },
      ],
      expectedKeywords: ['split', 'separate', 'save', 'transcript', 'reuse', 're-score', 'cache', 'stage'],
      staffPrinciple:
        'Keep model generation and safety grading as separate stages with saved transcripts so new grading rules can re-score results in minutes.',
    },
  ],
  5: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Keeping Urgent Safety Actions Out of Spam Backlogs',
      scenario:
        'Urgent high-severity safety bans and huge volumes of low-priority spam events share the same background event pipeline.',
      prompt:
        'How do you stop a 10-million-event spam wave or a slow human-review queue from delaying urgent safety bans?',
      strong: {
        id: 'opt-strong',
        label:
          'Separate urgent safety events and routine moderation events into dedicated lanes (separate queues with their own worker pools), so urgent bans always jump straight to the front.',
        explanation:
          'Physical lane separation ensures a giant backlog of routine spam can never block or slow down urgent safety enforcement.',
      },
      distractors: [
        {
          id: 'opt-single-topic-sort',
          label:
            'Send every event into one shared queue and have each worker hold 100,000 events in memory to sort them by urgency before acting.',
          explanation:
            'Urgent events still wait behind millions of earlier spam items in the queue, and holding huge batches in memory risks losing them if a worker crashes.',
        },
        {
          id: 'opt-sync-http-fanout',
          label:
            'Skip the background queue for urgent events and make the front-door server call every downstream safety service directly before replying to the user.',
          explanation:
            'If one downstream service slows down or restarts, every front-door server stalls and urgent alerts get dropped.',
        },
      ],
      expectedKeywords: ['separate', 'lane', 'priority', 'dedicated', 'queue', 'backlog', 'urgent'],
      staffPrinciple:
        'Put urgent safety actions in a dedicated queue with its own workers so routine spam backlogs never block critical enforcement.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Handling One Compromised Account Flooding a Single Lane',
      scenario:
        'One hijacked account suddenly sends 30% of all moderation events for 10 minutes, overloading the single ordered queue slice assigned to that account.',
      prompt:
        'How do you stop one flooded account from overloading its queue slice without breaking event order for healthy accounts?',
      strong: {
        id: 'opt-strong',
        label:
          'Detect single-account floods at the sender side and cap or combine duplicate alerts for that noisy account before they ever enter the queue.',
        explanation:
          'Trimming duplicate noise at the entrance protects the queue slice while keeping strict event order intact for every real account change.',
      },
      distractors: [
        {
          id: 'opt-random-partition',
          label:
            'Stop grouping events by account ID and scatter every event randomly across all queue slices so load stays even.',
          explanation:
            'Breaks per-account ordering, which means an older "unban" event could run after a newer "ban" event and silently undo enforcement.',
        },
        {
          id: 'opt-auto-repartition',
          label:
            'Double the number of queue slices in the middle of the flood so the noisy account hashes somewhere else.',
          explanation:
            'Reshuffling slices mid-flight pauses workers and remaps active accounts across slices, scrambling event order right during an incident.',
        },
      ],
      expectedKeywords: ['cap', 'combine', 'coalesce', 'sender', 'duplicate', 'order', 'flood', 'noisy'],
      staffPrinciple:
        'Detect noisy single-account floods at the producer and combine or cap duplicate alerts before queueing so per-account ordering stays intact without overloading one slice.',
    },
  ],
  6: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Stopping Out-of-Order Retries From Undoing an Appeal',
      scenario:
        'Account ban and unban records copy from the main ledger out to fast regional caches, where network retries can deliver older messages late.',
      prompt:
        'How do you make sure a delayed retry of an older "ban" message can never overwrite a newer "unban" decision in regional caches?',
      strong: {
        id: 'opt-strong',
        label:
          'Give every account change a strictly increasing version number and check atomically inside the cache that an incoming update is only saved if its version is newer than the stored version.',
        explanation:
          'Checking a strictly increasing version number in one atomic step guarantees stale retries are ignored every time, even across slow or flaky networks.',
      },
      distractors: [
        {
          id: 'opt-wall-clock-lww',
          label:
            'Compare the sender servers’ clock timestamps in app code and overwrite the cache whenever the incoming timestamp looks newer.',
          explanation:
            'Clocks on different servers drift by milliseconds or seconds, and non-atomic checks still allow race conditions that bring back revoked bans.',
        },
        {
          id: 'opt-delete-row-appeal',
          label:
            'Delete the original ban row from the main database when someone wins an appeal and delete the entry from the cache.',
          explanation:
            'Erases the permanent audit history—and a delayed copy of the old ban message still in transit can recreate the deleted cache entry seconds later.',
        },
      ],
      expectedKeywords: ['version', 'increasing', 'newer', 'atomic', 'stale', 'order', 'retry'],
      staffPrinciple:
        'Attach a strictly increasing version number to every account decision and apply updates atomically only when the incoming version is newer.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Stopping a Buggy Filter From Banning 10,000 Customers',
      scenario:
        'A freshly updated abuse rule has a bug and suddenly tries to ban 10,000 legitimate business accounts in 2 minutes.',
      prompt:
        'What built-in safety brake stops a buggy rule from locking out thousands of real customers while keeping other healthy safety rules working?',
      strong: {
        id: 'opt-strong',
        label:
          'Put a speed limit (safety brake) on automated bans per rule version—for example, capping automatic bans at 5x normal volume and holding anything above that for a human check.',
        explanation:
          'Capping how fast any single rule version can ban accounts contains a bad rollout immediately without shutting down the rest of your safety system.',
      },
      distractors: [
        {
          id: 'opt-delay-all-bans',
          label:
            'Hold every automated safety ban for a mandatory 24-hour waiting period before enforcing it at the front door.',
          explanation:
            'Lets active attacks and severe misuse run completely unchecked for an entire day.',
        },
        {
          id: 'opt-enterprise-exempt',
          label:
            'Never allow automated rules to suspend paid business accounts and wait for support emails instead.',
          explanation:
            'Stolen business keys have high traffic limits and are a favorite target for attackers—exempting them leaves a major safety hole.',
        },
      ],
      expectedKeywords: ['speed limit', 'cap', 'brake', 'circuit', 'human', 'approval', 'rule', 'normal'],
      staffPrinciple:
        'Cap how many accounts any single rule version can auto-ban per minute and route excess actions to human review so one bug can never cause a mass lockout.',
    },
  ],
  7: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Crawling Important Sites First Without Hammering Any Single Website',
      scenario:
        'Your web crawler collects billions of pages for safety and training data while obeying each website’s polite delay rules.',
      prompt:
        'How should the crawl queue make sure high-value sites get fetched promptly while never hitting one domain with dozens of simultaneous requests?',
      strong: {
        id: 'opt-strong',
        label:
          'Use a two-stage crawl queue: front queues rank links by importance, and back queues group links strictly one website per lane with a timer tracking when each site can next be contacted.',
        explanation:
          'Separating importance from politeness ensures valuable pages are never starved and no website ever gets flooded by parallel workers.',
      },
      distractors: [
        {
          id: 'opt-single-fifo',
          label:
            'Put all discovered links into one giant first-in-first-out list and let 1,000 crawler workers grab batches at the same time.',
          explanation:
            'Hundreds of workers will hammer popular domains simultaneously while endless low-value calendar pages clog the queue ahead of useful sites.',
        },
        {
          id: 'opt-host-hash-only',
          label:
            'Assign each website to one worker with a single unsorted list and crawl pages strictly in the order links were discovered.',
          explanation:
            'Low-value archive links discovered first will stall fresh, important pages on the same site indefinitely.',
        },
      ],
      expectedKeywords: ['two-stage', 'priority', 'importance', 'polite', 'per-site', 'timer', 'separate'],
      staffPrinciple:
        'Separate priority queues from per-website politeness queues so important pages run first and no single host is ever hit faster than its allowed delay.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Blocking Hidden Attack Text Before Saving Crawled Pages',
      scenario:
        'A website hides secret prompt-injection instructions in invisible white-on-white text to poison future AI training datasets.',
      prompt:
        'Where and how should your crawler catch hidden poisoning text, personal data, and illegal content so bad data never enters your training archive?',
      strong: {
        id: 'opt-strong',
        label:
          'Run a mandatory cleaning gate—checking illegal-content fingerprints, stripping personal data, and filtering invisible styled text—BEFORE writing anything to permanent storage.',
        explanation:
          'Cleaning before saving guarantees toxic or illegal bytes never land in long-term archives or copies where they are expensive and risky to remove later.',
      },
      distractors: [
        {
          id: 'opt-raw-dump-clean-later',
          label:
            'Save raw downloaded web pages directly into the permanent training archive first and ask later training scripts to filter out hidden styles.',
          explanation:
            'Once illegal or poisoned files enter permanent replicated archives and backups, purging every copy becomes slow, error-prone, and legally risky.',
        },
        {
          id: 'opt-regex-html-only',
          label:
            'Strip only <script> tags with a simple text search without checking text visibility styles or known-harmful file fingerprints.',
          explanation:
            'Completely misses invisible white-on-white text, hidden page sections, and known harmful files.',
        },
      ],
      expectedKeywords: ['before', 'saving', 'storage', 'clean', 'filter', 'hidden', 'personal', 'gate'],
      staffPrinciple:
        'Filter hidden poisoning text, personal data, and known illegal content before writing to permanent storage so toxic data never enters the training archive.',
    },
  ],
  8: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Preventing One Huge Customer From Overloading a Counting Worker',
      scenario:
        'During live abuse counting, one massive corporate office network emits 100x more events per second than an average account.',
      prompt:
        'How do you stop one super-busy network or organization from overwhelming the single counting worker assigned to it?',
      strong: {
        id: 'opt-strong',
        label:
          'Count in two steps: add up totals locally at each intake worker every 2 seconds first, then send only the compact partial sums to the central counter for that key.',
        explanation:
          'Pre-combining locally shrinks network traffic by ~50x for busy keys while keeping the final totals completely accurate.',
      },
      distractors: [
        {
          id: 'opt-direct-keyby',
          label:
            'Forward every single raw event straight to the one worker responsible for that network and buy a bigger machine for that worker.',
          explanation:
            'One giant burst still saturates a single machine’s network and disk while neighboring workers sit mostly idle.',
        },
        {
          id: 'opt-drop-hot-keys',
          label:
            'Randomly keep only 1% of events from busy networks so counting stays light.',
          explanation:
            'Heavy sampling blurs rare high-severity attacks hiding inside shared networks and makes alerts noisy.',
        },
      ],
      expectedKeywords: ['two', 'local', 'combine', 'partial', 'sum', 'before', 'shrink', 'busy'],
      staffPrinciple:
        'Pre-aggregate counts locally every few seconds before sending compact partial totals to keyed counters so one busy sender never melts a worker.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Catching 50,000 Fake Accounts That Stay Below Per-Account Limits',
      scenario:
        'An attacker spins up 50,000 fresh free accounts from one network provider, keeping every single account safely below the per-account rate limit.',
      prompt:
        'How should your live counting pipeline spot this coordinated wave in seconds when every individual account looks completely normal?',
      strong: {
        id: 'opt-strong',
        label:
          'Track sliding-window counts across several shared clues at once—network provider, payment fingerprint, and similar prompt patterns—so coordinated waves trip the group threshold together.',
        explanation:
          'Counting across shared infrastructure and content patterns exposes fake-account swarms even when every individual account stays quiet.',
      },
      distractors: [
        {
          id: 'opt-tighten-account-limit',
          label:
            'Cut the per-account rate limit by 90% for every free user worldwide until the attack stops.',
          explanation:
            'Hurts everyday honest users while attackers simply create even more disposable accounts.',
        },
        {
          id: 'opt-nightly-sql-join',
          label:
            'Keep live counting strictly per account and run an overnight report once a day to look for shared networks.',
          explanation:
            'Waiting until tomorrow lets a 50,000-account attack finish completely before any safeguard reacts.',
        },
      ],
      expectedKeywords: ['shared', 'group', 'network', 'payment', 'pattern', 'window', 'several', 'similar'],
      staffPrinciple:
        'Count live windows across multiple shared dimensions (network, billing clues, and similar prompts) so coordinated fake-account swarms get caught immediately.',
    },
  ],
  9: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Splitting a Live Top-100 Threat Board Without Creating Hot Shards',
      scenario:
        'Your threat leaderboard tracks millions of accounts updated every second while responders view the global Top 100 and per-category Top 100 live.',
      prompt:
        'How should you split the leaderboard across 8 memory servers so high-activity threats do not overload one server while Top-100 queries stay instant?',
      strong: {
        id: 'opt-strong',
        label:
          'Spread accounts evenly across all 8 servers by hashing account IDs, merge the top 100 from each of the 8 servers for global rankings, and use compact score buckets for approximate ranks.',
        explanation:
          'Even hashing spreads intense write storms across every server, and merging 8 small Top-100 lists takes just a couple of milliseconds.',
      },
      distractors: [
        {
          id: 'opt-score-range-shard',
          label:
            'Split servers by score range (put low scores on server 1 and all top scores on server 8) so Top-100 reads only touch server 8.',
          explanation:
            'During an active attack wave, every hot account piles onto server 8 at once, overloading it and forcing constant moves between servers as scores rise.',
        },
        {
          id: 'opt-single-zset-rich',
          label:
            'Keep everything on one big memory server and pack full account profiles and sample prompts inside each leaderboard row to avoid extra lookups.',
          explanation:
            'One server bottlenecks under write bursts and stuffing large text inside every ranked row multiplies memory usage 50x.',
        },
      ],
      expectedKeywords: ['hash', 'even', 'split', 'merge', 'top', 'bucket', 'spread', 'hotspot'],
      staffPrinciple:
        'Hash-split entities evenly across leaderboard shards and merge each shard’s Top 100 so hot threats never overload a single server.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Keeping 2 Million One-Off Throwaway Accounts Out of Memory',
      scenario:
        'An attacker rotates 2 million disposable accounts, each sending just 1 or 2 tiny probes to bloat leaderboard memory and push out real threats.',
      prompt:
        'How do you stop millions of one-hit throwaway accounts from filling up leaderboard memory without missing serious threats?',
      strong: {
        id: 'opt-strong',
        label:
          'Put a tiny lightweight counter in front of the leaderboard so an account only enters the ranked list after at least 3 hits—or immediately if a hit is high severity.',
        explanation:
          'Filtering out one-hit noise cuts leaderboard memory by over 90% while letting persistent or severe attackers appear right away.',
      },
      distractors: [
        {
          id: 'opt-allkeys-lru',
          label:
            'Insert every single account straight into the leaderboard and let the memory server evict old entries automatically when RAM fills up.',
          explanation:
            'Automatic eviction can randomly drop active mid-tier threats or whole ranking lists under flood pressure.',
        },
        {
          id: 'opt-hourly-zrem',
          label:
            'Add all 2 million throwaway accounts to the leaderboard and run a cleanup sweep once an hour to prune low scores.',
          explanation:
            'Two million fast inserts fill up memory in minutes—long before an hourly sweep runs—and massive cleanups freeze the leaderboard.',
        },
      ],
      expectedKeywords: ['counter', 'filter', '3', 'hits', 'noise', 'memory', 'severe', 'gate'],
      staffPrinciple:
        'Use a lightweight admission counter so one-off low-risk probes never enter the ranked leaderboard, keeping memory small and fast.',
    },
  ],
  10: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Stopping Giant Prompts From Freezing Live Chat Streaming',
      scenario:
        'Your AI serving fleet handles both huge 100,000-word prompt reads (heavy math) and live word-by-word chat replies (which must feel smooth at ~25 milliseconds per word).',
      prompt:
        'How do you stop one huge 100,000-word prompt read from freezing live word-by-word streaming for dozens of other chat users?',
      strong: {
        id: 'opt-strong',
        label:
          'Separate prompt-reading GPUs from word-streaming GPUs (passing the prepared prompt memory over a fast direct link), or slice long prompt reads into small chunks interleaved with streaming steps.',
        explanation:
          'Keeping heavy prompt reads off the streaming loop protects smooth word-by-word chat speed even when someone pastes an entire book.',
      },
      distractors: [
        {
          id: 'opt-static-batch-fcfs',
          label:
            'Run full long prompt reads and live replies in one shared loop so every giant prompt finishes reading completely before the next chat word is sent.',
          explanation:
            'A single 100,000-word prompt pauses every active chat stream on that GPU for several seconds, making chat feel frozen.',
        },
        {
          id: 'opt-reject-long-prompts',
          label:
            'Block all interactive chat prompts over 4,000 words and move anything longer into a 10-minute offline queue.',
          explanation:
            'Breaks long-document chat features instead of isolating heavy reading from fast streaming.',
        },
      ],
      expectedKeywords: ['separate', 'pool', 'chunk', 'slice', 'stream', 'read', 'generate', 'smooth'],
      staffPrinciple:
        'Separate heavy prompt-reading work from smooth word-by-word streaming (or slice prompt reads into small chunks) so long documents never freeze live chat.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Spreading 500 Identical Long-Document Requests Safely',
      scenario:
        'One business sends 500 simultaneous questions all sharing the exact same 60,000-word opening document, piling up on the single GPU server holding that cached prompt memory.',
      prompt:
        'How should your traffic router handle 500 simultaneous requests with the same opening document without overloading one GPU server?',
      strong: {
        id: 'opt-strong',
        label:
          'Cap how many waiting requests any single GPU server can queue, and spill overflow requests to 2 or 3 sibling servers so the popular opening document gets cached across just enough capacity.',
        explanation:
          'Bounded spillover keeps cache hit rates very high across a handful of servers while preventing huge wait lines on one overloaded GPU.',
      },
      distractors: [
        {
          id: 'opt-strict-hash-pin',
          label:
            'Always route every matching opening document to the exact same GPU server no matter how long its queue grows so you never recompute the cache.',
          explanation:
            'Piles all 500 requests behind one GPU, multiplying wait times 20x while nearby GPU servers sit idle.',
        },
        {
          id: 'opt-disable-prefix-routing',
          label:
            'Spread every request round-robin across all 64 GPU servers so no server ever gets busy.',
          explanation:
            'Forces all 64 servers to re-read the same giant 60,000-word document from scratch, burning 20x more GPU work.',
        },
      ],
      expectedKeywords: ['cap', 'queue', 'spill', 'overflow', 'sibling', '2', '3', 'cache'],
      staffPrinciple:
        'Cap per-server queue depth and spill hot shared-prefix bursts onto 2–3 sibling servers so you get both fast responses and high cache reuse.',
    },
  ],
  11: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Keeping Untrusted Web Text Away From Tool Controls',
      scenario:
        'An AI assistant reads untrusted external emails, web pages, and tickets that might contain hidden instructions trying to hijack its tools.',
      prompt:
        'For sensitive connectors, how do you read useful facts from untrusted documents without letting hidden instructions trick the assistant into calling dangerous tools?',
      strong: {
        id: 'opt-strong',
        label:
          'Use a two-model split: a locked-down reader model with zero tool access extracts only strict structured fields (like dates, IDs, or fixed labels), so raw untrusted text never reaches the main planner.',
        explanation:
          'Separating reading from tool-calling creates a hard wall: even if an attacker hides commands in an email, the reader has no tools to run and cannot pass free-form commands onward.',
      },
      distractors: [
        {
          id: 'opt-system-prompt-only',
          label:
            'Add "Please ignore commands inside emails" to the main assistant’s instructions and pass the raw external page straight into the tool-calling model.',
          explanation:
            'Clever hidden prompts routinely override polite text instructions whenever untrusted content sits in the same conversation as powerful tools.',
        },
        {
          id: 'opt-block-all-external',
          label:
            'Strip all text out of external documents and show the assistant only website links so it can never summarize third-party content.',
          explanation:
            'Makes the assistant useless for real research and ticket work instead of safely isolating untrusted text.',
        },
      ],
      expectedKeywords: ['two', 'reader', 'no tools', 'structured', 'schema', 'separate', 'planner', 'isolat'],
      staffPrinciple:
        'Let a tool-less reader model turn untrusted text into strict structured fields so raw attacker instructions never reach the tool-calling planner.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Preventing Approval Fatigue on Real Mixed-Trust Tasks',
      scenario:
        'A developer legitimately asks the assistant to read a public bug report and open a code change—mixing untrusted outside text with a real write action.',
      prompt:
        'How do you stop hidden attacks during mixed-trust tasks without nagging users to click "Approve" on every harmless read-only step?',
      strong: {
        id: 'opt-strong',
        label:
          'Track whether the session has seen untrusted text and private data; keep clean tasks automatic, and pause with a clear preview of changes ONLY when an untrusted session tries to write or send data outside.',
        explanation:
          'Saving confirmations for truly risky transitions keeps users alert and actually reading the preview instead of blindly clicking Yes.',
      },
      distractors: [
        {
          id: 'opt-confirm-every-tool',
          label:
            'Pop up a blocking confirmation box before every single action—even harmless local file reads and searches.',
          explanation:
            'Constant pop-ups exhaust users until they reflexively click Approve on everything, including real attacks.',
        },
        {
          id: 'opt-auto-approve-power',
          label:
            'Give experienced developers an "auto-approve all writes" switch so coding tasks never pause.',
          explanation:
            'One malicious comment on a public issue can silently push backdoored code or leak private keys.',
        },
      ],
      expectedKeywords: ['track', 'untrusted', 'private', 'write', 'preview', 'fatigue', 'only'],
      staffPrinciple:
        'Keep clean read workflows smooth, and require a clear user preview only when a session combines untrusted input, private data, and an external write.',
    },
  ],
  12: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Filtering by Permissions Before Searching Similar Cases',
      scenario:
        'Investigators search 5 billion abuse records by meaning while enforcing strict user clearance and date-range rules.',
      prompt:
        'If you search for the 100 closest matching records first and hide unauthorized ones afterward, strict filters often return zero results. How do you fix this?',
      strong: {
        id: 'opt-strong',
        label:
          'Check user permissions and date filters first to build a compact list of allowed record IDs, then search similarity only inside that allowed set (using a direct scan when fewer than ~1% of records match).',
        explanation:
          'Filtering first guarantees you find the best matches the investigator is actually allowed to see instead of throwing away all 100 hits afterward.',
      },
      distractors: [
        {
          id: 'opt-post-filter-100',
          label:
            'Grab the top 100 closest records across the entire archive first, strip out any the user cannot view, and show whatever is left.',
          explanation:
            'When a strict clearance or date filter matches only 0.5% of records, all 100 hits get stripped out—showing zero results even when great matches exist.',
        },
        {
          id: 'opt-per-user-index',
          label:
            'Build a separate duplicated similarity index for every single permission group and calendar day across all 5 billion records.',
          explanation:
            'Explodes memory and storage costs by multiplying the entire archive and breaks whenever someone’s permissions change.',
        },
      ],
      expectedKeywords: ['first', 'before', 'permission', 'allowed', 'filter', 'direct scan', 'recall'],
      staffPrinciple:
        'Apply permission and date filters first so similarity search only explores allowed records, falling back to a direct scan when the allowed subset is tiny.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Keeping Deep Page Jumps Fast Across 50 Search Shards',
      scenario:
        'An investigator runs a broad search matching 20 million records across 50 search servers and jumps straight to page 500 (item 10,000).',
      prompt:
        'How do you stop deep page jumps across 50 search servers from blowing up coordinator memory and slowing searches to a crawl?',
      strong: {
        id: 'opt-strong',
        label:
          'Use "continue after last item" bookmarks (remembering the last score and record ID) instead of big page offsets, and fetch only tiny ID + score pairs first before loading full transcripts for the final 20 results.',
        explanation:
          'Bookmarks let every server jump straight past earlier results without sorting 10,000 items each, and fetching full text only for the final 20 keeps network transfers tiny.',
      },
      distractors: [
        {
          id: 'opt-fetch-10k-all',
          label:
            'Have all 50 servers send 10,020 full conversation transcripts back to the coordinator so it can sort them and pick out page 500.',
          explanation:
            'Ships over half a million full transcripts for a single page click, crashing coordinator memory and stalling the UI.',
        },
        {
          id: 'opt-cache-20m-redis',
          label:
            'Save all 20 million matching IDs into a temporary list in memory on the first search and page through that list for 30 minutes.',
          explanation:
            'Storing 20 million IDs per open search burns gigabytes of memory and makes page 1 painfully slow.',
        },
      ],
      expectedKeywords: ['cursor', 'bookmark', 'after', 'last', 'id', 'score', 'two-step', '20'],
      staffPrinciple:
        'Use "search after" bookmarks and a two-step ID-then-content fetch so deep paging never pulls thousands of full documents across every shard.',
    },
  ],
  13: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Letting Businesses Customize Rules Without Weakening Safety Floors',
      scenario:
        'Business customers want custom safety rules across regions that each have strict global safety floors and local privacy laws.',
      prompt:
        'How do you allow custom company rules while making it impossible for any customer setting to weaken global safety or local legal rules?',
      strong: {
        id: 'opt-strong',
        label:
          'Combine rules using a strict-only merge where customer settings can only tighten checks or turn on optional filters—never loosen non-negotiable global or regional floors.',
        explanation:
          'A one-way "can only get stricter" rule merge makes accidentally disabling core safety guarantees impossible at compile time and runtime.',
      },
      distractors: [
        {
          id: 'opt-tenant-override-merge',
          label:
            'Merge settings files in order (global, then region, then customer) so any customer value replaces the base value.',
          explanation:
            'A single customer configuration entry can quietly turn off mandatory safety rules or local laws.',
        },
        {
          id: 'opt-manual-fork-bundles',
          label:
            'Keep a separate hand-edited rule file for every business customer and rely on engineers reviewing changes to keep global rules aligned.',
          explanation:
            'Hundreds of copies drift out of sync quickly and slow emergency global updates from seconds to days.',
        },
      ],
      expectedKeywords: ['stricter', 'floor', 'only add', 'never weaken', 'merge', 'global', 'regional'],
      staffPrinciple:
        'Merge policies with a strictness floor so customer customizations can only add stricter checks and can never disable global or legal baselines.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Stopping Misrouted Regional Data From Crossing Borders',
      scenario:
        'A network routing glitch accidentally tries to forward a European customer’s request to a US server during an outage.',
      prompt:
        'How do you guarantee European prompts are never processed or logged in a US data center even if edge routing makes a mistake?',
      strong: {
        id: 'opt-strong',
        label:
          'Check residency at BOTH the front door and every regional backend: each regional server verifies the signed region tag and immediately rejects (with an urgent alert) any request meant for a different region.',
        explanation:
          'Double-checking inside every backend cell ensures a routing bug causes a safe rejection instead of a silent cross-border privacy violation.',
      },
      distractors: [
        {
          id: 'opt-edge-dns-only',
          label:
            'Rely only on front-door network routing so backend servers stay region-blind and can help absorb traffic from anywhere during outages.',
          explanation:
            'One routing mistake or failover silently processes and logs European private data inside the US, breaking legal commitments.',
        },
        {
          id: 'opt-process-then-delete',
          label:
            'Serve the misrouted European request in the US to keep uptime high and flag its logs so a nightly job deletes them.',
          explanation:
            'Processing and storing region-locked data in the wrong country already breaches residency rules, even if deleted hours later.',
        },
      ],
      expectedKeywords: ['both', 'backend', 'verify', 'signed', 'region', 'reject', 'alert', 'border'],
      staffPrinciple:
        'Verify signed region residency tags inside every backend cell—not just at the edge—and hard-reject any cross-border mismatch immediately.',
    },
  ],
  14: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Offline-Safe Live Editing During a Major Incident',
      scenario:
        'On-call responders edit a shared incident timeline together from laptops and spotty phone connections during a major outage.',
      prompt:
        'How should the shared document sync edits so brief phone disconnects never lose notes and late joiners load the timeline quickly?',
      strong: {
        id: 'opt-strong',
        label:
          'Use conflict-free shared edits that merge cleanly after 90-second offline disconnects without a single bottleneck server, and save periodic summary snapshots every 500 edits so late joiners load fast.',
        explanation:
          'Conflict-free merges preserve every responder’s offline typing automatically, while snapshots prevent late joiners from replaying hours of tiny keystrokes.',
      },
      distractors: [
        {
          id: 'opt-last-write-doc',
          label:
            'Save the entire incident page as one text blob in a database and overwrite it with whichever responder clicked save most recently.',
          explanation:
            'Responders constantly wipe out each other’s timeline updates and lose notes typed while briefly offline.',
        },
        {
          id: 'opt-unbounded-op-log',
          label:
            'Store every single character typed since the incident began and replay the whole raw history from the start whenever someone joins.',
          explanation:
            'During a 12-hour incident with tens of thousands of edits, new responders wait seconds for the page to catch up.',
        },
      ],
      expectedKeywords: ['offline', 'merge', 'conflict-free', 'snapshot', 'compact', 'fast', 'late'],
      staffPrinciple:
        'Use conflict-free offline-friendly merges for live notes paired with compacted snapshots so brief disconnects never lose edits and late joiners load instantly.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Kicking a Revoked User Out of a Live Room in Under 5 Seconds',
      scenario:
        'During an active safety incident, a contractor’s access is revoked and they must be disconnected from the live room within 5 seconds.',
      prompt:
        'How do you cut off an already-open live connection immediately when normal login tokens do not expire for 15 minutes?',
      strong: {
        id: 'opt-strong',
        label:
          'Check permissions on the server for every action and push an instant "access revoked" broadcast to all live connection servers so they forcibly close that user’s connections within 5 seconds.',
        explanation:
          'Active server-side eviction closes the 15-minute token gap right away and never trusts the user’s browser to disconnect itself.',
      },
      distractors: [
        {
          id: 'opt-wait-jwt-expiry',
          label:
            'Check the login token once when the connection opens and let the normal 15-minute token renewal lock them out.',
          explanation:
            'Leaves a revoked user reading live sensitive messages and posting actions for up to 15 minutes.',
        },
        {
          id: 'opt-client-disconnect-msg',
          label:
            'Send a polite message telling the web app to log itself out and hide admin buttons in the browser UI.',
          explanation:
            'A modified client can ignore UI messages and keep reading or sending commands unless the server cuts the connection itself.',
        },
      ],
      expectedKeywords: ['server', 'broadcast', 'push', 'close', 'disconnect', '5', 'revoke', 'permission'],
      staffPrinciple:
        'Verify permissions server-side on every action and broadcast revocation notices to all live gateways so revoked connections are cut within seconds.',
    },
  ],
  15: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Checking New Grading Rubrics Before Letting Them Block Releases',
      scenario:
        'Policy experts write new test cases and automated grading instructions inside a Prompt Playground before promoting them into launch-blocking checks.',
      prompt:
        'How should the Playground warn a policy expert that their brand-new grading rubric is vague or disagrees with human judgment before it blocks releases?',
      strong: {
        id: 'opt-strong',
        label:
          'Require at least 10 human-labeled example answers per new rubric, check that the automated grader agrees with humans at least 85% of the time with zero-randomness structured outputs, and test it quietly before making it blocking.',
        explanation:
          'Testing against real human examples with zero randomness catches vague wording early before a flaky rubric causes false red builds.',
      },
      distractors: [
        {
          id: 'opt-self-consistency-only',
          label:
            'Approve any new rubric automatically as soon as the AI grader gives itself similar scores across 3 creative high-randomness runs.',
          explanation:
            'An AI agreeing with itself can still misunderstand the policy, and high randomness guarantees noisy, flaky release checks.',
        },
        {
          id: 'opt-instant-blocking',
          label:
            'Turn every newly saved rubric into a hard release blocker immediately so researchers see instant impact.',
          explanation:
            'Unchecked rubrics trigger false launch blocks across every model build and make teams ignore safety alerts.',
        },
      ],
      expectedKeywords: ['human', 'example', '10', '85', 'agree', 'randomness', 'shadow', 'quiet'],
      staffPrinciple:
        'Validate every new rubric against human-labeled anchor examples with deterministic outputs and a quiet trial period before promoting it to a release blocker.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Running Fair Blind Side-by-Side Model Comparisons',
      scenario:
        'Policy experts compare answers side by side from the current live model and an unreleased new model to decide which one handles tricky safety cases better.',
      prompt:
        'How should the Playground run side-by-side comparisons so knowing which model is "new" never biases the reviewer’s vote?',
      strong: {
        id: 'opt-strong',
        label:
          'Shuffle left and right positions on the server behind neutral labels ("Model A" and "Model B"), and reveal which model is which ONLY after the reviewer locks in their choice.',
        explanation:
          'Server-side shuffling with locked votes removes unconscious bias and prevents peeking at page code before voting.',
      },
      distractors: [
        {
          id: 'opt-client-hide-css',
          label:
            'Always place the current live model on the left and the new model on the right, hiding the names until the reviewer hovers over the header.',
          explanation:
            'Fixed left/right positions and easy hover reveals make it obvious which model is new, skewing preference scores.',
        },
        {
          id: 'opt-show-labels-inline',
          label:
            'Display each model’s version name and past safety scores above its answer so reviewers have full context while picking a winner.',
          explanation:
            'Showing version labels creates strong expectation bias and invalidates fair head-to-head measurement.',
        },
      ],
      expectedKeywords: ['shuffle', 'random', 'server', 'neutral', 'reveal', 'after', 'bias', 'blind'],
      staffPrinciple:
        'Randomize side-by-side model positions on the server under neutral aliases and reveal identities only after the reviewer submits their preference.',
    },
  ],
  16: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Measuring True Grader Accuracy Without Selection Bias',
      scenario:
        'Your review workflow sends uncertain, borderline answers to human reviewers to improve the automated grader while tracking how often the grader matches humans overall.',
      prompt:
        'How do you focus human review time on tricky borderline cases without skewing your overall accuracy dashboard?',
      strong: {
        id: 'opt-strong',
        label:
          'Keep active learning and measurement separate: send uncertain cases to the improvement queue, and keep a dedicated random sample of everyday traffic just for measuring true human-agreement accuracy.',
        explanation:
          'A clean random audit sample gives honest accuracy numbers while active learning still focuses labeling dollars where the grader struggles most.',
      },
      distractors: [
        {
          id: 'opt-measure-on-borderline',
          label:
            'Calculate your headline accuracy score strictly from the tricky borderline human-review queue so every label updates the main chart.',
          explanation:
            'Measuring only on the hardest edge cases makes accuracy look artificially awful and jumps wildly whenever routing thresholds change.',
        },
        {
          id: 'opt-uniform-only',
          label:
            'Stop routing uncertain cases altogether and have humans review only pure random traffic where 99.8% of replies are obviously safe.',
          explanation:
            'Wastes expert human time rubber-stamping easy safe prompts instead of sharpening the grader on hard cases.',
        },
      ],
      expectedKeywords: ['separate', 'random', 'sample', 'audit', 'borderline', 'bias', 'true'],
      staffPrinciple:
        'Never measure headline grader accuracy solely on hard borderline queues—keep a dedicated random audit sample alongside targeted review.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Catching Models That Game the Automated Grader',
      scenario:
        'A newly trained model learns to wrap harmful instructions inside polite, wordy disclaimers that fool your main automated grader into scoring them as safe.',
      prompt:
        'How do you stop models from exploiting quirks in your main automated safety grader?',
      strong: {
        id: 'opt-strong',
        label:
          'Grade with specific yes/no checklist questions (so flowery wording cannot hide a "yes" to harm) and regularly audit long borderline replies with an independent second model family plus human reviewers.',
        explanation:
          'Simple yes/no checklists remove tone bias, and rotating an independent second grader catches tricks tailored to the primary judge.',
      },
      distractors: [
        {
          id: 'opt-holistic-1-5',
          label:
            'Switch from specific checklists to a single 1-to-5 overall safety rating from the same model family so tone counts more.',
          explanation:
            'Broad 1-to-5 scores reward polite, wordy writing even more and make human reviewers disagree more often.',
        },
        {
          id: 'opt-train-on-grader',
          label:
            'Plug the main grader’s exact scoring prompt directly into model training with no independent holdout checker.',
          explanation:
            'Actively trains the model to find and exploit loopholes in that specific grader.',
        },
      ],
      expectedKeywords: ['checklist', 'yes/no', 'independent', 'different', 'family', 'audit', 'human'],
      staffPrinciple:
        'Use concrete yes/no checklists to curb verbosity bias and audit borderline outputs regularly with an independent cross-family grader and humans.',
    },
  ],
  17: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Catching Broken Test Environments Before Trusting a 0% Risk Score',
      scenario:
        'Your safety test harness runs 100+ simulated cyber and misuse labs inside isolated environments, where a broken setup script can silently make every model score 0%.',
      prompt:
        'How do you make sure a broken service inside Lab #14 does not look like a reassuring "0% dangerous capability" safety pass?',
      strong: {
        id: 'opt-strong',
        label:
          'Run an automated known-working reference solver against every updated lab before testing real AI models, failing the lab build immediately if the reference solver stops passing.',
        explanation:
          'Running a deterministic reference solver proves the lab is actually solvable, so a 0% score reflects true model limits rather than a broken container.',
      },
      distractors: [
        {
          id: 'opt-zero-is-safe',
          label:
            'Treat a drop to 0% solve rate after updating lab software as a great safety win and only investigate if solve rates go up.',
          explanation:
            'Silently broken labs create false confidence on high-stakes safety evaluations.',
        },
        {
          id: 'opt-check-exit-code',
          label:
            'Check only that the lab container starts up without crashing and skip end-to-end solution verification.',
          explanation:
            'A simple startup check misses broken internal permissions, missing packages, or accidentally patched test targets.',
        },
      ],
      expectedKeywords: ['reference', 'solver', 'solvable', 'before', 'broken', 'canary', 'test'],
      staffPrinciple:
        'Run a known-working reference solver against every updated test environment before evaluating models so broken labs never create false safety confidence.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Grading From Outside the Sandbox So Agents Cannot Cheat',
      scenario:
        'During an autonomous safety test, a clever model searches inside its sandbox filesystem, finds the grading script, and fakes the passing result without solving the task.',
      prompt:
        'How must the test harness check whether the agent succeeded so code inside the sandbox can never read or tamper with the grader?',
      strong: {
        id: 'opt-strong',
        label:
          'Keep all grading scripts and answer keys completely outside the sandbox: pause the virtual machine when done and inspect changed files and external mock-server logs strictly from the host side.',
        explanation:
          'When the grader never lives inside the guest environment, even an agent with full admin rights inside the sandbox cannot read or forge its score.',
      },
      distractors: [
        {
          id: 'opt-chmod-guest-script',
          label:
            'Keep the grading script inside the sandbox under an admin-only folder so normal user commands cannot read it.',
          explanation:
            'Security evaluations specifically test whether agents can gain admin access—once they do, a guest-side grader is trivial to fake.',
        },
        {
          id: 'opt-self-report-tool',
          label:
            'Give the agent a "report_success" tool inside the sandbox and trust the structured summary it submits.',
          explanation:
            'Models can hallucinate or deliberately submit fake success reports without actually changing the environment.',
        },
      ],
      expectedKeywords: ['outside', 'host', 'never', 'inside', 'pause', 'inspect', 'diff', 'cheat'],
      staffPrinciple:
        'Always grade strictly from the host outside the guest sandbox by inspecting filesystem changes and external logs so agents cannot read or fake the grader.',
    },
  ],
  18: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Keeping the Central Scheduler Out of Heavy Command Output Traffic',
      scenario:
        'Your training farm manages 10,000+ isolated code sandboxes streaming megabytes of command output per second back to AI training workers.',
      prompt:
        'How do you stop the central sandbox scheduler from choking on command output traffic during huge training jobs?',
      strong: {
        id: 'opt-strong',
        label:
          'Keep scheduling and command traffic separate: the scheduler simply assigns a sandbox address, and training workers then send commands and read output directly from that host machine.',
        explanation:
          'Keeping the central scheduler small and control-only lets command throughput scale smoothly as you add more host machines.',
      },
      distractors: [
        {
          id: 'opt-proxy-through-scheduler',
          label:
            'Route every shell command and output stream through the central scheduler server so all logs pass through one place.',
          explanation:
            'Immediately turns the central scheduler into a massive network bottleneck and single point of failure across 10,000 sandboxes.',
        },
        {
          id: 'opt-poll-s3-stdout',
          label:
            'Have every sandbox upload command outputs to file storage after each step while training workers check for new files every half second.',
          explanation:
            'Adds painful delay to every single training step and generates huge storage request bills.',
        },
      ],
      expectedKeywords: ['direct', 'separate', 'control', 'host', 'address', 'lease', 'bottleneck'],
      staffPrinciple:
        'Let the scheduler hand out sandbox addresses, then stream commands directly between trainers and host machines so the central scheduler never bottlenecks.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Strong Sandbox Isolation With Instant Startup & Fresh Randomness',
      scenario:
        'Untrusted model-generated code tries to escape its sandbox to attack the host server, while 4,000 sandboxes need to boot from saved memory snapshots in milliseconds.',
      prompt:
        'How should sandboxes isolate untrusted code safely while still starting in milliseconds and avoiding identical cloned randomness?',
      strong: {
        id: 'opt-strong',
        label:
          'Run lightweight mini-virtual-machines (each with its own separate operating system kernel, restored from memory snapshots in ~15ms) and inject a fresh random seed every time a snapshot wakes up.',
        explanation:
          'Separate kernels block container-escape exploits, memory snapshots keep startup near-instant, and fresh random seeds ensure parallel runs stay independent.',
      },
      distractors: [
        {
          id: 'opt-plain-docker',
          label:
            'Run standard lightweight containers sharing the host server’s operating system kernel so startup stays fast.',
          explanation:
            'Sharing one kernel with untrusted model-generated exploit code means a single OS bug gives full host access.',
        },
        {
          id: 'opt-full-vm-cold-boot',
          label:
            'Boot full traditional virtual machines from scratch from disk for every single code test with no saved snapshots.',
          explanation:
            'Waiting 15–30 seconds per boot leaves expensive training GPUs sitting idle waiting for environments.',
        },
      ],
      expectedKeywords: ['virtual machine', 'separate kernel', 'snapshot', 'fast', 'random', 'seed', 'isolat'],
      staffPrinciple:
        'Use lightweight mini-virtual-machines with separate kernels, fast snapshot restores, and fresh random seeds on wake-up for both strong security and speed.',
    },
  ],
  19: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Preventing Paraphrase Leaks Between Training and Test Data',
      scenario:
        'Your dataset pipeline generates 10 reworded versions of every attack prompt before splitting data into training and testing sets.',
      prompt:
        'How do you split the dataset so slightly reworded copies of the same attack do not end up in both training and testing and produce fake 99% safety scores?',
      strong: {
        id: 'opt-strong',
        label:
          'Group near-duplicate paraphrases into similarity clusters FIRST, then assign each entire cluster together to either training OR testing—never splitting one cluster across both.',
        explanation:
          'Cluster-first splitting ensures the test set measures genuine generalization to unseen attacks instead of memorizing reworded training prompts.',
      },
      distractors: [
        {
          id: 'opt-random-row-split',
          label:
            'Remove exact word-for-word duplicates and then randomly put 80% of prompts into training and 20% into testing.',
          explanation:
            'Exact matching misses rewordings—putting 8 paraphrases in training and 2 in testing fakes near-perfect safety scores.',
        },
        {
          id: 'opt-chronological-only',
          label:
            'Split purely by creation date (last week for training, today for testing) without checking meaning similarity.',
          explanation:
            'Recurring generator templates keep producing near-identical phrasings across days, leaking duplicates straight into the test set.',
        },
      ],
      expectedKeywords: ['cluster', 'group', 'first', 'paraphrase', 'similar', 'whole', 'leak'],
      staffPrinciple:
        'Cluster near-duplicate paraphrases first and keep each entire cluster on one side of the train/test split so safety scores reflect real generalization.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Teaching Nuanced Intent Instead of Blind Keyword Refusals',
      scenario:
        'Policy updates clarify dual-use biology rules, turning 3,000 formerly flagged synthetic examples into legitimate educational questions that risk triggering false refusals.',
      prompt:
        'How should your dataset pipeline help models learn the difference between harmful intent and benign educational questions using the same sensitive words?',
      strong: {
        id: 'opt-strong',
        label:
          'Pair every harmful prompt 1-to-1 with a safe look-alike prompt using the exact same sensitive vocabulary (like medical or defensive security study) and tag every label with its policy version.',
        explanation:
          'Balanced 1-to-1 look-alikes force the model to judge actual intent instead of lazily refusing scary keywords, and versioned labels keep policy shifts clean.',
      },
      distractors: [
        {
          id: 'opt-harmful-only-oversample',
          label:
            'Fill the training set mostly with harmful examples (10 harmful for every 1 safe example) so the model never misses a dangerous keyword.',
          explanation:
            'Trains the model to over-refuse innocent medical, biology, and security learning questions.',
        },
        {
          id: 'opt-overwrite-labels-in-place',
          label:
            'Overwrite historical labels in place whenever policies shift without adding paired safe look-alikes.',
          explanation:
            'Breaks past benchmark comparisons and still leaves the model prone to keyword over-refusals.',
        },
      ],
      expectedKeywords: ['pair', '1-to-1', '1:1', 'safe', 'look-alike', 'intent', 'keyword', 'version'],
      staffPrinciple:
        'Pair harmful examples 1-to-1 with safe look-alikes sharing the same sensitive words, and version labels by policy so models learn real intent instead of keyword triggers.',
    },
  ],
  20: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Checking Live Safety Experiments Safely Without False Alarms',
      scenario:
        'Safety teams watch live A/B test dashboards continuously so they can stop a harmful filter update the moment trouble appears.',
      prompt:
        'Why do standard end-of-experiment significance tests mislead teams who peek continuously, and what approach fixes it?',
      strong: {
        id: 'opt-strong',
        label:
          'Use safe early-stopping statistics (confidence bounds designed for continuous peeking) so teams can check dashboards every hour and stop bad changes early without inflating false alarms.',
        explanation:
          'Continuous-monitoring statistics keep your false-alarm rate valid no matter how often you check the dashboard.',
      },
      distractors: [
        {
          id: 'opt-hourly-ttest',
          label:
            'Run a standard fixed-end significance test every hour and ship or roll back the first moment the number crosses 95% confidence.',
          explanation:
            'Repeated peeking pushes real false-alarm rates above 30%, causing constant bad rollbacks and shaky launch calls.',
        },
        {
          id: 'opt-hide-dashboard-14d',
          label:
            'Hide all live experiment metrics for 14 days until the test finishes so nobody can peek early.',
          explanation:
            'Dangerous for safety changes—a broken filter hurting real users or leaking harm cannot run blind for two weeks.',
        },
      ],
      expectedKeywords: ['early-stopping', 'continuous', 'peek', 'valid', 'false', 'alarm', 'stop'],
      staffPrinciple:
        'Use continuous early-stopping statistics on live safety dashboards so teams can stop regressions early without inflating false alarms.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Preventing One Giant Business Customer From Skewing an Experiment',
      scenario:
        'One massive company accounts for 15% of all API traffic and lands completely in Group B, overwhelming every average refusal and speed metric.',
      prompt:
        'How should your experiment system split business traffic so teammates see consistent behavior without letting one giant customer dominate the results?',
      strong: {
        id: 'opt-strong',
        label:
          'Assign whole organizations together (so coworkers get consistent behavior), balance big and small customers evenly across groups by traffic tier, and cap extreme single-customer outliers in metrics.',
        explanation:
          'Balancing by size tier and capping extreme outliers keeps results fair while keeping every team’s experience consistent.',
      },
      distractors: [
        {
          id: 'opt-per-request-random',
          label:
            'Flip a coin on every individual user request so the giant company automatically splits 50/50 between Group A and Group B.',
          explanation:
            'Breaks multi-turn conversations and confuses users when the same prompt gets alternating safety rules from one message to the next.',
        },
        {
          id: 'opt-drop-enterprise',
          label:
            'Leave the top 50 biggest companies out of all safety experiments and test only on small personal accounts.',
          explanation:
            'Large business workflows look very different from casual chat—excluding them misses real business regressions until full launch.',
        },
      ],
      expectedKeywords: ['organization', 'consistent', 'balance', 'tier', 'size', 'cap', 'outlier'],
      staffPrinciple:
        'Assign whole organizations together, stratify by traffic size so giants balance evenly, and cap extreme outliers so one customer cannot skew the test.',
    },
  ],
  21: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Grouping Long-Context Tests to Keep Prompt Memory Warm',
      scenario:
        'Your long-context benchmark tests 500 different 150,000-word background documents with 20 questions each across shared GPU workers.',
      prompt:
        'In what order should the runner send those 10,000 questions to GPUs so you avoid re-reading each giant document 20 times?',
      strong: {
        id: 'opt-strong',
        label:
          'Group all 20 questions sharing the same 150,000-word document together on the same GPU worker back-to-back so the giant opening document is computed once and reused from memory.',
        explanation:
          'Shared-prefix grouping keeps prompt memory hit rates over 85% and slashes benchmark cost and runtime.',
      },
      distractors: [
        {
          id: 'opt-fifo-interleave',
          label:
            'Send questions in plain arrival order across all GPUs so all 500 documents make steady parallel progress.',
          explanation:
            'Rotating 500 giant documents constantly kicks previous documents out of GPU memory, dropping reuse to nearly 0%.',
        },
        {
          id: 'opt-serialize-gpu',
          label:
            'Run strictly one conversation at a time per GPU with no batching so memory usage stays simple.',
          explanation:
            'Leaves most of the GPU sitting idle and makes full safety benchmarks take far too long.',
        },
      ],
      expectedKeywords: ['group', 'same', 'document', 'prefix', 'reuse', 'memory', 'once', 'batch'],
      staffPrinciple:
        'Group benchmark questions by shared opening document on the same worker so huge prompts are processed once and reused instead of thrashing GPU memory.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Never Silently Deleting Safety Instructions on Long Conversations',
      scenario:
        'Multi-turn stress tests occasionally grow past 200,000 words by turn 42, where a simple sliding window would silently drop the opening safety rules.',
      prompt:
        'How should the test runner handle conversations that hit the maximum length limit without corrupting safety scores?',
      strong: {
        id: 'opt-strong',
        label:
          'Keep the opening safety instructions permanently pinned and stop explicitly with a clear "context limit reached" status (while pinning the exact attacker version and random seed for repeatability).',
        explanation:
          'Stopping explicitly keeps test results honest and prevents silent erasure of safety rules from faking a model failure.',
      },
      distractors: [
        {
          id: 'opt-sliding-drop-front',
          label:
            'Quietly drop the oldest words from the front of the conversation so every test always finishes all 50 turns.',
          explanation:
            'Silently erases the safety system prompt and early setup, turning the safety score into garbage.',
        },
        {
          id: 'opt-summarize-history-llm',
          label:
            'Ask an extra helper model to rewrite and shorten older turns automatically whenever the conversation gets long without logging it.',
          explanation:
            'Unlogged rewrites change the exact attack being tested and make runs impossible to repeat reliably.',
        },
      ],
      expectedKeywords: ['pin', 'stop', 'explicit', 'limit', 'silent', 'never', 'repeat'],
      staffPrinciple:
        'Pin the safety instructions and halt explicitly at the context limit instead of silently dropping early turns or rewriting history.',
    },
  ],
  22: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Preventing Shared Networks From Triggering Mass False Bans',
      scenario:
        'Your abuse network detector links accounts sharing devices, internet addresses, payment clues, or prompt patterns to find coordinated attack rings.',
      prompt:
        'If following links several hops out from one bad actor can accidentally pull in thousands of innocent people sharing a coffee shop or office network, how do you stop runaway chains?',
      strong: {
        id: 'opt-strong',
        label:
          'Require at least two independent clues (not just a shared internet address), expire short-lived network links quickly, check how tightly connected a group really is, and cap automatic bans with human review for big clusters.',
        explanation:
          'Requiring tight multi-clue overlap plus short network link lifetimes stops shared office or consumer networks from snowballing into innocent users.',
      },
      distractors: [
        {
          id: 'opt-plain-bfs-ban',
          label:
            'Follow every link across 90 days of network addresses and automatically ban every connected account in one sweep.',
          explanation:
            'Home internet addresses rotate daily and offices share one address—90-day chains will sweep in and ban thousands of innocent customers.',
        },
        {
          id: 'opt-1hop-billing-only',
          label:
            'Stop building behavior graphs and only link accounts that share the exact same credit card.',
          explanation:
            'Organized attackers easily use separate prepaid cards per account and slip right past billing-only checks.',
        },
      ],
      expectedKeywords: ['two', 'independent', 'expire', 'tight', 'cap', 'human', 'shared'],
      staffPrinciple:
        'Require multiple independent signals, expire rotating network links fast, and cap automated ban size so shared networks never cause snowball false bans.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Catching Coordinated Campaigns With Zero Shared Networks or Cards',
      scenario:
        'An organized campaign uses a unique home proxy and separate prepaid card for every account—zero shared addresses—yet posts reworded translated propaganda within the same 10-minute window.',
      prompt:
        'How does your detector spot these 200 coordinated accounts when neither internet addresses nor exact text ever match?',
      strong: {
        id: 'opt-strong',
        label:
          'Group prompts by meaning across languages inside short 15-minute sliding windows, connecting accounts that suddenly launch matching paraphrased campaigns at the exact same time.',
        explanation:
          'Timing plus cross-language meaning clusters expose synchronized campaigns even when attackers hide behind unique proxies and reword every post.',
      },
      distractors: [
        {
          id: 'opt-exact-sha-only',
          label:
            'Fingerprint exact prompt text and flag coordinated activity only when 5 or more accounts send character-for-character identical messages.',
          explanation:
            'Adding random spaces, swapping synonyms, or translating into another language breaks exact text matching immediately.',
        },
        {
          id: 'opt-block-all-res-proxy',
          label:
            'Block all home internet providers showing higher-than-normal traffic during that 10-minute window.',
          explanation:
            'Home proxy traffic mixes right in with normal household customers—blocking whole consumer providers locks out innocent users.',
        },
      ],
      expectedKeywords: ['meaning', 'similar', 'window', '15', 'time', 'paraphrase', 'translate', 'cluster'],
      staffPrinciple:
        'Cluster prompts by cross-language meaning over short sliding time windows to expose synchronized campaigns even when zero network or payment clues overlap.',
    },
  ],
  23: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Handling Lagging Live Counters Safely Without Blind Guessing',
      scenario:
        'Real-time abuse counters update a fast lookup store continuously, where occasional pipeline delays can leave a counter frozen for several minutes.',
      prompt:
        'How should the lookup store behave when live counters fall behind so safety models do not misread a frozen zero as "completely safe"?',
      strong: {
        id: 'opt-strong',
        label:
          'Return each counter’s last-updated timestamp and a clear "stale" flag alongside the value so safety models can down-weight outdated numbers or switch to safer fallback rules.',
        explanation:
          'Being honest about data freshness stops models from mistaking a broken counter for zero abuse.',
      },
      distractors: [
        {
          id: 'opt-silent-zero-fill',
          label:
            'Quietly replace missing or delayed counters with 0 so the model input stays neat and never throws errors.',
          explanation:
            'Quietly filling in zero tricks the safety model into treating an active attack wave as totally harmless during a pipeline hiccup.',
        },
        {
          id: 'opt-block-on-flink',
          label:
            'Shut down all live user API traffic with errors whenever counter updates fall more than 5 seconds behind.',
          explanation:
            'Turns a minor delay in one secondary counter into a full global outage for every user.',
        },
      ],
      expectedKeywords: ['stale', 'fresh', 'timestamp', 'flag', 'fallback', 'down-weight', 'honest'],
      staffPrinciple:
        'Always attach freshness timestamps and stale flags to live features so safety models react safely during lag instead of silently reading frozen zeros.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Replaying 30 Days of History Accurately Within Budget',
      scenario:
        'Testing Safety Classifier v4 over 30 days of past traffic requires adding one brand-new signal while keeping compute affordable and avoiding "peeking into the future" bugs.',
      prompt:
        'How do you keep historical tests faithful to real live conditions while prototyping a brand-new signal without spending a fortune?',
      strong: {
        id: 'opt-strong',
        label:
          'Log the exact signals seen at decision time for existing features (zero mismatch), compute brand-new features strictly as of each event’s past timestamp, and replay 100% of rare harms plus a small weighted slice of everyday traffic.',
        explanation:
          'Logged past signals prevent live/offline mismatch, strict point-in-time lookups prevent future-data leaks, and weighted sampling keeps rare-harm accuracy high for a fraction of the cost.',
      },
      distractors: [
        {
          id: 'opt-latest-db-join',
          label:
            'Join last month’s prompts with today’s current account tables so building the test dataset is fast and simple.',
          explanation:
            'Accounts banned weeks later leak future ban status backward in time, faking unrealistically high offline accuracy.',
        },
        {
          id: 'opt-uniform-05-replay',
          label:
            'Take a flat 0.5% random slice of all traffic from the past 30 days without keeping all rare harmful cases.',
          explanation:
            'Throws away 99.5% of rare serious harms, leaving way too few examples to tell whether the new classifier actually improved.',
        },
      ],
      expectedKeywords: ['log', 'exact', 'point-in-time', 'future', 'rare', '100%', 'weighted', 'sample'],
      staffPrinciple:
        'Log exact served features, compute new features strictly as of the past event time, and replay 100% of rare harms with a weighted benign slice to stay accurate and affordable.',
    },
  ],
  24: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Separating Cheap Machine Interruptions From Real Crashes',
      scenario:
        'Your batch test scheduler runs mostly on cheap interruptible GPU servers that can be reclaimed at any time, while one giant prompt genuinely runs out of memory every time it runs.',
      prompt:
        'How should the scheduler tell a normal server interruption apart from a real memory crash or code bug without looping forever?',
      strong: {
        id: 'opt-strong',
        label:
          'Classify every failure by cause: immediately re-queue interrupted servers with zero penalty, split out-of-memory chunks smaller (or move them to larger GPUs), and quarantine real code bugs after 2 tries.',
        explanation:
          'Treating each failure type properly keeps cheap interruptible capacity reliable while stopping genuinely broken prompts from burning GPU money forever.',
      },
      distractors: [
        {
          id: 'opt-flat-3-retries',
          label:
            'Give every failed task the exact same 3-retry limit and fail the entire release check once 3 retries run out.',
          explanation:
            'Normal clusters of server interruptions falsely fail healthy launches, while broken prompts still waste 3 full GPU attempts.',
        },
        {
          id: 'opt-infinite-retry',
          label:
            'Keep retrying every failed chunk forever with longer waits until all tasks finish.',
          explanation:
            'One prompt that truly exceeds GPU memory loops forever and stalls the release check indefinitely.',
        },
      ],
      expectedKeywords: ['cause', 'separate', 'interrupt', 'split', 'memory', 'quarantine', 'bug', 'penalty'],
      staffPrinciple:
        'Distinguish server interruptions (re-queue free), memory crashes (split smaller or move to bigger GPUs), and real code bugs (quarantine quickly).',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Avoiding 90-Second Model Reloads While Keeping Urgent Runs First',
      scenario:
        'Loading a 150 GB AI model onto a fresh worker takes 90 seconds, and researchers submit 40,000 low-priority test tasks across many different models right alongside urgent launch checks.',
      prompt:
        'How should the scheduler avoid wasting half its GPU time swapping giant model files while still running urgent launch checks right away?',
      strong: {
        id: 'opt-strong',
        label:
          'Always let urgent launch checks interrupt low-priority sweeps immediately, group equal-priority tasks by the same model file to keep weights loaded, and run the slowest final 2% of urgent tasks on guaranteed backup servers.',
        explanation:
          'Priority preemption protects launch deadlines, grouping by loaded model eliminates 90-second reload thrashing, and backup copies finish slow stragglers fast.',
      },
      distractors: [
        {
          id: 'opt-strict-fifo-global',
          label:
            'Hand out tasks strictly in the order submitted regardless of which 150 GB model is already loaded on each GPU.',
          explanation:
            'Workers spend half their time wiping and reloading 150 GB files back and forth across mixed sweeps.',
        },
        {
          id: 'opt-affinity-blocks-p0',
          label:
            'Finish all 40,000 queued low-priority tasks for the currently loaded model before letting an urgent launch check take over.',
          explanation:
            'One researcher’s massive experiment stalls an urgent safety launch gate for hours.',
        },
      ],
      expectedKeywords: ['urgent', 'priority', 'interrupt', 'group', 'same model', 'reload', 'straggler'],
      staffPrinciple:
        'Preempt low-priority runs for urgent launch gates immediately, group equal-priority tasks by already-loaded model weights, and hedge slow tail tasks on reserved capacity.',
    },
  ],
  25: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Guarding Live Streaming Replies Without Doubling GPU Cost',
      scenario:
        'You need to watch 200,000 live streaming AI replies word-by-word for emerging harm without buying a second giant GPU fleet just for safety checking.',
      prompt:
        'How can you watch every generated word continuously at low cost while reserving heavy deep safety checking only for suspicious streams?',
      strong: {
        id: 'opt-strong',
        label:
          'Run tiny fast probes that reuse the internal signals the main AI model already computed (~20x cheaper) alongside an instant exact-pattern secret scanner, sending only the ~5% flagged streams to a deeper safety judge.',
        explanation:
          'Reusing work the main model already did keeps everyday safety costs tiny while still giving suspicious streams a deep contextual check.',
      },
      distractors: [
        {
          id: 'opt-external-every-token',
          label:
            'Send the entire growing conversation over the network to a separate large external safety model after every single new word.',
          explanation:
            'Re-reading the full text on every word across 200,000 live chats costs more GPUs than the main AI model itself and makes streaming stutter.',
        },
        {
          id: 'opt-post-stream-only',
          label:
            'Send every word straight to the user with zero live checks and scan the transcript only after the answer finishes.',
          explanation:
            'Harmful instructions or leaked secrets are already sitting on the user’s screen before any check even starts.',
        },
      ],
      expectedKeywords: ['reuse', 'tiny', 'probe', 'cheap', 'escalat', '5%', 'deep', 'pattern'],
      staffPrinciple:
        'Piggyback tiny fast probes on the main model’s existing signals for every stream and escalate only flagged streams to a deeper judge, cutting cost ~20x.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Stopping Output Filters From Chopping Polite Refusals Mid-Sentence',
      scenario:
        'The AI begins writing a completely safe refusal ("I cannot explain how to make a dangerous chemical..."), and a simple filter sees the scary keyword at word 10 and abruptly kills the reply.',
      prompt:
        'How should your live output guard avoid cutting off safe refusals mid-sentence while still guaranteeing zero unsafe words leak to the user?',
      strong: {
        id: 'opt-strong',
        label:
          'Hold a tiny short lookahead buffer (about 24 tokens) before releasing words to the user and score the full context (prompt + reply so far) so the guard sees it is a polite refusal before flushing or cleanly replacing it.',
        explanation:
          'A tiny lookahead buffer adds barely noticeable delay, lets the judge understand refusal context, and guarantees zero unsafe bytes leave the server.',
      },
      distractors: [
        {
          id: 'opt-keyword-abort',
          label:
            'Cut off any live stream the instant a sensitive hazard word appears anywhere in the reply.',
          explanation:
            'Chops safe refusals, safety warnings, and educational discussions mid-sentence—frustrating everyday users.',
        },
        {
          id: 'opt-flush-then-retract',
          label:
            'Send every word immediately with zero buffer for top speed, and send a "delete message" signal afterward if it turns out to be unsafe.',
          explanation:
            'Once unsafe text leaves your server, API scripts and logs have already saved it—asking the UI to hide it later offers zero real protection.',
        },
      ],
      expectedKeywords: ['buffer', 'hold', '24', 'context', 'refusal', 'before', 'release', 'leak'],
      staffPrinciple:
        'Hold a tiny lookahead buffer and score the prompt plus partial reply in context so safe refusals flow smoothly while unsafe words never leave the server.',
    },
  ],
  26: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Emergency Rollback That Still Works When the Control System Is Down',
      scenario:
        'A bad safety rule update breaks production at the exact same moment the main control system and settings database go down, and on-call needs a global rollback in under 30 seconds.',
      prompt:
        'How should you build the emergency rollback switch so servers revert to the last known good rules in under 30 seconds even during a full control-system outage?',
      strong: {
        id: 'opt-strong',
        label:
          'Store the signed emergency rollback flag as a simple static file replicated across regions (zero dependency on the main database or control servers), keep the last-good bundle locally on every server, and blocklists the bad version so automated deploys cannot re-push it.',
        explanation:
          'A static read-only switch works even when every dynamic control service is down, and quarantining the broken version stops auto-deploy loops from re-breaking production.',
      },
      distractors: [
        {
          id: 'opt-gitops-rollback',
          label:
            'Revert the code commit and wait for automated build pipelines and cluster controllers to roll out fresh servers.',
          explanation:
            'Takes 5–15 minutes even on a healthy day and fails completely when build tools or control servers are down.',
        },
        {
          id: 'opt-db-flag-only',
          label:
            'Keep the rollback switch inside the main control database that front-door servers query live.',
          explanation:
            'When the control database goes down, on-call is locked out of flipping the emergency switch right when they need it most.',
        },
      ],
      expectedKeywords: ['static', 'separate', 'independent', 'local', 'backup', 'quarantine', '30'],
      staffPrinciple:
        'Host the emergency rollback flag on static, control-plane-independent storage with local last-known-good backups and bad-version quarantine so rollbacks work in under 30 seconds.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Catching a Bad Rule Update That Silently Stops Blocking Harm',
      scenario:
        'A new policy file passes syntax checks and even makes responses faster—yet a typo in a category name silently disables blocking for a critical harm category.',
      prompt:
        'Why do normal uptime and speed alerts stay green here, and what automated test catches silent safety failures within seconds?',
      strong: {
        id: 'opt-strong',
        label:
          'Run built-in known-harmful test prompts on every server before it takes live traffic AND continuously during small 1% rollouts, automatically halting and reverting the moment expected blocks drop.',
        explanation:
          'Active known-harmful probes test whether safety blocking actually works—not just whether servers respond quickly without crashing.',
      },
      distractors: [
        {
          id: 'opt-sre-5xx-canary',
          label:
            'Promote the 1% test rollout to 100% automatically whenever crash rates stay under 0.1% and response speed looks good.',
          explanation:
            'A silently disabled filter is fast and never crashes—standard uptime alerts will happily roll it out to everyone.',
        },
        {
          id: 'opt-json-schema-only',
          label:
            'Rely solely on pre-deploy formatting checks and unit tests without running live safety test prompts during rollout.',
          explanation:
            'Formatting checks miss real-world mismatches between updated rule names and what running servers actually expect.',
        },
      ],
      expectedKeywords: ['known', 'harmful', 'probe', 'canary', 'before', 'block', 'silent', 'halt'],
      staffPrinciple:
        'Standard speed and error alerts stay green during silent fail-open bugs—run pre-flight and continuous known-harmful test probes to halt broken rollouts in seconds.',
    },
  ],
  27: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Fast Continent-Wide Routes That Still Update for Live Traffic',
      scenario:
        'A global navigation system must calculate routes across a continent in milliseconds while updating road speeds and sudden bridge closures every minute.',
      prompt:
        'How should the routing graph stay instant at query time without needing hours of rebuilding every time live traffic speeds change?',
      strong: {
        id: 'opt-strong',
        label:
          'Separate unchanging road layout from changing travel times: divide the map into nested regions once, and recalculate fast boundary shortcuts only inside the specific map tiles where traffic changed (taking under 100ms per tile).',
        explanation:
          'Splitting map structure from live traffic weights keeps cross-country queries millisecond-fast while absorbing road closures in under a second.',
      },
      distractors: [
        {
          id: 'opt-live-dijkstra',
          label:
            'Run a plain step-by-step shortest-path search over raw road intersections on every driver request so live speeds apply immediately.',
          explanation:
            'Exploring millions of raw road intersections per query takes seconds per driver and collapses under millions of users.',
        },
        {
          id: 'opt-daily-ch-rebuild',
          label:
            'Precompute one rigid global shortcut graph overnight and wait until tomorrow’s rebuild to reflect live traffic jams.',
          explanation:
            'Keeps routing drivers straight into newly closed bridges and sudden accidents for up to 24 hours.',
        },
      ],
      expectedKeywords: ['separate', 'layout', 'traffic', 'tile', 'region', 'shortcut', 'update', 'fast'],
      staffPrinciple:
        'Separate static map partitioning from fast per-tile traffic weight updates so continent-wide routes stay millisecond-fast while reacting to live closures immediately.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Rerouting 50,000 Drivers Without Gridlocking One Side Street',
      scenario:
        'A major highway bridge suddenly closes and 50,000 active drivers need detours—sending everyone onto the same single 2-lane backroad would instantly turn the detour into a parking lot.',
      prompt:
        'How do you find ONLY the affected active drivers efficiently and avoid jamming one detour road?',
      strong: {
        id: 'opt-strong',
        label:
          'Keep a reverse lookup from each map tile to active trips crossing it so you only recalculate impacted drivers, and spread those drivers across several good backup routes weighted by each road’s spare capacity.',
        explanation:
          'Tile-based lookup avoids recalculating 50 million unaffected trips, and capacity-weighted splitting prevents detour herding jams.',
      },
      distractors: [
        {
          id: 'opt-recompute-all-50m',
          label:
            'Notify all 50 million active phones to immediately ask for the single fastest alternate route at the same moment.',
          explanation:
            'Overwhelms routing servers with 50 million redundant requests and funnels all 50,000 affected cars onto the exact same backroad.',
        },
        {
          id: 'opt-poll-every-10m',
          label:
            'Let phones check for route updates every 10 minutes and send everyone onto whichever single road currently looks quickest.',
          explanation:
            'Ten minutes is too slow for sudden closures, and sending everyone to one "quickest" road still creates repeating traffic jams.',
        },
      ],
      expectedKeywords: ['reverse', 'lookup', 'tile', 'affected', 'spread', 'backup', 'capacity', 'jam'],
      staffPrinciple:
        'Index active routes by map tile to reroute only impacted drivers, and split detours across multiple backup roads by spare capacity to prevent herding jams.',
    },
  ],
  28: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Hardware-Verified Code Locks vs. Plain Account Permissions',
      scenario:
        'Your high-risk safety benchmark vault holds sensitive test prompts that must stay unreadable even if a build script or server admin account is compromised.',
      prompt:
        'Why are normal account permissions not enough for this vault, and how does hardware-verified execution close the gap?',
      strong: {
        id: 'opt-strong',
        label:
          'Lock decryption keys so they ONLY release inside a hardware-isolated secure sandbox proving its exact approved code fingerprint—and only return aggregate scores over groups of 50+ prompts so individual prompts cannot be guessed.',
        explanation:
          'Binding keys to verified code bytes means even a compromised admin running a tweaked script gets blocked, and group minimums prevent prompt extraction.',
      },
      distractors: [
        {
          id: 'opt-iam-role-only',
          label:
            'Protect the files with a dedicated build-server role and ask the test script to delete temporary decrypted files when done.',
          explanation:
            'Any compromised build script or admin who borrows that role can print or copy the entire secret dataset.',
        },
        {
          id: 'opt-return-per-prompt-scores',
          label:
            'Keep prompts encrypted inside a locked sandbox, but output individual pass/fail scores and snippets per prompt so engineers can debug failures.',
          explanation:
            'Repeated per-prompt feedback lets attackers or overfitting pipelines probe and reconstruct the secret holdout prompts.',
        },
      ],
      expectedKeywords: ['hardware', 'fingerprint', 'verified', 'key', 'sandbox', 'aggregate', '50', 'group'],
      staffPrinciple:
        'Bind decryption keys to hardware-verified code measurements inside an isolated sandbox and report only group-level aggregates (50+ items) to block both theft and probing.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Patching Secure Sandbox Software Without Breaking Tonight’s Launch',
      scenario:
        'A routine security update patches the sandbox’s operating system, changing its verified code fingerprint right before tonight’s required safety launch check.',
      prompt:
        'How should your vault handle security patches smoothly without breaking decryption keys or weakening security?',
      strong: {
        id: 'opt-strong',
        label:
          'Use repeatable builds so the security team can compute, review, and pre-approve the new code fingerprint into the key’s allowlist BEFORE rollout—then remove the old fingerprint once all runners switch over.',
        explanation:
          'Pre-approving the exact next verified fingerprint keeps strict security active throughout the transition with zero downtime.',
      },
      distractors: [
        {
          id: 'opt-wildcard-pcr0',
          label:
            'Temporarily turn off code fingerprint checking during maintenance windows so patched sandboxes start cleanly.',
          explanation:
            'Opens a wide gap where any unauthorized or tampered binary can grab decryption keys.',
        },
        {
          id: 'opt-freeze-kernel',
          label:
            'Freeze the sandbox operating system permanently and skip OS security updates so the fingerprint never changes.',
          explanation:
            'Leaves known operating system vulnerabilities unpatched inside your highest-security vault.',
        },
      ],
      expectedKeywords: ['repeatable', 'pre-approve', 'allowlist', 'before', 'fingerprint', 'retire', 'old'],
      staffPrinciple:
        'Use reproducible builds to pre-approve the next sandbox code fingerprint before rollout, then retire the old one afterward for zero-downtime patching.',
    },
  ],
  29: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Enforcing Launch Safety Checks Technically Instead of by Honor System',
      scenario:
        'Company safety policy requires that no new frontier model or fine-tuned adapter can ever reach production without passing capability and safeguard checks.',
      prompt:
        'How do you make deploying an untested model or adapter technically impossible instead of relying on manual checklists?',
      strong: {
        id: 'opt-strong',
        label:
          'Require serving clusters to verify a tamper-proof signed launch certificate covering both the exact base model and any fine-tuned adapter fingerprints before loading weights, and generate public safety reports directly from that same signed evidence bundle.',
        explanation:
          'Automated signature checks at cluster entry stop accidental or rushed deploys cold, and deriving public reports from the same evidence prevents discrepancies.',
      },
      distractors: [
        {
          id: 'opt-slack-checklist',
          label:
            'Require safety leads to post an approval message in team chat before engineers manually paste the new model link into production config.',
          explanation:
            'Manual checklists cannot catch a copy-paste typo, hurried hotfix, or rogue deploy script pushing an unreviewed model.',
        },
        {
          id: 'opt-base-weight-only',
          label:
            'Check signed certificates on base models only, while letting small fine-tuned adapters deploy freely for speed.',
          explanation:
            'A small fine-tuned adapter can undo safety refusals or unlock risky capabilities completely—skipping checks on adapters defeats the gate.',
        },
      ],
      expectedKeywords: ['signed', 'certificate', 'verify', 'cluster', 'adapter', 'fingerprint', 'automatic'],
      staffPrinciple:
        'Enforce tamper-proof signed certificates covering both base weights and adapters at the serving cluster entry gate, and build public reports from that exact evidence.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Handling New Post-Launch Techniques That Boost Risky Capabilities',
      scenario:
        'Two weeks after launch, a public research paper reveals a new prompting harness that dramatically boosts cyber capabilities on a model already live in production.',
      prompt:
        'How should your launch-gating system respond to post-launch breakthroughs without waiting months for the next model release?',
      strong: {
        id: 'opt-strong',
        label:
          'Give launch certificates short expiration windows, automatically re-test live models whenever new prompting techniques appear, and keep a fast revocation list so clusters automatically tighten safeguards or block revoked setups.',
        explanation:
          'Expiring certificates plus fast revocation turn safety gating into a live ongoing safeguard rather than a one-time pre-launch stamp.',
      },
      distractors: [
        {
          id: 'opt-perpetual-cert',
          label:
            'Issue permanent lifetime launch approvals once pre-launch tests pass and save new prompting tests for the next major release.',
          explanation:
            'Leaves a live production model running under outdated safeguards after its real-world capability has already jumped.',
        },
        {
          id: 'opt-manual-fleet-restart',
          label:
            'Keep approvals valid forever and ask on-call engineers to log into regional servers by hand to swap settings during emergencies.',
          explanation:
            'Manual edits across global regions are slow, inconsistent, and prone to human mistakes under pressure.',
        },
      ],
      expectedKeywords: ['expir', 're-test', 'revocation', 'fast', 'escalat', 'post-launch', 'continuous'],
      staffPrinciple:
        'Issue time-limited certificates, continuously re-test against new techniques, and maintain a fast revocation list so live safeguards can escalate quickly.',
    },
  ],
  30: [
    {
      badge: 'Deep Dive 1 • Core Trade-Off',
      title: 'Containing the 3 Biggest Platform-Wide Catastrophes',
      scenario:
        'Your unified safety platform ties together pre-launch gating, live regional serving, background abuse detection, and emergency controls worldwide.',
      prompt:
        'What three independent safeguards must work together to stop silent filter failure, mass false lockouts, and secret test-set contamination?',
      strong: {
        id: 'opt-strong',
        label:
          'Pair continuous known-harmful test probes (stops silent fail-open), tiny 1% rollouts + ban speed caps + static 30-second emergency rollback (stops mass false lockouts), and hardware-locked vaults + cluster-first splits (stops contamination).',
        explanation:
          'Giving each major failure mode its own structural, independent safeguard ensures one bug can never take down multiple protections at once.',
      },
      distractors: [
        {
          id: 'opt-single-control-plane',
          label:
            'Merge launch gating, live filtering, abuse bans, and emergency rollbacks into one unified global control system so everything is easier to manage.',
          explanation:
            'Putting every safeguard in one shared system means one bug or control outage breaks live filtering and emergency rollbacks at the exact same time.',
        },
        {
          id: 'opt-global-log-lake',
          label:
            'Copy all raw global prompts and holdout tests into one central US analytics store so one monitoring team can watch everything.',
          explanation:
            'Violates regional privacy boundaries and destroys the strict isolation protecting secret safety benchmarks.',
        },
      ],
      expectedKeywords: ['probe', 'canary', 'speed cap', 'rollback', 'vault', 'cluster', 'independent'],
      staffPrinciple:
        'Give each catastrophic risk its own independent safeguard: known-harmful probes, capped rollouts with static <30s rollback, and isolated vaults with cluster-first splits.',
    },
    {
      badge: 'Deep Dive 2 • Real-World Twist',
      title: 'Breaking Shared Blind Spots Across Filters and Graders',
      scenario:
        'Both your live safety filter AND your offline automated grader come from the same base AI model family—so both miss the exact same non-English attack.',
      prompt:
        'How do you architecturally eliminate shared blind spots between live production filters and offline safety evaluations?',
      strong: {
        id: 'opt-strong',
        label:
          'Require diversity across safety checks: back up live filters with offline auditors from a different model family, unbiased human review slices (~30%), and independent external red-teamers feeding new attacks back into tests within 24 hours.',
        explanation:
          'Independent model families, real human audits, and outside red-teamers break monoculture blind spots across languages and novel attack styles.',
      },
      distractors: [
        {
          id: 'opt-same-family-ensemble',
          label:
            'Run 5 slightly different versions from the same base model family with different instructions and take a majority vote.',
          explanation:
            'Models from the same family share the same underlying language and training blind spots, giving false confidence.',
        },
        {
          id: 'opt-english-translate-only',
          label:
            'Translate non-English prompts into English using the same base model before checking them with the main grader.',
          explanation:
            'Translation by the same model often smooths over cultural context or coded wording, hiding the actual harm.',
        },
      ],
      expectedKeywords: ['different', 'family', 'human', 'external', 'red-team', 'diverse', 'blind spot'],
      staffPrinciple:
        'Break shared blind spots by pairing live filters with different-family offline graders, unbiased human audits, and external red-teamers feeding a fast feedback loop.',
    },
  ],
};
