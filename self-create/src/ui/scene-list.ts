/**
 * The list beside a film: every film there is and the scenes in each, to click
 * through. It only draws and reports clicks; what plays is main's business.
 */
export interface ListedFilm {
  readonly id: string;
  readonly name: string;
  readonly duration: number; // s
  readonly shots: readonly { readonly title: string; readonly from: number }[] | null; // null: it didn't load
}

export interface SceneList {
  /** Draws the list again, for films that have changed. */
  show(films: readonly ListedFilm[]): void;
  /** Marks what's on screen, keeping it in view. Cheap to call every frame. */
  current(filmId: string, shot: number): void;
}

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function createSceneList(into: HTMLElement, pick: (filmId: string, time: number) => void): SceneList {
  let rows = new Map<string, { film: HTMLElement; shots: HTMLElement[] }>();
  let marked = '';

  const row = (className: string, cells: readonly [string, string][], onClick: () => void): HTMLButtonElement => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    for (const [cell, text] of cells) {
      const span = document.createElement('span');
      span.className = cell;
      span.textContent = text;
      button.appendChild(span);
    }
    button.addEventListener('click', () => {
      button.blur(); // so Space goes on meaning play and pause
      onClick();
    });
    return button;
  };

  return {
    show(films) {
      const at = into.scrollTop;
      into.replaceChildren();
      rows = new Map();
      marked = '';
      for (const film of films) {
        const head = row(
          'cs-film',
          [['cs-row-mark', '▶'], ['cs-row-name', film.name], ['cs-row-time', film.shots ? clock(film.duration) : 'failed']],
          () => pick(film.id, 0),
        );
        head.disabled = !film.shots;
        into.appendChild(head);
        const shots = (film.shots ?? []).map((shot, i) => {
          const el = row(
            'cs-scene',
            [['cs-row-mark', String(i + 1).padStart(2, '0')], ['cs-row-name', shot.title], ['cs-row-time', clock(shot.from)]],
            () => pick(film.id, shot.from + 0.001), // just inside it, not on the cut
          );
          into.appendChild(el);
          return el;
        });
        rows.set(film.id, { film: head, shots });
      }
      into.scrollTop = at;
    },
    current(filmId, shot) {
      const key = `${filmId}/${shot}`;
      if (key === marked) return;
      marked = key;
      for (const [id, r] of rows) {
        r.film.classList.toggle('current', id === filmId);
        r.shots.forEach((el, i) => el.classList.toggle('current', id === filmId && i === shot));
      }
      const el = rows.get(filmId)?.shots[shot];
      if (!el || into.clientHeight === 0) return;
      const top = el.offsetTop - into.offsetTop;
      if (top < into.scrollTop) into.scrollTop = top;
      else if (top + el.offsetHeight > into.scrollTop + into.clientHeight) into.scrollTop = top + el.offsetHeight - into.clientHeight;
    },
  };
}
