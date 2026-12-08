# Reflection report – Programming with AI

## 1. Group information

**Group name:** G53 (solo project)

**Group members:**
- Marthe Kalland – [student ID / email]

**Date:** [DD.12.2026]

---

## 2. The development process

### 2.1 Project overview

CRM-DAM is an image library with client access and licensing for a small design agency. It has two user groups (V1):
- **Agency staff** upload photos. AI writes a title, description, alt text and keywords, and staff review them. Staff then decide who may see each image (internal only, restricted to chosen clients, or public) and whether it is free or paid.
- **Contacts at the agency's clients** find the images they are allowed to see, license them, and download a copy with no location data.

The main goal was a working "spine" through that whole flow, from upload to licensed download, built with the BMad Method and Claude Code, and with every step traceable from plan to prompt to commit.

### 2.2 Working methods

I worked alone, so "dividing the tasks" meant dividing them between me, Claude Code and its subagents. I owned the product, the scope, the design and every gate: approving plans and specs, deciding on review findings, and merging. Claude wrote the planning documents with me, using one BMad skill per step, and wrote almost all the code. Subagents did research and independent reviews. The teacher's feedback on the brief and the PRD acted as an outside reviewer.

**Tools for the work.** Git and GitHub held everything. Each story had its own branch and pull request, and CI ran the tests on every pull request. One story ran like this (V4): a script made a worktree; `bmad-build` wrote a spec, and I approved it; Claude implemented the story; review subagents read the changes, and I decided on their findings; `/wrap-up` committed the work, opened the pull request and wrote the session log; a second script waited for CI and merged.

**Traceability.** I wanted every step to leave evidence, because the process counts as much as the code. A hook logged every prompt, and another saved each transcript. Each session log has a table of what Claude suggested and whether I accepted, adjusted or rejected it. Larger choices went into a decision log, which by the end held 145 entries. Together these make a chain from a requirement in the PRD, through the prompt and conversation, to the commit, the pull request and the decision (V3).

**How I used AI.** In planning, AI was a research assistant and a sparring partner: it drafted, I decided. In the build, it was the developer, and I acted as product owner and reviewer. Up to 5 December I logged 449 AI suggestions: 293 accepted, 84 adjusted and 72 rejected. The last four days added about 300 more, with a similar share adjusted or rejected (counted roughly from the same tables).

### 2.3 Technology and tools

- **Frontend:** Next.js (App Router) with React and Designsystemet, Digdir's design system, in the Graphite theme
- **Backend:** Next.js server code in TypeScript, an own session module (D-039), ExifTool and sharp for image metadata and files
- **Database:** PostgreSQL with Drizzle ORM
- **AI in the app:** Claude Haiku 5.5 through the Anthropic API, behind a swappable provider, with a mock provider as the default so the app runs without a key
- **AI tools:** Claude Code with subagents, hooks, skills and worktrees; `bmad-loop` for unattended runs; Claude in Chrome for browser tests
- **Other tools:** the BMad Method v6, Docker Compose, Vitest, Playwright with axe accessibility scans, GitHub (pull requests, Actions), VS Code

### 2.4 Development phases

Planning ran from mid-September to 23 November, about ten weeks of short sessions alongside work. Building the core of the app took five working days, and four more went to extra stories, fixes and security checks. The split was deliberate: deciding takes far more time than doing, so if every important detail is settled first, the build is spent building.

**Phase 1: Planning**

I followed BMad's first three phases, using one skill per step and one fresh session per workflow (ch. 5.1.4, 5.2.4, 5.5.3). Each step produced a document that the next step built on:

1. **Product brief (11 September).** The teacher's feedback was my first scope correction: I narrowed v1 to the core flow (D-009).
2. **Research (October–November)** on metadata, the AI provider (D-017), a model pilot (D-021) and the law (D-024, D-025); see 4.1.
3. **PRD in three versions** (28 October, 4 November, 18 November). The third answered the teacher's feedback with an MVP, requirements linked to user journeys, and the remaining features ranked for a clear cut line. I asked Claude to "define a MVP for v1 and add features to list of priorities", noting that I had "about 130 hours" left (prompt log, 2026-11-18; D-026, D-029).
4. **UX design.** Three design rounds and a clickable prototype of every screen. Here I made most of my own decisions: header-led navigation, the Graphite theme with a separate shade for prices, explicit saving in the library, and testing the upload flow with 100-photo batches.
5. **Architecture.** Claude recommended Django with HTMX. I chose Next.js instead, because Designsystemet's components are built for React (D-038). Five independent review agents then found real holes before any code existed (D-049).
6. **Epics and stories:** 7 epics and 56 stories in tiers. A thin slice through the whole app came first, then the spine, then ranked planned and bonus stories (D-050).

The readiness check on 23 November gave the verdict CONCERNS, with nothing blocking. One concern was that the estimated ~99 hours for the spine exceeded my time budget (D-052).

I used AI in every planning step, but the decisions were mine. Of the 196 AI suggestions logged during planning, 63 (32 %) were adjusted or rejected.

**Phase 2: Building the spine**

The spine was built between 23 November and 1 December: 34 stories over five working days, each through the loop in 2.2. My role changed completely. In planning I wrote and decided. In the build I mostly approved and triaged. I followed everything in the terminal, but I rarely read the specs or the code. I chose to run the build fast so that I would at least have a working app in time, and I trusted the planning. Part 4 comes back to what that cost.

The build took roughly 30 hours of session time against ~99 hours estimated. This led to the most instructive episode of the build, on 1 December. In the afternoon, with the 30 November checkpoint passed and no decision made, I cut every ranked feature to get the README right (D-094). In the evening I asked to compare the actual hours with the estimates. The measured pace showed there was room, so I reversed the cut and committed six more stories plus an if-time list (D-096). The change went through `bmad-correct-course`, so the planning documents did not become what the book calls stale artifacts (ch. 5.5.5, 18.3). The first cut was a decision made on numbers I had not yet measured.

**Phase 3: Extra stories, an experiment and closing v1 (5–8 December)**

On 5 December Claude ran the manual test plan in the browser (Claude in Chrome) at my request. It found five bugs, which parallel subagents fixed (D-099). Eight more stories were then built story by story, as before.

On 6 December I wanted to see how a fully automated run would go. `bmad-loop` built the last six if-time stories with no human gates, on a separate branch, in about five and a half hours (D-109). Claude offered a middle way with stops for my approval, but I chose fully automatic. It went well: the review found no broken acceptance criterion, and where the plan had a gap (how a client selects images for a ZIP) the loop stopped and asked me instead of guessing (D-110). After reviewing the first story myself (D-113), I let the other five reach `main` with CI as the only gate (D-114). There was a lot to go through anyway, and I felt that reviewing later would be the same amount of work.

The last two days went to reviews and fixes: a review of `main` by 16 subagents (D-121), and a security review and penetration test that I asked for (D-133, D-144). I closed v1 on 8 December, two days before the planned freeze, to leave time for this report (D-138). v1 has 48 of the 56 stories. The other eight were cut, each with a fallback the PRD had already described (D-117).

---

## 3. Challenges and solutions

### 3.1 Technical challenges

Claude solved most technical problems before I saw them. The two below are where the *design* of the solution mattered, and where a mistake would hurt a real client.

**Challenge 1: Downloads must never reveal where a photo was taken**
- **Problem.** Photos carry hidden metadata: GPS coordinates, place names, camera serial numbers, even embedded previews of the uncropped original. A client must get none of it, and location hides in far more places than the GPS fields.
- **Solution.** The app never sends the original. It makes a copy, removes *all* metadata, and adds back only approved fields and the agency's own texts. Then it reads every field in the finished copy, and if anything looks like location data, the download fails (D-086). Details mattered: the orientation field had to be kept on purpose, or portrait photos would arrive sideways (D-046).
- **The role of AI.** AI mapped where location data hides, and that map became the app's checklist. It also showed the flip side. The first check matched field names too loosely, so a colour-profile field called "Chromaticity" counted as a "city" and safe photos were refused. The tests did not catch it. It showed up when I used the app with my own photos (issue #78), and was fixed by matching whole words (D-123). A check that fails safe is right, but it must be precise, or it blocks the work it protects.

**Challenge 2: One access rule, everywhere**
- **Problem.** Whether a client can see, buy or download an image depends on visibility, price, licence and status. The answer has to be the same in search, on the image page, in previews, in downloads and at checkout. If one page has its own version of the rule, a hidden image can leak.
- **Solution.** The rule exists once, as a single database condition that every client-facing page uses (D-042). A hidden image answers "Not found", so a client can't tell it exists. Fifteen scenarios test the rule through the real pages, and the penetration test found no leak in the running app.
- **The role of AI.** The rules came from my own planning answers. For example, a client keeps an image they have licensed even if it is later hidden, because "we cannot simply cancel what is already paid for" (prompt log, 2026-10-28). Claude turned them into code and tests, and the architecture review found a race condition where a revoked client could have regained access, before any code was written.

### 3.2 Collaboration challenges

I worked alone, so the collaboration was with Claude, the review agents and the teacher's feedback, and there were no disagreements to settle.

The hardest part was not technical. It was setting up a way of working at the start. I wasn't familiar with GitHub, and I wanted to log everything properly, so I built the machinery in 2.2 before any app code, plus a second log and worktrees for parallel stories. Some of it got in the way, and some I never used. Parallel stories usually caused merge conflicts, so I mostly stopped. Looking back, I gave a one-person project a team-sized process. It paid off for traceability, but it would have done so at half the size.

### 3.3 AI-specific challenges

Three challenges were about how the AI behaves rather than single mistakes (those are in 4.2):
- **Scope.** While we generated ideas, Claude went along with every new feature and only asked to cut them later. The teacher's feedback and a ranked cut list (D-029) held the scope, not the AI. It fits the book's point that an MVP matters more, not less, when code is cheap to produce (ch. 7.2).
- **Data leaving the machine.** Claude once claimed the database was already seeded, then started the app with the real AI provider, and 22 test photos were sent to the API. Every call was refused, so no image was processed. But the *development process* can also move data, and with photos of real people that would be a GDPR deviation. Next time I would add safeguards from the start: a separate folder for test photos, rules against sending image folders anywhere, and the mock as the only default.
- **Decisions with no one watching.** In the unattended runs, the AI made small decisions I would have made differently. An automatic fix run closed a finding (staff could deactivate their own account) as "rejected on purpose", citing a review that was itself an unattended AI session; a later review reopened it (D-118). A change I had approved, that the action log should record *what* changed, was lost on the way to `main` and dropped (D-112, D-115), and in my own review I asked for it again (DW-26). I had expected the AI to decide some details differently than I would. I accepted that in exchange for getting closer to the finish line, and none of its decisions were unacceptable. But some were not quite right, and they were only noticed later. For v1 this made little difference. In a real product, this is the price of having nobody at the gate.

---

## 4. Critical assessment of the impact of AI

### 4.1 Benefits of AI assistance

**Efficiency and productivity.** The spine took about 30 hours of session time, measured from the prompt logs, against an estimate of about 99. I treat that with caution. The estimates were Claude's own, so the comparison says as much about the estimates as about my speed. In the METR study, developers *felt* faster with AI but were measured to be slower (ch. 24.3). The safer claim is a modest one: with AI, a solo student without full-stack experience built a working, tested full-stack app in the time available.

The automated run did not make me noticeably faster. The last four days took about as much active time as the spine (roughly 28–37 hours, depending on how pauses are counted). For the six unattended stories, the build cost me almost nothing, but by my rough estimate from the session logs, the review, merging and cleanup took about 6–8 hours: about what building them story by story would have taken. The sessions overlap, so this is an estimate, not a measurement. I also switched from medium to high effort for some fixes, which may have added time. Fixing probably takes longer than the first build anyway.

What clearly saved time was letting Claude run the manual test plan in the browser. Clicking through the steps is tedious, and watching Claude do it and record the results at about ten times my speed was a real gain. I chose to trust its "pass", which I think is fine for a v1. I still used the app myself, just not the scripted steps.

Research went fastest of all. In a few sessions Claude mapped where location data hides and summarised GDPR, the EU AI Act, accessibility law and portrait rights. A model pilot of 20 photos cost about ten cents.

**Learning and understanding.** I learned less about coding than about privacy and accessibility, and to judge AI output by measuring it: the pilot showed that the model guessed place names badly, so the app looks them up itself.

**Code quality.** I can't judge the code line by line, but the process around it was strict. There are about 1,500 unit tests and 290 end-to-end tests, plus accessibility scans and fifteen access scenarios. Most of the quality came from review agents with no prior context: the architecture gate, three subagents per story, and a final review of `main` that found the client overview showing revoked licences as active.

### 4.2 Limitations and drawbacks

**Quality and reliability.** Claude made mistakes, and often it did not know it:
- **Too eager a safety check:** "Chromaticity" (3.1), which neither tests nor reviews caught.
- **Too confident:** "already seeded", and the 22 photos (3.3).
- **Wrong assumptions in planning:** package versions newer than our rule allowed, and hour estimates three times too high.
- **Fixes that need fixing:** the penetration test showed that one fix from the security review did not protect as intended, and Claude's first fix for that broke logging out. The end-to-end tests caught it before it reached `main`.

Review subagents, CI, the browser test runs and my own use of the app caught these. I reacted calmly, because I expect Claude to make mistakes and none had serious consequences. That calm depends on the stakes. With real client photos, "expect mistakes and move on" would not be good enough.

**Dependence and understanding.** Where I have no expertise, I followed Claude's recommendations. During the build I rarely read the specs or the code before approving them. I was short on time, I trusted the planning, and often I couldn't have given useful input anyway. It was also deliberate: I wanted to see what Claude can do with a thorough plan and little interference, and the unattended run took that furthest, with CI as the only gate. That was a choice to observe, not a way of making sure of quality. The book calls approving without reading "gate theater" (ch. 5.5.5), and that describes part of my build. In the spine, 37 % of build-phase suggestions were adjusted or rejected, but mostly by the review subagents, not by me, and they are the same model as the one that wrote the code.

The automated run also cost me overview. Afterwards I was a little lost about what we were actually working on. When I later left Claude tasks overnight, I deliberately told it to push and open pull requests but never merge. I prefer to stay in the loop wherever the plan has gaps.

Deciding also got harder towards the end. In planning, the decisions were about my own fields: product, design and accessibility. At the end, most were technical: which risks to accept and which findings to fix. I don't fully understand them, and I would need time to learn before I could make a strong decision. Many decision entries from those days read "Marthe's choice of Claude's recommendation". For a v1 of a school project that is fine. In a real setting I would not be comfortable with it.

**Creativity and problem solving.** Where I had my own knowledge, AI did not limit me. In design and accessibility I made the calls, and I corrected Claude's claim that a CSS-only prototype proved Designsystemet works without React. Where I had no knowledge, AI filled the space.

### 4.3 Comparison: with and without AI

Without AI I would not have built this app at all. I am a designer with simple front-end experience and a year of programming courses, and a full-stack app with login, access rules, licensing, metadata handling and about 1,800 tests was beyond me. The real comparison is not "faster or slower" but "built or not built". By hand, the result would have been far smaller, but I would have understood every line. With AI, I understand best what I specified myself: the rules, the user journeys and the design. I understand least the parts that matter most for security.

### 4.4 Overall assessment

AI was clearly a net positive. It turned a product idea and a thorough plan into a working app within a course deadline. My role changed from writing to deciding, scoping and checking, which matches the course's picture of the developer as orchestrator and "intent author" (ch. 25.2). AI moves the work rather than removing it: decisions moved into planning, checking became the main job, and automation moved it once more, from building to reviewing.

Where I had expertise, I could do that checking myself. Where I didn't, I depended on tests and on the same model reviewing itself. Security shows the limit. Neither BMad nor Claude suggested a security check; I asked for one, and then for a penetration test. Both found real issues, so a project like this is not secure out of the box. I don't fully understand all the findings, so I had to trust Claude, and for a real release that is not enough. The book puts it as keeping the human at the gates, not in the keystrokes (ch. 24.4.2). I was at most of the gates, but I could not judge all of them.

---

## 5. Ethical implications

### 5.1 Responsibility and ownership

I am responsible for this app, not Claude. An AI cannot answer for its code, so responsibility falls on whoever approves and ships it, which the course calls the accountability gap (ch. 25.1). In my case the gap is real: I approved code I had not read, let five stories merge with no human review, and accepted security findings I could not fully judge.

On ownership, I compare it to photography. I can decide every detail of a picture and ask someone else to press the button. I think whoever owns the concept and the process has authorship of the concept, the process and the idea: the scope, the design and the rules. That does not necessarily extend to the code we created together, where Claude made most of the choices. This fits the course's point that copyright protects human creative choices, not prompts alone (ch. 25.1.4). I am the photographer of the product, not of the code.

The test photos are my own, or CC0 and public domain images that Claude found (D-020). I did not check its licence choices, and CC0 covers the photographer's rights, not those of the people shown.

### 5.2 Transparency

I am in favour of being open about AI use, and this repository may be the most transparent I will ever make: every prompt is logged, every session has a transcript and a table of what I accepted, adjusted or rejected, and 399 of the 444 non-merge commits carry an AI co-author line. Hiding AI use would give a false picture of who can do what, and an examiner, employer or client would trust skills that aren't there. This report was also drafted with Claude's help, from my answers and the project logs.

### 5.3 Impact on learning and competence

This project did not train my coding much. I practised planning, scoping, specifying, judging AI output and making accessibility and privacy decisions, which I think are the skills that will matter. The risk is what the course calls the training-ground problem (ch. 25.2.3): if you never write the simple code, you can't judge the complex code. My programming courses let me follow the code's structure, but I saw the limit at security.

### 5.4 The job market

I now use Claude daily at work (7.4), so AI moves work towards designers who can plan and orchestrate. Developers will still be needed for security, privacy and legal risk. The roles that grow decide and verify; the pressure falls on entry-level jobs made of simple tasks.

### 5.5 Data security and privacy

Code, prompts, documents and test photos were all sent to Anthropic. I chose photos where no one can be recognised and stripped GPS data from my own, except the files that test location stripping. Secrets never go into prompts or logs, a script scans process files for secrets before commit, and my private reflection notes stayed local. When Claude tested the AI settings in the browser, it would not type an API key, so I entered my own.

The app is built for privacy: client copies carry no location, and the AI receives an image with no metadata. The development process was weaker, as the 22 photos showed. The agency is responsible for personal data under GDPR, which is why sending photos of real people to a US provider is the app's biggest open question. The provider can be swapped (D-021), so a model hosted in Norway is a later choice, not a rewrite.

---

## 6. Technological implications

### 6.1 Code quality and maintenance

The code is consistent, well tested and documented. Story specs, the decision log and CLAUDE.md make it maintainable, because they are the context a future AI session needs. The weak spot is people: no one on the team can read the code without AI, and debugging something Claude can't solve would need a developer. The stack choice matters too. Because I chose Next.js (D-038), login, sessions and CSRF protection were built by hand instead of coming ready-made, as in Django (D-039). That is security-critical code I cannot review myself.

### 6.2 Standards and best practice

AI followed established patterns well, but not always the right ones. The architecture first pinned package versions newer than our rule allowed, the plan left placeholders for features that were later cut (PR #109), and the hour estimates were three times too high. Each was caught by checking, not by trusting: the review gate, a cleanup pass and measuring the real hours. Validating AI suggestions is not an extra step. It is the work.

### 6.3 Future development

I expect AI to move development towards specifying and verifying. My recommendations:
1. Make the big decisions before the build, and write them down. The agent invents whatever is missing (ch. 15.1.4).
2. Plan every stage, not only the first: a PRD-like document for stage 1, the first build, and another for stage 2, the fixes and the build after. That would make unattended runs much safer.
3. Keep the AI provider swappable, so privacy can be solved later (D-021).
4. Match the process to the project.
5. Add the checks the method lacks. BMad has no security step. An AI security review and penetration test found real issues here, but a human expert should still check before a real release. The same goes for legal requirements.

---

## 7. Conclusion and learning

### 7.1 Most important lessons

1. **Make the big decisions before you build, and plan again before each new stage.** The minimum spine with ranked extras is what I am most proud of. We did need to cut scope, and the ranked list made it a choice instead of a crisis.
2. **Measure before you cut.** I cut every extra on stale numbers, then restored them the same evening once I had real hours (2.4).
3. **AI moves the work; it doesn't remove it.** My job became deciding, scoping and checking. Automation moved it once more, from building to reviewing.
4. **Automation only works with a thorough plan, including a plan for the fixes.** Without one, the time saved on building goes into reviewing and redoing things that are not quite right.
5. **Automation costs overview.** The unattended run left me a little lost about what we were actually working on.
6. **Let Claude run the scripted tests, but use the app yourself.** Claude clicking through the test plan saved hours of tedious work, but the bug no test caught ("Chromaticity") came from me using the app with my own photos.
7. **Security and legal checks don't happen unless someone asks.** BMad and Claude didn't suggest them; I did, and they found real issues.
8. **Scope is the human's job.** The AI won't hold the line for you.

### 7.2 What would I have done differently?

- **Process:** a much simpler setup and logging routine from day one, and a new planning phase after the first build, with its own PRD-like document for the next stage, instead of going straight from the build into fixes.
- **Use of AI:** read at least the acceptance criteria of each spec, add safeguards so real photos can never reach an AI service during development, and let the AI run unattended only where the plan is complete.
- **The product:** I am not fully happy with the visual design, and with more time I would refine it.

### 7.3 Recommendations to other students

- Spend the time on planning, and write the decisions down. The agent will invent anything you leave out.
- Use review agents with fresh context, but remember they are the same model.
- Let Claude click through your test plan in the browser, but use the app yourself with real data.
- Ask for a security review. No one else will.
- Treat AI estimates as guesses, and measure your real pace.
- Be open about AI use. Log your prompts. It costs little and protects you.

### 7.4 Personal reflection

**Marthe Kalland:**
Before this course I would not have built an app like this at all. I had simple front-end experience, a year of programming courses and some small projects coded with AI. Working with Claude in the terminal changed what I think I can make. I now use it every day at work: to check websites for broken links, consent banners, SEO and WCAG problems, to build prototypes, and in an internal tool that turns the week's events into social media slides, which a colleague now uses.

I did not become a full-stack developer, and I don't think that was the point. I learned to plan thoroughly, to hold a scope, to judge AI output (the model pilot was one of the most fun parts), and to look deeper into privacy and accessibility than I would have had time for otherwise. Letting the AI run on its own at the end showed me that a good plan can carry an unattended build, but that the review afterwards is still mine. I also learned where my limits are. I can own the concept, the design and the decisions, but security and code quality still need someone with expertise I don't have. For me, that is the real balance of working with AI: it lets me build much more, as long as I am honest about what I can and cannot check.

---

## 8. Appendices

- GitHub repository: https://github.com/IBE160-2026/G53-kalland
- Process documentation: `docs/process/` (prompts, transcripts, session logs, decisions)
- Reviews and tests: `docs/manual-test-plan.md`, `docs/loop-pr-review.md`, `docs/pre-freeze-review.md`, `docs/security-review.md`, `docs/security-pentest.md`
- Visuals: V1 concept overview, V2 BMad artifact flow, V3 traceability chain, V4 story loop [add the post-weekend charts]
- Screenshots of the application [to add]

---

**Word count:** approx. 5,000 (sections 2–7)
