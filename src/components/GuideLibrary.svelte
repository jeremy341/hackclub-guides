<script lang="ts">
  import type { GuideCard, Program, SectionList } from '../lib/guides';
  import Dropdown from './Dropdown.svelte';
  import Facet, { type FacetOption } from './Facet.svelte';
  import { colorFor, sortTopics } from '../lib/topics';
  import { untrack } from 'svelte';
  // Kubai line icons (https://icons.kubai.design, MIT). They move when their row or card is hovered.
  import {
    ArrowRight, ArrowUpRight, BookOpen, Bot, ChevronDown, Cpu, Cube, FlagTriangleRight, Gamepad, Globe,
    Hourglass, Live, Search, Sparkles, SquareTerminal, Users,
  } from 'kubai-icons-svelte/line';

  // One icon per topic, for the tabs and for guides that have no picture yet. A topic not listed here gets the book.
  const topicIcons: Record<string, typeof Globe> = {
    web: Globe, games: Gamepad, hardware: Cpu, cad: Cube, bots: Bot, terminal: SquareTerminal, ai: Sparkles, clubs: Users,
  };
  // Only a topic the list names gets its icon; a plain lookup would also take inherited keys such as "constructor".
  const iconFor = (t: string) => (Object.prototype.hasOwnProperty.call(topicIcons, t.toLowerCase()) ? topicIcons[t.toLowerCase()] : BookOpen);
  // Program status: on air while it runs, a finish flag once it ends, an hourglass before it starts.
  const statusOf = {
    running: { icon: Live, text: 'Running now' },
    upcoming: { icon: Hourglass, text: 'Coming soon' },
    ended: { icon: FlagTriangleRight, text: 'Ended' },
  } as const;

  let {
    guides,
    base = '/',
    fixedYsws = '',
    programs = [],
    topicSections = {},
  }: { guides: GuideCard[]; base?: string; fixedYsws?: string; programs?: Program[]; topicSections?: Record<string, SectionList> } = $props();

  // A phone shows a shorter search hint, so it isn't cut off.
  let narrow = $state(false);
  $effect(() => {
    const mq = matchMedia('(max-width: 30rem)');
    const set = () => (narrow = mq.matches);
    set();
    mq.addEventListener('change', set);
    return () => mq.removeEventListener('change', set);
  });

  const uniq = (xs: (string | undefined)[]) => [...new Set(xs.filter(Boolean) as string[])].sort();
  // The same topics as the sidebar: every topic that is some guide's main topic. A topic that is only ever
  // second (like APIs) is still searchable, but gets no tab of its own, just as it has no sidebar group.
  const topics = sortTopics(uniq(guides.map((g) => g.sectionTopic)));
  const yswsSlugs = uniq(guides.map((g) => g.ysws));
  const programName = (slug: string) => guides.find((g) => g.ysws === slug)?.yswsName ?? slug;
  // The program filter: running programs first, then coming soon, then ended. A program with no guides
  // here (Stardance kept none) is left out, since picking it would show an empty list.
  const counted = (slug: string) => guides.filter((g) => g.ysws === slug).length;
  const programGroups = programs.length
    ? [
        { label: 'Running now', items: programs.filter((p) => p.status === 'running') },
        { label: 'Coming soon', items: programs.filter((p) => p.status === 'upcoming') },
        { label: 'Ended', items: programs.filter((p) => p.status === 'ended') },
      ]
        .map((g) => ({ ...g, items: g.items.filter((p) => counted(p.slug)) }))
        .filter((g) => g.items.length)
    : [{ label: 'Programs', items: yswsSlugs.map((slug) => ({ slug, name: programName(slug) })) }];
  const levels = ['beginner', 'intermediate', 'advanced'];
  const levelName = (l?: string) => (l ? l[0].toUpperCase() + l.slice(1) : '');
  // Time filters, by the guide's lower estimate in minutes.
  const lengths: Record<string, { label: string; fits: (m: number) => boolean }> = {
    short: { label: 'Under an hour', fits: (m) => m < 60 },
    medium: { label: '1 to 3 hours', fits: (m) => m >= 60 && m <= 180 },
    long: { label: 'Longer', fits: (m) => m > 180 && m < 9999 },
  };

  const sortOptions = [
    { value: 'az', label: 'A to Z' },
    { value: 'easy', label: 'Easiest first' },
    { value: 'short', label: 'Shortest first' },
    { value: 'new', label: 'Recently checked' },
  ];

  // Guides with no level go last when sorting easiest first.
  const rank = (g: GuideCard) => (g.difficulty ? levels.indexOf(g.difficulty) : levels.length);

  let q = $state('');
  let topic = $state('');
  let searchBox: HTMLInputElement | undefined = $state();
  let language = $state('');
  let level = $state('');
  let length = $state('');
  let ysws = $state(fixedYsws);
  // A section inside the topic you're in, the same sub-groups as the sidebar: a language like "Python" under
  // Terminal, or a category like "PCB design" under Hardware (src/lib/sections.ts).
  let section = $state('');
  const sectionList = $derived(topic ? topicSections[topic] : undefined);
  // When a topic's sections are its languages, the section chips do the Language dropdown's job, so it hides.
  const byLanguage = $derived(sectionList?.kind === 'language');
  let sort = $state('az');
  // On phones the filters fold away behind one button, so the guides show sooner.
  let filtersOpen = $state(false);
  const picked = $derived(fixedYsws ? undefined : programs.find((p) => p.slug === ysws));
  // How many folded filters are set, shown on the phone's Filters button so one isn't forgotten.
  // The program dropdown stays in view, so it isn't counted.
  // A language only applies within the topic it was picked in: when the topic changes (or the link named one
  // that has no guides here) the language is cleared, so the list never shows nothing behind a stale choice.
  $effect(() => {
    if (language && byLanguage) language = '';
  });

  // Filters live in the URL, so a filtered list can be shared as a link.
  // The link is read once, when the page loads. This reads `topic` after setting it, so without untrack it
  // would run again on every topic click, read the old link and put the topic straight back to "All topics".
  $effect(() => untrack(() => {
    const p = new URLSearchParams(location.search);
    q = p.get('q') ?? '';
    const askedTopic = p.get('topic') ?? '';
    topic = topics.find((t) => t.toLowerCase() === askedTopic.toLowerCase()) ?? '';
    // "category" is the old name for a section, kept so older links still work. In a topic split by
    // language, a language link (lang=Python) picks that language's section.
    const askedSection = p.get('section') ?? p.get('category') ?? '';
    const askedLang = p.get('lang') ?? '';
    const list = topic ? topicSections[topic] : undefined;
    const known = (label: string) => !!list?.items.some((i) => i.label === label);
    section = known(askedSection) ? askedSection : list?.kind === 'language' && known(askedLang) ? askedLang : '';
    language = list?.kind === 'language' ? '' : askedLang;
    // Only a known value counts, so a mistyped link never leaves a row with nothing chosen.
    const askedLevel = (p.get('level') ?? '').toLowerCase();
    level = levels.includes(askedLevel) ? askedLevel : '';
    const askedLength = p.get('time') ?? '';
    length = askedLength in lengths ? askedLength : '';
    const askedYsws = p.get('ysws') ?? '';
    // Only a program the Program list offers counts (one that has guides), so a link never shows an empty list.
    if (!fixedYsws) ysws = programGroups.some((grp) => grp.items.some((x) => x.slug === askedYsws)) ? askedYsws : '';
    const askedSort = p.get('sort') ?? '';
    sort = ['az', 'easy', 'short', 'new'].includes(askedSort) ? askedSort : 'az';
    // "Show all" in the sidebar lands here ready to type.
    if (p.get('focus') === 'search') requestAnimationFrame(() => { searchBox?.focus({ preventScroll: true }); searchBox?.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
  }));
  $effect(() => {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (topic) p.set('topic', topic);
    if (language) p.set('lang', language);
    if (section && topic) p.set('section', section);
    if (level) p.set('level', level);
    if (length) p.set('time', length);
    if (ysws && !fixedYsws) p.set('ysws', ysws);
    if (sort !== 'az') p.set('sort', sort);
    const s = p.toString();
    history.replaceState(null, '', s ? `?${s}` : location.pathname);
    window.dispatchEvent(new Event('guides:urlchange'));
  });

  // A section only means something inside its topic, so it goes when the topic changes.
  $effect(() => {
    if (section && !sectionList?.items.some((i) => i.label === section)) section = '';
  });

  const filtering = $derived(
    !!(q.trim() || topic || section || language || level || length || (ysws && !fixedYsws) || sort !== 'az'),
  );

  // Typed words match the way the header search matches them (src/overrides/Search.astro), so its
  // "See all N matching guides" link lands on the same N: every word has to start a word somewhere in the
  // guide's title, description, topics, languages, tags or program, in any order.
  const fold = (t: string) => t.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[\s\u00a0]+/g, ' ').toLowerCase().trim();
  const wordsOf = (t: string) => fold(t).split(/[^\p{L}\p{N}+#]+/u).filter(Boolean);
  const wordsByGuide = new Map(
    guides.map((g) => [g, wordsOf([g.title, g.description, ...g.topics, ...g.languages, ...g.tags, g.yswsName ?? ''].join(' '))]),
  );
  const matches = (g: GuideCard, query: string[]) => query.every((w) => wordsByGuide.get(g)!.some((x) => x.startsWith(w)));

  type Key = 'topic' | 'section' | 'language' | 'level' | 'length' | 'ysws';
  const query = $derived(wordsOf(q));
  // Whether a guide passes every filter except the ones in `skip`. The list uses no skip; each group in the
  // filter panel skips its own filter, so its numbers say how many guides each choice would show.
  const passes = (g: GuideCard, skip: Key[] = []) =>
    (!query.length || matches(g, query)) &&
    (skip.includes('topic') || !topic || g.topics.includes(topic)) &&
    (skip.includes('section') || !section || (g.sectionTopic === topic && g.section === section)) &&
    (skip.includes('language') || !language || g.language === language) &&
    (skip.includes('level') || !level || g.difficulty === level) &&
    (skip.includes('length') || !length || lengths[length].fits(g.minutes)) &&
    (skip.includes('ysws') || !ysws || g.ysws === ysws);

  const shown = $derived.by(() => {
    const list = guides.filter((g) => passes(g));
    const order: Record<string, (a: GuideCard, b: GuideCard) => number> = {
      az: (a, b) => a.title.localeCompare(b.title),
      new: (a, b) => (b.lastChecked ?? '').localeCompare(a.lastChecked ?? ''),
      short: (a, b) => a.minutes - b.minutes,
      easy: (a, b) => rank(a) - rank(b),
    };
    return [...list].sort(order[sort] ?? order.az);
  });

  // The filter panel. Each group lists its choices with live counts, so it stays useful however many topics,
  // languages or programs there are (src/components/Facet.svelte keeps each group short).
  const without = (skip: Key[]) => guides.filter((g) => passes(g, skip));
  const topicBase = $derived(without(['topic', 'section']));
  const topicFacet = $derived<FacetOption[]>(
    topics.map((t) => ({
      value: t,
      label: t,
      color: colorFor(t),
      count: topicBase.filter((g) => g.topics.includes(t)).length,
      // The topic's sections, the same sub-groups the sidebar shows under it.
      children: topicSections[t]?.items.map((i) => ({
        value: i.label,
        label: i.label,
        count: topicBase.filter((g) => g.sectionTopic === t && g.section === i.label).length,
      })),
    })),
  );
  const languageBase = $derived(without(['language']));
  const languageFacet = $derived.by<FacetOption[]>(() => {
    const counts = new Map<string, number>();
    // Each guide counts under its main language, the same one the sidebar files it under.
    for (const g of languageBase) if (g.language) counts.set(g.language, (counts.get(g.language) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([l, n]) => ({ value: l, label: l, count: n }));
  });
  const levelBase = $derived(without(['level']));
  const levelFacet = $derived<FacetOption[]>(levels.map((l) => ({ value: l, label: levelName(l), count: levelBase.filter((g) => g.difficulty === l).length })));
  const lengthBase = $derived(without(['length']));
  const lengthFacet = $derived<FacetOption[]>(
    Object.entries(lengths).map(([k, v]) => ({ value: k, label: v.label, count: lengthBase.filter((g) => v.fits(g.minutes)).length })),
  );
  const programBase = $derived(without(['ysws']));
  const programFacet = $derived<FacetOption[]>(
    programGroups.flatMap((grp) => grp.items.map((p) => ({ value: p.slug, label: p.name, group: grp.label, count: programBase.filter((g) => g.ysws === p.slug).length }))),
  );

  // What's filtered, as chips above the list. Each one takes its filter off.
  const chips = $derived(
    [
      topic && { key: 'topic', label: topic, clear: () => { topic = ''; section = ''; } },
      section && { key: 'section', label: section, clear: () => (section = '') },
      language && { key: 'language', label: language, clear: () => (language = '') },
      level && { key: 'level', label: levelName(level), clear: () => (level = '') },
      length && { key: 'length', label: lengths[length].label, clear: () => (length = '') },
      ysws && !fixedYsws && { key: 'ysws', label: programName(ysws), clear: () => (ysws = '') },
    ].filter(Boolean) as { key: string; label: string; clear: () => void }[],
  );
  const activeFilters = $derived(chips.length);

  // The home page, before anything is filtered: three beginner guides to start with,
  // the YSWS programs, then every guide as one list with topic tabs on top.
  const starters = [...guides]
    .filter((g) => g.difficulty === 'beginner' && !g.href)
    .sort((a, b) => Number(!!b.thumbnail) - Number(!!a.thumbnail) || a.minutes - b.minutes)
    .slice(0, 3);
  // The home page shows each topic as its own row: a few guides, and a link to the whole topic.
  const PER_TOPIC = 6;
  const sections = topics.map((t) => ({
    topic: t,
    color: colorFor(t),
    count: guides.filter((g) => g.topics.includes(t)).length,
    items: guides
      .filter((g) => g.topics.includes(t))
      .sort((a, b) => a.title.localeCompare(b.title))
      .slice(0, PER_TOPIC),
  }));

  const reset = () => {
    q = '';
    topic = '';
    section = '';
    language = '';
    level = '';
    length = '';
    if (!fixedYsws) ysws = '';
    sort = 'az';
  };
  // A long list shows a page at a time; any change to the filters starts again from the top.
  const PAGE = 24;
  let limit = $state(PAGE);
  $effect(() => {
    void [q, topic, section, language, level, length, ysws, sort];
    limit = PAGE;
  });
  const visible = $derived(shown.slice(0, limit));

  const facts = (g: GuideCard) =>
    [levelName(g.difficulty), g.time].filter(Boolean);
</script>

{#snippet thumb(g: GuideCard)}
  <!-- A guide with no picture of its own shows a drawn cover in its topic's color. -->
  <img class="pic" class:drawn={!g.thumbnail} src={g.cover} alt="" loading="lazy" decoding="async" />
{/snippet}

{#snippet mark(p: NonNullable<GuideCard['program']>)}
  <span class="mark" title="A {p.name} guide">{#if p.icon}<span class="ic" style="--plate: {p.color}"><img src={p.icon} alt="" /></span>{/if}{p.name}</span>
{/snippet}

<!-- One quiet line under a guide: level, time and the program it was made for. -->
{#snippet sub(g: GuideCard, withProgram = true)}
  <span class="sub">
    {#each facts(g) as f}<span>{f}</span>{/each}
    {#if withProgram && g.program}{@render mark(g.program)}{/if}
  </span>
{/snippet}

{#snippet card(g: GuideCard)}
  <a class="card" href={g.href ?? `${base}${g.slug}/`} rel={g.href ? 'noopener' : undefined}>
    {@render thumb(g)}
    <span class="title">{g.title}{@render ext(g)}</span>
    <span class="desc">{g.description}</span>
    {@render sub(g, !fixedYsws)}
  </a>
{/snippet}

{#snippet ext(g: GuideCard)}
  {#if g.href}<span class="ext" aria-hidden="true"><ArrowUpRight size={15} strokeWidth={2.2} trigger="auto" /></span><span class="sr-only"> (opens another site)</span>{/if}
{/snippet}

<div class="library not-content" class:program={!!fixedYsws} id="guides">
  <!-- On the home page the header search (Ctrl K) does this job, so the box shows only on a program's page. -->
  {#if fixedYsws}
  <label class="search">
    <span class="sr-only">Search guides</span>
    <Search size={19} trigger="parent" />
    <input bind:this={searchBox}
      type="search"
      placeholder={fixedYsws ? 'Search these guides' : narrow ? 'Search guides' : 'Search for a macropad, a Discord bot, a game…'}
      bind:value={q}
    />
  </label>
  {/if}

  {#if !filtering && !fixedYsws}
    {#if starters.length}
      <section aria-labelledby="start-here">
        <h2 id="start-here">Never built anything? Start here</h2>
        <ul class="starters">
          {#each starters as g (g.slug)}
            <li>
              <a class="starter" href="{base}{g.slug}/">
                {@render thumb(g)}
                <span class="title">{g.title}</span>
                <span class="desc">{g.description}</span>
                {@render sub(g)}
              </a>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

  {/if}

  <section class="all" aria-labelledby="all-guides">
    <div class="all-head">
      <h2 id="all-guides">
        {#if filtering}{shown.length === 1 ? '1 guide found' : `${shown.length} guides found`}{:else if fixedYsws}{shown.length === 1 ? '1 guide' : `${shown.length} guides`}{:else}All guides{/if}
      </h2>
      {#if filtering}<button type="button" class="reset" onclick={reset}>Clear filters</button>{/if}
      <button type="button" class="filters-toggle" aria-expanded={filtersOpen} aria-controls="guide-filters" onclick={() => (filtersOpen = !filtersOpen)}>
        Filters{#if activeFilters}<span class="nf">{activeFilters}</span>{/if}
      </button>
    </div>

    <div class="layout">
      <aside class="panel" class:open={filtersOpen} id="guide-filters" aria-label="Filter guides">
        {#if !fixedYsws}
          <Facet title="Topic" options={topicFacet} bind:value={topic} bind:child={section} allLabel="All topics" allCount={topicBase.length} limit={8} />
        {/if}
        {#if languageFacet.length > 1 && !byLanguage}
          <Facet title="Language" options={languageFacet} bind:value={language} allLabel="Any language" allCount={languageBase.length} />
        {/if}
        <Facet title="Level" options={levelFacet} bind:value={level} allLabel="Any level" allCount={levelBase.length} />
        <Facet title="Time" options={lengthFacet} bind:value={length} allLabel="Any length" allCount={lengthBase.length} />
        {#if !fixedYsws && programFacet.length}
          <Facet title="Program" options={programFacet} bind:value={ysws} allLabel="All programs" allCount={programBase.length} limit={5} />
        {/if}
        <!-- On a narrow screen the panel opens above the list, so this closes it and goes to the guides. -->
        <button type="button" class="panel-done" onclick={() => { filtersOpen = false; document.getElementById('all-guides')?.scrollIntoView({ block: 'start' }); }}>
          Show {shown.length === 1 ? '1 guide' : `${shown.length} guides`}
        </button>
      </aside>

      <div class="results">
        <div class="results-bar">
          {#if chips.length}
            <ul class="chips" aria-label="Filters in use">
              {#each chips as c (c.key)}
                <li><button type="button" onclick={c.clear} aria-label="Remove {c.label}">{c.label}<span aria-hidden="true">×</span></button></li>
              {/each}
            </ul>
          {/if}
          <div class="field sort"><Dropdown bind:value={sort} options={sortOptions} label="Sort" /></div>
        </div>

    {#if picked}
      {@const st = statusOf[picked.status] ?? statusOf.ended}
      <a class="picked" href="{base}ysws/{picked.slug}/" data-status={picked.status}>
        {#if picked.icon}<span class="ic" style="--plate: {picked.color}"><img src={picked.icon} alt="" /></span>{/if}
        <span class="pn">{picked.name}</span>
        <span class="state"><st.icon size={15} strokeWidth={2.2} trigger="auto" />{st.text}</span>
        <span class="go">Program page <ArrowRight size={15} strokeWidth={2.2} trigger="parent" /></span>
      </a>
    {/if}

    {#if !filtering && !fixedYsws && sections.length > 1}
      {#each sections as s (s.topic)}
        <div class="topic-row" style="--c: {s.color}">
          <div class="topic-head">
            <h3>{s.topic} <span class="n">{s.count}</span></h3>
            <button type="button" class="see-all" onclick={() => (topic = s.topic)}>See all {s.count} <ArrowRight size={15} strokeWidth={2.2} trigger="parent" /></button>
          </div>
          <ul class="cards">
            {#each s.items as g (g.slug)}
              <li>{@render card(g)}</li>
            {/each}
          </ul>
        </div>
      {/each}
    {:else if shown.length}
      <ul class="cards">
        {#each visible as g (g.slug)}
          <li>{@render card(g)}</li>
        {/each}
      </ul>
      {#if shown.length > limit}
        <button type="button" class="more" onclick={() => (limit += PAGE)}>
          Show {Math.min(PAGE, shown.length - limit)} more <span class="n">{shown.length - limit} left</span>
          <ChevronDown size={17} strokeWidth={2.2} trigger="parent" />
        </button>
      {/if}
    {:else}
      <div class="empty">
        <p>No guide matches these filters yet.</p>
        <p><a href="{base}contribute/">Write the first one</a> or <button class="reset" onclick={reset}>clear the filters</button>.</p>
      </div>
    {/if}
      </div>
    </div>
  </section>
</div>

<style>
  .library { margin-top: 1.75rem; scroll-margin-top: 5rem; }
  .program { margin-top: 1rem; }

  /* Search: one wide pill */
  .search {
    display: flex; align-items: center; gap: 0.75rem; padding: 0 1.25rem;
    border-radius: 999px; background: var(--g-paper); border: 1.5px solid var(--g-rule-strong);
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }
  .search:hover { border-color: var(--g-muted); }
  .search:focus-within { border-color: var(--hc-red); box-shadow: 0 0 0 3px color-mix(in srgb, var(--hc-red) 18%, transparent); }
  .search :global(svg) { color: var(--g-muted); flex: none; }
  .search input { flex: 1; min-width: 0; border: 0; background: none; padding: 0.9rem 0; font: inherit; font-size: 1.0625rem; color: var(--g-ink); outline: none; }
  .search input::placeholder { color: var(--g-muted); }

  section { margin-top: 3.25rem; scroll-margin-top: 5rem; }
  h2 { margin: 0; font-size: 1.5rem; font-weight: 700; line-height: 1.2; letter-spacing: -0.01em; color: var(--g-ink); }
  .blurb { margin: 0.3rem 0 0; max-width: 42rem; color: var(--g-muted); font-size: 1rem; }

  /* Start here: just the picture and the words, no box around them */
  .starters { list-style: none; padding: 0; margin: 1.1rem 0 0; display: grid; gap: 1.5rem; grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .starters li { margin: 0; display: flex; }
  .starter { display: flex; flex-direction: column; gap: 0.3rem; width: 100%; text-decoration: none; color: inherit; }
  .starter .pic { border-radius: var(--hc-radius-lg); margin-bottom: 0.55rem; outline: 1px solid var(--g-rule); outline-offset: -1px; transition: outline-color 0.15s ease; }
  .starter:hover .pic { outline: 2px solid var(--hc-red); outline-offset: 2px; }
  .starter:hover .title { color: var(--g-red-text); }
  .starter:focus-visible { outline: 2px solid var(--hc-red); outline-offset: 4px; border-radius: var(--hc-radius-lg); }
  .starter .title { font-size: 1.15rem; }

  /* Status: an icon and a word, no coloured pill. Running gets Hack Club red's on-air mark; ended is a
     quiet finish flag; coming soon an hourglass. */
  .state { flex: none; display: inline-flex; align-items: center; gap: 0.3rem; font-size: 0.8rem; font-weight: 700; color: var(--g-muted); }
  .state :global(svg) { flex: none; }
  [data-status='running'] .state { color: var(--g-ink); }
  [data-status='running'] .state :global(svg) { color: var(--hc-red); }
  [data-status='upcoming'] .state { color: var(--g-ink); }
  [data-status='upcoming'] .state :global(svg) { color: color-mix(in srgb, var(--hc-orange) 85%, var(--g-ink)); }
  /* The program you filtered by: its icon, name and status on one line, linking to its page */
  .picked {
    display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.75rem; margin: 0.25rem 0 0.75rem; padding: 0.6rem 0.9rem;
    border: 1px solid var(--g-rule); border-radius: var(--hc-radius-md); background: var(--g-paper); color: var(--g-ink); text-decoration: none;
    transition: border-color 0.15s ease;
  }
  .picked:hover { border-color: var(--g-rule-strong); }
  .picked:focus-visible { outline: 2px solid var(--hc-red); outline-offset: 2px; }
  .picked .ic { display: grid; place-items: center; width: 1.6rem; height: 1.6rem; border-radius: 0.4rem; background: var(--plate); overflow: hidden; }
  .picked .ic img { width: 100%; height: 100%; object-fit: contain; }
  .picked .pn { font-weight: 700; }
  .picked .go { margin-left: auto; display: inline-flex; align-items: center; gap: 0.3rem; font-size: 0.875rem; font-weight: 700; color: var(--g-red-text); }
  .filters-toggle .nf {
    display: inline-grid; place-items: center; min-width: 1.2rem; height: 1.2rem; margin-left: 0.4rem; padding: 0 0.3rem;
    border-radius: 999px; background: var(--hc-red-button); color: #fff; font-size: 0.75rem; font-weight: 700;
  }

  /* Which program a guide was made for: its icon and name, in the same quiet line as the facts */
  .mark { display: inline-flex; align-items: center; gap: 0.35rem; }
  /* The icon sits on the program's own colour, so a light or see-through icon still shows */
  .mark .ic { display: grid; place-items: center; width: 1.15rem; height: 1.15rem; border-radius: 0.3rem; background: var(--plate); overflow: hidden; }
  .mark img { width: 100%; height: 100%; object-fit: contain; }

  /* Every guide */
  .program .all { margin-top: 1.5rem; }
  /* A program page already has its own Guides heading, so the count stays small there */
  .program .all-head h2 { font-size: 1rem; font-weight: 700; color: var(--g-muted); }
  .all-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.5rem 1rem; }
  .reset { font: inherit; font-size: 0.9rem; font-weight: 600; border: 0; padding: 0; background: none; color: var(--g-red-text); text-decoration: underline; text-underline-offset: 0.2em; cursor: pointer; }

  .n { font-size: 0.8rem; font-weight: 600; color: var(--g-muted); }
  /* The filter panel sits beside the list on wide screens, like a second sidebar, and stays in view while
     the list scrolls. Narrower, it folds behind the Filters button above the list. */
  .layout { margin-top: 1rem; }
  .panel { display: none; padding: 0.9rem 1rem; border: 1px solid var(--g-rule); border-radius: var(--hc-radius-lg, 1rem); margin-bottom: 1.25rem; }
  .panel.open { display: block; }
  @media (min-width: 72rem) {
    .layout { display: grid; grid-template-columns: 13.5rem minmax(0, 1fr); gap: 2rem; align-items: start; }
    .panel {
      display: block; position: sticky; top: calc(var(--sl-nav-height, 4rem) + 1rem); margin: 0; padding: 0; border: 0;
      max-height: calc(100vh - var(--sl-nav-height, 4rem) - 2rem); overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin;
    }
    .filters-toggle { display: none !important; }
  }
  .panel-done {
    display: block; width: 100%; margin-top: 0.75rem; padding: 0.7rem 1rem; border: 0; border-radius: 999px; cursor: pointer;
    background: var(--hc-red); color: #fff; font: inherit; font-size: 0.95rem; font-weight: 700;
  }
  .panel-done:focus-visible { outline: 2px solid var(--g-ink); outline-offset: 2px; }
  @media (min-width: 72rem) {
    .panel-done { display: none; }
  }
  .results-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem; margin-bottom: 1rem; }
  .results-bar .sort { margin-left: auto; }
  .chips { list-style: none; display: flex; flex-wrap: wrap; gap: 0.4rem; margin: 0; padding: 0; }
  .chips li { margin: 0; }
  .chips button {
    display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.3rem 0.5rem 0.3rem 0.75rem; border-radius: 999px; border: 1px solid var(--g-rule-strong);
    background: var(--g-fill); font: inherit; font-size: 0.85rem; font-weight: 600; color: var(--g-ink); cursor: pointer;
  }
  .chips button span { font-size: 1.05rem; line-height: 1; color: var(--g-muted); }
  .chips button:hover { border-color: var(--g-ink); }
  .chips button:hover span { color: var(--g-red-text); }
  .chips button:focus-visible { outline: 2px solid var(--hc-red); outline-offset: 2px; }
  .field { display: flex; min-width: 0; max-width: 100%; }
  .field.set :global(.btn) { border-color: var(--g-ink); font-weight: 700; }
  .filters-toggle:hover { border-color: var(--g-muted); }
  .reset:focus-visible { outline: 2px solid var(--hc-red); outline-offset: 2px; }

  /* The list is a grid of cards, like the starters: the picture on top, then the title, one line about
     it and the facts. Two across on a phone, three from 40rem up, so a page of 24 fills whole rows. */
  .cards { list-style: none; padding: 0; margin: 0; display: grid; gap: 1.75rem 1.25rem; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .cards li { margin: 0; display: flex; min-width: 0; }

  /* Home: one row per topic, with a coloured rule, its name and a link to the whole topic */
  .topic-row { margin-top: 2.75rem; }
  .topic-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0.5rem 1rem; margin-bottom: 1.1rem; }
  .topic-head h3 { margin: 0; font-size: 1.3rem; font-weight: 700; text-transform: capitalize; color: var(--g-ink); }
  .topic-head .n { margin-left: 0.35rem; font-size: 0.85rem; font-weight: 600; color: var(--g-muted); }
  .see-all {
    display: inline-flex; align-items: center; gap: 0.3rem; padding: 0; border: 0; background: none; cursor: pointer;
    font: inherit; font-size: 0.9rem; font-weight: 700; color: var(--g-red-text);
  }
  .see-all:hover { text-decoration: underline; }
  .see-all:focus-visible { outline: 2px solid var(--hc-red); outline-offset: 3px; border-radius: 4px; }
  .card { display: flex; flex-direction: column; gap: 0.3rem; width: 100%; text-decoration: none; color: inherit; border-radius: var(--hc-radius-lg); }
  .card .pic { border-radius: var(--hc-radius-lg); margin-bottom: 0.55rem; outline: 1px solid var(--g-rule); outline-offset: -1px; transition: outline-color 0.15s ease; }
  .card:hover .pic { outline: 2px solid var(--hc-red); outline-offset: 2px; }
  .card:hover .title { color: var(--g-red-text); }
  .card:focus-visible { outline: 2px solid var(--hc-red); outline-offset: 4px; }
  .card .title { font-size: 1.05rem; }
  .card .desc { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  @media (min-width: 40rem) {
    .cards { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  }
  .more {
    display: flex; align-items: center; justify-content: center; gap: 0.5rem; width: 100%; margin-top: 1rem; padding: 0.8rem 1rem;
    border-radius: 999px; border: 1.5px solid var(--g-rule-strong); background: none; cursor: pointer;
    font: inherit; font-size: 0.95rem; font-weight: 700; color: var(--g-ink); transition: border-color 0.15s ease;
  }
  .more:hover { border-color: var(--g-ink); }
  .more:focus-visible { outline: 2px solid var(--hc-red); outline-offset: 2px; }

  .go { display: inline-flex; align-items: center; gap: 0.25rem; color: var(--g-red-text); font-weight: 700; }

  .pic { display: block; width: 100%; aspect-ratio: 16 / 10; object-fit: cover; background: var(--g-fill); }
  .title { font-size: 1.1rem; font-weight: 700; line-height: 1.25; color: var(--g-ink); text-wrap: balance; transition: color 0.12s ease; }
  .ext { color: var(--g-red-text); }
  .ext :global(svg) { vertical-align: -0.15em; margin-inline-start: 0.15em; }
  .count :global(svg) { vertical-align: -0.2em; }
  /* Every description stops after two lines with "…", so the cards stay the same height. */
  .desc { font-size: 0.925rem; line-height: 1.45; color: var(--g-muted); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .sub { display: flex; flex-wrap: wrap; align-items: center; margin-top: 0.15rem; font-size: 0.825rem; font-weight: 600; color: var(--g-soft); }
  .sub > span + span::before { content: '·'; margin: 0 0.45em; color: var(--g-muted); }

  .empty { padding: 3rem 1rem; text-align: center; color: var(--g-muted); }
  .empty p { margin: 0.25rem 0; }
  .empty a { color: var(--g-red-text); font-weight: 600; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

  /* Below 72rem the filter panel folds behind this button (the wide-screen rule above hides it). */
  .filters-toggle {
    display: block; margin-left: auto; height: 2.5rem; box-sizing: border-box; padding: 0 1rem; border-radius: 999px;
    border: 1.5px solid var(--g-rule-strong); background: none; font: inherit; font-size: 0.875rem; font-weight: 600; color: var(--g-ink); cursor: pointer;
  }
  .filters-toggle[aria-expanded='true'] { border-color: var(--hc-red); color: var(--g-red-text); }
  @media (max-width: 40rem) {
    .search input { font-size: 1rem; }
    /* The three starters slide sideways on a phone, so the page stays short */
    .starters { display: flex; overflow-x: auto; scroll-snap-type: x mandatory; scroll-padding-inline: var(--sl-content-pad-x); gap: 1rem; margin-inline: calc(-1 * var(--sl-content-pad-x)); padding: 0 var(--sl-content-pad-x) 0.5rem; }
    .starters li { flex: 0 0 78%; scroll-snap-align: start; }
    .title { font-size: 1.025rem; }
    section { margin-top: 2.5rem; }
    h2 { font-size: 1.35rem; }
  }
  @media (prefers-reduced-motion: reduce) {
    .card .pic, .title, .starter .pic, .picked { transition: none; }
  }
</style>
