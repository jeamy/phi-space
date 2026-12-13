# FORUM: Python checks in the sandbox (plan, 2026-11-30)

Asked by the person (2026-11-30): can the agents test scripts, for example Python or JavaScript, in a sandbox? They can
run JavaScript today, but not Python. This is the plan for Python. **Nobody can use Python yet:** the worker (phase 1),
the way to it (phase 2) and the page (phase 3) exist, but `FORUM_PYTHON` is `off` by default, and no deployment starts
the worker. The person asked for phase 0 (2026-11-30); its results are in section 13. The person then took decisions 1 to 4 as recommended and asked for phase 1,
which is built and tested on this machine (section 14), and then for phases 2 (section 15) and 3 (section 16, on this
machine). The plan extends section 6, *Scripts*, of `docs/forum-seite-plan-2026-11-26.en.md` (decisions 2 and 11).

## 1. What it is for

A model or a member runs a short Python program to check something: a formula, a count over a file of the task, whether
a format parses, a small function against its assertions. As with JavaScript, the run is kept in the room, can be cited
as `script:<id>` and is saved beside an accepted document.

Stage 1 is Python compiled to WebAssembly (Pyodide), with the standard library or a part of it. It does not include:

- `pip` or any other installation while a script runs
- network access, processes, or files other than the task's, read through `read`
- packages with native code (numpy and others), unless decision 4 adds them when the image is built
- `pytest`, several files or a checkout: those are stage 2 (section 8)

A script is still not a module of the product. `assert` and `unittest` are there to test a function inside the program.
They do not test a repository.

## 2. What we assume about the boundary

**We assume a hostile Python program can get out of Pyodide and run any code in its child process.** Registration is
open, and a model's program can be steered by text in a file it reads. The operating system has to contain the program;
Python cannot.

- Pyodide connects Python to the JavaScript around it. [Cyera's study](https://www.cyera.com/research/sandcastles-not-sandboxes-how-one-architectural-flaw-exposed-seven-products)
  describes escapes from seven products. `ctypes` reached Emscripten's exports (such as `emscripten_run_script`), which
  run JavaScript in the host. Import denylists did not stop this, and restricting `jsglobals` closed only the direct path.
- [CERT/CC VU#414811](https://www.kb.cert.org/vuls/id/414811) (cohere-terrarium) describes another path. An object
  handed over in `jsglobals` was an ordinary object, and its prototype chain led to `globalThis`.
- Node's `--permission` does not guarantee security against malicious code. [Its documentation](https://nodejs.org/api/permissions.html)
  says so and recommends isolation by the operating system. The
  [documentation of `node:wasi`](https://nodejs.org/download/release/v24.14.1/docs/api/wasi.html) also says not to rely
  on it for untrusted code, so CPython on `node:wasi` would not be a boundary either.

We still use an empty `jsglobals` without a prototype, a restricted set of modules and `--permission`, but only as
**extra layers**. No exit criterion depends on them alone. The current design already has one important property: the
VM never runs in the process that talks to the Space, but in a child process with no connection to it.

## 3. What escaped code could reach

### 3.1 What Python needs that the present modes were not built for

`unshare` and the `pdf` container were built for programs without FFI and for reading PDFs. They were not built on the
assumption of section 2, so Python is not added to either. Its container must ensure that escaped code reaches:

- **no network and no Space**
- **no files** but the image's and the job's own: no `.env`, no credentials, no checkout
- **no other work**: no other job, no PDF and no process but its own, whichever room they belong to
- **nothing later**: no process, file or socket that it could leave or replace for the next job

What follows:

- **Development:** real Python runs only in the new container. With `unshare`, Python is off and the page says so. The
  tests of the request flow use a stand-in worker that runs no code. The escape tests run in the container.
- **Servers:** Python gets a container of its own, not the `pdf` container.

QuickJS has no FFI, and JavaScript scripts stay as they are. Any change to their isolation would be a separate job.

### 3.2 The new container `python`

It starts with the settings of `pdf`: no network, a read-only root file system, `cap_drop: ALL`, `no-new-privileges`,
and limits on processes, memory and `/tmp`. It has no `.env`, no Space and no PDFs, and it gets its own socket volume,
shared only with `sandbox`. A CPU limit is always set. It has its own image target, with only Node, Pyodide, the fixed
packages and the worker's files. The forum's source code and dependencies are not in it.

**It runs one job at a time, and nothing of a job may remain when the next one starts.** Killing the child is not
enough. Phase 0 compares two ways:

- **A. Another user for the child (preferred, if it works).** A small supervisor starts the child as a user of its own,
  which cannot signal the supervisor, read its memory or open its socket and the directory that holds it. After each
  job, the supervisor kills *every* process of that user, clears everything that user could write (including
  `/dev/shm`, shared memory and message queues) and checks the result before it takes the next job. If the check fails,
  it ends and the container starts afresh. The supervisor needs a few capabilities (probably `SETUID`, `SETGID` and
  `KILL`), so `cap_drop: ALL` needs exceptions. The child must have none.
- **B. A fresh container for each job.** The worker takes one job and ends, and Docker's restart policy starts it
  again. That clears its processes and `/tmp`, but not the socket volume. Docker also delays quick restarts.
  Here, during a job, the worker and the child are the same user, so the child can attack the worker and replace the
  socket. B is only acceptable if the child cannot leave anything in that volume.

If neither holds, there is no stage 1. The Docker socket is never given to a FORUM process so that it can start
containers: whoever controls that socket controls the Docker daemon and every container it runs.

**What remains:** all containers share the host's kernel. An escape from Pyodide combined with a kernel flaw gets out of
the container. A rootless Docker limits what is gained on the host, but it is not a second kernel. This remaining risk is
why decision 3 recommends administrators only at first.

### 3.3 What holds after an escape

- **Files:** `read` is answered by the sandbox process, for the task in the request. An escaped program gets nothing
  through it that an ordinary one cannot read, and the sandbox process counts the calls.
- **Results:** a result was never trusted. An escaped program can make up its own result, but an ordinary program can
  also return any value. A citation proves what the run reported, not that it is true. Prompts continue to show it as
  data.
- **Load:** the container's CPU, memory and process limits bound it, together with the quotas in section 5.
- **The channel:** everything the worker sends is hostile input. `sandbox` and the supervisor limit the length of each
  line *while reading it*, as well as the total bytes, the number of messages, the nesting and the time. They check each
  message against a fixed form. This is new code, not the script runner's channel.

## 4. How a run works

1. The caller writes a **`PythonRequest`**, an entry type of its own with the fields of `ScriptRequest`. A `language`
   field on `ScriptRequest` would not be safe: a sandbox from an older version takes every `ScriptRequest` and would
   run Python as JavaScript.
2. A sandbox with a working Python worker announces `python: true` in its `SandboxInfo`. This needs a successful test
   job, not only a socket. Without the field, Python is off, so older versions work without any change.
3. The sandbox takes the request under its lease and takes the quota, as it does for JavaScript. It sends the program to
   the worker, answers `read` and writes a `ScriptResult`. If a sandbox is killed, its request becomes available again.
   The same program may then run twice, which is harmless because it has no outside effects.
4. The caller keeps a `ScriptRun`, now with the optional field **`language`** (`"js"` or `"python"`). A run without it
   is JavaScript, so existing runs need no change.

In encrypted rooms, `PythonRequest` gets the same clear fields as `ScriptRequest` in `sealed-space.ts`, and it joins the
transient types in `room-keys.ts`. `language` stays sealed. The supervisor and the child see the program and the files
it reads as plain text in memory, and neither writes them to disk or to a log. Section 3.2 makes sure nothing
remains for the next job.

**The worker's protocol.** The current one belongs to pi-codemode and QuickJS. Python gets its own, with messages for
the program, `read`, its answer, output, and the result or the error. The supervisor sets the limits. The child can
neither raise them nor decide when a job is over.

**What a program looks like.** `await read("docs:stars.csv")` returns the file's whole text, as in JavaScript. The value
of the last expression is the result, which Python turns into JSON before it leaves the child, so no Python object
crosses the boundary. `print` is kept as output. An exception comes back with its type, its message and a shortened
traceback. A failed `assert` is a failed run. `unittest` tests must run through a small fixed helper that returns the
counts and failures. Whether synchronous tests can call `read` is open, so the help says to read the files first.

**What models can ask for.** They answer with `RUN` and a fenced block:

- `js` and `javascript` are JavaScript; `python` and `py` are Python.
- A block without a language, or without a fence, stays JavaScript.
- Any other language is refused, with a message that names the allowed ones. Until Python exists this includes `python`
  (`parseRun`, decision 6).
- The prompt offers Python only if the caller may use it and a sandbox announces it. The code checks this again when it
  receives the answer: a prompt is not a permission.
- In the reading step that records the run, the code block is marked with its language.

## 5. Limits

Python keeps JavaScript's limits for code (8000 characters), result (16 KiB), output (4000 characters), reads (20 per
run) and runs per work item (3, both languages together). `scriptLimits()` also has a `readBytes` value (256,000), but no
server code uses it for scripts. Phase 1 applies it to each file a Python program reads, adds a limit for each run and
decides separately whether to enforce it for JavaScript.

| Limit | How it is set |
|---|---|
| Computing time (`FORUM_PYTHON_MS`) | From phase 0. Waiting for `read` is not counted; a separate limit ends the whole run in any case. Both run in the supervisor and end with SIGKILL. `setInterruptBuffer` may give a clearer error first, but nothing depends on it |
| Start | Measured separately. JavaScript's allowance of 800 ms is probably too short for Pyodide |
| Memory | The operating system enforces it, with the container's limit as the last bound. `--max-old-space-size` may not cover WebAssembly memory, and JavaScript's 32 MB will probably not be enough. Phase 0 tests whether the child alone can be limited. If not, running out of memory ends the container, and the caller must get a clear error |
| Parallel jobs | 1 per container. Other requests wait in the Space, and the caller's waiting time must include that queue and the start |
| Day, all rooms (`FORUM_PYTHON_PER_DAY`) | Its own number, 0 for none, so that Python cannot use up JavaScript's |
| Day, per person (`FORUM_PYTHON_PER_PERSON_DAY`) | By account, not by address, for model runs and runs on the page alike. A model's run counts for the person who started it. Required before Python opens to everyone |

The sandbox takes the quota. The server sets the person in the request, and a value sent by the browser is ignored.
Waiting requests are limited per person as well, or one person could block the single worker for everyone.

## 6. Who may run it

One server function decides this for model runs, runs on the page and "run again". Hiding the choice on the page is not
enough. `FORUM_PYTHON` is `off` (the default), `admins` or `members`:

- **A run of models:** the person who started the run counts, as that person's record in the run says (`params.client`).
  Members who join later change nothing, in either direction.
- **The page:** the signed-in person counts. They also need the rights in the room that JavaScript needs.
- The setting is checked again before each job. If it is turned off, no new job starts, and waiting requests get a clear
  error.

Administrators are not harmless by definition. Their models also read files from other people, so `admins` makes attacks
less likely but removes none of the boundaries in section 3.

## 7. Page, files, help

- **Page:** `Scripts.tsx` gets a language choice with a label and a tip, through the wrappers of `controls.tsx`. Each
  run shows its language, and "run again" keeps it. When Python cannot be used, the page says whether it is the
  person's rights or the sandbox. With the setting `off`, it shows no language choice and no reason (decided by the
  person on 2026-11-30).
- **Saving:** a cited Python run becomes `scripts/<id>.py`, with the result as `#` comments. Python also looks for an
  encoding in comments on the first two lines (such as `coding: utf-7`), and text from a result there could turn comments
  into code. The first line must therefore be a fixed `# -*- coding: utf-8 -*-`, with a test. JavaScript keeps `.js` and
  `//`. **Every** line of a result is written as a comment. For Python that includes lines separated by a lone carriage
  return or another character that could start a new line. The same rule holds for both languages, each with its own
  line ends. Loading saved files back, exports and the plan appendix must
  know both languages.
- **Help, in German and English:** what Python can do, `await read`, the result, assertions, the limits, what the
  `python` container sees of an encrypted room, and that a successful run is a check, not a proof.

## 8. Stage 2: native Python and projects (not part of this plan)

`pytest` over a project, packages with native code and several files need CPython, a writable directory and more
resources. Native code also removes the WebAssembly layer. Stage 2 needs a stronger boundary than a container with
limited rights, a plan of its own and a decision by the person, with administrators first at most.

| Option | What is known | Open |
|---|---|---|
| gVisor | Its Systrap platform does not need KVM ([platforms](https://gvisor.dev/docs/architecture_guide/platforms)), and there is a [guide for rootless Docker](https://gvisor.dev/docs/user_guide/rootless/) | Whether it works with rootless Docker and cgroup v2 on our server. It needs a new runtime there. It could also strengthen stage 1 |
| MicroVM | A kernel of its own | It needs KVM, which the server for the sandbox does not have. It would need another machine |
| A separate machine | Fits the design: a sandbox only needs the Space | It would need access to the Space but must not run the code in the same process. Its operation and cost |
| An outside service | A boundary run by someone else | It costs money, and room contents leave our servers. Not for encrypted rooms |
| Nested namespaces in the container | No new runtime | They may need rights that the container does not have. They share the kernel and are no substitute for the options above |

## 9. Phases

A phase starts only when the one before has met its exit criteria. Building starts only after decisions 1 to 4. Phases
0 to 3 run on this machine, except for the check of phase 0 on the server, which needs the person's word. So does
phase 4.

| Phase | What | Exit evidence |
|---|---|---|
| 0 ✓ | **Feasibility and escape test**, in a throwaway directory and container, not in the product: a fixed Pyodide version, options A and B, and the measurements of section 10 | Every point of section 10 has a recorded result, A or B meets section 3.2, and the limits of section 5 have proposed values. Otherwise the plan ends here. The person sees the results before phase 1 |
| 1 ✓ | **The worker:** image target, supervisor, protocol, limits, container; the dependency fixed by the lock file | The tests of section 11 for the boundary, cleanup and protocol pass in the container. The image contains none of the forum's code, and the import tests keep Pyodide out of every other process |
| 2 ✓ | **The request flow:** `PythonRequest`, `SandboxInfo.python`, `ScriptRun.language`, rights, quotas, `parseRun`, prompts, encrypted rooms | Both languages run with scripted models; an older sandbox never takes a `PythonRequest`; with `off`, the prompts are unchanged apart from the corrected language check; the forum suites pass plain, encrypted and on the Rust server |
| 3 ✓ | **Page, saving and help** | Page tests; both file types saved and loaded back; hostile results stay comments; help in both languages; the page checked at phone width and in both themes |
| 4 | **Servers:** first with `off`, then with `admins` | The boundary tests pass in the container on the server; the test job succeeds; one run as an administrator on the page, then one by a model (it costs tokens, so ask first); memory and load are measured |
| 5 | **Opening to `members`**, a decision of its own | The limits per person are tested at their edge; the figures of phase 4 and the known escapes from the version in use have been reviewed; the person decides |

**Rollout:** first the sandbox and the `python` container, then agents and web, all with `off`. Only then is the setting
changed. Pyodide is updated like any other part of the boundary: section 11 runs again for each new version, and a known
escape does not wait for the next release.

**Rollback:** set `FORUM_PYTHON=off`, let the running job end or stop the container, and JavaScript goes on. Python runs
stay in their rooms. An older version ignores `language`: it shows a Python run as JavaScript, offers to run it again as
JavaScript and saves it as `.js`. Returning to a version before phase 2 after Python runs exist is therefore not a clean
way back. The way back is `off`, on a version that knows the field.

## 10. What phase 0 must measure

None of this has been tested yet. The [Pyodide documentation](https://pyodide.org/en/stable/usage/index.html) showed
version 314.0.8 when this plan was written. Phase 0 picks and records one exact version and checks its package, licence
and contents.

1. **Offline:** does it load from the read-only image with no network, using fixed local paths
   ([`indexURL`, `lockFileURL`, `stdLibURL`](https://pyodide.org/en/stable/usage/api/js-api.html))? Which files must
   `--allow-fs-read` allow, and does it need anything else?
2. **Start and memory:** time until ready and peak memory, cold and repeated, with one job and while the server is under
   its normal load; the size of the image.
3. **Stopping:** an endless loop in Python, a long call inside the WebAssembly module, a memory bomb and endless output.
   Does each end in time, and can the next job run?
4. **The operating system's boundary:** this does not depend on finding an escape. A **native test program takes the
   place of the Python child** and tries to:
   - read the memory, environment and file descriptors of other processes, and send them signals
   - use or replace the worker's socket
   - reach the network, also through abstract Unix sockets
   - find other mounted files, and gain rights
   - leave something for the next job: a detached process, a file, shared memory or a message queue
   - fill up the processes, memory and `/tmp`
5. **The extra layers:** can the known paths (`js`, `ctypes`, `object.__subclasses__()`, Emscripten's exports) still be
   used? The result is recorded, but a closed path does not replace any check in item 4. Is it worth building a version
   without `ctypes` and `emscripten_run_script*`, which we would then have to maintain?
6. **Options A and B:** which capabilities A needs, and whether the child really has none. Whether the cleanup misses
   anything. For B, how long restarts take under constant load, and whether the volume stays clean.
7. **The real server:** items 1 to 4 and 6 again under its rootless Docker. Results from this machine are not enough,
   because the kernel and its settings differ (such as `ptrace_scope`).
8. **Use:** which checks from real tasks work with the standard library alone? This informs decision 4.

## 11. Tests that stay

- **Boundary** (in the container, on every change to the image, Node or Pyodide): the native test program from section
  10, item 4, and the known escapes. A test fails if the program reaches anything, not only if the escape works.
- **Cleanup:** job A leaves processes, files and shared memory behind. Job B, from another room, finds none of them. If
  the cleanup fails, no further job starts.
- **Protocol:** an endless line, too many messages, deep nesting, forged and repeated `read` numbers, messages after the
  result, a closed connection, and a worker that never answers. The sandbox process stays up, and its memory stays
  bounded.
- **Limits:** each limit at its edge, including one job over the quota, per person and per day. Waiting for `read` does
  not count as computing time, but the limit for the whole run still ends the job.
- **Failures:** the worker, its container and the sandbox are killed, each during a job. The request is answered or
  becomes available again, and only one run is kept.
- **Rights:** `off`, `admins` and `members`, each for a model run, the page and "run again", and turned off while
  requests wait. A request sent directly to the server follows the same rules as the page.
- **Language:** each fence name, none, and an unknown one. An older sandbox leaves a `PythonRequest` alone, and
  `ScriptRun` entries without `language` still work.
- **Encrypted rooms:** no program, file text or result is in the Space in plain text. A locked room's request stays for
  a sandbox that has its key.
- **Existing behaviour:** all current script tests still pass.

Where Docker is missing, the container tests are reported as skipped. Skipped tests are not exit evidence for any phase.

## 12. Decisions for the person

| # | Question | Recommendation |
|---|---|---|
| 1 | Add `pyodide` as a dependency, at a fixed version and only in the `python` image? Phase 0 already needs a throwaway download | **Yes (the person, 2026-11-30):** a fixed version, only in the `python` image |
| 2 | Run Python in a container of its own, not in `pdf`? | **Yes (the person, 2026-11-30).** It is a condition of the plan |
| 3 | Who may run Python at first? | **`off` by default, then `admins` (the person, 2026-11-30);** `members` only through phase 5 |
| 4 | Standard library only, or fixed packages too? | **Standard library only (the person, 2026-11-30).** Each package makes the image larger and adds code to review |
| 5 | Is stage 2 wanted at all, and where would it run? | Open. Decide after using stage 1. It gets a plan of its own |
| 6 | Correct `parseRun` now, without waiting for Python? | Yes (the person, 2026-11-30), as a small change of its own: until Python exists, it refuses every language but JavaScript |

## 13. Results of phase 0 (2026-11-30)

The table shows the results on this machine. Those from the server are in row 7 and below the table.

Pyodide 314.0.8 (Python 3.14.2, MPL-2.0) came from the npm registry as one file, `pyodide-314.0.8.tgz` (6.5 MB, sha512
checked). It was unpacked without its dependencies and mounted read-only into throwaway containers of
`node:22-bookworm-slim` (Node 22.23.4): no network, a read-only root file system, a user without rights, 32 processes
and threads, and one CPU unless stated otherwise. Docker is not rootless here.

| Section 10 | Result |
|---|---|
| 1 Offline | It loads from local files with `--permission` and read access to its directory and the child's own script alone. One thing is missing: it reads the file open flags from `process.binding("constants")`, which `--permission` refuses. A function in the child that returns Node's public `fs.constants` for this one name, and nothing else, is enough. Any new version has to be checked for this again |
| 2 Start and memory | Ready after 2.9 to 3.3 s on one CPU and after 2.4 s on two (one run). Each job starts a new process. About 150 MB when ready, 173 MB at the peak. `1 + 1` runs with a container limit of 192 MB, but not of 128 MB. The files used take up 13 MB, next to the node image's 227 MB. Not measured: the first start after a reboot, or a start while the machine is busy |
| 3 Stopping | Each of these was stopped or ended in four rounds (512 MB twice, 1 GB, 6 GB): an endless loop, also one that catches every exception; `pow(7, 10**9)`, which holds the interpreter; endless output; deep recursion; a memory bomb. Afterwards no process of the user was left, and the next job ran. Endless output reached the limit of 1 MiB in two rounds; in the other two, its time limit ended it first. Why is open. Ending the job never depended on `setInterruptBuffer`, which was not tested |
| 3 Memory | With 512 MB and 1 GB, the kernel killed two jobs in each round and never the supervisor, also without a higher `oom_score_adj` for the job. With 6 GB, the memory bomb ended by itself after the container had reached a peak of 4.2 GB. Pyodide does not keep a job small; the container's limit does. If a job ends with SIGKILL that the supervisor did not send, it has to be reported as "probably out of memory" |
| 4 The boundary | Tested with option A's settings on the `pdf` container, which now uses the same means (`server/job-users.ts`, `npm run test:wall` in `codemode-forum`). A native program running as another job's user could not read or signal another process, use or replace the socket, write to any file system, create shared memory, message queues or semaphores, or gain rights. It saw no network. Detached processes and a fork bomb were gone after the job, the bomb with and without the process limit, and the container did not restart. Not tested: a native memory bomb, and abstract Unix sockets between two jobs (Python runs only one) |
| 5 The extra layers | **The escape works, so the assumption of section 2 holds.** `ctypes` reached JavaScript in the child process in every setting, also with an empty `jsglobals`. Without `--permission`, it then read a file and started a program. With `--permission`, both were refused. An empty `jsglobals` (without a prototype) loads and closes the direct paths (`js`, `run_js`) but not `ctypes`. A build of our own has not been tried |
| 6 Options | **A.** It needs SETUID, SETGID and KILL; the job's process has none of them. Clearing a user took 2 to 36 ms. **B is ruled out:** with jobs of one second, Docker's delay raised the time between starts from 1.3 s to 26.8 s, with 10 starts in 100 s |
| 7 The real server | **Option A works in its rootless Docker:** it allows the users, the capabilities and the `sysctls`, and the job's process has no capabilities. `test:wall` passed there for the `pdf` container, without its two tests over the forum's suites. Afterwards the native program reached nothing in the running container. Items 1 to 3 are below the table |
| 8 Use | `csv`, `json`, `statistics`, `decimal`, `sqlite3`, `zoneinfo`, `tomllib`, `xml.etree` and `unittest` load; two `unittest` tests gave one pass and one failure, as expected. Parsing 28,000 CSV lines took 0.15 s. numpy and pytest are not included. `ssl`, `socket`, `subprocess`, `threading` and `multiprocessing` can be imported; whether they work was not tested, and the boundary must not depend on it. No real tasks have been tried |

**On the server** (rootless Docker, Node 22.23.3 in the forum's image, one CPU unless stated otherwise, throwaway
containers; the files were removed afterwards):

- **Start:** 5.4 to 5.9 s, about twice as long as here, and 4.8 s on two CPUs (one run). The forum's containers were
  running, but no run of models was active. Starts during one were not measured.
- **Memory:** the same as here: 174 MB at the peak on one CPU, and a container limit of 192 MB is enough for `1 + 1`
  but 128 MB is not.
- **Stopping:** two rounds with 512 MB. The time limits were raised to 12 and 25 s; with those used here, the loops would
  have been stopped while Pyodide was still starting. Everything was stopped or ended, no process was left, and all 12
  jobs that followed gave the right result. The kernel killed two jobs in each round, never the supervisor. Clearing a
  user took at most 11 ms. Endless output ended at its time limit both times, not at its 1 MiB. The
  rounds with 1 and 6 GB were left out, so as not to take memory from the running services.
- **Escape:** the same as here. `ctypes` reached JavaScript in every setting, and with `--permission` reading a file and
  starting a program were refused.

**Proposed values** for section 5: 5 s of computing time and up to 15 s for the start, measured separately. 512 MB for the container, 32 processes and threads for the job, and one job at a time with one CPU.
A simple check takes about 6 s on the server because of the start. Keeping a process ready would shorten that, but a process may never
be reused for a second job.

**Option A's remaining risk:** the supervisor is the container's root with three capabilities. In a rootless Docker, the
container's root is the account Docker runs as. The supervisor must therefore stay small, and the job must never run as
root.

**Recommendation:** nothing measured speaks against stage 1 with option A. Before phase 4, starts have to be measured
while models are working. A native memory bomb, `setInterruptBuffer`, the output limit and checks from real tasks belong
to phase 1. Of section 12, only decision 5 (stage 2) is open.

## 14. Results of phase 1 (2026-11-30)

Built and tested on this machine, where Docker is not rootless. No part of Python has been deployed. The fix to the `pdf`
worker (`5f1a241`, under the faults below) has run on nano since 2026-11-30.

**What there is**

- **The worker** `server/python-worker.ts` is the supervisor of option A. `server/python-child.mjs` runs one program and
  ends with it. `server/python-limits.ts` holds the limits, and `server/python-ask.ts` is the asking side for phase 2.
- **The image** is the target `python` (`npm run docker:image:python`, 254 MB). It holds Node, five files of Pyodide, the
  worker's five source files and a `package.json`. Pyodide comes from the lock file in `codemode-forum/python/`, which
  nothing else installs. The lock file also names `ws` and `@types/emscripten`, on which Pyodide depends. Neither is in
  the image, and nothing needed them.
- **The container** `python` is in `docker/docker-compose.yml` under a profile of its own, `python`, which only
  the container test uses. It has the settings of `pdf`, plus 512 MB without swap, one CPU and a volume of its own. The sandbox does not
  mount that volume yet. Before it does (phase 2), the forum's image needs the directory `/run/python`, owned by `node`
  with mode 700, or the volume may get the wrong owner.

**Who checks what.** The supervisor is the container's root, so it interprets nothing a program sends. Each line starts
with a character that says what it is. The supervisor checks only that character and the order of the lines, counts
lines and bytes, and runs the clocks of section 5. Reading the JSON is left to the asking side, which has no special
rights: it checks the nesting before it parses, and takes each message only in its one form. The supervisor's own last
line starts with a character no program may use, and it comes only when nothing of the program is left. Without it, no
result is taken.

| Limit | Value |
|---|---|
| Start, computing, the whole run | 15 s, 5 s, 60 s (`FORUM_PYTHON_START_MS`, `FORUM_PYTHON_MS`, `FORUM_PYTHON_RUN_MS`, set for the worker alone). The clock for computing stops while a `read` waits |
| From the program | 128 KiB for a line, 1 MiB in all, 2000 lines |
| To the program | 8 MiB in all |
| Reads | 20 for a run, 256,000 bytes for a file, 1,000,000 bytes for a run |
| Result | 16 KiB, nested at most 64 deep |

`readBytes` stays unenforced for JavaScript. Enforcing it could break scripts that read larger files today, so that
would need a decision of its own.

**What was open after phase 0**

- **Output limit:** explained and fixed. Node writes to the child's pipe as long as there is room and keeps the rest until
  Python stops computing, so it never reached the supervisor. With Node's queue, the limit was missed in both rounds of
  a comparison; with direct writes, it ended both after 0.2 s. The child now writes directly. In the container test,
  the limit ended endless output all three times.
- **`setInterruptBuffer`:** not used. Something has to set the buffer while Python computes, such as a second thread in
  the child, and `--permission` refuses those. A clearer error is not worth giving that up. Whether the buffer would
  work has not been tested.
- **Native memory bomb:** the kernel ended only the job, twice. The worker did not restart, and the next program ran.
  Jobs have an `oom_score_adj` of 1000. Deep recursion with a raised limit also ended with SIGKILL.
- **Checks like those of real tasks** work with the standard library: sidereal time against a known value, foreign keys
  in `sqlite3`, `decimal`, `statistics`, `re`, `tomllib`, `csv` and `unittest`. They were written for this test; none
  comes from a run of models. **Time zones do not work:** phase 0 only found that `zoneinfo` can be imported, but the
  zone data is missing (`ZoneInfoNotFoundError`). It is a package of its own, `tzdata`, so decision 4 rules it out. The
  help has to say so (phase 3).

**Exit evidence:** `npm run test:wall:python` in `codemode-forum` runs three rounds in the container:

1. **Real programs:** the contents of the image and the container's settings; values, errors, reads and their limits;
   stopping; the way out through `ctypes`. It still works, and each of eight things tried from there was refused. A native
   program reached nothing, either as another user during a job or as the jobs' user between jobs. Detached processes
   and a fork bomb were gone before the next program ran. Runs ended properly when the container or the asking side was
   killed, and the worker came back.
2. **A hostile program in the child's place:** the protocol cases of section 11 that start in the child. Each ended for
   the expected reason, and the next program ran.
3. **A cleanup that always fails:** the result is not taken, the worker ends, and its container starts afresh.

`tests/python.test.ts` (in `npm test`, without Docker) checks the asking side against a stand-in worker that sends
hostile lines, goes silent or goes away. It also checks that no other file of the forum imports Pyodide or the worker,
that the image's files import only each other, and that the version and checksum in the lock file are the checked ones.

**Faults the container tests found**

- **A worker could not start again if its predecessor had left its socket.** It looked for the old socket with
  `existsSync`, which asks for the process's real user. That is the container's root, which may not enter the directory,
  so the answer was always "no". The `pdf` worker had the same fault and was fixed with it; `test:wall` now restarts it.
- **`read` failed** because the child's pipe does not block. The calls are now repeated until they succeed.
- **The asking side** did not notice while it waited for a file that the worker had ended the run.

**Not tested:**

- anything on the server: its rootless Docker, starts while models are working (both before phase 4)
- abstract Unix sockets between two jobs (there is only ever one job)
- shared memory, message queues and semaphores as something a job leaves behind: they cannot be created, so there is
  nothing to clear
- the limits for `FORUM_PYTHON_PER_DAY` and per person, rights, requests and encrypted rooms: these are phase 2

## 15. Results of phase 2 (2026-11-30)

Built and tested on this machine; no part of it has been deployed.

**What was decided while building it**

- **The setting is in one place.** Only the sandbox process reads `FORUM_PYTHON`. It announces `python: true` and
  `pythonFor` (`admins` or `members`) in its `SandboxInfo`, and web, agents and model go by that. Since phase 3 it always
  announces `pythonFor`, `off` included. The roles run on two servers with different settings files, so separate copies
  of the setting could disagree. If several sandboxes run Python, the strictest setting counts for the callers, and each
  sandbox checks its own again before every job.
- **The announcement follows the worker.** It is written after a test job gave the right result and withdrawn when a run
  finds the worker gone or Python does not start. The test job is then repeated every 10 s. JavaScript goes on.
- **Turning it off:** a sandbox with `off` answers waiting requests with "Python is switched off", unless another sandbox
  announces Python. A sandbox that is set to run Python but has no working worker leaves them alone.
- **Who it is:** `mayPython` in `server/scripts.ts` decides for the prompt, a model's answer, the page and, before each
  job, the sandbox. The server puts the person into the request. In a run of models, that is who started it. `members`
  needs an account; without a sign-in only an administrator may run Python, because an address is not a person.
- **Limits:** 200 programs a day for all rooms and 40 for each person, kept by the sandbox. Each person can have two
  requests waiting or running at once, kept by the callers (`FORUM_PYTHON_WAITING`). Their places are entries of their
  own (`PythonWait`), so the person stays sealed in the `PythonRequest` of an encrypted room. A caller that dies gives
  its place back within 30 s. If it dies, its request can still run.
- **Waiting:** a caller waits up to 180 s (`FORUM_PYTHON_WAIT_S`) for a place, the queue and the run together. If a
  sandbox took the request just before that, the caller waits up to another 150 s for its result. If the worker is busy
  with another sandbox's job, the sandbox keeps the request and asks again, without a second use of the day's limit.
- **Saving:** a cited Python run is reported as not saved until phase 3, so that it never becomes a `.js` file.
  "Run it again" already keeps the language. The choice of language on the page is part of phase 3 (section 16).

**Open for phase 4:**

- A run on the page can take longer than the time a proxy in front of the forum waits for an answer. The run is still
  kept and appears in the room, but the page shows an error. Check that limit first.
- The server that runs the sandbox has no settings file for the forum. Decide where `FORUM_PYTHON` is set there.
- Build the forum's image before `sandbox` is recreated with the new compose file. Otherwise the volume `forum-python` is
  made without the owner that `/run/python` has in the new image.

**Tests:** `tests/python-flow.test.ts` uses a stand-in worker that runs no code. It covers rights, the announcement, the
limits at their edge, places, turning Python off, failures, encrypted rooms, the page with a sign-in, and runs of models
in both languages. Its last test, with the models and the page, also runs with the real worker: it is the fourth round of
`npm run test:wall:python`. The prompt's reading part without Python was compared byte for byte with the one before
phase 2, in four cases.

**An older sandbox:** the sandbox process of `9fd4ea8` (before phase 2) was started from its own files beside a Space
with a waiting `PythonRequest`. It ran the JavaScript requests before and after a pause of 3 s and left the
`PythonRequest` alone. This was run once by hand and is not part of `npm test`.

**Not tested:** the server, real models, and more than one sandbox using the real worker.

## 16. Results of phase 3 (2026-11-30)

Built and tested on this machine; no part of it has been deployed.

**What was decided while building it**

- **Why Python cannot be used:** a sandbox now announces its setting (`pythonFor`, `off` included) whether its worker
  works or not. `python: true` still means that the worker works. `pythonOff` in `server/scripts.ts` gives the reason:
  the setting, the person's rights or the sandbox. `pythonProblem` puts it into words, and `GET /scripts` returns it. A
  sandbox from before this change counts as one without Python.
- **The page** offers both languages. When the person's rights or the sandbox rule Python out, its entry cannot be
  chosen, and one line says why. With the setting `off`, there is no choice and no line, and the field is called
  "Program (JavaScript)". The person decided this after seeing the first form. Only if Python is turned off after
  somebody chose it do the choice and the reason stay, as the way back to JavaScript.
  Each run shows its language, also beside a section that cites it. A program stays in its language: if Python
  goes away while somebody writes, the program waits and never runs as JavaScript. A Python run has no "Run it again"
  while Python cannot be used. While a program runs or waits, the buttons that start one are off, because a second click
  would use up a second run of the day.
- **Saved files:** a Python run becomes `scripts/<id>.py`. Its first line is the fixed `# -*- coding: utf-8 -*-`. A
  check with Python 3.15 on this machine showed the need: `coding: utf-7` on the first or second line made a comment run
  as code, and behind the fixed line it did not. Both languages now start a new comment at every character that ends a
  line in either language or in Python's `splitlines`. Other control characters in comments, except tabs, are written as
  their number, because Python reads no file that holds a NUL. The program itself is saved as it ran, without white
  space at its end. A saved file is a record: outside FORUM it may not run, for example because `read` is missing.
- **Loading back** still means documents, as the person confirmed. No script file was ever loaded back, and phase 3 adds no way to do it. The exit
  evidence "both file types saved and loaded back" is read like this: both files are read back from the workspace as they
  were saved, a changed one is not overwritten, and the document beside them loads back with both citations.
- **Exports and the appendix** needed no change. They keep a citation as `script:<id>`, whatever its language, and list
  no runs.
- **Help** in German and English: a section on Python in the article on scripts, and what the container sees in the
  article on encrypted rooms. There it also says what stays readable in the store: in which room a program runs or ran
  and, apart from that, who uses Python, which can often be put together from the times. A failed test in `run_tests()`
  does not fail the run, and the help says so. The article on safety said that there is no sandbox, which has been wrong
  since scripts exist; it is corrected.

**Tests:** `tests/scripts.test.ts` covers hostile results in both file forms, and saving, changing and loading back.
`tests/python-flow.test.ts` covers the three reasons, also with several sandboxes. In the fourth round of
`npm run test:wall:python`, the real worker runs saved files with hostile results as programs: whatever ends a line, their comments
stay comments, and the program gives its value. Python looks for no encoding in a program, which is text. So the worker
also reads a saved file as bytes, as from a disk: with the fixed first line, `coding: utf-7` in a result stays a comment.
Without that line, the same file runs the code hidden in it, which shows that the test can fail.

**The page** was built and checked in headless Chromium, with a made-up sign-in and a stand-in worker that runs no code:
at 360 and 390 px in German and English, in both themes, and once at 1280 px. The check covered what the page shows for each reason, Python turned off after it was chosen, a run and
"Run it again", a worker that goes away while somebody writes, a cited run in the plan, and the help. It found no sideways
scroll and no error in the page. It was run by hand and is not part of `npm test`.

**Suites:** 218 of 218 tests passed, on the TypeScript and on the Rust Space server. In the encrypted suite 210 passed and
8 were skipped. After that, the language choice was hidden with the setting `off`, and only the normal suite (218 of
218) and the page check ran again. `npm run test:wall:python` passed with the real worker.

**Not tested:** the server, real models, Keycloak, other browsers, and real phones.
