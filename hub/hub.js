// To add a tool, add it here. `name` is its device name on the tailnet, and the tool must allow
// the hub to frame it.
const tools = [
  { name: 'wiki', title: 'Wiki', about: 'Our shared pages and notes', icon: '/logo.svg' },
  {
    name: 'meal-roulette',
    title: 'Meal Roulette',
    about: 'Weekly dinners and shopping list',
    icon: '/assets/icon.svg',
  },
];

const home = document.querySelector('#home');
const openTool = document.querySelector('#open-tool');
const frames = document.querySelector('#frames');
const title = document.querySelector('#tool-title');
const ownWindow = document.querySelector('#own-window');
const tailnet = location.host.slice(location.host.indexOf('.'));
const urlOf = (tool) => `${location.protocol}//${tool.name}${tailnet}`;

for (const tool of tools) {
  const icon = Object.assign(new Image(56, 56), { src: urlOf(tool) + tool.icon, alt: '' });
  const name = Object.assign(document.createElement('strong'), { textContent: tool.title });
  const about = Object.assign(document.createElement('span'), { textContent: tool.about });
  const link = Object.assign(document.createElement('a'), { href: `#/${tool.name}` });
  link.append(icon, name, about);
  const item = document.createElement('li');
  item.append(link);
  document.querySelector('#tools').append(item);
}

let shown;

function show() {
  const previous = shown;
  shown = tools.find((tool) => location.hash === `#/${tool.name}`);
  home.hidden = Boolean(shown);
  openTool.hidden = !shown;
  document.title = shown ? `${shown.title} · Cursed Wolf` : 'Cursed Wolf';
  if (!shown) {
    if (previous) document.querySelector(`#tools a[href="#/${previous.name}"]`).focus();
    return;
  }
  title.textContent = shown.title;
  ownWindow.href = urlOf(shown);
  const frame = document.getElementById(shown.name) ?? addFrame(shown);
  // Hidden tools stay loaded, so going back to the hub never loses what was open or half typed.
  for (const other of frames.children) other.classList.toggle('shown', other === frame);
  frame.focus();
}

function addFrame(tool) {
  const frame = Object.assign(document.createElement('iframe'), {
    id: tool.name,
    title: tool.title,
    src: urlOf(tool),
    allow: 'clipboard-read; clipboard-write; fullscreen; screen-wake-lock',
  });
  frames.append(frame);
  return frame;
}

addEventListener('hashchange', show);
show();
