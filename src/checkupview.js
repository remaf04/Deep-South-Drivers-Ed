// The performance check on the screen: a card with a bar while it runs, then what each thing costs.
import { wordsOf } from './checkup.js';

const el = (id) => document.getElementById(id);

export class CheckupCard {
  /** onStart(): the button in the settings; onEnd(): stopped, or read. */
  constructor({ onStart, onEnd }) {
    this.onEnd = onEnd;
    el('check-speed').addEventListener('click', onStart);
    el('checkup-end').addEventListener('click', () => this.end());
  }

  get isOpen() { return !el('checkup').hidden; }

  open(where) {
    document.body.classList.add('checkup');
    el('checkup').classList.add('running');
    el('checkup').hidden = false;
    el('checkup-title').textContent = 'Performance check';
    el('checkup-rows').replaceChildren();
    el('checkup-rows').hidden = el('checkup-note').hidden = true;
    el('checkup-bar').hidden = false;
    el('checkup-end').textContent = 'Stop';
    el('checkup-end').focus({ preventScroll: true });
    this.where = where;
    this.said = null;
    this.show(0, null);
  }

  /** part: what is left out just now, or null. */
  show(progress, part) {
    el('checkup-bar').firstElementChild.style.transform = `scaleX(${progress.toFixed(3)})`;
    const text = part ? `Now without: ${part.name}` : `Now with everything on, ${this.where}`;
    if (text !== this.said) el('checkup-text').textContent = this.said = text;
  }

  /** facts: a line with what was drawn. */
  tell(result, facts) {
    const { title, text, rows, note } = wordsOf(result);
    el('checkup').classList.remove('running');
    el('checkup-title').textContent = title;
    el('checkup-text').textContent = text;
    el('checkup-bar').hidden = true;
    el('checkup-rows').replaceChildren(...rows.map(([name, what, share]) => {
      const row = document.createElement('li');
      const [label, value, bar] = ['span', 'b', 'i'].map((tag) => document.createElement(tag));
      label.textContent = name;
      value.textContent = what;
      bar.style.setProperty('--share', `${Math.round(share * 100)}%`);
      row.append(label, value, bar);
      return row;
    }));
    el('checkup-note').textContent = `${note} ${facts}`;
    el('checkup-rows').hidden = el('checkup-note').hidden = false;
    el('checkup-end').textContent = 'Done';
  }

  end() {
    document.body.classList.remove('checkup');
    el('checkup').hidden = true;
    this.onEnd();
    el('check-speed').focus({ preventScroll: true });
  }
}
