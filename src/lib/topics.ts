// The order of topic tiles on the home page, with one line and a color for each.
// A topic that isn't listed here still gets a tile, after these, in gray with no line.
// color is a Hack Club palette token, used for the topic's tile on the home page.
export const topicOrder: { name: string; blurb: string; color: string }[] = [
  { name: 'Web', color: 'var(--hc-blue)', blurb: 'Make things happen in the browser, from your first page to full web apps.' },
  { name: 'Games', color: 'var(--hc-purple)', blurb: 'Build games you can play and share with friends.' },
  { name: 'Hardware', color: 'var(--hc-red)', blurb: 'Bring projects off the screen with circuits, PCBs and keyboards.' },
  { name: 'CAD', color: 'var(--hc-orange)', blurb: 'Design parts and cases, then print or cut them.' },
  { name: 'Bots', color: 'var(--hc-cyan)', blurb: 'Bots for Slack, Discord and anywhere else people chat.' },
  { name: 'Terminal', color: 'var(--hc-green)', blurb: 'Scripts and tools that run in the terminal, many of them in Python.' },
  { name: 'AI', color: 'var(--hc-yellow)', blurb: 'Projects that learn, talk or see.' },
  { name: 'Servers', color: 'var(--hc-cyan)', blurb: 'Run your own server: self-host apps, use containers, build APIs and put them online.' },
  { name: 'Clubs', color: 'var(--hc-muted)', blurb: 'Run your club: first meetings, leaders and workshops for your members.' },
  { name: 'Tools', color: 'var(--hc-gray)', blurb: 'Tools you use while you build: git, GitHub, the command line and design tools like Spline.' },
  { name: 'Graphics', color: 'var(--hc-red-light)', blurb: 'Draw with code: shaders, fractals and art made from math.' },
  { name: 'Blockchain', color: 'var(--hc-cyan)', blurb: 'Write smart contracts and make your own tokens.' },
];

export const blurbFor = (topic: string) =>
  topicOrder.find((t) => t.name.toLowerCase() === topic.toLowerCase())?.blurb ?? '';

export const colorFor = (topic: string) =>
  topicOrder.find((t) => t.name.toLowerCase() === topic.toLowerCase())?.color ?? 'var(--hc-gray)';

export const sortTopics = (topics: string[]) => {
  const rank = (t: string) => {
    const i = topicOrder.findIndex((o) => o.name.toLowerCase() === t.toLowerCase());
    return i === -1 ? topicOrder.length : i;
  };
  return [...topics].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
};
