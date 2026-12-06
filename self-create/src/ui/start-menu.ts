/**
 * The menu the page opens on when the address doesn't already say what to
 * play: every film and the two games, as cards. It only draws and reports the
 * pick; main decides what starting each one means. A pick is a click, which is
 * also what lets a film have sound from its first frame.
 */
export type MenuChoice =
  | { readonly kind: 'film'; readonly id: string }
  | { readonly kind: 'explore' }
  | { readonly kind: 'arena' };

export interface MenuFilm {
  readonly id: string;
  readonly name: string;
  readonly duration: number; // s
  readonly swatch: string;
}

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Fills `into`, shows it, and resolves with what was picked; `onClick` runs inside the click itself. */
export function showStartMenu(into: HTMLElement, films: readonly MenuFilm[], onClick: () => void = () => {}): Promise<MenuChoice> {
  return new Promise((resolve) => {
    const card = (swatch: string, title: string, note: string, choice: MenuChoice): HTMLButtonElement => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'sm-card';
      button.style.setProperty('--sm-swatch', swatch);
      const name = document.createElement('span');
      name.className = 'sm-name';
      name.textContent = title;
      const sub = document.createElement('span');
      sub.className = 'sm-note';
      sub.textContent = note;
      button.append(name, sub);
      button.addEventListener('click', () => {
        onClick(); // still inside the click, so a browser lets sound start
        for (const b of into.querySelectorAll('button')) b.disabled = true;
        button.classList.add('picked');
        resolve(choice);
      });
      return button;
    };
    const section = (heading: string, cards: HTMLElement[]): HTMLElement => {
      const el = document.createElement('section');
      const h = document.createElement('h2');
      h.textContent = heading;
      const grid = document.createElement('div');
      grid.className = 'sm-grid';
      grid.append(...cards);
      el.append(h, grid);
      return el;
    };

    const title = document.createElement('h1');
    title.textContent = 'self-create';
    into.replaceChildren(
      title,
      section('Films', films.map((f) => card(f.swatch, f.name, clock(f.duration), { kind: 'film', id: f.id }))),
      section('Games', [
        card('#3f7d3a', 'Explore', 'An open world, endless', { kind: 'explore' }),
        card('#c0392b', 'Arena', 'Pick a fighter and fight', { kind: 'arena' }),
      ]),
    );
    into.hidden = false;
    into.querySelector('button')?.focus();
  });
}
